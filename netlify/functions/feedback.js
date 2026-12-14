// A2: оцінка відповіді Тортеняти («Допомогло» / «Не допомогло»).
// Надсилає в Telegram лише питання, відповідь і оцінку: без імені й телефону.
// S11: не більше 10 оцінок на годину з однієї адреси, однакову оцінку підряд не пересилаємо.
// Якщо в Netlify є змінна FEEDBACK_CHAT_ID, оцінки йдуть в окремий чат, щоб не змішувались із замовленнями.
const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");
const { sendTelegram, clean } = require("../shared/telegram");

const last = new Map(); // адреса → остання надіслана оцінка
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
  const ip = ipOf(e);
  const text = (vote === "up" ? "👍 Тортеня допоміг" : "👎 Тортеня НЕ допоміг") + "\n\nПитання: " + q + "\nВідповідь: " + a;
  const now = Date.now(), prev = last.get(ip);
  if (prev && prev.text === text && now - prev.t < 60 * 60 * 1000) return json(200, origin, { ok: true, dup: true });
  if (!rateOk("fb:" + ip, 10, 60 * 60 * 1000)) return json(429, origin, { error: "too many" });
  last.set(ip, { text, t: now });
  if (last.size > 5000) last.clear();
  const r = await sendTelegram(text, process.env.FEEDBACK_CHAT_ID ? { chat_id: process.env.FEEDBACK_CHAT_ID } : undefined);
  return r.ok ? json(200, origin, { ok: true }) : json(502, origin, { error: "telegram" });
};
