"""Temporary sandbox accounts, independent of the analyst role."""

import secrets
import time
from threading import BoundedSemaphore, Lock

import sqlalchemy as sql
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Request, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

hasher = PasswordHasher(memory_cost=32768, parallelism=1, time_cost=3)
slots = BoundedSemaphore(2)
sessions = {}
lock = Lock()


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z][a-zA-Z0-9_]{2,23}$")
    password: str = Field(min_length=12, max_length=128)


def current(request):
    token = request.cookies.get("fp_shop")
    with lock:
        entry = sessions.get(token)
        if entry and entry[0] > time.time():
            return entry[1:]


def register(app, db, cookie):
    schema = sql.MetaData()
    users = sql.Table(
        "customers",
        schema,
        sql.Column("id", sql.String, primary_key=True),
        sql.Column("username", sql.String, unique=True, nullable=False),
        sql.Column("digest", sql.String, nullable=False),
    )
    schema.create_all(db)

    def start(request, user_id, name):
        now = time.time()
        token = "member." + secrets.token_urlsafe(32)
        with lock:
            for k in list(sessions):
                if sessions[k][0] <= now:
                    sessions.pop(k)
            sessions.pop(request.cookies.get("fp_shop"), None)
            sessions[token] = (now + 28800, user_id, name)
        response = JSONResponse({"username": name})
        cookie(response, request, "fp_shop", token)
        return response

    @app.post("/customer/register")
    def signup(request: Request, body: Credentials):
        name = body.username.lower()
        user_id = "customer." + secrets.token_hex(16)
        with slots:
            digest = hasher.hash(body.password)
        try:
            with db.begin() as c:
                c.execute(
                    users.insert().values(id=user_id, username=name, digest=digest)
                )
        except sql.exc.IntegrityError:
            raise HTTPException(409, "Choose another username.")
        return start(request, user_id, name)

    @app.post("/customer/login")
    def login(request: Request, body: Credentials):
        with db.connect() as c:
            user = c.execute(
                sql.select(users).where(users.c.username == body.username.lower())
            ).first()
        with slots:
            if not user:
                hasher.hash(body.password)
                raise HTTPException(401, "Incorrect username or password.")
            try:
                hasher.verify(user.digest, body.password)
            except VerifyMismatchError:
                raise HTTPException(401, "Incorrect username or password.")
        return start(request, user.id, user.username)

    @app.post("/customer/logout")
    def logout(request: Request):
        with lock:
            sessions.pop(request.cookies.get("fp_shop"), None)
        response = JSONResponse({"ok": True})
        response.delete_cookie("fp_shop")
        return response
