# /// script
# requires-python = ">=3.11"
# dependencies = ["schemathesis==4.36.3", "requests>=2.32,<3"]
# ///
"""Exercise all operations against a fresh loopback process and the source contract."""

import json
import os
import sys
import secrets
from contextlib import contextmanager
from check_resilience import resilience
from check_transfer import transfer
import subprocess
import tempfile
from pathlib import Path
from uuid import uuid4

import requests
import schemathesis
from check_research import research
from check_evaluation import evaluation
from check_agents import agents

ROOT = Path(__file__).resolve().parent
SCHEMA = schemathesis.openapi.from_path(ROOT / "openapi.yaml")


def api_client(base, checked):
    client = requests.Session()

    def call(method, route, status, body=None, *, ids=None, revision=None, query=None, files=None, token=None):
        headers = {}
        if method == "POST" and route not in ("/setup", "/session"):
            headers["Idempotency-Key"] = str(uuid4())
        if revision is not None:
            headers["If-Match"] = f'"{revision}"'
        if token:
            headers["Authorization"] = "Bearer " + token
        response = (requests if token else client).request(
            method,
            base + "/api/v1" + route.format(**(ids or {})),
            params=query,
            headers=headers,
            json=body,
            files=files,
            timeout=10,
        )
        if response.status_code != status:
            raise AssertionError(f"{method} {route}: {response.status_code}, expected {status}")
        SCHEMA[route][method].validate_response(response)
        checked.add((method, route))
        if response.headers.get("Content-Type") in ("application/octet-stream","text/csv","text/markdown","application/zip"):
            return response.content
        if response.content:
            return response.json()

    return client, call


def check_companion(base, call):
    """Use the bundled examples as real requests, then query with the read-only helper."""
    skill = ROOT.parent / "skills" / "idea-journal-research"
    token = call("POST", "/tokens", 201, {
        "name": "Companion", "permissions": ["read", "write"],
    })["secret"]
    capture = json.loads((skill / "assets/capture.json").read_text(encoding="utf-8"))
    finding = json.loads((skill / "assets/finding.json").read_text(encoding="utf-8"))
    capture["summary"] = "Café … 山道"
    idea = call("POST", "/ideas", 201, capture, token=token)
    call("POST", "/ideas/{ideaId}/findings", 201, finding,
         ids={"ideaId": idea["id"]}, token=token)
    output = subprocess.check_output(
        [sys.executable, "scripts/read.py", "/ideas", "q=" + capture["title"],
         "status=initial", "status=shelved"],
        cwd=skill, timeout=20,
        env={
            **os.environ,
            "IDEA_JOURNAL_API_URL": base + "/api/v1",
            "IDEA_JOURNAL_TOKEN": token,
            # Exercise a legacy Windows pipe encoding on every runner.
            "PYTHONIOENCODING": "cp1252",
        },
    )
    assert token.encode() not in output
    items = json.loads(output.decode("utf-8"))["items"]
    assert any(item["id"] == idea["id"] and item["summary"] == capture["summary"] for item in items)


def check(base):
    checked = set()
    client, call = api_client(base, checked)
    owner = {"username": "Test", "password": secrets.token_urlsafe()}
    call("GET", "/setup", 200)
    call("GET", "/session", 401)
    session = call("POST", "/setup", 201, owner)
    call("GET", "/session", 200)
    call("POST", "/setup", 409, owner)
    call("DELETE", "/session", 403)
    client.headers["X-CSRF-Token"] = session["csrfToken"]
    call("DELETE", "/session", 204)
    session = call("POST", "/session", 200, owner)
    client.headers["X-CSRF-Token"] = session["csrfToken"]
    call("GET", "/ideas/random", 404)
    source = call("POST", "/tags", 201, {"name": "local"})
    dest = call("POST", "/tags", 201, {"name": "home"})
    tag = {"id": source["id"]}
    call("GET", "/tags", 200)
    call("GET", "/tags/{id}", 200, ids=tag)
    call("PATCH", "/tags/{id}", 200, {"name": "private"}, ids=tag, revision=1)
    call("POST", "/ideas", 422, {"title": ""})
    first = call("POST", "/ideas", 201, {
        "title": "Notes", "sources": [{"quote": "A first thought"}],
        "tagIds": [source["id"], dest["id"]],
    })
    other = call("POST", "/ideas", 201, {"title": "Another"})
    ids = {"ideaId": first["id"]}
    idea = "/ideas/{ideaId}"
    call("GET", idea, 200, ids=ids)
    call("PATCH", idea, 200, {"title": "Notebook"}, ids=ids, revision=1)
    call("PATCH", idea, 412, {"title": "Stale"}, ids=ids, revision=1)
    call("POST", idea + "/status", 200, {"status": "exploring"}, ids=ids, revision=2)
    call("GET", idea + "/history", 200, ids=ids)
    page = call("GET", "/ideas", 200, query={"q": "thought"})
    call("PUT", idea + "/position", 200, {"anchorId": other["id"], "placement": "before"},
         ids=ids, revision=page["orderRevision"])
    confirm = {"confirm": "permanent"}
    merged = call("POST", "/tags/{id}/merge", 200, {
        "destinationId": dest["id"], "destinationRevision": dest["revision"],
    }, ids=tag, revision=2, query=confirm)
    assert merged["usageCount"] == 1
    call("DELETE", "/tags/{id}", 204, ids={"id": dest["id"]},
         revision=merged["revision"], query=confirm)
    assert call("GET", idea, 200, ids=ids)["tagIds"] == []
    research(call, first["id"], other["id"])
    evaluation(call, first["id"], other["id"])
    call("GET", "/activity", 200, query={"ideaId":first["id"]})
    agents(call, first["id"], other["id"])
    with installation() as destination:
        target, other = api_client(destination, checked)
        info = other("POST", "/setup", 201, {"username": "Destination", "password": secrets.token_urlsafe()})
        target.headers["X-CSRF-Token"] = info["csrfToken"]
        resilience(call, other, first["id"])
    with installation() as src, installation() as dst:
        def owner_client(origin):
            browser, request = api_client(origin, checked)
            browser.headers["X-CSRF-Token"] = request("POST", "/setup", 201, owner)["csrfToken"]
            return request
        transfer(owner_client(src), owner_client(dst))
    check_companion(base, call)
    assert len(checked) == 78
    print(f"Schemathesis checked live responses for {len(checked)} operations.")


@contextmanager
def installation():
    with tempfile.TemporaryDirectory() as data:
        name = "idea-journal.exe" if os.name == "nt" else "idea-journal"
        binary = os.environ.get("IDEA_JOURNAL_BINARY") or ROOT.parent / "build/m6" / name
        emulator = [os.environ["IDEA_JOURNAL_EMULATOR"]] if os.environ.get("IDEA_JOURNAL_EMULATOR") else []
        with subprocess.Popen(
            [*emulator, binary, "-listen", "127.0.0.1:0", "-data", data],
            stderr=subprocess.PIPE, text=True,
        ) as process:
            try:
                line = process.stderr.readline()
                if "Listening on http://127.0.0.1:" not in line:
                    raise RuntimeError(line)
                yield line.split()[-1]
            finally:
                process.terminate()


if __name__ == "__main__":
    with installation() as origin:
        check(origin)
