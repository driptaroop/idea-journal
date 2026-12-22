"""Read a JSON resource from the configured Idea Journal installation."""

import argparse
import http.client
import json
import os
import re
import sys
from urllib.parse import urlencode, urlsplit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", help="Relative API path, e.g. /ideas")
    parser.add_argument("params", nargs="*", metavar="key=value")
    args = parser.parse_args()
    if not re.fullmatch(r"/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*", args.path):
        parser.error("Use a relative API path and supply query parameters separately.")
    pairs = [tuple(p.split("=", 1)) for p in args.params]
    if any(len(p) != 2 or not p[0] for p in pairs):
        parser.error("Supply query parameters as key=value pairs.")

    token = os.getenv("IDEA_JOURNAL_TOKEN")
    base = urlsplit(os.getenv("IDEA_JOURNAL_API_URL", ""))
    if not token or not base.hostname or base.username is not None or base.query or base.fragment:
        parser.error("Check IDEA_JOURNAL_API_URL and IDEA_JOURNAL_TOKEN in private configuration.")
    prefix = base.path.rstrip("/")
    if not prefix.endswith("/api/v1"):
        parser.error("The configured base URL must include /api/v1.")
    if base.scheme == "https":
        client = http.client.HTTPSConnection
    elif base.scheme == "http" and base.hostname in ("127.0.0.1", "::1", "localhost"):
        client = http.client.HTTPConnection
    else:
        parser.error("Use HTTPS or a loopback HTTP address.")

    # http.client never follows redirects or forwards credentials to another host.
    conn = client(base.hostname, base.port, timeout=15)
    try:
        path = prefix + args.path + ("?" + urlencode(pairs) if pairs else "")
        conn.request("GET", path, headers={"Authorization": "Bearer " + token, "Accept": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise SystemExit(f"Idea Journal returned HTTP {response.status}.")
        if response.headers.get_content_type() != "application/json":
            raise SystemExit("Expected JSON. Use a separate client for file downloads.")
        # A pipe on Windows can default to a legacy code page. Emit UTF-8 JSON.
        sys.stdout.reconfigure(encoding="utf-8")
        print(json.dumps(json.load(response), ensure_ascii=False))
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, http.client.HTTPException):
        raise SystemExit("Check the configured address, connection and JSON response.") from None
