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


for path in ("/", "/workspace", "/how-it-works", "/sign-in", "/account"):
    assert "Ad Copy Panel" in call(path)
assert call("/api/health")["status"] == "ok"
examples = call("/api/examples")
assert len(examples) == 5
for example in examples:
    saved = call("/api/briefs/" + example["id"])
    assert len(saved["headlines"]) == 15
    assert len(saved["shortlist"]) == 5

demo = call("/api/check", "POST", {"text": "x" * 31})
assert demo["accepted"] is False and demo["count"] == 31
brief = {"product": "Copper Desk Lamp", "audience": "A student in Pune studying after dinner",
         "rules": "Avoid discounts and superlatives."}
board = call("/api/briefs", "POST", brief)
url = "/api/briefs/" + board["id"]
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
call("/api/auth/logout", "POST", token=token)
assert_http(401, "/api/auth/me", token=token)
new_session = call("/api/auth/login", "POST", credentials)
assert call(private_url, token=new_session["token"])["id"] == private["id"]
print("Compose smoke passed: panel flow, routes, sign-in, sign-out and private board access.")
