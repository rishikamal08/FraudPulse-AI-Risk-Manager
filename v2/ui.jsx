import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ShoppingBag,
  LayoutDashboard,
  ChartNoAxesCombined,
  Play,
  Pause,
  Zap,
  Laptop,
  Headphones,
  Ear,
  X,
  ArrowRight,
  ShieldCheck,
  Search,
} from "lucide-react";
const money = (n) => "₹" + n.toLocaleString("en-IN");
const statuses = ["Approved", "Review", "Blocked"];
async function post(path, data) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const value = await res.json();
  if (!res.ok)
    throw Error(
      typeof value.detail === "string"
        ? value.detail
        : "Check your username and password length.",
    );
  return value;
}
function PaymentScenario({ cart, set, merchants }) {
  const [age, rate, volume, changed] = merchants?.[cart.merchant] || [];
  return (
    <div className="border-y py-4 my-4">
      <h3>Payment scenario</h3>
      <p>Fictional sellers · Synthetic risk signals</p>
      <label className="block mt-4">
        Merchant
        <select
          className="block w-full mt-1"
          value={cart.merchant}
          onChange={(e) => set({ ...cart, merchant: e.target.value })}
        >
          {Object.keys(merchants || {}).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <p className="mt-2">
        {age} days active · {rate}% disputes · {volume}× usual sales
        {changed ? " · Payout account changed" : ""}
      </p>
      <label className="block mt-4">
        Payment method
        <select
          className="block w-full mt-1"
          value={cart.method}
          onChange={(e) => set({ ...cart, method: e.target.value })}
        >
          <option>Standard</option>
          <option>UPI</option>
        </select>
      </label>
      {cart.method === "UPI" && (
        <div className="mt-3 bg-teal-50 p-3 rounded-lg">
          {[
            ["first_payee", "First payment to payee"],
            ["collect", "Unexpected collect request"],
            ["mismatch", "Payee name mismatch"],
          ].map(([k, label]) => (
            <label key={k} className="block mb-2">
              <input
                type="checkbox"
                checked={!!cart[k]}
                onChange={(e) => set({ ...cart, [k]: e.target.checked })}
              />{" "}
              {label}
            </label>
          ))}
          <p>
            Never enter a UPI PIN to receive money. This demo does not connect
            to a UPI app.
          </p>
        </div>
      )}
    </div>
  );
}
function Checks({ r }) {
  if (!r.scores) return null;
  return (
    <section className="my-4">
      <h3>
        {r.merchant} · {r.method}
      </h3>
      <p>Demo scores out of 100 · Highest sets the initial decision</p>
      {Object.entries(r.scores).map(([label, value]) => (
        <div key={label} className="flex justify-between my-2">
          {label}
          <strong
            className={
              value >= 75 ? "Blocked" : value >= 25 ? "Review" : "Approved"
            }
          >
            {value}
          </strong>
        </div>
      ))}
      {r.scores.UPI >= 25 && (
        <p className="text-amber-900">
          Verify the recipient independently. Decline unexpected requests for
          money.
        </p>
      )}
      {r.scores.Merchant >= 25 && (
        <p className="text-amber-900">
          Review seller disputes, sales volume and payout changes before
          proceeding.
        </p>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer">Scenario details</summary>
        {Object.entries(r.signals).map(([k, v]) => (
          <p key={k}>
            {k} · {typeof v === "boolean" ? (v ? "Yes" : "No") : v}
          </p>
        ))}
      </details>
    </section>
  );
}

function Factors({ r }) {
  return (
    <>
      <div className="flex justify-between items-center my-5">
        <strong className={r.status}>{r.status}</strong>
        <b>{r.risk} / 100 risk</b>
      </div>
      <div className="meter">
        <div
          style={{
            width: r.risk + "%",
            background:
              r.risk >= 75 ? "#eb5264" : r.risk >= 25 ? "#e89419" : "#069e86",
          }}
        />
      </div>
      <p className="my-4">
        {r.device ? "New" : "Known"} device · {r.location ? "Changed" : "Usual"}{" "}
        location · {r.attempts} attempts in 60s
      </p>
      <Checks r={r} />
      <h3>{r.driver || "Checkout"} score explanation</h3>
      <p>SHAP contributions to log odds. Positive values increase risk.</p>
      {Object.entries(r.factors).map(([k, v]) => (
        <div className="flex justify-between mt-3" key={k}>
          {k}
          <b style={{ color: v > 0 ? "#c23850" : "#007969" }}>
            {v > 0 ? "+" : ""}
            {v.toFixed(2)}
          </b>
        </div>
      ))}
      <p className="mt-5">
        Initial decision · {r.decision} / {r.ms} ms
      </p>
    </>
  );
}
function Shop({ data, run, name, initial = null }) {
  const [cart, set] = useState({
      account: "Asha",
      method: "Standard",
      merchant: "Pulse Supply",
      product: "Studio buds",
      device: false,
      location: false,
    }),
    [r, update] = useState(initial);
  useEffect(() => {
    if (r?.status === "Review") {
      const timer = setInterval(async () => {
        const res = await fetch("/order/" + r.id);
        if (res.ok) update(await res.json());
      }, 1200);
      return () => clearInterval(timer);
    }
  }, [r?.id, r?.status]);
  const [pending, saveReceipt] = useState(null);
  if (!data.prices[cart.product]) return <p>Loading shop…</p>;

  async function verify(result) {
    saveReceipt(result);
    update(await post("/verify/" + r.id, result));
    saveReceipt(null);
  }
  async function pay() {
    if (pending) return verify(pending);
    const order = await post("/pay/" + r.id);
    update(order);
    if (order.gateway) {
      if (!window.Razorpay)
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://checkout.razorpay.com/v1/checkout.js";
          s.onload = resolve;
          s.onerror = () => reject(Error("Checkout unavailable"));
          document.head.append(s);
        });
      new window.Razorpay({
        key: data.key,
        order_id: order.gateway,
        amount: r.amount * 100,
        currency: "INR",
        name: "Pulse Supply · Test",
        handler: (result) => run(() => verify(result)),
      }).open();
    }
  }
  return (
    <>
      <h1>Pulse Supply</h1>
      <a className="my-3 text-teal-800 font-semibold" href="/scan.html">
        <ShieldCheck /> UPI Safety Scanner
      </a>
      <p>
        Demo store · {data.key ? "Razorpay test mode" : "Simulated payments"} ·
        No real charges
      </p>
      <section className="grid md:grid-cols-2 gap-6 mt-7">
        <article>
          <h2>Choose a product</h2>
          {Object.entries(data.prices).map(([product, price], i) => {
            const Icon = [Ear, Headphones, Laptop][i];
            return (
              <button
                disabled={!!r}
                className={
                  "product " + (cart.product === product ? "selected" : "")
                }
                key={product}
                onClick={() => set({ ...cart, product })}
              >
                <Icon />
                {product}
                <b className="ml-auto">{money(price)}</b>
              </button>
            );
          })}
        </article>
        <article>
          {r ? (
            <>
              <h2>
                {r.product} · {money(r.amount)}
              </h2>
              <p>#{r.id}</p>
              <Factors r={r} />
              {r.paid ? (
                <h3 className="mt-6">
                  {r.gateway
                    ? "Razorpay test payment captured"
                    : "Simulated payment complete"}
                </h3>
              ) : r.status === "Approved" ? (
                <button className="primary mt-6" onClick={() => run(pay)}>
                  {pending
                    ? "Retry verification"
                    : "Pay " + money(r.amount) + " · Test"}
                </button>
              ) : (
                <p className="mt-6">
                  {r.status === "Review"
                    ? "Waiting for analyst review…"
                    : "Checkout stopped due to high risk."}
                </p>
              )}
              <button
                className="mt-4"
                onClick={() => {
                  saveReceipt(null);
                  update(null);
                }}
              >
                New order
              </button>
            </>
          ) : (
            <>
              <h2>Test checkout</h2>
              {name ? (
                <p className="my-5">Shopping as @{name}</p>
              ) : (
                <label className="block my-5">
                  Customer{" "}
                  <select
                    value={cart.account}
                    onChange={(e) => set({ ...cart, account: e.target.value })}
                  >
                    {["Asha", "Dev", "Nina"].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              )}
              <PaymentScenario
                cart={cart}
                set={set}
                merchants={data.merchants}
              />
              {["device", "location"].map((k) => (
                <label key={k} className="block my-4">
                  <input
                    type="checkbox"
                    checked={cart[k]}
                    onChange={() => set({ ...cart, [k]: !cart[k] })}
                  />{" "}
                  {k === "device" ? "New device" : "Location changed"}
                </label>
              ))}
              <button
                className="primary mt-7"
                onClick={() =>
                  run(async () => update(await post("/checkout", cart)))
                }
              >
                Check order · {money(data.prices[cart.product])} <ArrowRight />
              </button>
            </>
          )}
        </article>
      </section>
    </>
  );
}
function CustomerLogin() {
  const [join, switchMode] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  return (
    <main className="portal">
      <section className="welcome">
        <div className="brand">
          <Activity /> FraudPulse
        </div>
        <div>
          <p className="tracking-widest uppercase">Customer portal</p>
          <h1>
            Your orders,
            <br />
            in real time.
          </h1>
          <p>
            Try a checkout, follow a review and see when your payment clears.
          </p>
        </div>
        <a href="#shop">
          <ShoppingBag /> Shop as a guest <ArrowRight />
        </a>
      </section>
      <article>
        <h1>{join ? "Create account" : "Customer sign in"}</h1>
        <p className="mb-6">
          Demo accounts may reset. Use a nickname and a unique test password.
        </p>
        <form
          key={String(join)}
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            warn("");
            try {
              await post(
                join ? "/customer/register" : "/customer/login",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              location.hash = "account";
              location.reload();
            } catch (err) {
              warn(err.message);
              wait(false);
            }
          }}
        >
          <label>
            Username
            <input
              required
              name="username"
              autoComplete="username"
              pattern={"[a-zA-Z][a-zA-Z0-9_]{2,23}"}
              title="3–24 letters, numbers or underscores, starting with a letter"
              placeholder="e.g. rishi_08"
            />
          </label>
          <label>
            Password
            <input
              required
              name="password"
              type="password"
              minLength={12}
              maxLength={128}
              placeholder="At least 12 characters"
              autoComplete={join ? "new-password" : "current-password"}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary w-full justify-center">
            {busy ? "Please wait…" : join ? "Create account" : "Sign in"}{" "}
            <ArrowRight />
          </button>
        </form>
        <button
          className="w-full mt-3 justify-center"
          onClick={() => {
            switchMode(!join);
            warn("");
          }}
        >
          {join ? "Already registered? Sign in" : "Create account"}
        </button>
        <a className="mt-5 text-teal-800 justify-center" href="/scan.html">
          <ShieldCheck /> UPI Safety Scanner
        </a>
        <a href="#analyst" className="mt-7 text-teal-800 justify-center">
          <ShieldCheck /> Analyst sign in
        </a>
      </article>
    </main>
  );
}
function Customer({ name, page }) {
  const [rows, set] = useState(null),
    [error, warn] = useState(""),
    [data, catalog] = useState({ prices: {} }),
    [selected, select] = useState(null);
  async function run(fn) {
    try {
      warn("");
      await fn();
    } catch (err) {
      warn(err.message);
    }
  }
  useEffect(() => {
    let done = false,
      timer;
    async function refresh() {
      try {
        const response = await fetch("/customer/orders");
        if (done) return;
        if (response.status === 401) return location.reload();
        const value = await response.json();
        if (value.username !== name) return location.reload();
        set(value.rows);
      } catch {
        if (!done) warn("Orders unavailable. Reconnecting…");
      }
      if (!done) timer = setTimeout(refresh, 3000);
    }
    refresh();
    run(async () => catalog(await (await fetch("/catalog")).json()));
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [name, page]);
  const paid = rows?.filter((r) => r.paid) || [];
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <Activity />
            FraudPulse
          </div>
          <a href="#account" className={page !== "#shop" ? "active" : ""}>
            <LayoutDashboard /> My orders
          </a>
          <a
            href="#shop"
            onClick={() => select(null)}
            className={page === "#shop" ? "active" : ""}
          >
            <ShoppingBag />
            Shop
          </a>
          <button
            className="ml-auto text-slate-900"
            onClick={() =>
              run(async () => {
                await post("/customer/logout");
                location.hash = "";
                location.reload();
              })
            }
          >
            Sign out
          </button>
        </nav>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {page === "#shop" ? (
          <Shop
            key={selected?.id || "new"}
            initial={selected}
            name={name}
            data={data}
            run={run}
          />
        ) : (
          <>
            <div className="flex flex-wrap justify-between items-center gap-4">
              <div>
                <p>Customer account · @{name}</p>
                <h1>My orders</h1>
                <a
                  className="my-3 text-teal-800 font-semibold"
                  href="/scan.html"
                >
                  <ShieldCheck /> UPI Safety Scanner
                </a>
              </div>
              <button
                className="primary"
                onClick={() => {
                  select(null);
                  location.hash = "shop";
                }}
              >
                <ShoppingBag />
                New order
              </button>
            </div>
            {rows === null ? (
              <p>Loading orders…</p>
            ) : (
              <>
                <section className="grid sm:grid-cols-3 gap-4 my-6">
                  {[
                    ["Orders", rows.length],
                    [
                      "Under review",
                      rows.filter((r) => r.status === "Review").length,
                    ],
                    [
                      "Test payments",
                      money(paid.reduce((n, r) => n + r.amount, 0)),
                    ],
                  ].map(([k, v]) => (
                    <article key={k}>
                      <p>{k}</p>
                      <h1>{v}</h1>
                    </article>
                  ))}
                </section>
                <article>
                  <h2>Recent orders</h2>
                  <p>Latest 100 · Updates every 3 seconds · No real charges</p>
                  {!rows.length && (
                    <div className="empty">
                      <ShoppingBag />
                      Your first order will appear here.
                    </div>
                  )}
                  {rows.map((r) => (
                    <button
                      className="orderRow"
                      key={r.id}
                      onClick={() => {
                        select(r);
                        location.hash = "shop";
                      }}
                    >
                      <span className="text-left mr-auto">
                        {r.product}
                        <span className="block text-xs text-slate-500 font-normal">
                          #{r.id} ·{" "}
                          {new Date(r.created * 1000).toLocaleString()}
                        </span>
                      </span>
                      <strong className={r.status}>
                        {r.paid ? "Paid" : r.status}
                      </strong>
                      {money(r.amount)}
                      <ArrowRight />
                    </button>
                  ))}
                </article>
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}

function Gate() {
  const [session, setSession] = useState(null),
    [error, warn] = useState(""),
    [hash, page] = useState(location.hash);
  useEffect(() => {
    window.onhashchange = () => page(location.hash);
    fetch("/session")
      .then((r) => r.json())
      .then(setSession)
      .catch(() => warn("Unable to connect. Refresh to retry."));
  }, []);
  if (!session) return <main>{error || "Connecting to FraudPulse…"}</main>;
  if (session.username) return <Customer name={session.username} page={hash} />;
  if (!session.analyst && !["#analyst", "#shop"].includes(hash))
    return <CustomerLogin />;
  if (session.analyst || hash === "#shop")
    return (
      <App analyst={session.analyst} page={hash === "#analyst" ? "" : hash} />
    );
  return (
    <main className="max-w-md mx-auto mt-12">
      <article style={{ padding: 32 }}>
        <div className="brand" style={{ color: "#14243b" }}>
          <Activity /> FraudPulse
        </div>
        <h1 className="mt-7">Analyst sign in</h1>
        <p>Monitor live orders and review flagged activity.</p>
        <form
          className="my-6"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await post("/login", {
                password: e.currentTarget.password.value,
              });
              location.reload();
            } catch (err) {
              warn(err.message);
            }
          }}
        >
          <label>
            Analyst password
            <input
              type="password"
              autoComplete="current-password"
              required
              name="password"
              className="block border rounded-lg w-full p-3 mt-2 mb-4"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary w-full justify-center mt-3">
            Sign in <ArrowRight />
          </button>
        </form>
        <hr />
        <a href="#shop" className="mt-6 font-semibold text-teal-800">
          <ShoppingBag /> Open demo shop
        </a>
        <a href="#account" className="mt-4">
          Customer sign in
        </a>
      </article>
    </main>
  );
}
function App({ analyst, page }) {
  const [data, set] = useState({ rows: [], prices: {}, metrics: {} }),
    [live, connect] = useState(false),
    running = data.running,
    [filter, choose] = useState("All"),
    [q, search] = useState(""),
    [id, open] = useState(null),
    [error, warn] = useState("");
  async function run(fn) {
    warn("");
    try {
      await fn();
      const res = await fetch(analyst ? "/feed" : "/catalog");
      if (res.status === 401) return location.reload();
      set(await res.json());
    } catch (e) {
      warn(e.message);
    }
  }
  useEffect(() => {
    let closed = false,
      ws,
      timer;
    function start() {
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/live",
      );
      ws.onmessage = (e) => {
        set(JSON.parse(e.data));
        connect(true);
      };
      ws.onclose = () => {
        if (closed) return;
        connect(false);
        timer = setTimeout(async () => {
          try {
            const status = await (await fetch("/session")).json();
            if (!status.analyst) return location.reload();
          } catch {}
          if (!closed) start();
        }, 2000);
      };
    }
    if (analyst) start();
    run(async () => {});
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);
  useEffect(() => open(null), [page]);
  const rows = data.rows,
    focus = rows.find((r) => r.id === id);
  const list = rows.filter(
    (r) =>
      (filter === "All" || filter === r.status) &&
      [r.account, r.id, r.product, r.merchant, r.driver, r.method]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const bars = Array.from({ length: 40 }, (_, i) => rows[39 - i]);
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <Activity />
            FraudPulse
          </div>
          {[
            ["", "Monitor", LayoutDashboard],
            ["#shop", "Shop", ShoppingBag],
            ["#model", "Models", ChartNoAxesCombined],
          ]
            .filter(([hash]) => analyst || hash !== "#model")
            .map(([hash, name, Icon]) => (
              <a
                key={name}
                className={page === hash ? "active" : ""}
                href={hash || (analyst ? "#" : "#account")}
              >
                <Icon />
                {!analyst && !hash ? "Customer login" : name}
              </a>
            ))}
          {analyst && (
            <>
              <small className="ml-auto">
                {live ? "● Connected" : "Connecting…"}
              </small>
              <button
                className="text-slate-900"
                onClick={async () => {
                  await post("/logout");
                  location.reload();
                }}
              >
                Sign out
              </button>
            </>
          )}
        </nav>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {page === "#shop" ? (
          <Shop data={data} run={run} />
        ) : page === "#model" ? (
          <>
            <h1>Model evaluation</h1>
            <p>
              Synthetic holdout · 4,000 examples · Review threshold 25% · No
              real-world validation
            </p>
            <section className="grid md:grid-cols-2 gap-5 my-6">
              {Object.entries(data.metrics).map(([label, m]) => (
                <article key={label}>
                  <h2>{label}</h2>
                  {Object.entries(m).map(([k, v]) => (
                    <div key={k} className="my-6">
                      {k === "AP" ? "Average precision" : k}{" "}
                      <b className="float-right">{(v * 100).toFixed(1)}%</b>
                      <div className="meter mt-2">
                        <div style={{ width: v * 100 + "%" }} />
                      </div>
                    </div>
                  ))}
                </article>
              ))}
            </section>
            <p>
              The first two models share checkout labels. UPI and merchant
              models use separate synthetic labels, so their metrics cannot be
              directly compared. The highest applicable LightGBM score
              determines the decision. Scores of 25–74 require review and 75–100
              stop checkout. Synthetic labels reflect assumptions about customer
              activity, UPI requests and merchant history.
            </p>
          </>
        ) : (
          <>
            <section className="flex flex-wrap gap-4 justify-between items-center">
              <div>
                <h1>Risk overview</h1>
                <p>
                  Live checkout · Latest 300 · Demo stream stops after 5 min
                </p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => run(() => post("/simulate?mode=spike"))}>
                  <Zap />
                  Simulate spike
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    run(() => post("/stream/" + (running ? "stop" : "start")))
                  }
                >
                  {running ? <Pause /> : <Play />}
                  {running ? "Stop" : "Start"} stream
                </button>
              </div>
            </section>
            <section className="grid grid-cols-2 md:grid-cols-4 gap-4 my-6">
              {["Transactions", ...statuses].map((s, i) => (
                <article key={s}>
                  <p>
                    <i className={s} />
                    {s}
                  </p>
                  <h1>
                    {i
                      ? rows.filter((r) => r.status === s).length
                      : rows.length}
                  </h1>
                </article>
              ))}
            </section>
            <article>
              <div className="flex justify-between items-center">
                <h2>Risk scores</h2>
                <p>Last 40 · 0–100</p>
              </div>
              {rows.length ? (
                <div className="bars">
                  {bars.map((r, i) => (
                    <button
                      key={i}
                      disabled={!r}
                      className={r?.decision}
                      style={{ height: r ? Math.max(4, r.risk) + "%" : 0 }}
                      title={r && r.account + " · " + r.risk}
                      onClick={() => open(r.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty">
                  <Activity size={32} />
                  Start the stream or place a test order in Shop.
                </div>
              )}
            </article>
            <article className="mt-5">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <h2 className="mr-auto">Transaction feed</h2>
                <input
                  type="search"
                  placeholder="ID, seller, UPI or item"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
                <select value={filter} onChange={(e) => choose(e.target.value)}>
                  {["All", ...statuses].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="overflow-auto">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Time",
                        "Customer",
                        "Order ID",
                        "Item",
                        "Amount",
                        "Risk",
                        "Decision",
                        "",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.id} onClick={() => open(r.id)}>
                        <td>
                          {new Date(r.created * 1000).toLocaleTimeString()}
                        </td>
                        <td>
                          {r.account}
                          <p>
                            {r.sim
                              ? "Simulator"
                              : r.paid
                                ? "Test payment complete"
                                : "Shop · Unpaid"}
                          </p>
                        </td>
                        <td>#{r.id}</td>
                        <td>
                          {r.product}
                          <p>
                            {r.merchant} · {r.method}
                          </p>
                        </td>
                        <td>{money(r.amount)}</td>
                        <td>
                          {r.risk}
                          <p>{r.driver}</p>
                        </td>
                        <td>
                          <strong className={r.status}>{r.status}</strong>
                        </td>
                        <td>
                          <button aria-label={"Inspect " + r.id}>
                            <ArrowRight />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!list.length && (
                <p className="py-7 text-center">No matching transactions</p>
              )}
            </article>
            {focus && (
              <div className="shade" onClick={() => open(null)}>
                <aside onClick={(e) => e.stopPropagation()}>
                  <button className="float-right" onClick={() => open(null)}>
                    <X />
                  </button>
                  <h2>
                    {focus.account} · {money(focus.amount)}
                  </h2>
                  <p>
                    {focus.product} · #{id}
                  </p>
                  <Factors r={focus} />
                  <p className="my-5">
                    {focus.sim
                      ? "Simulator"
                      : focus.paid
                        ? "Test payment recorded"
                        : "Store order · Unpaid"}
                  </p>
                  {focus.status === "Review" && (
                    <div className="flex gap-3">
                      {["Approved", "Blocked"].map((s, i) => (
                        <button
                          key={s}
                          className={i ? "" : "primary"}
                          onClick={() =>
                            run(() => post("/review/" + id + "/" + s))
                          }
                        >
                          {i ? "Block" : "Approve"}
                        </button>
                      ))}
                    </div>
                  )}
                </aside>
              </div>
            )}
          </>
        )}
        <footer>
          FraudPulse 2.0 · Payment sandbox{" "}
          <a href="/source.zip">Download project</a>
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Gate />);
