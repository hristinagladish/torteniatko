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
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
module.exports = { sendTelegram, clean };
