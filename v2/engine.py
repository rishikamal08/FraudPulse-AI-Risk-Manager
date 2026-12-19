import numpy as np
import lightgbm as lgb
from sklearn.metrics import average_precision_score, precision_score, recall_score
from sklearn.linear_model import LogisticRegression
from scipy.special import expit

names = ["Order amount", "New device", "Location change", "Attempts in 60s"]
rng = np.random.default_rng(42)
x = np.column_stack(
    [
        rng.choice([1299, 6499, 84999], 20000),
        rng.binomial(1, 0.4, 20000),
        rng.binomial(1, 0.3, 20000),
        rng.integers(1, 10, 20000),
    ]
)
a, d, l, v = x.T
y = rng.binomial(
    1, expit(-5 + 2 * (a > 50000) + 2 * d + 2 * l + 4 * (v >= 5) + 2 * d * l)
)
model = lgb.LGBMClassifier(
    n_estimators=60, num_leaves=12, n_jobs=1, verbosity=-1, random_state=42
)
metrics = {}
for label, clf in [
    ("Logistic regression", LogisticRegression(max_iter=500)),
    ("LightGBM", model),
]:
    clf.fit(x[:16000], y[:16000])
    p = clf.predict_proba(x[16000:])[:, 1]
    t = y[16000:]
    metrics[label] = dict(
        AP=average_precision_score(t, p),
        Precision=precision_score(t, p >= 0.25),
        Recall=recall_score(t, p >= 0.25),
    )


def score(amount, device, location, attempts):
    row = np.array([[amount, int(device), int(location), attempts]])
    parts = model.booster_.predict(row, pred_contrib=True, num_threads=1)[0]
    risk = round(float(expit(parts.sum())) * 100)
    return dict(
        risk=risk,
        decision="Blocked" if risk >= 75 else "Review" if risk >= 25 else "Approved",
        factors=dict(zip(names, parts[:-1].round(3).tolist())),
        base=float(parts[-1]),
    )


# Synthetic merchant snapshots. Rates are percentages, volume is a multiple
# of the seller's normal daily volume. No real merchant is represented.
merchants = {
    "Pulse Supply": [730, 0.2, 1, False],
    "Demo Bazaar": [12, 4, 3, False],
    "Demo Outlet": [7, 16, 9, True],
}
upi_names = [
    "First payment to payee",
    "Unexpected collect request",
    "Payee name mismatch",
    "New device",
    "Attempts in 60s",
    "Order amount",
]
merchant_names = [
    "Seller age (days)",
    "Disputes (%)",
    "Sales vs usual (×)",
    "Payout account changed",
]


def fit_specialist(label, features, logits, directions):
    labels = rng.binomial(1, expit(logits))
    clf = lgb.LGBMClassifier(
        n_estimators=55,
        num_leaves=12,
        n_jobs=1,
        verbosity=-1,
        random_state=42,
        monotone_constraints=directions,
    )
    clf.fit(features[:16000], labels[:16000])
    scores = clf.booster_.predict(features[16000:], num_threads=1)
    truth = labels[16000:]
    metrics[label] = dict(
        AP=average_precision_score(truth, scores),
        Precision=precision_score(truth, scores >= 0.25),
        Recall=recall_score(truth, scores >= 0.25),
    )
    return clf.booster_


first, collect, mismatch = rng.binomial(1, 0.35, (3, len(a)))
upi_model = fit_specialist(
    "UPI scams",
    np.column_stack([first, collect, mismatch, d, v, a]),
    -6
    + 1.3 * first
    + 4.9 * collect
    + 5.2 * mismatch
    + 1.1 * d
    + 1.5 * (v >= 5)
    + 0.8 * (a > 50000),
    [1] * 6,
)
age = rng.choice([7, 12, 30, 90, 730], len(a))
disputes = rng.choice([0.2, 1, 4, 8, 16], len(a))
volume = rng.choice([1, 2, 3, 5, 9], len(a))
changed = rng.binomial(1, 0.3, len(a))
merchant_model = fit_specialist(
    "Merchant activity",
    np.column_stack([age, disputes, volume, changed]),
    -5
    + 1.4 * (age < 30)
    + 0.5 * np.minimum(disputes, 10)
    + 0.5 * (volume - 1)
    + 2 * changed,
    [-1, 1, 1, 1],
)


def assess(cart, amount, attempts):
    checkout = score(amount, cart.device, cart.location, attempts)
    checks = {"Checkout": checkout}

    def add(label, model, names, values):
        parts = model.predict(
            np.asarray([values], dtype=float), pred_contrib=True, num_threads=1
        )[0]
        checks[label] = dict(
            risk=round(float(expit(parts.sum())) * 100),
            factors=dict(zip(names, parts[:-1].round(3).tolist())),
            base=float(parts[-1]),
        )

    add("Merchant", merchant_model, merchant_names, merchants[cart.merchant])
    signals = dict(zip(merchant_names, merchants[cart.merchant]))
    if cart.method == "UPI":
        flags = [cart.first_payee, cart.collect, cart.mismatch]
        add("UPI", upi_model, upi_names, flags + [cart.device, attempts, amount])
        signals.update(zip(upi_names, flags))
    driver = max(checks, key=lambda k: checks[k]["risk"])
    best = checks[driver]
    risk = best["risk"]
    return dict(
        risk=risk,
        base=best["base"],
        factors=best["factors"],
        method=cart.method,
        merchant=cart.merchant,
        signals=signals,
        scores={k: c["risk"] for k, c in checks.items()},
        driver=driver,
        decision="Blocked" if risk >= 75 else "Review" if risk >= 25 else "Approved",
    )
