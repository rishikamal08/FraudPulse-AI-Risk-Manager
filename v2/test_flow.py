import os, tempfile, unittest, hmac
from unittest.mock import patch
from fastapi.testclient import TestClient
import httpx

tmp = tempfile.TemporaryDirectory()
os.environ.update(
    DATABASE_URL="sqlite:///" + tmp.name + "/test.db",
    RAZORPAY_KEY_ID="",
    RAZORPAY_KEY_SECRET="",
)
import app

client = TestClient(app.app)
client.get("/session")
app.access.secret = "test-only-password-123"
client.post("/login", json={"password": app.access.secret})


class Flow(unittest.TestCase):
    def test_flow(self):
        def order(account, d, l):
            return client.post(
                "/checkout",
                json=dict(product="Pro laptop", device=d, location=l, account=account),
            ).json()

        blocked = order("Dev", True, True)
        self.assertEqual(blocked["status"], "Blocked")
        self.assertEqual(client.post("/pay/" + blocked["id"]).status_code, 409)
        held = order("Asha", True, False)
        self.assertEqual(held["status"], "Review")
        id = held["id"]
        self.assertEqual(client.post("/pay/" + id).status_code, 409)
        self.assertEqual(client.post("/review/" + id + "/Approved").status_code, 200)
        self.assertEqual(client.post("/review/" + id + "/Blocked").status_code, 409)
        self.assertTrue(client.post("/pay/" + id).json()["paid"])
        self.assertEqual(client.post("/pay/" + id).status_code, 409)
        with (
            patch.object(app, "key", "rzp_test_demo"),
            patch.object(app, "secret", "test"),
            patch.object(
                app.httpx,
                "post",
                return_value=httpx.Response(
                    200,
                    json={"id": "order1"},
                    request=httpx.Request("POST", "https://example.org"),
                ),
            ),
        ):
            oid = order("Nina", False, False)["id"]
            self.assertEqual(client.post("/pay/" + oid).json()["gateway"], "order1")
            receipt = dict(
                razorpay_order_id="order1",
                razorpay_payment_id="pay1",
                razorpay_signature="wrong",
            )
            self.assertEqual(
                client.post("/verify/" + oid, json=receipt).status_code, 400
            )
            receipt["razorpay_signature"] = hmac.digest(
                b"test", b"order1|pay1", "sha256"
            ).hex()
            payment = dict(
                order_id="order1",
                id="pay1",
                amount=8499900,
                currency="INR",
                status="captured",
            )
            with patch.object(app.httpx, "get") as lookup:
                for fields, expected in [
                    ({"status": "authorized"}, 409),
                    ({"amount": 1}, 409),
                    ({}, 200),
                ]:
                    lookup.return_value = httpx.Response(
                        200,
                        json={**payment, **fields},
                        request=httpx.Request("GET", "https://example.org"),
                    )
                    res = client.post("/verify/" + oid, json=receipt)
                    self.assertEqual(res.status_code, expected)
                    self.assertEqual(
                        client.get("/order/" + oid).json()["paid"], expected == 200
                    )
                self.assertEqual(
                    client.post("/verify/" + oid, json=receipt).status_code, 409
                )

    def test_guest_isolation(self):
        a, b = TestClient(app.app), TestClient(app.app)
        for visitor in [a, b]:
            visitor.get("/session")
            self.assertEqual(visitor.get("/feed").status_code, 401)
            for path in ["/stream/start", "/simulate", "/review/x/Approved"]:
                self.assertEqual(visitor.post(path).status_code, 401)
        order = a.post("/checkout", json={"product": "Studio buds"}).json()
        self.assertNotIn("owner", order)
        self.assertEqual(b.get("/order/" + order["id"]).status_code, 404)
        self.assertEqual(b.post("/pay/" + order["id"]).status_code, 404)
        self.assertEqual(a.post("/login", json={"password": "bad"}).status_code, 401)
        a.post("/login", json={"password": app.access.secret})
        token = a.cookies.get("fp_auth")
        self.assertEqual(a.get("/feed").status_code, 200)
        self.assertEqual(
            a.post("/simulate", headers={"origin": "https://example.org"}).status_code,
            403,
        )
        a.post("/logout")
        a.cookies.set("fp_auth", token)
        self.assertEqual(a.get("/feed").status_code, 401)

    def test_customers(self):
        a, b = TestClient(app.app), TestClient(app.app)
        body = dict(username="Runner_01", password="example-test-password")
        self.assertEqual(a.post("/customer/register", json=body).status_code, 200)
        self.assertEqual(b.post("/customer/register", json=body).status_code, 409)
        self.assertEqual(
            b.post(
                "/customer/login", json={**body, "password": "wrong-password"}
            ).status_code,
            401,
        )
        self.assertEqual(
            b.post(
                "/customer/register", json={**body, "username": "Runner_02"}
            ).status_code,
            200,
        )
        self.assertEqual(a.get("/feed").status_code, 401)
        order = a.post(
            "/checkout", json={"product": "Studio buds", "account": "Dev"}
        ).json()
        self.assertEqual(order["account"], "@runner_01")
        self.assertEqual(b.get("/customer/orders").json()["rows"], [])
        self.assertEqual(b.get("/order/" + order["id"]).status_code, 404)
        self.assertEqual(b.post("/pay/" + order["id"]).status_code, 404)
        old = a.cookies.get("fp_shop")
        a.post("/customer/logout")
        self.assertEqual(a.get("/customer/orders").status_code, 401)
        revoked = TestClient(app.app)
        revoked.cookies.set("fp_shop", old)
        self.assertEqual(revoked.get("/order/" + order["id"]).status_code, 401)
        self.assertEqual(a.post("/customer/login", json=body).status_code, 200)
        self.assertEqual(a.get("/customer/orders").json()["rows"][0]["id"], order["id"])
        self.assertTrue(a.post("/pay/" + order["id"]).json()["paid"])

    def test_payment_scenarios(self):
        visitor = TestClient(app.app)
        visitor.get("/session")

        def check(**signals):
            return visitor.post(
                "/checkout", json={"product": "Studio buds", **signals}
            ).json()

        safe = check(method="UPI")
        review = check(method="UPI", collect=True)
        scam = check(method="UPI", collect=True, mismatch=True)
        merchant = check(merchant="Demo Outlet")
        self.assertEqual(safe["decision"], "Approved")
        self.assertEqual(review["decision"], "Review")
        self.assertEqual(scam["driver"], "UPI")
        self.assertEqual(merchant["driver"], "Merchant")
        self.assertNotIn("UPI", merchant["scores"])
        for order in [scam, merchant]:
            self.assertEqual(order["risk"], max(order["scores"].values()))
            self.assertEqual(order["decision"], "Blocked")
            self.assertEqual(visitor.post("/pay/" + order["id"]).status_code, 409)
