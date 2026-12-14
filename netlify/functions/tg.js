// I11: натиски кнопок «Прийняти / Готово / Скасувати» під замовленнями в Telegram.
// Telegram сам надсилає сюди натиск (webhook). Вмикається один раз кнопкою в адмінці (вкладка «Новини», внизу).
// Захист: приймаємо лише запити з секретом, який знає тільки Telegram, і лише з нашого чату (CHAT_ID).
const { tgApi, webhookSecret } = require("../shared/telegram");

const LINE = "\n\n— Статус —";
const LABEL = { acc: "✅ Прийняв(ла)", done: "🎂 Готово", cancel: "✖️ Скасував(ла)" };
function kyivTime() {
  return new Intl.DateTimeFormat("uk-UA", { timeZone: "Europe/Kyiv", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }).format(exports._now ? exports._now() : new Date());
}
// Після «Прийняти» лишаються «Готово» і «Скасувати»; після «Готово» чи «Скасувати» кнопки зникають.
function keyboardAfter(action) {
  if (action === "acc") return { inline_keyboard: [[{ text: "🎂 Готово", callback_data: "done" }, { text: "✖️ Скасувати", callback_data: "cancel" }]] };
  return { inline_keyboard: [] };
}
function newText(old, action, who) {
  const i = old.indexOf(LINE);
  const body = i >= 0 ? old.slice(0, i) : old, hist = i >= 0 ? old.slice(i + LINE.length) : "";
  return (body + LINE + hist + "\n" + LABEL[action] + ": " + who + ", " + kyivTime()).slice(0, 4000);
}

exports.handler = async (e) => {
  if (e.httpMethod !== "POST") return { statusCode: 405, body: "" };
  const h = e.headers || {};
  if (!process.env.TELEGRAM_TOKEN || (h["x-telegram-bot-api-secret-token"] || "") !== webhookSecret()) return { statusCode: 403, body: "" };
  let u;
  try { u = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body || "", "base64").toString("utf8") : e.body || "{}"); } catch (x) { return { statusCode: 200, body: "" }; }
  const q = u.callback_query;
  if (!q || !q.message || !LABEL[q.data]) return { statusCode: 200, body: "" };
  if (String(q.message.chat && q.message.chat.id) !== String(process.env.CHAT_ID)) {
    await tgApi("answerCallbackQuery", { callback_query_id: q.id, text: "Ці кнопки працюють лише в чаті кондитерської." });
    return { statusCode: 200, body: "" };
  }
  const who = String([q.from && q.from.first_name, q.from && q.from.last_name].filter(Boolean).join(" ") || "хтось").slice(0, 40);
  await tgApi("answerCallbackQuery", { callback_query_id: q.id, text: LABEL[q.data] + ". Дякую, " + who + "!" });
  await tgApi("editMessageText", { chat_id: q.message.chat.id, message_id: q.message.message_id, text: newText(String(q.message.text || ""), q.data, who), reply_markup: keyboardAfter(q.data) });
  return { statusCode: 200, body: "" };
};
exports._newText = newText;
