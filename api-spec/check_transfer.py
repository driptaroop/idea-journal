"""Cross-installation behavior of shared records, links and file identities."""
import io
import json
import zipfile
from uuid import uuid4


def transfer(source, dest):
    idea = "/ideas/{ideaId}"

    def create(route, **body):
        return source("POST", route, 201, body)["id"]

    tag = create("/tags", name="Fieldwork")
    view = create("/views", name="Interviews", filters={"tag": [tag]})
    template = create("/templates", name="Survey", topic="user_feedback", content="Who?")
    task = {"id": str(uuid4()), "title": "Call user", "done": True}
    first = create("/ideas", title="Feedback", description="Customer interviews",
                   tagIds=[tag], researchTasks=[task], priority="urgent")
    second = create("/ideas", title="Next")
    ids = {"ideaId": first}

    def add(child, **body):
        return source("POST", idea + "/" + child, 201, body, ids=ids)

    add("relationships", targetId=second, kind="related_to")
    add("competition", name="Notebook", strengths="Portable")
    add("demand", keyword="journal", geography="IN", monthlySearches=40,
        observedOn="2026-03-04", source={"name": "Search report"})
    section = add("sections", name="Interview", topic="user_feedback")
    source("POST", idea + "/sections/{id}/apply-template", 200,
           {"templateId": template, "templateRevision": 1}, revision=1,
           ids={**ids, "id": section["id"]})
    finding = add("findings", title="Survey responses", topic="Adoption",
                  content="Willing to try", sectionId=section["id"],
                  metrics=[{"label": "Users", "value": 8, "unit": "people",
                            "asOf": "2026-04-04", "source": {"name": "Tally"}}])
    add("attachments/links", url="https://example.org/study", findingId=finding["id"])
    upload = source("POST", idea + "/attachments", 201, ids=ids,
                    files={"file": ("notes.txt", b"alpha"), "findingId": (None, finding["id"])})

    def export(kind, status=200, **extra):
        return source("POST", "/exports", status, dict(format=kind, **extra))

    export("markdown", 422)
    export("zip", 422, ideaIds=[first])
    export("json", 422, ideaIds=[str(uuid4())])
    selected = export("json", ideaIds=[first])
    assert not selected["ideas"][0]["relationships"] and not selected["views"]
    assert [selected[k][0]["id"] for k in ("tags", "templates")] == [tag, template]
    assert selected["version"] == 2 and "alternatives" not in selected
    md = export("markdown", ideaIds=[first]).decode()
    for part in ["Customer interviews", "Who?", "Survey responses", "Adoption", "8 people",
                 "2026-04-04", "Tally", "Notebook", "40 searches/month", "[x] Call user", "notes.txt"]:
        assert part in md, part

    def preview(data, kind="json", code=201):
        return dest("POST", "/imports", code, files={
            "format": (None, kind), "file": ("input." + kind, data)})

    def commit(plan, choices=(), code=200):
        return dest("POST", "/imports/{id}/commit", code,
                    {"resolutions": list(choices)}, ids={"id": plan["id"]})

    def read(item):
        return dest("GET", idea, 200, ids={"ideaId": item})

    # A legacy file contains the old shared catalog plus a complete snapshot
    # inside each assessment. Upgrade both representations without linking them.
    legacy = export("json", ideaIds=[second])
    legacy["version"] = 1
    product = {"id": str(uuid4()), "revision": 4, "name": "Paper", "pricing": "Free"}
    legacy["alternatives"] = [product]
    row = legacy["ideas"][0]
    row["id"] = str(uuid4())
    row["competition"] = [{"id": str(uuid4()), "ideaId": row["id"], "revision": 1,
                           "alternative": product, "notes": "Offline"}]
    legacy["history"] = []
    assert commit(preview(json.dumps(legacy)))["created"] == 1
    migrated = read(row["id"])["competition"][0]
    assert migrated["pricing"] == "Free" and migrated["notes"] == "Offline"
    assert "alternative" not in migrated

    archive = export("zip")
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        doc = json.loads(z.read("library.json"))
    assert [r["outcome"] for r in preview(json.dumps(doc))["rows"]
            if r["resource"] == "idea"] == ["missing_reference", "missing_reference"]
    assert commit(preview(archive, "zip"))["created"] == 5
    assert read(first)["relationships"] == read(second)["relationships"]

    # Every entity conflicts. Copies must refer to the copied shared records.
    for group in ("views", "tags", "templates"):
        doc[group][0]["name"] += " revised"
    for row in doc["ideas"]:
        row["title"] += " revised"
        for entry in row["competition"]:
            entry["name"] += " revised"
    plan = preview(json.dumps(doc))
    assert all(r["outcome"] == "conflict" for r in plan["rows"]), plan
    choices = [{"key": r["key"], "action": "copy"} for r in plan["rows"]]
    commit(plan, choices + choices[:1], 422)
    commit(plan, choices + [{"key": "unknown", "action": "skip"}], 422)
    assert commit(plan, choices)["created"] == 5
    listing = dest("GET", "/ideas", 200)["items"]
    copies = {r["title"]: r["id"] for r in listing}
    copy = read(copies["Feedback revised"])
    peer = read(copies["Next revised"])
    assert copy["relationships"] == peer["relationships"]
    assert copy["relationships"][0]["targetId"] == peer["id"]
    assert copy["researchTasks"][0]["id"] != task["id"]
    assert copy["sections"][0]["templateId"] != template
    assert copy["findings"][0]["sectionId"] == copy["sections"][0]["id"]
    assert copy["competition"][0]["name"] == "Notebook revised"
    new_view = next(v for v in dest("GET", "/views", 200)["items"] if v["id"] != view)
    assert new_view["filters"]["tag"] == copy["tagIds"] != [tag]
    assert all(a["findingId"] == copy["findings"][0]["id"] for a in copy["attachments"])
    file = next(a for a in copy["attachments"] if "filename" in a)
    download = idea + "/attachments/{id}/content"
    assert dest("GET", download, 200, ids={"ideaId": copy["id"], "id": file["id"]}) == b"alpha"

    # Replace bytes of the original without changing the independent copy.
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        z.writestr("library.json", json.dumps(doc))
        z.writestr("files/" + upload["id"], b"bravo")
    plan = preview(data.getvalue(), "zip")
    actions = [{"key": r["key"], "action": "skip" if r["id"] == second else "update"}
               for r in plan["rows"] if r["outcome"] == "conflict"]
    result = commit(plan, actions)
    assert result["skipped"] == 1 and result["updated"] == 4
    assert read(second)["title"] == "Next"
    updated = read(first)
    assert updated["title"] == "Feedback revised"
    replacement = next(a for a in updated["attachments"] if "filename" in a)
    assert replacement["id"] != upload["id"]
    assert dest("GET", download, 200, ids={**ids, "id": replacement["id"]}) == b"bravo"
    dest("GET", download, 404, ids={**ids, "id": upload["id"]})
    assert dest("GET", download, 200, ids={"ideaId": copy["id"], "id": file["id"]}) == b"alpha"
