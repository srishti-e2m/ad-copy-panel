import asyncio
import csv
import io
import os
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import HttpUrl

from . import db, panel
from .models import Brief, Check, Star, check_copy
from .seeds import SEEDS


@asynccontextmanager
async def lifespan(app):
    await db.initialize()
    yield


app = FastAPI(title="Ad Copy Panel", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", "").split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type"],
)
slots = asyncio.Semaphore(2)


@app.get("/api/health")
async def health():
    async with await db.connect() as conn:
        await conn.execute("SELECT 1")
    return {"status": "ok", "mode": panel.mode()}


@app.get("/api/examples")
async def examples():
    async with await db.connect() as conn:
        records = await (await conn.execute(
            "SELECT id,seed_key,product,audience,rules FROM briefs WHERE seed_key IS NOT NULL"
        )).fetchall()
    by_key = {row["seed_key"]: row for row in records}
    return [{"name": seed[1], **by_key[seed[0]]} for seed in SEEDS]


@app.post("/api/check")
async def validate_headline(body: Check):
    return check_copy(body.text)


@app.post("/api/briefs", status_code=201)
async def create_brief(brief: Brief):
    seed = next((seed for seed in SEEDS if tuple(brief.model_dump().values()) == seed[2:5]), None)
    if slots.locked():
        raise HTTPException(429, "The panel is busy. Try again shortly.")
    try:
        async with slots:
            async with asyncio.timeout(115):
                board = await panel.run(brief, seed)
    except TimeoutError as exc:
        raise HTTPException(504, "The panel timed out. Try again.") from exc
    except panel.PanelError as exc:
        raise HTTPException(502, str(exc)) from exc
    async with await db.connect() as conn:
        identifier = await db.save(conn, brief, board, panel.mode())
        return await db.load(conn, identifier)


@app.get("/api/briefs/{identifier}")
async def get_brief(identifier: UUID):
    async with await db.connect() as conn:
        board = await db.load(conn, identifier)
    if board is None:
        raise HTTPException(404, "Board not found.")
    return board


@app.patch("/api/briefs/{identifier}/headlines/{headline_id}/star")
async def star(identifier: UUID, headline_id: int, body: Star):
    async with await db.connect() as conn:
        result = await (await conn.execute(
            "UPDATE headlines SET starred=%s WHERE brief_id=%s AND id=%s AND id BETWEEN 1 AND 15 RETURNING starred",
            (body.starred, identifier, headline_id),
        )).fetchone()
    if result is None:
        raise HTTPException(404, "Headline not found.")
    return result


def csv_cell(value):
    if value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


@app.get("/api/briefs/{identifier}/export.csv")
async def export(
    identifier: UUID,
    campaign: Annotated[str, Query(min_length=1, max_length=200)],
    ad_group: Annotated[str, Query(min_length=1, max_length=200)],
    final_url: HttpUrl,
):
    if not campaign.strip() or not ad_group.strip():
        raise HTTPException(422, "Enter a campaign and an ad group.")
    board = await get_brief(identifier)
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
                    headers={"Content-Disposition": 'attachment; filename="ad-copy-shortlist.csv"'})

