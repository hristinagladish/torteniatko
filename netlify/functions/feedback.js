// A2: оцінка відповіді Тортеняти («Допомогло» / «Не допомогло»).
// Надсилає в Telegram лише питання, відповідь і оцінку: без імені й телефону.
const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");
const { sendTelegram, clean } = require("../shared/telegram");

exports.handler = async (e) => {
  const origin = originOf(e);
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(origin), body: "" };
  if (e.httpMethod !== "POST") return json(405, origin, { error: "Method Not Allowed" });
  if (!allowed(origin)) return json(403, origin, { error: "forbidden" });
  if ((e.body || "").length > 4000) return json(413, origin, { error: "too long" });
  let b;
  try { b = JSON.parse(e.body || "{}"); } catch (x) { return json(400, origin, { error: "bad request" }); }
  const vote = b.vote === "up" ? "up" : b.vote === "down" ? "down" : "";
  const q = clean(b.q, 300), a = clean(b.a, 600);
  if (!vote || !q || !a) return json(400, origin, { error: "bad request" });
  if (!rateOk("fb:" + ipOf(e), 30, 60 * 60 * 1000)) return json(429, origin, { error: "too many" });
  const text = (vote === "up" ? "👍 Тортеня допоміг" : "👎 Тортеня НЕ допоміг") + "\n\nПитання: " + q + "\nВідповідь: " + a;
  const r = await sendTelegram(text);
  return r.ok ? json(200, origin, { ok: true }) : json(502, origin, { error: "telegram" });
};
