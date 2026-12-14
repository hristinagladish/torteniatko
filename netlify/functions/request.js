// I1: запит на торт чи святковий набір (без оплати, лише запит).
// Приходить у Telegram з позначкою «ВЕЛИКЕ ЗАМОВЛЕННЯ», далі з покупцем домовляються особисто.
const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");
const { captchaOk, CAPTCHA_ERROR } = require("../shared/captcha");
const { phoneOk, PHONE_ERROR } = require("../shared/phone");
const { sendTelegram, ensureWebhook, ORDER_BUTTONS, clean } = require("../shared/telegram");

function kyivToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function buildRequest(b) {
  if (!b || typeof b !== "object") return { error: "Порожній запит." };
  const name = clean(b.name, 60), phone = clean(b.phone, 25), date = clean(b.date, 10);
  const what = clean(b.what, 60), guests = clean(b.guests, 10), wishes = clean(b.wishes, 1000);
  if (name.length < 2) return { error: "Вкажіть ім’я." };
  if (!phoneOk(phone)) return { error: PHONE_ERROR };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < kyivToday()) return { error: "Оберіть дату свята, яка ще не минула." };
  // O10: не далі ніж на рік наперед
  const max = new Date(kyivToday() + "T12:00:00Z"); max.setUTCDate(max.getUTCDate() + 365);
  if (date > max.toISOString().slice(0, 10)) return { error: "Дата свята задалеко: можна не далі ніж на рік наперед." };
  if (!what) return { error: "Оберіть, що хочете замовити." };
  if (wishes.length < 5) return { error: "Розкажіть коротко про побажання." };
  const text = "🎂 ВЕЛИКЕ ЗАМОВЛЕННЯ (запит з сайту)\n\nЩо: " + what + "\nДата свята: " + date.split("-").reverse().join(".") +
    (guests ? "\nГостей: " + guests : "") + "\nПобажання: " + wishes + "\n\nІм’я: " + name + "\nТелефон: " + phone +
    "\n\nЗв’яжіться з клієнтом, щоб узгодити деталі й ціну.";
  return { text };
}

exports.handler = async (e) => {
  const origin = originOf(e);
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(origin), body: "" };
  if (e.httpMethod !== "POST") return json(405, origin, { error: "Method Not Allowed" });
  if (!allowed(origin)) return json(403, origin, { error: "Запити приймаємо лише з нашого сайту." });
  if ((e.body || "").length > 6000) return json(413, origin, { error: "Задовгий запит." });
  let b;
  try { b = JSON.parse(e.body || "{}"); } catch (x) { return json(400, origin, { error: "Помилка в даних запиту." }); }
  if (b && b.website) return json(200, origin, { ok: true }); // пастка для ботів
  if (!rateOk("req:" + ipOf(e), 3, 30 * 60 * 1000)) return json(429, origin, { error: "Забагато спроб. Спробуйте пізніше або напишіть нам в Instagram." });
  if (!(await captchaOk(b.captcha, ipOf(e)))) return json(403, origin, { error: CAPTCHA_ERROR });
  const o = buildRequest(b);
  if (o.error) return json(400, origin, { error: o.error });
  const r = await sendTelegram(o.text, { reply_markup: ORDER_BUTTONS });
  if (r.ok) await ensureWebhook((e.headers || {}).host).catch(() => {}); // щоб кнопки «Прийняти / Готово» працювали
  return r.ok ? json(200, origin, { ok: true }) : json(502, origin, { error: "Не вдалося надіслати. Напишіть нам в Instagram або Facebook." });
};
