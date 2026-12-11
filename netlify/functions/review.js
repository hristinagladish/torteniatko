// Новий відгук із сайту (задача I2). Не публікується сам: спершу приходить у Telegram на перевірку.
// Якщо відгук гарний і справжній, його додають у reviews.js, і він з'являється на сайті.
const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");
const { captchaOk, CAPTCHA_ERROR } = require("../shared/captcha");
const { sendTelegram, clean } = require("../shared/telegram");

const LIKES = ["Десерти", "Макарони", "Хліб", "Торти", "Кава", "Атмосфера", "Персонал", "Тортеня"];

// Посилання на адмінку з уже заповненим відгуком (дані в частині після #, на сервер вони не йдуть).
const ADMIN_URL = process.env.ADMIN_URL || "https://hristinagladish.github.io/torteniatko/admin.html";
function publishLink(r) {
  return ADMIN_URL + "#rv=" + Buffer.from(JSON.stringify(r), "utf8").toString("base64url");
}

function buildReview(b) {
  if (!b || typeof b !== "object") return { error: "Порожній відгук." };
  const name = clean(b.name, 40), text = clean(b.text, 800), stars = Number(b.stars);
  if (name.length < 2) return { error: "Вкажіть, будь ласка, ваше ім’я." };
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { error: "Поставте оцінку від 1 до 5 тортиків." };
  if (text.length < 10) return { error: "Напишіть кілька слів про свої враження (хоча б 10 букв)." };
  const likes = Array.isArray(b.likes) ? b.likes.filter((x) => LIKES.includes(x)).slice(0, LIKES.length) : [];
  const t = "🎂".repeat(stars) + "▫️".repeat(5 - stars) + " Новий відгук із сайту (на перевірку)\n\nІм’я: " + name +
    "\nОцінка: " + stars + " з 5" + (likes.length ? "\nСподобалось: " + likes.join(", ") : "") + "\nВідгук: " + text +
    "\n\nПодобається? Опублікувати на сайті одним натиском: " + publishLink({ name, stars, likes, text });
  return { text: t, stars };
}

exports._buildReview = buildReview;
exports.handler = async (e) => {
  const origin = originOf(e);
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(origin), body: "" };
  if (e.httpMethod !== "POST") return json(405, origin, { error: "Method Not Allowed" });
  if (!allowed(origin)) return json(403, origin, { error: "Відгуки приймаємо лише з нашого сайту." });
  if ((e.body || "").length > 4000) return json(413, origin, { error: "Задовгий відгук." });
  let b;
  try { b = JSON.parse(e.body || "{}"); } catch (x) { return json(400, origin, { error: "Помилка в даних відгуку." }); }
  if (b && b.website) return json(200, origin, { ok: true }); // пастка для ботів
  if (!rateOk("rev:" + ipOf(e), 3, 60 * 60 * 1000)) return json(429, origin, { error: "Забагато відгуків за годину. Спробуйте пізніше." });
  if (!(await captchaOk(b.captcha, ipOf(e)))) return json(403, origin, { error: CAPTCHA_ERROR });
  const o = buildReview(b);
  if (o.error) return json(400, origin, { error: o.error });
  const r = await sendTelegram(o.text);
  return r.ok ? json(200, origin, { ok: true }) : json(502, origin, { error: "Не вдалося надіслати. Спробуйте ще раз." });
};
