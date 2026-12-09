// Надсилає текст у Telegram-чат кондитерської.
// Токен і ID чату беруться лише з налаштувань Netlify: TELEGRAM_TOKEN і CHAT_ID.
async function sendTelegram(text) {
  if (!process.env.TELEGRAM_TOKEN || !process.env.CHAT_ID) return { ok: false, reason: "not-configured" };
  const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.CHAT_ID, text: String(text).slice(0, 4000) }),
  });
  return { ok: r.ok, reason: r.ok ? "" : "telegram" };
}
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
module.exports = { sendTelegram, clean };
