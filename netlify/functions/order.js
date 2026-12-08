// Вставте токен бота між лапками, якщо не користуєтесь змінною TELEGRAM_TOKEN на Netlify:
const TOKEN = "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
exports.handler = async (e) => {
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (e.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: "Method Not Allowed" };
  let text;
  try { text = String(JSON.parse(e.body).text || "").slice(0, 3500); } catch (x) { return { statusCode: 400, headers: CORS, body: "Bad request" }; }
  if (!text) return { statusCode: 400, headers: CORS, body: "Empty" };
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN || TOKEN}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.CHAT_ID || "-5457063165", text })
  });
  return { statusCode: r.ok ? 200 : 502, headers: CORS, body: r.ok ? "ok" : "telegram error" };
};
