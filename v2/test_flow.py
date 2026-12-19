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
            self.assertTrue(client.post("/verify/" + oid, json=receipt).json()["paid"])
