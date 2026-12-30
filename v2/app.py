import os, time, secrets, hmac, asyncio, random
from typing import Literal
from pathlib import Path
import httpx
import sqlalchemy as s
from fastapi import (
    Depends,
    Request,
    FastAPI,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

if __package__:
    from . import access
    from .engine import assess, merchants, metrics
else:
    import access
    from engine import assess, merchants, metrics

app = FastAPI()
access.register(app)
db = s.create_engine(os.getenv("DATABASE_URL", "sqlite:///pulse.db"))
meta = s.MetaData()
orders = s.Table(
    "orders",
    meta,
    s.Column("id", s.String, primary_key=True),
    s.Column("created", s.Float(53)),
    s.Column("account", s.String),
    s.Column("data", s.JSON),
    s.Column("status", s.String),
    s.Column("gateway", s.String),
    s.Column("payment", s.String),
)
meta.create_all(db)
access.customers.register(app, db, access.cookie)
key = os.getenv("RAZORPAY_KEY_ID", "")
secret = os.getenv("RAZORPAY_KEY_SECRET", "")
if (key or secret) and not (key.startswith("rzp_test_") and secret):
    raise RuntimeError("Provide both Razorpay test credentials only")
prices = {"Studio buds": 1299, "Wave headphones": 6499, "Pro laptop": 84999}


class Cart(BaseModel):
    method: Literal["Standard", "UPI"] = "Standard"
    merchant: Literal["Pulse Supply", "Demo Bazaar", "Demo Outlet"] = "Pulse Supply"
    first_payee: bool = False
    collect: bool = False
    mismatch: bool = False
    product: Literal["Studio buds", "Wave headphones", "Pro laptop"]
    device: bool = False
    location: bool = False
    account: Literal["Asha", "Dev", "Nina"] = "Asha"


def present(row):
    return dict(
        **{k: v for k, v in row.data.items() if k != "owner"},
        id=row.id,
        created=row.created,
        account=row.account,
        status=row.status,
        gateway=row.gateway,
        paid=bool(row.payment),
    )


def read(c, id, request=None):
    row = c.execute(s.select(orders).where(orders.c.id == id)).first()
    if not row or (
        request is not None and row.data.get("owner") != access.owner(request)
    ):
        raise HTTPException(404, "Order missing")
    return row


def create(cart, sim=False, owner=None, username=None):
    now = time.time()
    account = (
        "Sim-" + str(random.randrange(20))
        if sim
        else ("@" + username if username else cart.account)
    )
    with db.begin() as c:
        count = (
            c.scalar(
                s.select(s.func.count())
                .select_from(orders)
                .where(
                    orders.c.account == account,
                    orders.c.data["owner"].as_string() == owner,
                    orders.c.created > now - 60,
                )
            )
            + 1
        )
        amount = prices[cart.product]
        start = time.perf_counter()
        data = assess(cart, amount, count)
        data.update(
            ms=round((time.perf_counter() - start) * 1000, 2),
            amount=amount,
            product=cart.product,
            device=cart.device,
            location=cart.location,
            attempts=count,
            sim=sim,
            owner=owner,
        )
        id = secrets.token_hex(6)
        c.execute(
            orders.insert().values(
                id=id, created=now, account=account, data=data, status=data["decision"]
            )
        )
        return present(read(c, id))


@app.post("/checkout")
def checkout(cart: Cart, request: Request):
    owner = access.owner(request)
    user = access.customers.current(request)
    return create(cart, owner=owner, username=user[1] if user else None)


@app.get("/customer/orders")
def history(request: Request):
    user = access.customers.current(request)
    if not user:
        raise HTTPException(401, "Sign in again")
    with db.connect() as c:
        rows = c.execute(
            s.select(orders)
            .where(orders.c.data["owner"].as_string() == user[0])
            .order_by(orders.c.created.desc())
            .limit(100)
        )
        return {"username": user[1], "rows": [present(row) for row in rows]}


@app.post("/simulate", dependencies=[Depends(access.analyst)])
def simulate(mode: Literal["stream", "spike"] = "stream"):
    for _ in range(12 if mode == "spike" else 1):
        spike = mode == "spike"
        create(
            Cart(
                product="Pro laptop" if spike else random.choice(list(prices)),
                method="UPI" if spike or random.random() < 0.6 else "Standard",
                merchant=random.choices(list(merchants), weights=[80, 13, 7])[0],
                first_payee=random.random() < 0.4,
                collect=spike or random.random() < 0.12,
                mismatch=spike or random.random() < 0.08,
                device=spike or random.random() < 0.35,
                location=spike or random.random() < 0.22,
            ),
            True,
        )
    return {"ok": True}


@app.get("/catalog")
def catalog():
    return dict(prices=prices, merchants=merchants, key=key, rows=[], metrics={})


stream_task = None


async def generate():
    for _ in range(150):
        await asyncio.to_thread(simulate, "stream")
        await asyncio.sleep(2)


@app.post("/stream/{state}", dependencies=[Depends(access.analyst)])
async def stream(state: Literal["start", "stop"]):
    global stream_task
    if state == "start" and (stream_task is None or stream_task.done()):
        stream_task = asyncio.create_task(generate())
    elif state == "stop" and stream_task:
        stream_task.cancel()
        stream_task = None
    return {"ok": True}


@app.get("/feed", dependencies=[Depends(access.analyst)])
def feed():
    with db.connect() as c:
        rows = c.execute(s.select(orders).order_by(orders.c.created.desc()).limit(300))
        return dict(
            running=stream_task is not None and not stream_task.done(),
            rows=list(map(present, rows)),
            prices=prices,
            merchants=merchants,
            key=key,
            metrics=metrics,
        )


@app.websocket("/live")
async def live(ws: WebSocket):
    if not access.active(ws) or not access.local(
        ws.headers.get("origin"), ws.headers.get("host")
    ):
        await ws.close(code=1008)
        return
    await ws.accept()
    previous = None
    try:
        while access.active(ws):
            current = await asyncio.to_thread(feed)
            if previous != current:
                await ws.send_json(current)
                previous = current
            try:
                await asyncio.wait_for(ws.receive_text(), timeout=1)
                break
            except asyncio.TimeoutError:
                pass
        await ws.close(code=1008)
    except (WebSocketDisconnect, OSError):
        pass


@app.get("/order/{id}")
def order(request: Request, id: str):
    with db.connect() as c:
        return present(read(c, id, request))


@app.post("/review/{id}/{decision}", dependencies=[Depends(access.analyst)])
def review(id: str, decision: Literal["Approved", "Blocked"]):
    with db.begin() as c:
        if not c.execute(
            orders.update()
            .where(orders.c.id == id, orders.c.status == "Review")
            .values(status=decision)
        ).rowcount:
            raise HTTPException(409, "Already resolved")
        return present(read(c, id))


@app.post("/pay/{id}")
def pay(request: Request, id: str):
    with db.begin() as c:
        r = read(c, id, request)
        if r.status != "Approved" or r.data["sim"] or r.payment:
            raise HTTPException(409, "Payment unavailable")
        if not r.gateway:
            values = {"payment": "simulated"}
            if key:
                try:
                    result = httpx.post(
                        "https://api.razorpay.com/v1/orders",
                        auth=(key, secret),
                        json=dict(
                            amount=r.data["amount"] * 100, currency="INR", receipt=id
                        ),
                    )
                    result.raise_for_status()
                    values = {"gateway": result.json()["id"]}
                except httpx.HTTPError:
                    raise HTTPException(502, "Razorpay test order failed")
            c.execute(
                orders.update()
                .where(
                    orders.c.id == id,
                    orders.c.gateway == None,
                    orders.c.payment == None,
                )
                .values(**values)
            )
        return present(read(c, id, request))


class Receipt(BaseModel):
    razorpay_payment_id: str = Field(pattern=r"^[a-zA-Z0-9_]{1,80}$")
    razorpay_signature: str
    razorpay_order_id: str


@app.post("/verify/{id}")
def verify(request: Request, id: str, receipt: Receipt):
    with db.begin() as c:
        r = read(c, id, request)
        if (
            not key
            or not r.gateway
            or r.gateway != receipt.razorpay_order_id
            or r.payment
        ):
            raise HTTPException(409, "Invalid order")
        msg = f"{r.gateway}|{receipt.razorpay_payment_id}".encode()
        if not hmac.compare_digest(
            hmac.digest(secret.encode(), msg, "sha256").hex().encode(),
            receipt.razorpay_signature.encode(),
        ):
            raise HTTPException(400, "Invalid signature")
        try:
            result = httpx.get(
                "https://api.razorpay.com/v1/payments/" + receipt.razorpay_payment_id,
                auth=(key, secret),
                timeout=8,
            )
            result.raise_for_status()
            payment = result.json()
        except (httpx.HTTPError, ValueError):
            raise HTTPException(
                502, "Test payment status unavailable. Retry verification."
            )
        if (
            payment.get("order_id") != r.gateway
            or payment.get("id") != receipt.razorpay_payment_id
            or payment.get("amount") != r.data["amount"] * 100
            or payment.get("currency") != "INR"
        ):
            raise HTTPException(409, "Payment details do not match the order")
        if payment.get("status") != "captured":
            raise HTTPException(
                409, "Test payment has not been captured. Retry verification later."
            )
        c.execute(
            orders.update()
            .where(orders.c.id == id, orders.c.payment.is_(None))
            .values(payment=receipt.razorpay_payment_id)
        )
        return present(read(c, id, request))


@app.get("/source.zip")
def download():
    if not Path("FraudPulse.zip").is_file():
        return RedirectResponse(
            "https://github.com/rishikamal08/FraudPulse-AI-Risk-Manager/archive/refs/heads/main.zip"
        )
    return FileResponse("FraudPulse.zip", filename="FraudPulse.zip")


app.mount(
    "/", StaticFiles(directory=Path(__file__).resolve().parent / "public", html=True)
)
