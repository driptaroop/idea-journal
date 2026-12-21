"""Round-trip a library to an independent installation and resolve concurrent changes."""
import io
import json
import zipfile


def resilience(call, other, first):
    path = "/ideas/{ideaId}"
    item = call("POST", "/ideas", 201, {"title": "Temporary draft"})
    ids = {"ideaId": item["id"]}
    target = lambda n: {"targets": [{"id": item["id"], "revision": n}]}
    batch = target(1)
    batch["targets"].append({"id": first, "revision": 1})
    edited = call("POST", "/ideas/bulk/edit", 200, dict(batch, action="favorite", favorite=True))
    assert edited[0]["revision"] == 2 and edited[1]["error"]["status"] == 412
    call("POST", "/ideas/bulk/edit", 422, dict(target(2), action="status"))
    call("POST", "/ideas/bulk/trash", 200, target(2))
    assert call("GET", "/ideas", 200, query={"trashed": True})["total"] == 1
    assert call("GET", "/ideas", 200, query={"q": "Temporary"})["total"] == 0
    call("POST", "/ideas/bulk/restore", 200, target(3))
    permanent = path + "/permanent"
    confirm = {"confirm": "permanent"}
    call("DELETE", permanent, 409, ids=ids, revision=4, query=confirm)
    call("DELETE", path, 412, ids=ids, revision=3)
    call("DELETE", path, 204, ids=ids, revision=4)
    restored = call("POST", path + "/restore", 200, ids=ids, revision=5)
    assert restored["favorite"] and restored["id"] == item["id"]
    call("DELETE", path, 204, ids=ids, revision=6)
    call("DELETE", permanent, 422, ids=ids, revision=7, query={"confirm": "no"})
    call("DELETE", permanent, 204, ids=ids, revision=7, query=confirm)
    call("GET", path, 404, ids=ids)
    assert sum(d["deleted"] for d in call("GET", "/activity/summary", 200)["days"]) == 3

    ids = {"ideaId": first}
    finding = call("POST", path+"/findings", 201, {"content": "Evidence file"}, ids=ids)
    payload = b"Interview notes"
    file = call("POST", path+"/attachments", 201, ids=ids,
                files={"file": ("sample.txt", payload), "findingId": (None, finding["id"])})
    assert b"Evidence file" in call("POST", "/exports", 200, {"format": "markdown", "ideaIds": [first]})
    csv = call("POST", "/exports", 200, {"format": "csv"})
    assert b"Notebook" in csv
    doc = call("POST", "/exports", 200, {"format": "json"})
    assert "Temporary draft" not in str(doc)
    assert any(h["activity"]["actor"]["name"] == "Interviews" for h in doc["history"])
    archive = call("POST", "/exports", 200, {"format": "zip"})
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        assert set(z.namelist()) == {"library.json", "files/"+file["id"]}
        assert json.loads(z.read("library.json")) == doc

    def preview(data, kind="zip", code=201):
        return other("POST", "/imports", code, files={"format": (None, kind), "file": ("library."+kind, data)})

    def commit(plan, choices, code=200):
        return other("POST", "/imports/{id}/commit", code, {"resolutions": choices}, ids={"id": plan["id"]})

    assert "missing_reference" in [r["outcome"] for r in preview(json.dumps(doc), "json")["rows"]]
    assert [r["outcome"] for r in preview("title,status\nA,initial\nB,bad", "csv")["rows"]] == ["new","invalid"]
    plan = preview(archive)
    assert all(r["outcome"] == "new" for r in plan["rows"]), plan["rows"]
    assert other("GET", "/ideas", 200)["total"] == 0
    assert commit(plan, [])["created"] == len(plan["rows"])
    saved = other("GET", path, 200, ids=ids)
    assert saved["attachments"][0]["findingId"] == finding["id"]
    download = path+"/attachments/{id}/content"
    assert other("GET", download, 200, ids=dict(ids,id=file["id"])) == payload
    assert other("GET", "/session", 200)["username"] == "Destination"
    assert any(h["actor"]["name"] == "Interviews" for h in other("GET", "/activity", 200, query={"size":100})["items"])
    stale = preview(archive)
    other("PATCH",path,200,{"title":"Local edit"},ids=ids,revision=saved["revision"])
    commit(stale, [], 409)
    plan = preview(archive)
    row = next(r for r in plan["rows"] if r["id"] == first)
    assert row["outcome"] == "conflict"
    commit(plan, [], 409)
    assert commit(plan, [{"key":row["key"],"action":"copy"}])["created"] == 1
    assert other("GET",path,200,ids=ids)["title"] == "Local edit"
    duplicate = other("GET","/ideas",200,query={"q":"Notebook"})["items"]
    copied = other("GET",path,200,ids={"ideaId":next(r["id"] for r in duplicate if r["id"]!=first)})
    a = copied["attachments"][0]
    assert a["id"] != file["id"] and a["findingId"] != finding["id"]
    assert a["findingId"] in [v["id"] for v in copied["findings"]]
    assert other("GET", download, 200, ids={"ideaId":copied["id"],"id":a["id"]}) == payload
    plan = preview(csv,"csv")
    choices = [{"key":r["key"],"action":"update"} for r in plan["rows"] if r["outcome"]=="conflict"]
    assert commit(plan,choices)["updated"] == 1
    assert other("GET",path,200,ids=ids)["title"] == "Notebook"
    bad = io.BytesIO()
    with zipfile.ZipFile(bad,"w") as z:
        z.writestr("../bad",b"unsafe")
    preview(bad.getvalue(),code=422)
