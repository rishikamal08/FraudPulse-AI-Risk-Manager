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

Start stream runs on the server for up to five minutes, even if you close the tab. Simulate spike creates 12 high-risk attempts. Click a bar or transaction to view LightGBM Tree SHAP values in log odds. The latest 300 rows appear in Monitor. The database persists older orders. Each startup regenerates 20,000 deterministic synthetic examples per model task with invented labels and holds out 4,000. These measurements only test the simulation. Historical IEEE-CIS analysis is separate in ../src.

## Optional integrations

Set DATABASE_URL to postgresql+psycopg://user:password@localhost/fraudpulse for an existing empty PostgreSQL database. Otherwise pulse.db uses SQLite. Set RAZORPAY_KEY_ID (rzp_test_ prefix) and RAZORPAY_KEY_SECRET in the server environment before startup for Razorpay test checkout. Keep secrets out of source control. The server validates the returned signature against its stored order ID. A signed callback does not establish capture or settlement.

Use only in a trusted private demo. A shared analyst password protects the feed and review actions. Guests access only their own shop orders. Device and location flags are supplied by the tester. Do not use real customer data. Before any merchant trial add authenticated roles, authoritative signals, rate limits, concurrency controls, payment reconciliation and audit logging. Validate on representative time-split labeled data and run in shadow mode before considering enforcement.

## Analyst access

Before starting the server set FRAUDPULSE_ANALYST_PASSWORD in its environment to a unique, randomly generated password with at least 16 characters. Never commit this value. Sign in at /#analyst. If the password is missing or too short, analyst access stays disabled. Open /#shop in a separate browser for guest checkout.

Use HTTPS and a single server worker. Analyst sessions expire after eight hours or on restart. Sign out revokes the current session. Restart after changing the password. The stream, IP limits and session registry are in memory. Guest cookies expire after eight hours. This sandbox has no individual staff identities or production payment support.

## Customer portal

Open / to register with a demo username and unique test password. Passwords are hashed with Argon2id. The customer dashboard shows the signed-in user's last 100 orders. Orders update every three seconds and can be reopened after approval. Guest orders stay separate. Use a different browser profile for analyst access.

Sessions last eight hours and are revoked on sign-out or server restart. Accounts and orders use DATABASE_URL or the local SQLite file. On Render free hosting the file can disappear after a restart or deployment. Use synthetic data only. There is no email verification or password recovery.

## UPI and merchant risk scenarios

In Shop select Studio buds, keep the default device and location, and use a fresh guest session. Choose UPI and tick Unexpected collect request to try a review. Add Payee name mismatch to try a block. With Standard selected, choose Demo Outlet to test merchant risk independently. The analyst can search for UPI or a seller and open the order to see each score and the leading model's SHAP contributions.

Three LightGBM models evaluate checkout behavior, fictional merchant snapshots, and (only for UPI) payment context. The maximum rounded score sets the initial decision. Scores below 25 allow demo checkout, 25–74 go to review, and 75 or higher stop it. Merchant dispute rates, sales multiples, account age and payout changes are scenario fixtures. The UPI flags and device signals are user-selected. Only recent attempt counts come from order history.

Each model uses synthetic labels and a separate 4,000-example synthetic holdout. Scores are demonstration indices, not validated probabilities or evidence of wrongdoing. The UPI selector does not route money or read banking apps. Do not collect PINs, OTPs, or personal payment details. Real monitoring requires an authorized provider feed, verified merchant histories, labeled outcomes, privacy controls and prospective evaluation before enforcing decisions.

## UPI Safety Scanner

Open /scan.html over HTTPS or localhost. Choose one QR image, allow camera access, paste a upi://pay link or try the fictional example. Compare the ID with one obtained independently. The scanner processes data locally and never opens links or sends payments. The warnings use rules, cannot verify the QR issuer and cannot establish that a code is safe. Run node upi.test.mjs after npm ci for decoding and validation tests.

For Razorpay Test Mode configure both test keys in the server environment and enable automatic capture in your test account. After a signed checkout callback the server fetches the payment and checks its order, amount, INR currency and captured status. If capture is delayed, retry verification in the same tab. There is no background reconciliation after the tab closes.
