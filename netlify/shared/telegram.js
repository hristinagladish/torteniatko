// Надсилає текст у Telegram-чат кондитерської.
// Токен і ID чату беруться лише з налаштувань Netlify: TELEGRAM_TOKEN і CHAT_ID.
// Q4: якщо Telegram не відповідає 10 секунд або відповідає помилкою, функція не «падає»,
// а повертає {ok:false}, і сайт показує людині зрозуміле повідомлення.
async function sendTelegram(text, opts) {
  if (!process.env.TELEGRAM_TOKEN || !process.env.CHAT_ID) return { ok: false, reason: "not-configured" };
  try {
    const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_TOKEN + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ chat_id: process.env.CHAT_ID, text: String(text).slice(0, 4000) }, opts || {})),
      signal: AbortSignal.timeout(10000),
    });
    return { ok: !!r.ok, reason: r.ok ? "" : "telegram" };
  } catch (x) {
    return { ok: false, reason: "timeout" };
  }
}
// I11: виклик будь-якого методу Telegram (редагувати повідомлення, відповісти на натиск кнопки, увімкнути webhook).
async function tgApi(method, body) {
  if (!process.env.TELEGRAM_TOKEN) return { ok: false, reason: "not-configured" };
  try {
    const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_TOKEN + "/" + method, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => ({}));
    return { ok: !!(r.ok && j.ok !== false), result: j.result, description: j.description };
  } catch (x) {
    return { ok: false, reason: "timeout" };
  }
}
// Секрет для webhook виводиться з токена бота, тож окрема змінна в Netlify не потрібна.
function webhookSecret() {
  return require("crypto").createHash("sha256").update("tt-webhook:" + (process.env.TELEGRAM_TOKEN || "")).digest("hex").slice(0, 48);
}
// Кнопки під новим замовленням.
const ORDER_BUTTONS = { inline_keyboard: [[{ text: "✅ Прийняти", callback_data: "acc" }, { text: "🎂 Готово", callback_data: "done" }, { text: "✖️ Скасувати", callback_data: "cancel" }]] };
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
module.exports = { sendTelegram, tgApi, webhookSecret, ORDER_BUTTONS, clean };
