"""Validate both assets before a draft can be sent to the critics."""
from pydantic import BaseModel, ConfigDict, Field

from ..models.schemas import DESCRIPTION_LIMIT, check_copy


class AdDraft(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    headline: str
    description: str


class DraftBatch(BaseModel):
    ads: list[AdDraft] = Field(max_length=40)


def collect_pairs(payload, rows, rejected, excluded, target):
    batch = DraftBatch.model_validate(payload)
    seen = {row["text"].casefold() for row in rows}
    descriptions = {row["description"].casefold() for row in rows}
    for draft in batch.ads:
        line = check_copy(draft.headline)
        detail = check_copy(draft.description, DESCRIPTION_LIMIT)
        for kind, item in (("Headline", line), ("Description", detail)):
            if not item["accepted"] and len(rejected) < 40:
                rejected.append({**item, "text": item["text"][:250], "kind": kind})
        if not line["accepted"] or not detail["accepted"] or len(rows) >= target:
            continue
        key, body = line["text"].casefold(), detail["text"].casefold()
        if key in seen or key in excluded or body in descriptions or key == body:
            continue
        seen.add(key)
        descriptions.add(body)
        rows.append({"id": len(rows) + 1, "text": line["text"], "count": line["count"],
                     "description": detail["text"]})


def export_descriptions(rows, picks):
    """One responsive search ad accepts at most four distinct descriptions."""
    by_id = {row["id"]: row["description"] for row in rows}
    return [check_copy(by_id[pick["id"]], DESCRIPTION_LIMIT) for pick in picks[:4]]
