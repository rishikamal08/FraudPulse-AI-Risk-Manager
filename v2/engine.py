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
