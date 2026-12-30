import os
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .schemas import DESCRIPTION_LIMIT, check_copy
from ..services.ranking import overall_score


async def connect():
    dsn = os.environ["DATABASE_URL"].replace("postgres://", "postgresql://", 1)
    return await psycopg.AsyncConnection.connect(dsn, row_factory=dict_row, connect_timeout=5)


async def save(conn, brief, board, mode, seed_key=None, owner_id=None, client_id=None):
    identifier = uuid4()
    rows, picks, descriptions, rejected = board
    await conn.execute(
        """INSERT INTO briefs (id, seed_key, product, audience, rules, mode, descriptions, rejected, owner_id, client_id, ranking_method)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'overall_v1')""",
        (identifier, seed_key, brief.product, brief.audience, brief.rules, mode,
         Jsonb(descriptions), Jsonb(rejected), owner_id, client_id),
    )
    async with conn.cursor() as cursor:
        await cursor.executemany(
            "INSERT INTO headlines (brief_id,id,text,count,description) VALUES (%s,%s,%s,%s,%s)",
            [(identifier, row["id"], row["text"], row["count"], row["description"]) for row in rows],
        )
    await save_reviews(conn, identifier, rows, picks)
    return identifier


async def save_reviews(conn, identifier, rows, picks):
    async with conn.cursor() as cursor:
        await cursor.executemany(
            """INSERT INTO scores (brief_id,headline_id,agent,score,reason,compliant)
               VALUES (%s,%s,%s,%s,%s,%s)""",
            [(identifier, row["id"], agent, row[agent]["score"], row[agent]["reason"],
              row[agent].get("compliant")) for row in rows for agent in ("customer", "brand")],
        )
        await cursor.executemany(
            "INSERT INTO shortlists (brief_id,headline_id,rank,reason) VALUES (%s,%s,%s,%s)",
            [(identifier, item["id"], rank, item["reason"]) for rank, item in enumerate(picks, 1)],
        )


async def load(conn, identifier, owner_id=None, client_id=None, include_feedback=True):
    record = await (await conn.execute(
        """SELECT * FROM briefs WHERE id=%s AND (owner_id IS NULL OR owner_id=%s)
           AND (%s::uuid IS NULL OR client_id=%s)""",
        (identifier, owner_id, client_id, client_id),
    )).fetchone()
    if record is None:
        return None
    rows = await (await conn.execute(
        """SELECT h.id,h.text,h.count,h.starred,h.description,
                  jsonb_build_object('score', c.score, 'reason', c.reason) AS customer,
                  jsonb_build_object('score', b.score, 'reason', b.reason,
                                     'compliant', b.compliant) AS brand
           FROM headlines h
           JOIN scores c ON (c.brief_id,c.headline_id)=(h.brief_id,h.id) AND c.agent='customer'
           JOIN scores b ON (b.brief_id,b.headline_id)=(h.brief_id,h.id) AND b.agent='brand'
           WHERE h.brief_id=%s ORDER BY h.id""",
        (identifier,),
    )).fetchall()
    for row in rows:
        row["overall_score"] = overall_score(row)
        if row["description"]:
            row["description_count"] = check_copy(row["description"], DESCRIPTION_LIMIT)["count"]
    picks = await (await conn.execute(
        "SELECT headline_id AS id,rank,reason FROM shortlists WHERE brief_id=%s ORDER BY rank",
        (identifier,),
    )).fetchall()
    if include_feedback and record["client_id"] is not None:
        feedback = await (await conn.execute(
            "SELECT headline_id,verdict,note FROM headline_feedback WHERE brief_id=%s", (identifier,),
        )).fetchall()
        by_headline = {item["headline_id"]: {"verdict": item["verdict"], "note": item["note"]} for item in feedback}
        for row in rows:
            row["feedback"] = by_headline.get(row["id"])
    elif not include_feedback:
        record.pop("client_id")
    record.pop("owner_id")
    return {**record, "headlines": rows, "shortlist": picks}
