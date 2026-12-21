"""Exercise M3 with the owner and Ideas created by check_live."""


def evaluation(call, first, second):
    idea = "/ideas/{ideaId}"
    ids = {"ideaId": first}
    rev = call("GET", idea, 200, ids=ids)["revision"]
    call("PATCH", idea, 422, {"scores": {"interest": 6}}, ids=ids, revision=rev)
    scores = {"interest": 5, "severity": 1, "effort": 3, "impact": 4,
              "confidence": 2, "feasibility": 5}
    updated = call("PATCH", idea, 200, {"scores": scores}, ids=ids, revision=rev)
    assert updated["scores"] == scores
    for field, score in scores.items():
        page = call("GET", "/ideas", 200, query={field+"Min": score, field+"Max": score})
        assert [x["id"] for x in page["items"]] == [first]
        for order in ["asc", "desc"]:
            page = call("GET", "/ideas", 200, query={"sort": field, "order": order})
            assert page["items"][0]["id"] == first
    call("GET", "/ideas", 422, query={"impactMin": 0})
    call("GET", "/ideas", 422, query={"interestMin": 4, "interestMax": 3})
    filters = {"effortMax": 3, "sort": "interest", "order": "desc"}
    view = call("POST", "/views", 201, {"name": "Small bets", "filters": filters,
                                        "display": {"compact": True}})
    assert view in call("GET", "/views", 200)["items"]
    vid = {"id": view["id"]}
    route = "/views/{id}"
    assert call("GET", route, 200, ids=vid) == view
    changed = call("PATCH", route, 200, {"name": "Weekend"}, ids=vid, revision=1)
    assert changed["filters"] == filters and changed["display"] == view["display"]
    call("PATCH", route, 412, {"name": "Stale"}, ids=vid, revision=1)
    updated = call("PATCH", idea, 200, {"scores": {"effort": None}}, ids=ids,
                   revision=updated["revision"])
    assert updated["scores"]["interest"] == 5 and not updated["scores"].get("effort")
    assert call("GET", "/ideas", 200, query=filters)["total"] == 0
    confirm = {"confirm": "permanent"}
    call("DELETE", route, 204, ids=vid, revision=2, query=confirm)
    assert call("GET", "/ideas/random", 200)["id"] in [first, second]
    call("GET", "/ideas/compare", 422, query={"ids": [first, first]})
    call("GET", "/ideas/compare", 422, query={"ids": [first]})
    pair = call("GET", "/ideas/compare", 200, query={"ids": [second, first]})
    assert [i["id"] for i in pair] == [second, first]
    links = idea + "/relationships"
    other = {"ideaId": second}
    body = {"kind": "related_to", "targetId": second}
    call("POST", links, 422, body, ids=other)
    edge = call("POST", links, 201, body, ids=ids)
    call("POST", links, 409, {**body, "targetId": first}, ids=other)
    assert call("GET", links, 200, ids=other)["items"] == [edge]
    ref = {**other, "id": edge["id"]}
    assert call("GET", links+"/{id}", 200, ids=ref) == edge
    call("DELETE", links+"/{id}", 412, ids=ref, revision=2, query=confirm)
    call("DELETE", links+"/{id}", 204, ids=ref, revision=1, query=confirm)
    assert not call("GET", idea, 200, ids=ids)["relationships"]
