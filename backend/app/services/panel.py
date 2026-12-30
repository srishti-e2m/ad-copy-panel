import asyncio
import json
import logging
import os
import re

import httpx
from pydantic import ValidationError

from seed.reasons import REASONS
from .ranking import SHORTLIST_SIZE, moderator_pool, overall_score
from .copy_pairs import collect_pairs, export_descriptions
from ..prompts import v4 as prompts
from ..models.schemas import BrandReview, Brief, Pick, Review, check_copy

logger = logging.getLogger("uvicorn.error")

TARGET = 15
OUTPUT_LIMITS = {
    prompts.WRITER: ("copywriter", 4096),
    prompts.CUSTOMER: ("customer", 6144),
    prompts.BRAND: ("brand manager", 6144),
    prompts.MODERATOR: ("moderator", 4096),
}
DEMO_OVER_LIMIT = "Plan Better Campaigns With Our Headline Writing Panel"


class PanelError(Exception):
    pass


def mode() -> str:
    return "ai" if os.getenv("GEMINI_API_KEY") else "demo"


def index_reviews(payload, schema, expected):
    reviews = [schema.model_validate(item) for item in payload["reviews"]]
    if len(reviews) != len(expected) or {review.id for review in reviews} != expected:
        raise PanelError("A critic did not score every headline exactly once.")
    return {review.id: review.model_dump(exclude={"id"}) for review in reviews}


async def ask(client, prompt, data, temperature):
    model = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
    if not re.fullmatch(r"[A-Za-z0-9._-]+", model):
        raise PanelError("Set GEMINI_MODEL to a Gemini model ID.")
    role, budget = OUTPUT_LIMITS[prompt]
    response = await client.post(
        f"/v1beta/models/{model}:generateContent",
        json={
            "systemInstruction": {"parts": [{"text": prompt}]},
            "contents": [{"role": "user", "parts": [{"text": json.dumps(data, ensure_ascii=False)}]}],
            "generationConfig": {
                "temperature": temperature, "responseMimeType": "application/json", "maxOutputTokens": budget,
            },
        },
    )
    response.raise_for_status()
    candidate = response.json()["candidates"][0]
    if not isinstance(candidate, dict):
        raise PanelError("The panel received an incomplete response. Please try again.")
    if candidate.get("finishReason") == "MAX_TOKENS":
        logger.warning("Gemini %s hit its %s output token limit", role, budget)
        raise PanelError(f"The {role} reached its output token limit. Try again or use the template fallback.")
    if candidate.get("finishReason") not in ("STOP", None):
        raise PanelError(f"The {role} could not finish this request. Try revising the brief.")
    parts = candidate["content"]["parts"]
    return json.loads("".join(part.get("text", "") for part in parts if not part.get("thought")))


async def run_ai(brief, feedback=()):
    data = brief.model_dump()
    rows, rejected = [], []
    recent_feedback = list(feedback[:8])
    avoid = {item["text"].casefold() for item in recent_feedback if item["verdict"] == "avoid"}
    async with httpx.AsyncClient(
        base_url="https://generativelanguage.googleapis.com",
        headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
        timeout=35,
    ) as client:
        for _ in range(3):
            draft = await ask(client, prompts.WRITER, {
                **data, "count": TARGET - len(rows) + 4,
                "client_feedback": recent_feedback,
                "accepted_headlines": [row["text"] for row in rows],
                "accepted_descriptions": [row["description"] for row in rows],
            }, 0.85)
            collect_pairs(draft, rows, rejected, avoid, TARGET)
            if len(rows) == TARGET:
                break
        if len(rows) < TARGET:
            raise PanelError("The writer could not produce 15 distinct ads within the limits. Try again.")

        critic_data = {**data, "headlines": rows}
        customer, brand = await asyncio.gather(
            ask(client, prompts.CUSTOMER, critic_data, 0.2),
            ask(client, prompts.BRAND, critic_data, 0.1),
        )
        expected = {row["id"] for row in rows}
        customers = index_reviews(customer, Review, expected)
        brands = index_reviews(brand, BrandReview, expected)
        for row in rows:
            row.update(customer=customers[row["id"]], brand=brands[row["id"]])

        eligible, required = moderator_pool(rows)
        if len(eligible) < SHORTLIST_SIZE:
            raise PanelError("Fewer than five headlines passed brand review. Revise the brief or try again.")
        shortlist = await ask(client, prompts.MODERATOR, {
            **data, "eligible": eligible, "required_ids": required,
        }, 0.2)
        picks = [Pick.model_validate(item).model_dump() for item in shortlist["picks"]]
        chosen = {pick["id"] for pick in picks}
        scores = {row["id"]: row["overall_score"] for row in eligible}
        if (len(picks) != SHORTLIST_SIZE or len(chosen) != SHORTLIST_SIZE or
                not set(required) <= chosen <= scores.keys()):
            raise PanelError("The moderator returned invalid picks. Try again.")
        # Python's stable sort retains the moderator's order within a score tie.
        picks.sort(key=lambda pick: -scores[pick["id"]])
    return rows, picks, export_descriptions(rows, picks), rejected


