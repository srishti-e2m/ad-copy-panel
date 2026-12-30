from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, StringConstraints

from ..services import accounts
from ..models.repository import connect

router = APIRouter(prefix="/api/auth")
bearer = HTTPBearer(auto_error=False)
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


class Login(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254,
                                            pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    password: str = Field(min_length=15, max_length=128)


async def optional_account(credentials: Credentials, request: Request):
    if not credentials:
        if request.headers.get("Authorization"):
            raise HTTPException(401, "Sign in again to continue.")
        return None
    token = credentials.credentials
    account = await accounts.resolve(token) if len(token) == 43 else None
    if account is None:
        raise HTTPException(401, "Your session expired. Sign in again.")
    return account


async def required_account(account: Annotated[dict | None, Depends(optional_account)]):
    if account is None:
        raise HTTPException(401, "Sign in to continue.")
    return account


async def throttle(request: Request, email: str):
    address = request.client.host if request.client else "unknown"
    if not await accounts.record_attempt("ip:" + address, 30) or not await accounts.record_attempt("email:" + email, 8):
        raise HTTPException(429, "Too many attempts. Wait a minute and try again.")


@router.post("/register", status_code=201)
async def sign_up(body: Login, request: Request, response: Response):
    await throttle(request, body.email)
    result = await accounts.register(body.email, body.password)
    if result is None:
        raise HTTPException(409, "Could not create an account with this email. Try signing in.")
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("/login")
async def sign_in(body: Login, request: Request, response: Response):
    await throttle(request, body.email)
    result = await accounts.login(body.email, body.password)
    if result is None:
        raise HTTPException(401, "Email or password is incorrect.")
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("/logout", status_code=204)
async def sign_out(credentials: Credentials):
    if credentials and len(credentials.credentials) == 43:
        await accounts.revoke(credentials.credentials)


@router.get("/me")
async def profile(account: Annotated[dict, Depends(required_account)], response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"email": account["email"]}


@router.get("/boards")
async def boards(account: Annotated[dict, Depends(required_account)], response: Response):
    response.headers["Cache-Control"] = "no-store"
    async with await connect() as conn:
        return await (await conn.execute(
            """SELECT b.id,b.product,b.mode,b.created_at,b.client_id,c.name AS client_name,
                      (SELECT count(*) FROM headlines h WHERE h.brief_id=b.id AND h.starred) AS saved_count
               FROM briefs b LEFT JOIN clients c ON c.id=b.client_id
               WHERE b.owner_id=%s ORDER BY b.created_at DESC LIMIT 100""",
            (account["id"],),
        )).fetchall()
