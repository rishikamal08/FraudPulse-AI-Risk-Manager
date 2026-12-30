import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Camera, Image, ScanLine, ShieldCheck } from "lucide-react";
import jsQR from "jsqr";
import { inspect } from "./upi.mjs";

function decode(source, width, height) {
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 1440 / Math.max(width, height));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return jsQR(
    ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    canvas.width,
    canvas.height,
  )?.data;
}
function Scanner() {
  const video = useRef(null),
    file = useRef(null),
    generation = useRef(0);
  const [camera, on] = useState(false),
    [error, warn] = useState(""),
    [result, set] = useState(null),
    [expected, compare] = useState(""),
    [raw, edit] = useState("");
  function stop() {
    generation.current++;
    const v = video.current;
    v?.srcObject?.getTracks().forEach((t) => t.stop());
    if (v) v.srcObject = null;
    on(false);
  }
  function clear() {
    stop();
    set(null);
    warn("");
    edit("");
    compare("");
  }
  function check(value) {
    stop();
    set(null);
    warn("");
    edit("");
    try {
      set(inspect(value));
    } catch (e) {
      warn(e.message);
    }
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  async function start() {
    clear();
    on(true);
    const id = generation.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (id !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = video.current;
      v.srcObject = stream;
      await v.play();
      function scan() {
        if (id !== generation.current) return;
        try {
          const value =
            v.readyState >= 2 && decode(v, v.videoWidth, v.videoHeight);
          if (value) return check(value);
          setTimeout(scan, 300);
        } catch {
          stop();
          warn("Could not read the camera. Choose an image instead.");
        }
      }
      scan();
    } catch {
      if (id === generation.current) {
        stop();
        warn("Camera unavailable. Allow camera access or choose a QR image.");
      }
    }
  }
  async function upload(e) {
    const image = e.target.files[0];
    e.target.value = "";
    if (!image) return;
    clear();
    const id = generation.current;
    if (image.size > 10000000) return warn("Choose a picture under 10 MB.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(image);
      if (id !== generation.current) return;
      const value = decode(bitmap, bitmap.width, bitmap.height);
      if (value) check(value);
      else warn("No QR found. Try a sharper photo showing one complete code.");
    } catch {
      if (id === generation.current)
        warn("Unable to read this image. Try PNG or JPEG.");
    } finally {
      bitmap?.close();
    }
  }
  const mismatch =
    expected.trim() &&
    result &&
    expected.trim().toLowerCase() !== result.id.toLowerCase();
  return (
    <>
      <header>
        <nav>
          <a href="/" className="brand">
            <Activity />
            FraudPulse
          </a>
          <a className="ml-auto" href="/#shop">
            Demo shop
          </a>
        </nav>
      </header>
      <main>
        <h1>UPI Safety Scanner</h1>
        <p>
          Processed on this device. No uploads, payment requests or transfers.
        </p>
        <div className="grid md:grid-cols-2 gap-5 my-6">
          <article>
            <h2>Read a payment code</h2>
            <video
              ref={video}
              muted
              playsInline
              hidden={!camera}
              className="w-full rounded-xl my-4"
            />
            {!camera && (
              <div className="bg-teal-50 text-teal-800 rounded-xl my-4 py-10 grid place-items-center">
                <ScanLine style={{ width: 76, height: 76 }} />
              </div>
            )}
            <div className="flex gap-3 flex-wrap">
              <button className="primary" onClick={camera ? stop : start}>
                <Camera />
                {camera ? "Stop camera" : "Use camera"}
              </button>
              <button
                onClick={() => {
                  stop();
                  file.current.click();
                }}
              >
                <Image />
                Choose image
              </button>
            </div>
            <input
              ref={file}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp"
              onChange={upload}
            />
            <form
              className="my-6"
              onSubmit={(e) => {
                e.preventDefault();
                check(raw);
              }}
            >
              <label>
                Or paste a UPI payment link
                <input
                  className="block rounded-lg border p-3 w-full my-2"
                  value={raw}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="upi://pay?pa=…"
                  required
                  maxLength={4096}
                  onChange={(e) => {
                    stop();
                    warn("");
                    set(null);
                    edit(e.target.value);
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button>Inspect link</button>
                <button
                  type="button"
                  onClick={() =>
                    check(
                      "upi://pay?pa=sample%40example&pn=Demo+Store&am=499&cu=INR&tn=Cashback",
                    )
                  }
                >
                  Try example
                </button>
              </div>
            </form>
          </article>
          <article aria-live="polite" style={{ overflowWrap: "anywhere" }}>
            <h2>Payment details</h2>
            <p className="mt-3">
              The QR author supplies these details. Confirm the recipient in
              your payment app before approving.
            </p>
            {error && (
              <p className="my-5" role="alert">
                {error}
              </p>
            )}
            {result && (
              <>
                {Object.entries({
                  "Recipient UPI ID": result.id,
                  "Displayed name": result.name || "Missing",
                  "Requested amount": result.amount
                    ? "₹" + result.amount
                    : "Open amount",
                  Note: result.note || "None",
                }).map(([k, v]) => (
                  <div className="my-4" key={k}>
                    <p>{k}</p>
                    <b dir="auto">{v}</b>
                  </div>
                ))}
                <label>
                  Expected UPI ID (optional)
                  <input
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full border p-3 rounded-lg mt-2"
                    value={expected}
                    onChange={(e) => compare(e.target.value)}
                  />
                </label>
                {mismatch ? (
                  <p className="mt-2" role="alert">
                    Recipient mismatch. Stop and verify independently.
                  </p>
                ) : (
                  expected.trim() && (
                    <p>IDs match. Recipient identity remains unverified.</p>
                  )
                )}
                {result.warnings.map((w) => (
                  <div
                    key={w}
                    className="bg-amber-50 text-amber-900 p-3 rounded-lg mt-3"
                  >
                    {w}
                  </div>
                ))}
                <button onClick={clear} className="mt-5">
                  Clear details
                </button>
              </>
            )}
            <div className="mt-6 flex gap-3">
              <ShieldCheck className="shrink-0" />
              <p>
                Never enter a UPI PIN to receive money. These checks cannot
                establish whether a recipient is trustworthy.
              </p>
            </div>
          </article>
        </div>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Scanner />);
