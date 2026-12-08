// Вставте токен бота між лапками, якщо не користуєтесь змінною TELEGRAM_TOKEN на Netlify:
const TOKEN = "";
exports.handler = async (e) => {
  if (e.httpMethod !== "POST") return { statusCode: 405, body: "Method Not Allowed" };
  let text;
  try { text = String(JSON.parse(e.body).text || "").slice(0, 3500); } catch (x) { return { statusCode: 400, body: "Bad request" }; }
  if (!text) return { statusCode: 400, body: "Empty" };
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN || TOKEN}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.CHAT_ID || "-5457063165", text })
  });
  return { statusCode: r.ok ? 200 : 502, body: r.ok ? "ok" : "telegram error" };
};
