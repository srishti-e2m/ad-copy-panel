from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, StringConstraints

from .auth import required_account
from ..models import clients, repository as db

router = APIRouter(prefix="/api")
Owner = Annotated[dict, Depends(required_account)]


class ClientName(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class ShareSetting(BaseModel):
    enabled: bool


class ShareAccess(BaseModel):
    key: UUID
    board_id: UUID | None = None


class Feedback(BaseModel):
    verdict: Literal["keep", "revise", "avoid"]
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=240)] = ""


@router.get("/clients")
async def list_clients(owner: Owner, response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with await db.connect() as conn:
        return await clients.list_owned(conn, owner["id"])


@router.post("/clients", status_code=201)
async def create_client(body: ClientName, owner: Owner, response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with await db.connect() as conn:
        result = await clients.create(conn, owner["id"], body.name)
    if result is None:
        raise HTTPException(409, "You already have a client with that name.")
    return result


@router.get("/clients/{client_id}")
async def client_detail(client_id: UUID, owner: Owner, response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with await db.connect() as conn:
        client = await clients.owned(conn, client_id, owner["id"])
        if client is None:
            raise HTTPException(404, "Client not found.")
        return {**client, "boards": await clients.history(conn, client_id)}


@router.patch("/clients/{client_id}/share")
async def share_client(client_id: UUID, body: ShareSetting, owner: Owner, response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with await db.connect() as conn:
        client = await clients.update_share(conn, client_id, owner["id"], body.enabled)
    if client is None:
        raise HTTPException(404, "Client not found.")
    return client


@router.post("/shared-client")
async def shared_client(body: ShareAccess, response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with await db.connect() as conn:
        result = await clients.shared(conn, body.key, body.board_id)
    if result is None:
        raise HTTPException(404, "This client link or board is no longer available.")
    return result


@router.put("/briefs/{board_id}/headlines/{headline_id}/feedback")
async def save_feedback(board_id: UUID, headline_id: int, body: Feedback, owner: Owner, response: Response):
    if not 1 <= headline_id <= 15:
        raise HTTPException(404, "Client headline not found.")
    response.headers["Cache-Control"] = "no-store"
    async with await db.connect() as conn:
        result = await clients.save_feedback(conn, owner["id"], board_id, headline_id, body.verdict, body.note)
    if result is None:
        raise HTTPException(404, "Client headline not found.")
    return result


@router.put("/clients/{client_id}/boards/{board_id}")
async def attach_board(client_id: UUID, board_id: UUID, owner: Owner):
    async with await db.connect() as conn:
        row = await (await conn.execute(
            """UPDATE briefs SET client_id=%s WHERE id=%s AND owner_id=%s AND client_id IS NULL
               AND EXISTS (SELECT 1 FROM clients WHERE id=%s AND owner_id=%s)
               RETURNING id""",
            (client_id, board_id, owner["id"], client_id, owner["id"]),
        )).fetchone()
    if row is None:
        raise HTTPException(404, "Unassigned board or client not found.")
    return row
