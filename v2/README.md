# FraudPulse 2.0 sandbox

From the v2 directory with Python 3.12 in a virtual environment, run

    python -m pip install -r requirements.txt
    python -m unittest test_flow
    python -m uvicorn app:app --port 3000

Visit http://localhost:3000 and open http://localhost:3000/#shop in another tab. The browser bundle is included. To rebuild after editing ui.jsx or style.css, install Node 22+, run npm ci and then bash build.sh. The source download on the cloud preview serves a packaged snapshot. Without a local snapshot the download redirects to the GitHub main branch archive.

## Try three orders

Use separate accounts with no orders in the past minute.

- Asha, Studio buds, both boxes clear. Check the order and pay in simulation.
- Dev, Pro laptop, new device only. Open the matching row in Monitor, approve it and return to checkout.
- Nina, Pro laptop, both boxes checked. The payment step should be unavailable.

Start stream runs while the browser tab stays open. Simulate spike creates 12 high-risk attempts. Click a bar or transaction to view LightGBM Tree SHAP values in log odds. The latest 300 rows appear in Monitor. The database persists older orders. Each startup regenerates 20,000 deterministic synthetic examples with invented labels and holds out 4,000. These measurements only test the simulation. Historical IEEE-CIS analysis is separate in ../src.

## Optional integrations

Set DATABASE_URL to postgresql+psycopg://user:password@localhost/fraudpulse for an existing empty PostgreSQL database. Otherwise pulse.db uses SQLite. Set RAZORPAY_KEY_ID (rzp_test_ prefix) and RAZORPAY_KEY_SECRET in the server environment before startup for Razorpay test checkout. Keep secrets out of source control. The server validates the returned signature against its stored order ID. A signed callback does not establish capture or settlement.

Use only in a trusted private demo. No user authentication or role separation is implemented. Device and location flags are supplied by the tester. Do not use real customer data. Before any merchant trial add authenticated roles, authoritative signals, rate limits, concurrency controls, payment reconciliation and audit logging. Validate on representative time-split labeled data and run in shadow mode before considering enforcement.
