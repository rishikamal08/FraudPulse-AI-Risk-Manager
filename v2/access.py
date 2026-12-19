"""Single-worker demo sessions. Restarting revokes all analyst sessions."""

import os, time, secrets, hashlib, hmac
from collections import defaultdict, deque
from urllib.parse import urlsplit
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

if __package__:
    from . import customers
else:
    import customers

secret = os.getenv("FRAUDPULSE_ANALYST_PASSWORD", "")
sessions = {}
limits = defaultdict(deque)


def local(origin, host):
    return not origin or urlsplit(origin).netloc == host


def active(conn):
    return sessions.get(conn.cookies.get("fp_auth"), 0) > time.time()


def analyst(request: Request):
    if not active(request):
        raise HTTPException(401, "Sign in to the analyst console")


def owner(request: Request):
    token = request.cookies.get("fp_shop")
    if token and token.startswith("member."):
        user = customers.current(request)
        if not user:
            raise HTTPException(401, "Sign in again")
        return user[0]
    if not token:
        raise HTTPException(401, "Refresh the shop to start a session")
    return hashlib.sha256(token.encode()).hexdigest()


def cookie(response, request, name, value):
    response.set_cookie(
        name,
        value,
        max_age=28800,
        httponly=True,
        samesite="strict",
        secure=bool(os.getenv("RENDER")) or request.url.scheme == "https",
    )


class Login(BaseModel):
    password: str = Field(max_length=256)


def register(app):
    @app.middleware("http")
    async def protect(request: Request, call_next):
        if request.method == "POST":
            if (
                not local(request.headers.get("origin"), request.headers.get("host"))
                or request.headers.get("sec-fetch-site") == "cross-site"
            ):
                return JSONResponse({"detail": "Origin rejected"}, 403)
            addr = request.client.host if request.client else "unknown"
            login = request.url.path.rstrip("/") in {
                "/login",
                "/customer/login",
                "/customer/register",
            }
            now = time.monotonic()
            if len(limits) > 4096:
                for k in list(limits):
                    if not limits[k] or limits[k][-1] < now - 60:
                        limits.pop(k)
            bucket = limits[addr, login]
            while bucket and bucket[0] < now - 60:
                bucket.popleft()
            if len(bucket) >= (8 if login else 90):
                return JSONResponse(
                    {"detail": "Too many requests. Wait a minute."}, 429
                )
            bucket.append(now)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.get("/session")
    async def session(request: Request):
        user = customers.current(request)
        response = JSONResponse(
            {"analyst": active(request), "username": user[1] if user else None}
        )
        if not request.cookies.get("fp_shop") or (
            not user and request.cookies.get("fp_shop", "").startswith("member.")
        ):
            cookie(response, request, "fp_shop", secrets.token_urlsafe(32))
        return response

    @app.post("/login")
    async def login(request: Request, body: Login):
        if len(secret) < 16 or not hmac.compare_digest(
            body.password.encode(), secret.encode()
        ):
            raise HTTPException(401, "Invalid analyst password")
        now = time.time()
        for k in list(sessions):
            if sessions[k] <= now:
                sessions.pop(k)
        sessions.pop(request.cookies.get("fp_auth"), None)
        token = secrets.token_urlsafe(32)
        sessions[token] = now + 28800
        response = JSONResponse({"ok": True})
        cookie(response, request, "fp_auth", token)
        return response

    @app.post("/logout")
    async def logout(request: Request):
        sessions.pop(request.cookies.get("fp_auth"), None)
        response = JSONResponse({"ok": True})
        response.delete_cookie("fp_auth")
        return response
