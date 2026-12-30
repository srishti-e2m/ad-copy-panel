import unittest
from unittest.mock import patch

from backend.app.services import panel
from backend.app.prompts import v1 as prompts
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
                self.assertTrue(2 <= len(descriptions) <= 4)
                self.assertTrue(all(item["count"] <= 90 for item in descriptions))
                self.assertGreater(rejected[0]["count"], 30)

    def test_review_ids_must_match(self):
        with self.assertRaises(panel.PanelError):
            panel.index_reviews({"reviews": [{"id": 2, "score": 8, "reason": "Useful"}]}, Review, {1})


class AgentFlowTests(unittest.IsolatedAsyncioTestCase):
    async def test_retries_writer_filters_drafts_and_passes_only_eligible_options(self):
        calls = []
        brief = Brief(product="Clinic Calendar", audience="Dentist in Pune", rules="No discounts")

        async def mock_agent(client, prompt, data, temperature):
            calls.append((prompt, temperature))
            if prompt == prompts.WRITER:
                if data["accepted_headlines"]:
                    return {"headlines": [f"Clinic draft {i}" for i in range(1, 16)], "descriptions": []}
                return {"headlines": ["Clinic draft 1", "clinic draft 1", "X" * 31],
                        "descriptions": ["Review your appointments.", "Plan the week."]}
            if prompt == prompts.CUSTOMER:
                return {"reviews": [{"id": row["id"], "score": 7, "reason": "It fits my routine."}
                                    for row in data["headlines"]]}
            if prompt == prompts.BRAND:
                return {"reviews": [{"id": row["id"], "score": 8, "reason": "Brand review.",
                                     "compliant": row["id"] != 1} for row in data["headlines"]]}
            self.assertNotIn(1, {row["id"] for row in data["eligible"]})
            return {"picks": [{"id": i, "reason": "Clear search intent and brand fit."} for i in range(2, 7)]}

        with patch.dict("os.environ", GEMINI_API_KEY="test"), patch.object(panel, "ask", mock_agent):
            rows, picks, descriptions, rejected = await panel.run_ai(brief)
        self.assertEqual([item["id"] for item in picks], [2, 3, 4, 5, 6])
        self.assertEqual(len(rows), 15)
        self.assertEqual(len(descriptions), 2)
        self.assertEqual(rejected[0]["count"], 31)
        self.assertEqual(sum(prompt == prompts.WRITER for prompt, _ in calls), 2)
        self.assertGreater(dict(calls)[prompts.WRITER], dict(calls)[prompts.CUSTOMER])
