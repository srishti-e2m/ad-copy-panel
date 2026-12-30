from backend.app.models.repository import save
from backend.app.models.schemas import Brief
from backend.app.services.panel import run_demo
from .briefs import SEEDS


async def load_examples(conn):
    for seed in SEEDS:
        key, _, product, audience, rules, _ = seed
        exists = await (await conn.execute("SELECT id FROM briefs WHERE seed_key=%s", (key,))).fetchone()
        if not exists:
            brief = Brief(product=product, audience=audience, rules=rules)
            await save(conn, brief, run_demo(brief, seed), "demo", key)
