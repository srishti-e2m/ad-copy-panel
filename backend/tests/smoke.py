"""Exercise the application through the same origin the frontend uses."""
import csv
import io
import json
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"


def call(path, method="GET", body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=20) as response:
        if response.headers.get_content_type() == "application/json":
            return json.load(response)
        return response.read().decode("utf-8")


assert "Ad Copy Panel" in call("/")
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
print("Compose smoke passed: examples, validation, generation, scoring, shortlist, favourites and CSV.")

