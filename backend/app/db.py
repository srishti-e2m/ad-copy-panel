import os
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .models import Brief
from .panel import run_demo
from .seeds import SEEDS


async def connect():
    dsn = os.environ["DATABASE_URL"].replace("postgres://", "postgresql://", 1)
    return await psycopg.AsyncConnection.connect(dsn, row_factory=dict_row, connect_timeout=5)


async def save(conn, brief, board, mode, seed_key=None):
    identifier = uuid4()
    rows, picks, descriptions, rejected = board
    await conn.execute(
        """INSERT INTO briefs (id, seed_key, product, audience, rules, mode, descriptions, rejected)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
        (identifier, seed_key, brief.product, brief.audience, brief.rules, mode,
         Jsonb(descriptions), Jsonb(rejected)),
    )
    async with conn.cursor() as cursor:
        await cursor.executemany(
            "INSERT INTO headlines (brief_id,id,text,count) VALUES (%s,%s,%s,%s)",
            [(identifier, row["id"], row["text"], row["count"]) for row in rows],
        )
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
    return identifier


async def load(conn, identifier):
    record = await (await conn.execute("SELECT * FROM briefs WHERE id=%s", (identifier,))).fetchone()
    if record is None:
        return None
    rows = await (await conn.execute(
        """SELECT h.id,h.text,h.count,h.starred,
                  jsonb_build_object('score', c.score, 'reason', c.reason) AS customer,
                  jsonb_build_object('score', b.score, 'reason', b.reason,
                                     'compliant', b.compliant) AS brand
           FROM headlines h
           JOIN scores c ON (c.brief_id,c.headline_id)=(h.brief_id,h.id) AND c.agent='customer'
           JOIN scores b ON (b.brief_id,b.headline_id)=(h.brief_id,h.id) AND b.agent='brand'
           WHERE h.brief_id=%s ORDER BY h.id""",
        (identifier,),
    )).fetchall()
    picks = await (await conn.execute(
        "SELECT headline_id AS id,rank,reason FROM shortlists WHERE brief_id=%s ORDER BY rank",
        (identifier,),
    )).fetchall()
    return {**record, "headlines": rows, "shortlist": picks}


async def initialize():
    async with await connect() as conn:
        # Serialize schema installation and seed inserts across replica startups.
        await conn.execute("SELECT pg_advisory_xact_lock(371109)")
        await conn.execute(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))
        for seed in SEEDS:
            key, _, product, audience, rules, _ = seed
            exists = await (await conn.execute("SELECT id FROM briefs WHERE seed_key=%s", (key,))).fetchone()
            if not exists:
                brief = Brief(product=product, audience=audience, rules=rules)
                await save(conn, brief, run_demo(brief, seed), "demo", key)

