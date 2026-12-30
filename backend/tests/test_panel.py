import json
import unittest
from unittest.mock import patch

import httpx

from backend.app.services import panel
from backend.app.prompts import v4 as prompts
from backend.app.models.schemas import Brief, Review, check_copy
from seed.briefs import SEEDS


class ValidationTests(unittest.TestCase):
    def test_character_boundaries(self):
        self.assertTrue(check_copy("x" * 30)["accepted"])
        self.assertFalse(check_copy("x" * 31)["accepted"])
        self.assertEqual(check_copy("漢" * 15)["count"], 30)
        self.assertFalse(check_copy("漢" * 16)["accepted"])
        self.assertFalse(check_copy("one\ntwo")["accepted"])
        self.assertFalse(check_copy("   ")["accepted"])
        self.assertEqual(check_copy(" e\u0301 ")["count"], 1)

    def test_demo_boards(self):
        for seed in [*SEEDS, None]:
            with self.subTest(seed=seed):
                product, audience, rules = seed[2:5] if seed else ("A long custom product name for testing", "Busy buyers", "No discounts")
                brief = Brief(product=product, audience=audience, rules=rules)
                rows, picks, descriptions, rejected = panel.run_demo(brief, seed)
                self.assertEqual(len(rows), 15)
                self.assertEqual(len({item["text"].casefold() for item in rows}), 15)
                self.assertTrue(all(item["count"] <= 30 for item in rows))
                self.assertTrue(all(item["customer"]["reason"] and item["brand"]["reason"] for item in rows))
                self.assertEqual(len({pick["id"] for pick in picks}), 5)
                scores = {row["id"]: panel.overall_score(row) for row in rows}
                self.assertEqual([scores[p["id"]] for p in picks], sorted(scores.values(), reverse=True)[:5])
                if seed:
                    self.assertGreater(len(set(scores.values())), 3)
                self.assertEqual(len({row["description"] for row in rows}), 15)
                self.assertTrue(all(check_copy(row["description"], 90)["accepted"] for row in rows))
                self.assertEqual([d["text"] for d in descriptions],
                                 [rows[pick["id"] - 1]["description"] for pick in picks[:4]])
                self.assertTrue(all(item["count"] <= 90 for item in descriptions))
                self.assertGreater(rejected[0]["count"], 30)

    def test_brand_gate_and_fifth_place_tie(self):
        rows = [
            {"id": i, "customer": {"score": c}, "brand": {"score": b, "compliant": i != 1}}
            for i, (c, b) in enumerate([(10, 10), (9, 10), (9, 9), (9, 8), (8, 8),
                                        (8, 7), (7, 8), (6, 6)], 1)
        ]
        eligible, required = panel.moderator_pool(rows)
        self.assertEqual(required, [2, 3, 4, 5])
        self.assertEqual([item["id"] for item in eligible], [2, 3, 4, 5, 6, 7])
        self.assertEqual([item["overall_score"] for item in eligible], [9.5, 9, 8.5, 8, 7.5, 7.5])
        self.assertEqual(panel.moderator_pool(rows[:5]), ([], []))

    def test_pair_integrity(self):
        rows, rejected = [], []
        panel.collect_pairs({"ads": [
            {"headline": "Bad description", "description": "漢" * 46},
            {"headline": "First", "description": "A" * 90},
            {"headline": "Duplicate", "description": "a" * 90},
            {"headline": "Second", "description": "New detail"},
        ]}, rows, rejected, set(), 15)
        self.assertEqual(rejected[0]["kind"], "Description")
        self.assertEqual([(row["text"], row["description"]) for row in rows],
                         [("First", "A" * 90), ("Second", "New detail")])

    def test_review_ids_must_match(self):
        with self.assertRaises(panel.PanelError):
            panel.index_reviews({"reviews": [{"id": 2, "score": 8, "reason": "Useful"}]}, Review, {1})


class AgentFlowTests(unittest.IsolatedAsyncioTestCase):
    async def test_retries_writer_filters_drafts_and_passes_only_eligible_options(self):
        calls = []
        selected = [7, 4, 3, 2, 5]
        feedback = [{"text": "Skip this", "verdict": "avoid", "note": ""}] * 9
        brief = Brief(product="Clinic Calendar", audience="Dentist in Pune", rules="No discounts")

        async def mock_agent(client, prompt, data, temperature):
            calls.append((prompt, temperature))
            if prompt == prompts.WRITER:
                self.assertEqual(data["client_feedback"], feedback[:8])
                if data["accepted_headlines"]:
                    return {"ads": [{"headline": f"Clinic draft {i}", "description": f"Description {i}"}
                                    for i in range(1, 16)]}
                return {"ads": [{"headline": line, "description": f"Description {i}"}
                                for i, line in enumerate(["SKIP THIS", "Clinic draft 1", "clinic draft 1", "X" * 31])]}
            self.assertNotIn("client_feedback", data)
            if prompt == prompts.CUSTOMER:
                return {"reviews": [{"id": row["id"], "score": 9 if row["id"] <= 5 else 7,
                                     "reason": "It fits my routine."}
                                    for row in data["headlines"]]}
            if prompt == prompts.BRAND:
                return {"reviews": [{"id": row["id"], "score": 8, "reason": "Brand review.",
                                     "compliant": row["id"] != 1} for row in data["headlines"]]}
            self.assertNotIn(1, {row["id"] for row in data["eligible"]})
            self.assertEqual(data["required_ids"], [2, 3, 4, 5])
            return {"picks": [{"id": i, "reason": "Clear search intent and brand fit."} for i in selected]}

        with patch.dict("os.environ", GEMINI_API_KEY="test"), patch.object(panel, "ask", mock_agent):
            rows, picks, descriptions, rejected = await panel.run_ai(brief, feedback)
        self.assertNotIn("SKIP THIS", [item["text"] for item in rows])
        self.assertEqual([item["id"] for item in picks], [4, 3, 2, 5, 7])
        self.assertEqual(len(rows), 15)
        self.assertEqual(len(descriptions), 4)
        self.assertEqual(rejected[0]["count"], 31)
        self.assertEqual(sum(prompt == prompts.WRITER for prompt, _ in calls), 2)
        self.assertGreater(dict(calls)[prompts.WRITER], dict(calls)[prompts.CUSTOMER])

        # The moderator may choose among ties but cannot discard a higher score.
        selected = [7, 4, 3, 6, 5]
        with patch.dict("os.environ", GEMINI_API_KEY="test"), patch.object(panel, "ask", mock_agent):
            with self.assertRaisesRegex(panel.PanelError, "invalid picks"):
                await panel.run_ai(brief, feedback)

    async def test_truncated_response_is_never_parsed_as_a_board(self):
        def respond(request):
            config = json.loads(request.content)["generationConfig"]
            self.assertEqual(config["maxOutputTokens"], 4096)
            return httpx.Response(200, json={"candidates": [{"finishReason": "MAX_TOKENS"}]})

        async with httpx.AsyncClient(base_url="https://example.com", transport=httpx.MockTransport(respond)) as client:
            with self.assertRaisesRegex(panel.PanelError, "copywriter reached its output token limit"):
                await panel.ask(client, prompts.WRITER, {}, 0.85)

    async def test_explicit_demo_skips_gemini(self):
        brief = Brief(product="Lamp", audience="Students", rules="No sales")
        with patch.dict("os.environ", GEMINI_API_KEY="test"), patch.object(panel, "run_ai") as ai:
            result = await panel.run(brief, run_mode="demo")
            self.assertEqual(len(result[0]), 15)
            ai.assert_not_called()
