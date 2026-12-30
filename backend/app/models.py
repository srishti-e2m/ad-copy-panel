from typing import Annotated
from unicodedata import east_asian_width, normalize

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

HEADLINE_LIMIT = 30
DESCRIPTION_LIMIT = 90
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
Detail = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]


class Brief(BaseModel):
    product: ShortText
    audience: Detail
    rules: Detail


class Check(BaseModel):
    text: Annotated[str, StringConstraints(max_length=500)]


class Star(BaseModel):
    starred: bool


class Review(BaseModel):
    model_config = ConfigDict(strict=True)
    id: int
    score: int = Field(ge=1, le=10)
    reason: ShortText


class BrandReview(Review):
    compliant: bool


class Pick(BaseModel):
    model_config = ConfigDict(strict=True)
    id: int
    reason: ShortText


def check_copy(text: str, limit: int = HEADLINE_LIMIT) -> dict:
    text = normalize("NFC", text.strip())
    count = sum(2 if east_asian_width(char) in {"W", "F"} else 1 for char in text)
    reason = None
    if not text:
        reason = "Enter some copy."
    elif any(not char.isprintable() for char in text):
        reason = "Use a single line of printable text."
    elif count > limit:
        reason = f"Exceeds the {limit}-character limit."
    return {"text": text, "count": count, "limit": limit, "accepted": reason is None, "reason": reason}

