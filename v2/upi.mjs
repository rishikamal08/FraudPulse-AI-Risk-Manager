// Inspect the payload without opening it or resolving any embedded links.
export function inspect(raw) {
  if (raw.length > 4096 || /[\p{Cc}\p{Cf}]/u.test(raw))
    throw Error("Invalid or oversized QR payload.");
  const text = raw.trim();
  if (!/^upi:\/\/pay\?/i.test(text) || text.includes("#"))
    throw Error("Only UPI payment codes are supported. No link was opened.");
  const fields = new Map();
  for (const item of text.slice(10).split("&")) {
    const i = item.indexOf("=");
    if (i <= 0) throw Error("Malformed payment details.");
    const key = item.slice(0, i).toLowerCase();
    if (!/^[a-z0-9._-]+$/.test(key) || fields.has(key))
      throw Error(
        "Ambiguous or repeated payment fields. Request a new QR code.",
      );
    let value;
    try {
      value = decodeURIComponent(item.slice(i + 1).replace(/\+/g, " "));
    } catch {
      throw Error("Invalid text encoding in this code.");
    }
    if (/[\p{Cc}\p{Cf}]/u.test(value))
      throw Error("Hidden control characters detected. Request a new QR code.");
    fields.set(key, value);
  }
  const id = fields.get("pa"),
    name = fields.get("pn"),
    note = fields.get("tn"),
    amount = fields.get("am");
  if (!/^[a-z0-9._-]{1,128}@[a-z0-9.-]{1,64}$/i.test(id || ""))
    throw Error("Missing or unsupported recipient UPI ID.");
  if (fields.has("cu") && fields.get("cu") !== "INR")
    throw Error("Only INR payment codes are supported.");
  if (
    amount !== undefined &&
    (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
  )
    throw Error(
      "Invalid or unsupported amount. Confirm the price independently.",
    );
  const warnings = [];
  if (!name?.trim()) warnings.push("No recipient name provided.");
  if (!amount)
    warnings.push(
      "The amount is open. Confirm the exact amount before paying.",
    );
  if (
    /refund|cashback|reward|prize|receive|lottery|cash back|verification|रिफंड|इनाम/i.test(
      [name, note].join(" "),
    )
  )
    warnings.push(
      "The text suggests a reward or incoming money. Approving a payment sends money.",
    );
  if (
    fields.has("url") ||
    /https?:|www\./i.test([...fields.values()].join(" "))
  )
    warnings.push(
      "This code includes a link. Do not follow payment instructions from unknown sites.",
    );
  return { id, name, note, amount, warnings };
}
