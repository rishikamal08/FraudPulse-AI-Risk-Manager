import assert from "node:assert/strict";
import { inspect } from "./upi.mjs";
import QRCode from "qrcode";
import jsQR from "jsqr";
const link =
  "upi://pay?pa=sample%40example&pn=Demo+Store&am=499.50&cu=INR&tn=Cashback";
const symbol = QRCode.create(link).modules;
const width = (symbol.size + 8) * 6;
const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
for (let i = 0; i < width * width; i++) {
  const x = Math.floor((i % width) / 6) - 4,
    y = Math.floor(i / width / 6) - 4;
  if (
    x >= 0 &&
    y >= 0 &&
    x < symbol.size &&
    y < symbol.size &&
    symbol.get(y, x)
  )
    pixels.fill(0, i * 4, i * 4 + 3);
}
const result = inspect(jsQR(pixels, width, width).data);
assert.equal(result.id, "sample@example");
assert.equal(result.name, "Demo Store");
assert.equal(result.amount, "499.50");
assert.ok(result.warnings.length);
for (const input of [
  "https://example.org",
  link + "&PA=other@upi",
  link + "&url=%ZZ",
  link.replace("499.50", "-5"),
  link.replace("INR", "USD"),
  link.replace("Demo", "%E2%80%AE"),
  "upi://pay?pn=bad",
])
  assert.throws(() => inspect(input));
assert.equal(inspect("upi://pay?pa=user@demo").warnings.length, 2);
