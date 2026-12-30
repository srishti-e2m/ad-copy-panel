"""Exercise the application through the same origin the frontend uses."""
import csv
import io
import json
import sys
from uuid import uuid4
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"


def call(path, method="GET", body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = Request(BASE + path, data=data, method=method, headers=headers)
    with urlopen(req, timeout=20) as response:
        if response.status == 204:
            return None
        if response.headers.get_content_type() == "application/json":
            return json.load(response)
        return response.read().decode("utf-8")


def assert_http(expected, path, method="GET", body=None, token=None):
    try:
        call(path, method, body, token)
    except HTTPError as error:
        assert error.code == expected, error.code
    else:
        raise AssertionError(f"Expected {expected} for {path}")


def assert_ranking(board):
    assert board["ranking_method"] == "overall_v1"
    scores = {}
    for row in board["headlines"]:
        score = (row["customer"]["score"] + row["brand"]["score"]) / 2
        assert score == row["overall_score"]
        assert row["description"] and 1 <= row["description_count"] <= 90
        if row["brand"]["compliant"] is not False:
            scores[row["id"]] = score
    assert [scores[pick["id"]] for pick in board["shortlist"]] == sorted(scores.values(), reverse=True)[:5]


for path in ("/", "/workspace", "/how-it-works", "/sign-in", "/account", "/clients", "/client-review"):
    assert "Ad Copy Panel" in call(path)
assert call("/api/health")["status"] == "ok"
examples = call("/api/examples")
assert len(examples) == 5
for example in examples:
    saved = call("/api/briefs/" + example["id"])
    assert len(saved["headlines"]) == 15
    assert len(saved["shortlist"]) == 5
    assert_ranking(saved)

demo = call("/api/check", "POST", {"text": "x" * 31})
assert demo["accepted"] is False and demo["count"] == 31
brief = {"product": "Copper Desk Lamp", "audience": "A student in Pune studying after dinner",
         "rules": "Avoid discounts and superlatives."}
board = call("/api/briefs", "POST", brief)
url = "/api/briefs/" + board["id"]
assert_ranking(board)
assert len(board["headlines"]) == 15
assert len(board["shortlist"]) == 5
for headline in board["headlines"]:
    assert 1 <= headline["count"] <= 30
    assert all(headline[role]["reason"] for role in ("customer", "brand"))
assert all(pick["reason"] for pick in board["shortlist"])
star = url + "/headlines/1/star"
assert call(star, "PATCH", {"starred": True})["starred"]
assert call(url)["headlines"][0]["starred"]
assert not call(star, "PATCH", {"starred": False})["starred"]
params = urlencode({"campaign": "Desk Lighting", "ad_group": "Copper Lamps", "final_url": "https://example.com/copper"})
export = list(csv.DictReader(io.StringIO(call(url + "/export.csv?" + params))))
assert len(export) == 1 and export[0]["Headline 5"] and export[0]["Description 2"]
for pick in board["shortlist"]:
    assert export[0][f"Headline {pick['rank']}"] == board["headlines"][pick["id"] - 1]["text"]
assert "Description 5" not in export[0]
for pick in board["shortlist"][:4]:
    assert export[0][f"Description {pick['rank']}"] == board["headlines"][pick["id"] - 1]["description"]
credentials = {"email": f"smoke-{uuid4()}@example.com", "password": "example smoke passphrase 123"}
session = call("/api/auth/register", "POST", credentials)
token = session["token"]
assert call("/api/auth/me", token=token)["email"] == credentials["email"]
private = call("/api/briefs", "POST", brief, token)
private_url = "/api/briefs/" + private["id"]
assert [entry["id"] for entry in call("/api/auth/boards", token=token)] == [private["id"]]
assert call(private_url, token=token)["id"] == private["id"]
assert_http(404, private_url)
assert_http(404, private_url + "/headlines/1/star", "PATCH", {"starred": True})
assert_http(404, private_url + "/export.csv?" + params)
client = call("/api/clients", "POST", {"name": "Copper"}, token)
client_url = "/api/clients/" + client["id"]
run_url = "/api/briefs?run_mode=demo&client_id=" + client["id"]
assert_http(401, run_url, "POST", brief)
result = call(run_url, "POST", brief, token)
assert result["mode"] == "demo" and result["client_id"] == client["id"]
board_url = "/api/briefs/" + result["id"]
feedback_url = board_url + "/headlines/1/feedback"
note = {"verdict": "revise", "note": "Private reviewer comment"}
assert_http(401, feedback_url, "PUT", note)
assert call(feedback_url, "PUT", note, token) == note
assert call(board_url, token=token)["headlines"][0]["feedback"] == note
key = call(client_url + "/share", "PATCH", {"enabled": True}, token)["share_key"]
shared = "/api/shared-client"
view = call(shared, "POST", {"key": key, "board_id": result["id"]})
assert_ranking(view["board"])
assert "feedback" not in view["board"]["headlines"][0] and "client_id" not in view["board"]
assert_http(404, shared, "POST", {"key": key, "board_id": private["id"]})
assert_http(404, board_url + "/headlines/1/star", "PATCH", {"starred": True})
call(client_url + "/boards/" + private["id"], "PUT", token=token)
assert len(call(shared, "POST", {"key": key})["boards"]) == 2
call(client_url + "/share", "PATCH", {"enabled": False}, token)
assert_http(404, shared, "POST", {"key": key})
call("/api/auth/logout", "POST", token=token)
assert_http(401, "/api/auth/me", token=token)
new_session = call("/api/auth/login", "POST", credentials)
assert call(private_url, token=new_session["token"])["id"] == private["id"]
print("Compose smoke passed: panel flow, routes, sign-in, sign-out and private board access.")
