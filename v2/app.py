import os, time, secrets, hmac, asyncio, random
from typing import Literal
from pathlib import Path
import httpx
import sqlalchemy as s
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
if __package__:
    from .engine import score, metrics
else:
    from engine import score, metrics

app = FastAPI()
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
key = os.getenv("RAZORPAY_KEY_ID", "")
secret = os.getenv("RAZORPAY_KEY_SECRET", "")
if (key or secret) and not (key.startswith("rzp_test_") and secret):
    raise RuntimeError("Provide both Razorpay test credentials only")
prices = {"Studio buds": 1299, "Wave headphones": 6499, "Pro laptop": 84999}


class Cart(BaseModel):
    product: Literal["Studio buds", "Wave headphones", "Pro laptop"]
    device: bool = False
    location: bool = False
    account: Literal["Asha", "Dev", "Nina"] = "Asha"


def present(row):
    return dict(
        **row.data,
        id=row.id,
        created=row.created,
        account=row.account,
        status=row.status,
        gateway=row.gateway,
        paid=bool(row.payment),
    )


def read(c, id):
    row = c.execute(s.select(orders).where(orders.c.id == id)).first()
    if not row:
        raise HTTPException(404, "Order missing")
    return row


def create(cart, sim=False):
    now = time.time()
    account = "Sim-" + str(random.randrange(20)) if sim else cart.account
    with db.begin() as c:
        count = (
            c.scalar(
                s.select(s.func.count())
                .select_from(orders)
                .where(orders.c.account == account, orders.c.created > now - 60)
            )
            + 1
        )
        amount = prices[cart.product]
        start = time.perf_counter()
        data = score(amount, cart.device, cart.location, count)
        data.update(
            ms=round((time.perf_counter() - start) * 1000, 2),
            amount=amount,
            product=cart.product,
            device=cart.device,
            location=cart.location,
            attempts=count,
            sim=sim,
        )
        id = secrets.token_hex(6)
        c.execute(
            orders.insert().values(
                id=id, created=now, account=account, data=data, status=data["decision"]
            )
        )
        return present(read(c, id))


@app.post("/checkout")
def checkout(cart: Cart):
    return create(cart)


@app.post("/simulate")
def simulate(mode: Literal["stream", "spike"] = "stream"):
    for _ in range(12 if mode == "spike" else 1):
        spike = mode == "spike"
        create(
            Cart(
                product="Pro laptop" if spike else random.choice(list(prices)),
                device=spike or random.random() < 0.35,
                location=spike or random.random() < 0.22,
            ),
            True,
        )
    return {"ok": True}


@app.get("/feed")
def feed():
    with db.connect() as c:
        rows = c.execute(s.select(orders).order_by(orders.c.created.desc()).limit(300))
        return dict(
            rows=list(map(present, rows)), prices=prices, key=key, metrics=metrics
        )


@app.websocket("/live")
async def live(ws: WebSocket):
    await ws.accept()
    previous = None
    try:
        while True:
            current = await asyncio.to_thread(feed)
            if previous != current:
                await ws.send_json(current)
                previous = current
            await asyncio.sleep(1)
    except (WebSocketDisconnect, OSError):
        pass


@app.get("/order/{id}")
def order(id: str):
    with db.connect() as c:
        return present(read(c, id))


@app.post("/review/{id}/{decision}")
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
def pay(id: str):
    with db.begin() as c:
        r = read(c, id)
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
        return present(read(c, id))


class Receipt(BaseModel):
    razorpay_payment_id: str
    razorpay_signature: str
    razorpay_order_id: str


@app.post("/verify/{id}")
def verify(id: str, receipt: Receipt):
    with db.begin() as c:
        r = read(c, id)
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
        c.execute(
            orders.update()
            .where(orders.c.id == id)
            .values(payment=receipt.razorpay_payment_id)
        )
        return present(read(c, id))


@app.get("/source.zip")
def download():
    if not Path("FraudPulse.zip").is_file():
        return RedirectResponse("https://github.com/rishikamal08/FraudPulse-AI-Risk-Manager/archive/refs/heads/main.zip")
    return FileResponse("FraudPulse.zip", filename="FraudPulse.zip")


app.mount("/", StaticFiles(directory=Path(__file__).resolve().parent / "public", html=True))
