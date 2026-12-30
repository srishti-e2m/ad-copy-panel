import asyncio
import csv
import io
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from .auth import optional_account
from pydantic import HttpUrl

from seed.briefs import SEEDS
from ..models import repository as db
from ..models import clients
from ..models.schemas import Brief, Check, Star, check_copy
from ..services import panel

router = APIRouter(prefix="/api")
slots = asyncio.Semaphore(2)
Account = Annotated[dict | None, Depends(optional_account)]


@router.get("/health")
async def health():
    async with await db.connect() as conn:
        await conn.execute("SELECT 1")
    return {"status": "ok", "mode": panel.mode()}


@router.get("/examples")
async def examples():
    async with await db.connect() as conn:
        records = await (await conn.execute(
            "SELECT id,seed_key,product,audience,rules FROM briefs WHERE seed_key IS NOT NULL"
        )).fetchall()
    by_key = {row["seed_key"]: row for row in records}
    return [{"name": seed[1], **by_key[seed[0]]} for seed in SEEDS]


@router.post("/check")
async def validate_headline(body: Check):
    return check_copy(body.text)


@router.post("/briefs", status_code=201)
async def create_brief(
    brief: Brief, account: Account, response: Response,
    client_id: UUID | None = None, run_mode: Literal["auto", "demo"] = "auto",
):
    owner_id = account["id"] if account else None
    feedback = []
    effective_mode = "demo" if run_mode == "demo" else panel.mode()
    if client_id is not None:
        if owner_id is None:
            raise HTTPException(401, "Sign in to run a client board.")
        async with await db.connect() as conn:
            if await clients.owned(conn, client_id, owner_id) is None:
                raise HTTPException(404, "Client not found.")
            if effective_mode == "ai":
                feedback = await clients.feedback_context(conn, client_id)
    seed = next((seed for seed in SEEDS if tuple(brief.model_dump().values()) == seed[2:5]), None)
    if slots.locked():
        raise HTTPException(429, "The panel is busy. Try again shortly.")
    try:
        async with slots:
            async with asyncio.timeout(115):
                board = await panel.run(brief, seed, feedback=feedback, run_mode=effective_mode)
    except TimeoutError as exc:
        raise HTTPException(504, "The panel timed out. Try again.") from exc
    except panel.PanelError as exc:
        raise HTTPException(502, str(exc)) from exc
    async with await db.connect() as conn:
        identifier = await db.save(conn, brief, board, effective_mode, owner_id=owner_id, client_id=client_id)
        response.headers["Cache-Control"] = "no-store"
        return await db.load(conn, identifier, owner_id)


@router.get("/briefs/{identifier}")
async def get_brief(identifier: UUID, account: Account, response: Response):
    async with await db.connect() as conn:
        board = await db.load(conn, identifier, account["id"] if account else None)
    if board is None:
        raise HTTPException(404, "Board not found.")
    response.headers["Cache-Control"] = "no-store"
    return board


@router.patch("/briefs/{identifier}/headlines/{headline_id}/star")
async def star(identifier: UUID, headline_id: int, body: Star, account: Account):
    async with await db.connect() as conn:
        result = await (await conn.execute(
            """UPDATE headlines SET starred=%s WHERE brief_id=%s AND id=%s AND id BETWEEN 1 AND 15
               AND EXISTS (SELECT 1 FROM briefs WHERE briefs.id=headlines.brief_id
                           AND (owner_id IS NULL OR owner_id=%s)) RETURNING starred""",
            (body.starred, identifier, headline_id, account["id"] if account else None),
        )).fetchone()
    if result is None:
        raise HTTPException(404, "Headline not found.")
    return result


def csv_cell(value):
    if value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


@router.get("/briefs/{identifier}/export.csv")
async def export(
    identifier: UUID,
    campaign: Annotated[str, Query(min_length=1, max_length=200)],
    ad_group: Annotated[str, Query(min_length=1, max_length=200)],
    final_url: HttpUrl,
    account: Account,
):
    if not campaign.strip() or not ad_group.strip():
        raise HTTPException(422, "Enter a campaign and an ad group.")
    board = await get_brief(identifier, account, Response())
    by_id = {item["id"]: item["text"] for item in board["headlines"]}
    headlines = [by_id[item["id"]] for item in board["shortlist"]]
    descriptions = [item["text"] for item in board["descriptions"]]
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["Campaign", "Ad group", "Ad type", "Final URL",
                     *[f"Headline {i}" for i in range(1, len(headlines) + 1)],
                     *[f"Description {i}" for i in range(1, len(descriptions) + 1)]])
    writer.writerow(map(csv_cell, [campaign.strip(), ad_group.strip(), "Responsive search ad",
                                  str(final_url), *headlines, *descriptions]))
    return Response(output.getvalue(), media_type="text/csv",
                    headers={"Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="ad-copy-shortlist.csv"'})
