"""Research exercises for the temporary installation in check_live.py."""


def research(call, first, second):
    idea = "/ideas/{ideaId}"

    def resource(path, body, edit, *, parent=first, create_path=None):
        route = idea + path if path not in ("/templates", "/alternatives") else path
        ids = {"ideaId": parent} if route.startswith(idea) else {}
        item = call("POST", create_path or route, 201, body, ids=ids)
        page = call("GET", route, 200, ids=ids)
        assert item in page["items"]
        ids["id"] = item["id"]
        path = route + "/{id}"
        assert call("GET", path, 200, ids=ids) == item
        updated = call("PATCH", path, 200, edit, ids=ids, revision=1)
        assert updated["revision"] == 2

        def remove(expected=204, revision=2):
            call("DELETE", path, expected, ids=ids, revision=revision,
                 query={"confirm": "permanent"})

        return updated, remove

    template, remove_template = resource(
        "/templates", {"name": "Validation", "topic": "user_feedback"}, {"content": "Who?"}
    )
    section, remove_section = resource(
        "/sections", {"name": "Interview", "topic": "user_feedback"},
        {"content": "Existing notes"},
    )
    applied = call("POST", idea + "/sections/{id}/apply-template", 200, {
        "templateId": template["id"], "templateRevision": 2,
    }, ids={"ideaId": first, "id": section["id"]}, revision=2)
    assert applied["content"] == "Existing notes\n\nWho?"
    remove_template(409)
    finding, remove_finding = resource(
        "/findings", {"content": "A repeatable signal", "sectionId": section["id"],
                      "topic": "User feedback",
                      "metrics": [{"label": "Responses", "value": 8, "unit": "people"}],
                      "assessment": "supports", "sources": [{"quote": "yes"}]},
        {"pinned": True},
    )
    assert finding["topic"] == "User feedback"
    assert finding["metrics"] == [{"label": "Responses", "value": 8, "unit": "people"}]
    remove_section(409, 3)
    attachment, remove_link = resource(
        "/attachments", {"url": "https://example.test/receipt", "findingId": finding["id"]},
        {"caption": "Evidence"}, create_path=idea + "/attachments/links",
    )
    remove_finding(409)
    remove_link()
    remove_finding()
    remove_section(revision=3)
    remove_template()

    alt, remove_alt = resource("/alternatives", {"name": "Binder"}, {"pricing": "Free"})
    _, unlink = resource("/competition", {"alternativeId": alt["id"]}, {"notes": "Local"})
    _, unlink_second = resource("/competition", {"alternativeId": alt["id"]},
                                {"notes": "Other"}, parent=second)
    remove_alt(409)
    call("PATCH", "/alternatives/{id}", 200, {"pricing": "Annual"},
         ids={"id": alt["id"]}, revision=2)
    for parent, notes in ((first, "Local"), (second, "Other")):
        entry = call("GET", idea, 200, ids={"ideaId": parent})["competition"][0]
        assert entry["notes"] == notes and entry["alternative"]["pricing"] == "Annual"
    assert call("GET", "/ideas", 200, query={"q": "annual", "hasCompetition": True})["total"] == 2
    unlink()
    unlink_second()
    remove_alt(revision=3)

    pair = {"keyword": "notebook", "geography": "IN"}
    _, remove_old = resource("/demand", dict(pair, observedOn="2025-01-01", monthlySearches=50),
                             {"monthlySearches": 100})
    _, remove_new = resource("/demand", dict(pair, observedOn="2025-02-01", monthlySearches=20),
                             {"monthlySearches": 0})
    ids = {"ideaId": first}
    revision = call("GET", idea, 200, ids=ids)["revision"]
    edited = call("PATCH", idea, 200, {"primaryDemand": pair}, ids=ids, revision=revision)
    assert edited["monthlySearches"] == 0
    assert call("GET", "/ideas", 200, query={"monthlySearchesMax": 0})["total"] == 1
    remove_new()
    assert call("GET", idea, 200, ids=ids)["monthlySearches"] == 100
    remove_old()
    assert "monthlySearches" not in call("GET", idea, 200, ids=ids)
    data = b"File stored locally"
    upload = call("POST", idea + "/attachments", 201, ids=ids, files={"file": ("sample.txt", data)})
    key = dict(ids, id=upload["id"])
    content = idea + "/attachments/{id}/content"
    assert call("GET", content, 200, ids=key) == data
    call("GET", content, 404, ids=dict(key, ideaId=second))
    call("DELETE", idea + "/attachments/{id}", 204, ids=key,
         revision=1, query={"confirm": "permanent"})
    call("GET", content, 404, ids=key)
