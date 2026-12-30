import asyncio
import hashlib
import secrets
from uuid import uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from ..models.repository import connect

hasher = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1)
password_slots = asyncio.Semaphore(4)
dummy_hash = hasher.hash(secrets.token_urlsafe(32))


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


async def record_attempt(bucket, limit):
    async with await connect() as conn:
        await conn.execute("DELETE FROM auth_attempts WHERE window_start < now() - interval '1 hour'")
        row = await (await conn.execute(
            """INSERT INTO auth_attempts (bucket,window_start,attempts)
               VALUES (%s,date_trunc('minute', now()),1)
               ON CONFLICT (bucket,window_start)
               DO UPDATE SET attempts=auth_attempts.attempts+1
               RETURNING attempts""",
            (bucket,),
        )).fetchone()
    return row["attempts"] <= limit


async def register(email, password):
    async with password_slots:
        password_hash = await asyncio.to_thread(hasher.hash, password)
    async with await connect() as conn:
        account = await (await conn.execute(
            """INSERT INTO accounts (id,email,password_hash) VALUES (%s,%s,%s)
               ON CONFLICT (email) DO NOTHING RETURNING id,email""",
            (uuid4(), email, password_hash),
        )).fetchone()
        return await start_session(conn, account) if account else None


async def login(email, password):
    async with await connect() as conn:
        account = await (await conn.execute(
            "SELECT id,email,password_hash FROM accounts WHERE email=%s", (email,),
        )).fetchone()
    password_hash = account["password_hash"] if account else dummy_hash
    async with password_slots:
        try:
            await asyncio.to_thread(hasher.verify, password_hash, password)
        except VerifyMismatchError:
            return None
    if account is None:
        return None
    async with await connect() as conn:
        return await start_session(conn, account)


async def start_session(conn, account):
    token = secrets.token_urlsafe(32)
    await conn.execute("DELETE FROM account_sessions WHERE expires_at <= now()")
    await conn.execute(
        """INSERT INTO account_sessions (token_digest,account_id,expires_at)
           VALUES (%s,%s,now() + interval '12 hours')""",
        (token_digest(token), account["id"]),
    )
    return {"token": token, "email": account["email"]}


async def resolve(token):
    async with await connect() as conn:
        return await (await conn.execute(
            """SELECT a.id,a.email FROM account_sessions s JOIN accounts a ON a.id=s.account_id
               WHERE s.token_digest=%s AND s.expires_at > now()""",
            (token_digest(token),),
        )).fetchone()


async def revoke(token):
    async with await connect() as conn:
        await conn.execute("DELETE FROM account_sessions WHERE token_digest=%s", (token_digest(token),))
