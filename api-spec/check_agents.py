"""Token boundaries, named attribution and snapshot-based catch-up."""


def agents(call, first, second):
    def issue(name, **options):
        return call("POST", "/tokens", 201, {"name": name, **options})

    reader = issue("Reader")
    assert reader["token"]["permissions"] == ["read"]
    call("GET", "/ideas", 200, token=reader["secret"])
    call("POST", "/tokens", 409, {"name": "reader"})
    call("POST", "/tokens", 422, {"name": "Past", "expiresAt": "2000-01-01T00:00:00Z"})
    listed = call("GET", "/tokens", 200)
    assert listed["items"][0]["lastUsedAt"] and reader["secret"] not in str(listed)
    for endpoint in ["/tokens", "/updates", "/session"]:
        call("GET", endpoint, 403, token=reader["secret"])
    writer = issue("Analyst", permissions=["write"])["secret"]
    append = issue("Interviews", permissions=["append"])["secret"]
    idea = "/ideas/{ideaId}"
    findings = idea + "/findings"
    a, b = {"ideaId": first}, {"ideaId": second}
    call("GET", idea, 403, ids=a, token=writer)
    call("GET", idea, 403, ids=a, token=append)
    call("POST", findings, 403, {"content": "Blocked"}, ids=a, token=reader["secret"])
    call("POST", "/ideas", 403, {"title": "Blocked"}, token=append)
    call("POST", "/tokens", 403, {"name": "Blocked"}, token=writer)
    assert call("GET", "/updates", 200)["total"] == 0
    before = call("GET", idea, 200, ids=a)
    call("PATCH", idea, 200, {"favorite": True}, ids=a, token=writer, revision=before["revision"])
    assert call("GET", "/updates", 200)["total"] == 0
    entry = call("POST", findings, 201, {"content": "Original"}, ids=a, token=append)
    assert entry["actor"] == {"kind": "agent", "name": "Interviews"}
    ref = dict(a, id=entry["id"])
    call("PATCH", findings+"/{id}", 403, {"content": "Blocked"}, ids=ref, token=append, revision=1)
    call("PATCH", findings+"/{id}", 200, {"content": "Revised"}, ids=ref, token=writer, revision=1)
    call("PATCH", findings+"/{id}", 412, {"content": "Stale"}, ids=ref, token=writer, revision=1)
    call("DELETE", findings+"/{id}", 403, ids=ref, token=writer, revision=2, query={"confirm": "permanent"})
    call("POST", findings, 201, {"content": "Other Idea"}, ids=b, token=append)
    groups = call("GET", "/updates", 200, query={"size": 1})
    assert groups["total"] == 2 and groups["totalEdits"] == 3
    assert groups["items"][0]["ideaId"] == second
    assert call("GET", "/ideas", 200, query={"unseen": True})["total"] == 2
    snapshot = call("GET", idea, 200, ids=a, token=reader["secret"])
    through = {"through": snapshot["latestActivityId"]}
    seen = idea + "/seen"
    call("POST", seen, 403, through, ids=a, token=writer)
    call("POST", seen, 409, through, ids=b)
    recent = call("PATCH", idea, 200, {"scores": {"impact": 5}}, ids=a, token=writer,
                  revision=snapshot["revision"])
    for _ in range(2):
        call("POST", seen, 204, through, ids=a)
    groups = call("GET", "/updates", 200)
    assert groups["totalEdits"] == 2 and groups["total"] == 2
    newest = groups["items"][0]
    assert newest["through"] == recent["latestActivityId"]
    assert newest["activities"][0]["changedFields"] == ["scores"]
    call("POST", seen, 204, {"through": newest["through"]}, ids=a)
    opened = call("GET", idea, 200, ids=a)
    assert not opened["unseen"] and opened["revision"] == recent["revision"]
    assert call("GET", "/updates", 200)["total"] == 1
    log = call("GET", "/activity", 200, ids=None, query=a, token=reader["secret"])
    event = log["items"][1]
    assert event["actor"]["name"] == "Analyst" and event["resourceId"] == entry["id"]
    assert event["changedFields"] == ["content"]
    for days in [7, 14]:
        chart = call("GET", "/activity/summary", 200, query={"timeZone": "Asia/Kolkata", "days": days})
        assert len(chart["days"]) == days and sum(d["created"] for d in chart["days"]) == 2
        assert sum(d["count"] for d in chart["byStatus"]) == 2
    call("GET", "/activity/summary", 422, query={"days": 30})
    rid = {"id": reader["token"]["id"]}
    call("DELETE", "/tokens/{id}", 412, ids=rid, revision=2)
    call("DELETE", "/tokens/{id}", 204, ids=rid, revision=1)
    call("GET", "/ideas", 401, token=reader["secret"])
