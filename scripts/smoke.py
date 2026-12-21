# /// script
# requires-python = ">=3.11"
# dependencies = ["requests>=2.32,<3", "schemathesis==4.36.3"]
# ///
"""Exercise a Docker archive or an executable using only disposable installations."""
import argparse
from contextlib import contextmanager
import io
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from uuid import uuid4
import zipfile

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api-spec"))
from check_live import api_client


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


@contextmanager
def container(arch, volume):
    image = "idea-journal:local-" + arch
    args = ["--platform", "linux/" + arch, "--read-only", "--cap-drop=ALL",
            "-p", "127.0.0.1::8080", "-v", volume + ":/data"]
    if emulator := os.environ.get("IDEA_JOURNAL_EMULATOR"):
        args += ["--entrypoint", "/emulator", "-v", str(Path(emulator).resolve()) + ":/emulator:ro",
                 image, "/idea-journal", "-listen", "0.0.0.0:8080", "-data", "/data"]
    else:
        args += [image]
    cid = docker("run", "-d", *args)
    try:
        origin = "http://" + docker("port", cid, "8080/tcp")
        for _ in range(100):
            try:
                if requests.get(origin + "/api/v1/setup", timeout=1).ok:
                    break
            except requests.ConnectionError:
                pass
            time.sleep(0.1)
        else:
            raise RuntimeError(docker("logs", cid))
        yield origin
    finally:
        docker("stop", cid)
        docker("rm", cid)


@contextmanager
def executable(binary, data):
    command = [binary, "-listen", "127.0.0.1:0", "-data", data]
    if emulator := os.environ.get("IDEA_JOURNAL_EMULATOR"):
        command.insert(0, emulator)
    with subprocess.Popen(command, stderr=subprocess.PIPE, text=True) as process:
        try:
            line = process.stderr.readline()
            if "Listening on http://127.0.0.1:" not in line:
                raise RuntimeError(line)
            yield line.split()[-1]
        finally:
            process.terminate()


def smoke(start, previous=None, snapshot=None):
    payload = b"Keep me" * 160000  # Exercise multipart spill to disk.
    owner = {"username": "Smoke", "password": secrets.token_urlsafe()}
    with (previous or start)() as origin:
        client, call = api_client(origin, set())
        client.headers["X-CSRF-Token"] = call("POST", "/setup", 201, owner)["csrfToken"]
        item = call("POST", "/ideas", 201, {"title": "Restart test"})
        ids = {"ideaId": item["id"]}
        path = "/ideas/{ideaId}"
        finding = call("POST", path + "/findings", 201, {"content": "Evidence"}, ids=ids)
        upload = call("POST", path + "/attachments", 201, ids=ids, files={
            "file": ("sample.txt", payload), "findingId": (None, finding["id"])})
    if snapshot:
        snapshot()

    def verify(origin):
        for route in ["/browse", "/api/", "/api/openapi.json", "/favicon.svg"]:
            requests.get(origin + route, timeout=5).raise_for_status()
        client, call = api_client(origin, set())
        call("GET", "/ideas", 401)
        client.headers["X-CSRF-Token"] = call("POST", "/session", 200, owner)["csrfToken"]
        assert call("GET", path, 200, ids=ids)["title"] == "Restart test"
        archive = call("POST", "/exports", 200, {"format": "zip"})
        with zipfile.ZipFile(io.BytesIO(archive)) as z:
            assert z.read("files/" + upload["id"]) == payload

    with start() as origin:
        verify(origin)
    return verify


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--docker", choices=["amd64", "arm64"])
    mode.add_argument("--binary")
    parser.add_argument("--previous")
    args = parser.parse_args()
    if args.docker:
        docker("load", "-i", f"build/release/idea-journal-docker-linux-{args.docker}.tar")
        volume = docker("volume", "create", "idea-journal-test-" + uuid4().hex)
        try:
            smoke(lambda: container(args.docker, volume))
        finally:
            docker("volume", "rm", volume)
    else:
        with tempfile.TemporaryDirectory() as root:
            data = Path(root) / "data"
            saved = Path(root) / "saved"
            def start():
                return executable(args.binary, data)
            def snapshot():
                shutil.copytree(data, saved)
                # Rehearse the documented offline rename on the upgrade copy.
                database, = data.glob("*.db")
                if database.name != "idea-journal.db":
                    database.rename(data / "idea-journal.db")

            if args.previous:
                verify = smoke(start, lambda: executable(args.previous, data),
                               snapshot)
                with executable(args.previous, saved) as origin:
                    verify(origin)
                print("Verified upgrade and rollback on a stopped copy.")
            else:
                smoke(start)
    print("Verified setup, restart, sign-in, Idea, attachment and ZIP export.")


if __name__ == "__main__":
    main()
