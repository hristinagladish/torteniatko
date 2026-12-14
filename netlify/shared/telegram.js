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
// I11: Telegram має знати, куди надсилати натиски кнопок (webhook). Вмикаємо це само при новому замовленні,
// щоб кнопки працювали навіть без натиску в адмінці. Перевіряємо раз на годину в межах одного запуску сервера.
let hookChecked = 0;
function hookUrl(host) {
  const h = String(host || "").replace(/[^a-z0-9.\-:]/gi, "");
  return h && !/localhost|127\.0\.0\.1/.test(h) ? "https://" + h + "/.netlify/functions/tg" : "";
}
async function ensureWebhook(host, force) {
  const url = hookUrl(host);
  if (!url || !process.env.TELEGRAM_TOKEN) return { ok: false, reason: "no-host" };
  if (!force && Date.now() - hookChecked < 60 * 60 * 1000) return { ok: true, cached: true };
  const info = await tgApi("getWebhookInfo", {});
  const cur = info.ok && info.result ? info.result : {};
  if (!force && cur.url === url && (cur.allowed_updates || []).includes("callback_query")) { hookChecked = Date.now(); return { ok: true, url, info: cur }; }
  const r = await tgApi("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["callback_query"] });
  if (r.ok) hookChecked = Date.now();
  return { ok: r.ok, url, description: r.description };
}
// Кнопки під новим замовленням.
const ORDER_BUTTONS = { inline_keyboard: [[{ text: "✅ Прийняти", callback_data: "acc" }, { text: "🎂 Готово", callback_data: "done" }, { text: "✖️ Скасувати", callback_data: "cancel" }]] };
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
module.exports = { sendTelegram, tgApi, webhookSecret, ensureWebhook, ORDER_BUTTONS, clean, _resetHook: () => { hookChecked = 0; } };
