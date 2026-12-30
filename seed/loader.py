from backend.app.models.repository import save, save_reviews
from backend.app.models.schemas import Brief
from backend.app.services.panel import run_demo
from .briefs import SEEDS


async def load_examples(conn):
    for seed in SEEDS:
        key, _, product, audience, rules, _ = seed
        existing = await (await conn.execute(
            "SELECT id,ranking_method FROM briefs WHERE seed_key=%s AND owner_id IS NULL", (key,),
        )).fetchone()
        if existing and existing["ranking_method"] == "overall_v1":
            continue
        brief = Brief(product=product, audience=audience, rules=rules)
        board = run_demo(brief, seed)
        if not existing:
            await save(conn, brief, board, "demo", key)
            continue
        # Refresh only public examples. Keep their URLs, headline IDs and stars.
        identifier = existing["id"]
        rows, picks, _, _ = board
        await conn.execute("DELETE FROM shortlists WHERE brief_id=%s", (identifier,))
        await conn.execute("DELETE FROM scores WHERE brief_id=%s", (identifier,))
        await save_reviews(conn, identifier, rows, picks)
        await conn.execute("UPDATE briefs SET ranking_method='overall_v1' WHERE id=%s", (identifier,))
