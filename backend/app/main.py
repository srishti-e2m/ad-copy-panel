from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from seed.loader import load_examples
from .api.routes import router
from .api.auth import router as auth_router
from .api.clients import router as client_router
from .models.repository import connect

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


@asynccontextmanager
async def lifespan(app):
    async with await connect() as conn:
        await conn.execute("SELECT pg_advisory_xact_lock(371109)")
        await conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)")
        applied = await (await conn.execute("SELECT name FROM schema_migrations")).fetchall()
        applied_names = {row["name"] for row in applied}
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            if migration.name not in applied_names:
                await conn.execute(migration.read_text(encoding="utf-8"))
                await conn.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (migration.name,))
        await load_examples(conn)
    yield


app = FastAPI(title="Ad Copy Panel", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", "").split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PATCH", "PUT"],
    allow_headers=["Content-Type", "Authorization"],
)
app.include_router(router)
app.include_router(auth_router)
app.include_router(client_router)