def run_demo(brief, seed=None):
    product = re.split(r"[,.;\n]", brief.product)[0].strip()
    short = product if check_copy(product, 16)["accepted"] else "This Option"
    options = [
        (short, "Names the product directly.", "plain"),
        (f"Explore {short}", "Invites a closer look at the named product.", "explore"),
        (f"Discover {short}", "Introduces the product with a broad invitation.", "explore"),
        (f"Meet {short}", "Provides a short introduction to the product.", "plain"),
        (f"See {short} Details", "Signals that details are available after the click.", "details"),
        (f"Learn About {short}", "Sets a clear research intent.", "details"),
        (f"Look Into {short}", "Suggests an exploratory next step.", "explore"),
        (f"Consider {short}", "Speaks to buyers comparing their options.", "compare"),
        (f"A Look at {short}", "Offers an overview of the named product.", "details"),
        (f"Get to Know {short}", "Invites buyers to get familiar with the product.", "plain"),
        (f"{short} Information", "Sets expectations for a factual overview.", "details"),
        (f"{short} Overview", "Offers a broad product summary.", "details"),
        (f"Take a Look at {short}", "Offers a simple next step.", "explore"),
        (f"Is {short} a Fit?", "Acknowledges the buyer's need to assess fit.", "compare"),
        (f"{short} at a Glance", "Appeals to shoppers looking for a quick summary.", "details"),
        ("Get the Product Details", "Signals a details page.", "details"),
        ("Explore the Details", "Suggests reading through the product details.", "explore"),
    ]
    if seed:
        reviews = seed[5]
    else:
        scores = {"details": 7, "compare": 8, "plain": 6, "explore": 6}
        reviews = [(line, angle, scores[angle], 6, reason, "Review your custom rules manually.",
                    demo_description(product, index)) for index, (line, reason, angle) in enumerate(options, 1)]
    payload = {"ads": [{"headline": DEMO_OVER_LIMIT, "description": "Sample for the length check."}] +
                      [{"headline": entry[0], "description": entry[6]} for entry in reviews]}
    rows, rejected, angles = [], [], {}
    collect_pairs(payload, rows, rejected, set(), TARGET)
    if len(rows) != TARGET:
        raise PanelError("Demo templates could not fill the board.")
    metadata = {entry[0]: entry for entry in reviews}
    for row in rows:
        _, angle, customer, brand, reason, brand_reason, _ = metadata[row["text"]]
        angles[row["id"]] = angle
        row["customer"] = {"score": customer, "reason": reason}
        row["brand"] = {"score": brand, "compliant": True if seed else None, "reason": brand_reason}
    selected, covered = [], set()
    for _ in range(SHORTLIST_SIZE):
        pick = max((row for row in rows if row["id"] not in selected),
                   key=lambda row: (overall_score(row), angles[row["id"]] not in covered, -row["id"]))
        selected.append(pick["id"])
        covered.add(angles[pick["id"]])
    by_id = {row["id"]: row for row in rows}
    picks = [{"id": i, "reason": REASONS[by_id[i]["text"]] if seed else by_id[i]["customer"]["reason"]}
             for i in selected]
    return rows, picks, export_descriptions(rows, picks), rejected


def demo_description(product, identifier):
    name = product if check_copy(product, 28)["accepted"] else "this option"
    variants = [
        "See what {} offers and decide whether it fits your needs.",
        "Explore {} and review the details before you decide.",
        "Discover the details of {} and compare your options.",
        "Get to know {} and see what to consider next.",
        "Review the key details of {} in one place.",
        "Learn more about {} before making your choice.",
        "Take a closer look at {} and the options available.",
        "Consider how {} could fit your everyday plans.",
        "Read about {} and see if it suits your priorities.",
        "Find out more about {} and how to get started.",
        "Review information about {} at your own pace.",
        "Get an overview of {} and explore the next steps.",
        "Look into {} and check the details that matter to you.",
        "Compare {} with your needs before deciding.",
        "Explore a brief introduction to {} and see what's next.",
        "Check the details of {} before getting started.",
        "Decide whether {} is a good fit for your plans.",
    ]
    return variants[identifier - 1].format(name)


async def run(brief: Brief, seed=None, *, feedback=(), run_mode=None):
    if (run_mode or mode()) == "demo":
        return run_demo(brief, seed)
    try:
        return await run_ai(brief, feedback)
    except httpx.HTTPStatusError as error:
        status = error.response.status_code
        logger.warning("Gemini generation failed with HTTP %s", status)
        messages = {
            400: "Gemini rejected the request. Check the configured model and API key in Railway.",
            401: "Gemini rejected the API key. Check the backend's Gemini credentials.",
            403: "This Gemini project cannot access the configured model. Check its API key and model access.",
            404: "Gemini could not find the configured model. Check GEMINI_MODEL in Railway.",
            429: "Gemini is rate limited or out of quota. Check this project's limits in Google AI Studio.",
        }
        raise PanelError(messages.get(status, "Gemini is temporarily unavailable. Try again shortly.")) from error
    except httpx.RequestError as error:
        logger.warning("Gemini generation request failed: %s", type(error).__name__)
        raise PanelError("The backend could not reach Gemini. Try again shortly.") from error
    except (KeyError, TypeError, IndexError, ValueError, AttributeError, ValidationError) as error:
        raise PanelError("An agent returned an unexpected response. Try running the panel again.") from error
