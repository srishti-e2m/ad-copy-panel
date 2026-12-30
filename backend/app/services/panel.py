import asyncio
import json
import logging
import os
import re

import httpx
from pydantic import ValidationError

from .ranking import SHORTLIST_SIZE, moderator_pool, overall_score
from ..prompts import v3 as prompts
from ..models.schemas import DESCRIPTION_LIMIT, HEADLINE_LIMIT, BrandReview, Brief, Pick, Review, check_copy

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


def collect(drafts, accepted, rejected, limit, target, excluded=()):
    if not isinstance(drafts, list) or any(not isinstance(item, str) for item in drafts):
        raise PanelError("The writer returned an invalid draft list.")
    for draft in drafts:
        result = check_copy(draft, limit)
        key = result["text"].casefold()
        if not result["accepted"]:
            if result not in rejected:
                rejected.append(result)
            continue
        if key not in excluded and len(accepted) < target:
            accepted.setdefault(key, result)


def index_reviews(payload, schema, expected):
    reviews = [schema.model_validate(item) for item in payload["reviews"]]
    if len(reviews) != len(expected) or {review.id for review in reviews} != expected:
        raise PanelError("A critic did not score every headline exactly once.")
    return {review.id: review.model_dump(exclude={"id"}) for review in reviews}


async def ask(client, prompt, data, temperature):
    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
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
    if candidate.get("finishReason") == "MAX_TOKENS":
        logger.warning("Gemini %s hit its %s output token limit", role, budget)
        raise PanelError(f"The {role} reached its output token limit. Try again or use the template fallback.")
    parts = candidate["content"]["parts"]
    return json.loads("".join(part.get("text", "") for part in parts if not part.get("thought")))


async def run_ai(brief, feedback=()):
    data = brief.model_dump()
    headlines, descriptions, rejected = {}, {}, []
    recent_feedback = list(feedback[:8])
    avoid = {item["text"].casefold() for item in recent_feedback if item["verdict"] == "avoid"}
    async with httpx.AsyncClient(
        base_url="https://generativelanguage.googleapis.com",
        headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
        timeout=35,
    ) as client:
        for _ in range(3):
            draft = await ask(client, prompts.WRITER, {
                **data, "accepted_headlines": list(headlines),
                "client_feedback": recent_feedback,
                "accepted_descriptions": list(descriptions),
            }, 0.85)
            collect(draft["headlines"], headlines, rejected, HEADLINE_LIMIT, TARGET, avoid)
            collect(draft["descriptions"], descriptions, rejected, DESCRIPTION_LIMIT, 3)
            if len(headlines) == TARGET and len(descriptions) >= 2:
                break
        if len(headlines) < TARGET or len(descriptions) < 2:
            raise PanelError("The writer could not fill the board within the character limits. Try again.")

        rows = [{"id": i, "text": item["text"], "count": item["count"]}
                for i, item in enumerate(headlines.values(), 1)]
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
    return rows, picks, list(descriptions.values()), rejected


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
        options = [(line, customer_reason, angle) for line, angle, _, _, customer_reason, _ in seed[5]]
    seed_reviews = {line.casefold(): (customer, brand, brand_reason)
                    for line, _, customer, brand, _, brand_reason in seed[5]} if seed else {}
    accepted, rejected = {}, []
    collect([DEMO_OVER_LIMIT, *(line for line, _, _ in options)], accepted, rejected, HEADLINE_LIMIT, TARGET)
    if len(accepted) != TARGET:
        raise PanelError("Demo templates could not fill the board.")
    metadata = {line.casefold(): (reason, angle) for line, reason, angle in options}
    rows, angles = [], {}
    for identifier, (key, item) in enumerate(accepted.items(), 1):
        reason, angle = metadata[key]
        angles[identifier] = angle
        if seed:
            score, brand_score, brand_reason = seed_reviews[key]
        else:
            score = {"details": 7, "compare": 8, "plain": 6, "explore": 6}[angle]
            brand_score = 6
            brand_reason = "Neutral template with no performance claim. Review custom rules manually."
        rows.append({"id": identifier, "text": item["text"], "count": item["count"],
                     "customer": {"score": score, "reason": reason},
                     "brand": {"score": brand_score, "compliant": True if seed else None,
                               "reason": brand_reason}})
    selected, covered = [], set()
    for _ in range(SHORTLIST_SIZE):
        pick = max((row for row in rows if row["id"] not in selected),
                   key=lambda row: (overall_score(row), angles[row["id"]] not in covered, -row["id"]))
        selected.append(pick["id"])
        covered.add(angles[pick["id"]])
    by_id = {row["id"]: row for row in rows}
    picks = [{"id": i, "reason": by_id[i]["customer"]["reason"] +
              (" " + by_id[i]["brand"]["reason"] if seed else
               " Its neutral wording keeps the product the focus.")} for i in selected]
    descriptions, ignored = {}, []
    collect([f"Explore {product} and see if it fits what you are looking for.",
             f"Get to know {product} and review the details.",
             "Review the product details and see how the offer fits your needs.",
             "Explore the offer and decide whether it fits your routine."],
            descriptions, ignored, DESCRIPTION_LIMIT, 3)
    return rows, picks, list(descriptions.values()), rejected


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
    except (KeyError, TypeError, IndexError, ValueError, ValidationError) as error:
        raise PanelError("An agent returned an unexpected response. Try running the panel again.") from error
