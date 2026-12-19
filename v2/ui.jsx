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
  if (!res.ok) throw Error(value.detail);
  return value;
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
      <h3>Why this score?</h3>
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
function Shop({ data, run }) {
  const [cart, set] = useState({
      account: "Asha",
      product: "Studio buds",
      device: false,
      location: false,
    }),
    [r, update] = useState(null);
  useEffect(() => {
    if (r?.status === "Review") {
      const timer = setInterval(async () => {
        const res = await fetch("/order/" + r.id);
        if (res.ok) update(await res.json());
      }, 1200);
      return () => clearInterval(timer);
    }
  }, [r?.id, r?.status]);
  if (!data.prices[cart.product]) return <p>Loading shop…</p>;
  async function pay() {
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
        handler: (result) =>
          run(async () => update(await post("/verify/" + r.id, result))),
      }).open();
    }
  }
  return (
    <>
      <h1>Pulse Supply</h1>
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
                    ? "Test signature verified"
                    : "Simulated payment complete"}
                </h3>
              ) : r.status === "Approved" ? (
                <button className="primary mt-6" onClick={() => run(pay)}>
                  Pay {money(r.amount)} · Test
                </button>
              ) : (
                <p className="mt-6">
                  {r.status === "Review"
                    ? "Waiting for analyst review…"
                    : "Checkout stopped due to high risk."}
                </p>
              )}
              <button className="mt-4" onClick={() => update(null)}>
                New order
              </button>
            </>
          ) : (
            <>
              <h2>Test checkout</h2>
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
function App() {
  const [data, set] = useState({ rows: [], prices: {}, metrics: {} }),
    [live, connect] = useState(false),
    [running, toggle] = useState(false),
    [filter, choose] = useState("All"),
    [q, search] = useState(""),
    [id, open] = useState(null),
    [page, nav] = useState(location.hash),
    [error, warn] = useState("");
  async function run(fn) {
    warn("");
    try {
      await fn();
      set(await (await fetch("/feed")).json());
    } catch (e) {
      warn(e.message);
    }
  }
  useEffect(() => {
    window.onhashchange = () => {
      nav(location.hash);
      open(null);
    };
    function start() {
      const ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/live",
      );
      ws.onmessage = (e) => {
        set(JSON.parse(e.data));
        connect(true);
      };
      ws.onclose = () => {
        connect(false);
        setTimeout(start, 2000);
      };
    }
    start();
    run(async () => {});
  }, []);
  useEffect(() => {
    if (running) {
      const tick = () => run(() => post("/simulate"));
      tick();
      const timer = setInterval(tick, 1800);
      return () => clearInterval(timer);
    }
  }, [running]);
  const rows = data.rows,
    focus = rows.find((r) => r.id === id);
  const list = rows.filter(
    (r) =>
      (filter === "All" || filter === r.status) &&
      [r.account, r.id, r.product]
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
          ].map(([hash, name, Icon]) => (
            <a
              key={name}
              className={page === hash ? "active" : ""}
              href={hash || "#"}
            >
              <Icon />
              {name}
            </a>
          ))}
          <small className="ml-auto">
            {live ? "● Connected" : "Connecting…"}
          </small>
        </nav>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {page === "#shop" ? (
          <Shop data={data} run={run} />
        ) : page === "#model" ? (
          <>
            <h1>Model comparison</h1>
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
              LightGBM scores checkout orders. Scores of 25–74 require review
              and 75–100 stop checkout. Synthetic labels reflect assumptions
              about amount, device, location and recent activity.
            </p>
          </>
        ) : (
          <>
            <section className="flex flex-wrap gap-4 justify-between items-center">
              <div>
                <h1>Risk overview</h1>
                <p>Sandbox · Latest 300 transactions · Synthetic model</p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => run(() => post("/simulate?mode=spike"))}>
                  <Zap />
                  Simulate spike
                </button>
                <button className="primary" onClick={() => toggle(!running)}>
                  {running ? <Pause /> : <Play />}
                  {running ? "Pause" : "Start"} stream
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
                  placeholder="Search ID, name or item"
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
                        <td>{r.account}</td>
                        <td>#{r.id}</td>
                        <td>{r.product}</td>
                        <td>{money(r.amount)}</td>
                        <td>{r.risk}</td>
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
          FraudPulse 2.0 · Local sandbox{" "}
          <a href="/source.zip">Download project</a>
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
