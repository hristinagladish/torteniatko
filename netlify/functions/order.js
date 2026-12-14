// Приймає замовлення з сайту і пересилає його в Telegram.
// Сервер сам рахує суму за своїм прайсом (браузеру не довіряємо)
// і сам складає текст повідомлення.
// Токен бота і ID чату беруться лише з налаштувань Netlify:
// TELEGRAM_TOKEN і CHAT_ID. У код їх не вписуємо!

const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");
const { captchaOk, CAPTCHA_ERROR } = require("../shared/captcha");
const { phoneOk, PHONE_ERROR } = require("../shared/phone");
const { sendTelegram, ensureWebhook, ORDER_BUTTONS } = require("../shared/telegram");

// Прайс береться з menu.js: це єдине місце з цінами (задача P2).
const MENU = require("../../menu.js");
const PRICES = {};
// У Telegram біля назви видно, що це: «Апельсин (макарон)», «Фромаж (хліб)», «Груша (десерт)».
const KIND = { desserts: "десерт", sweets: "десерт", macarons: "макарон", bread: "хліб" };
MENU.all().forEach((x) => { PRICES[x.id] = [x.name + " (" + (KIND[x.cat] || MENU.cats[x.cat] || "") + ")", x.price, !!x.off]; });
const LIMIT = MENU.limit;
// O6: ті самі правила часу, що й на сайті: з 9:00 до 20:30 кожні пів години,
// а на сьогодні щонайменше за годину від теперішнього київського часу.
const FIRST = 9 * 60, LAST = 20 * 60 + 30, LEAD = 60;
function slotMinutes(t) {
  const m = /^(\d{1,2}):(00|30)$/.exec(t);
  if (!m) return -1;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= FIRST && v <= LAST ? v : -1;
}

const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

// O4: короткий номер замовлення, наприклад 0912-347 (день, місяць і 3 випадкові цифри)
function orderNumber() {
  const d = kyivToday();
  return d.slice(8, 10) + d.slice(5, 7) + "-" + String(Math.floor(100 + Math.random() * 900));
}

// O10: онлайн-замовлення не далі ніж на 60 днів наперед
const MAX_DAYS = 60;
function addDays(d, n) { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
function kyivToday() {
  return kyivNow().date;
}
function kyivNow() {
  const o = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(exports._now ? exports._now() : new Date()).forEach((x) => { o[x.type] = x.value; });
  return { date: o.year + "-" + o.month + "-" + o.day, min: Number(o.hour) * 60 + Number(o.minute) };
}

// Перевіряє дані й повертає {error} або {text, total}
function buildOrder(b) {
  if (!b || typeof b !== "object") return { error: "Порожнє замовлення." };
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) return { error: "Оберіть хоча б одну позицію." };
  const lines = [];
  let total = 0;
  for (const it of b.items) {
    const p = PRICES[it && it.id];
    const q = Number(it && it.q);
    if (!p || !Number.isInteger(q) || q < 1 || q > 50) return { error: "У кошику є товар, якого немає в меню. Оновіть сторінку й спробуйте ще раз." };
    if (p[2]) return { error: "«" + p[0] + "» тимчасово немає. Приберіть його з кошика, будь ласка." };
    total += p[1] * q;
    lines.push("• " + p[0] + " × " + q + " = " + p[1] * q + " грн");
  }
  if (total > LIMIT) return { error: "Онлайн можна замовити до " + LIMIT + " грн за одне замовлення. Більше? Напишіть нам в Instagram або Facebook." };
  const name = clean(b.name, 60), phone = clean(b.phone, 25), date = clean(b.date, 10), time = clean(b.time, 5);
  const how = b.how === "taxi" ? "taxi" : b.how === "pickup" ? "pickup" : "";
  const address = clean(b.address, 200), comment = clean(b.comment, 500);
  const gift = b.pack === "gift";
  if (name.length < 2) return { error: "Вкажіть ім’я." };
  if (!phoneOk(phone)) return { error: PHONE_ERROR };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < kyivToday()) return { error: "Оберіть дату, яка ще не минула." };
  if (date > addDays(kyivToday(), MAX_DAYS)) return { error: "Онлайн можна замовити не далі ніж на 60 днів наперед. На дальшу дату зателефонуйте нам: 063 725 91 30." };
  const tm = slotMinutes(time);
  if (tm < 0) return { error: "Оберіть час отримання з 9:00 до 20:30." };
  const now = kyivNow();
  // I9: святковий графік з menu.js (адмінка): зачинено або інші години
  const sp = (MENU.special || []).find((x) => x.date === date);
  const nice = date.split("-").reverse().join(".");
  if (sp && sp.closed) return { error: nice + " ми не працюємо" + (sp.note ? " (" + sp.note + ")" : "") + ". Оберіть, будь ласка, іншу дату." };
  if (sp && sp.from && sp.to) {
    const hm = (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
    if (tm < hm(sp.from) || tm > hm(sp.to) - 30) return { error: nice + " працюємо з " + sp.from + " до " + sp.to + (sp.note ? " (" + sp.note + ")" : "") + ". Оберіть час до " + String(Math.floor((hm(sp.to) - 30) / 60)) + ":" + String((hm(sp.to) - 30) % 60).padStart(2, "0") + "." };
  }
  if (date === now.date && tm < now.min + LEAD) return { error: "На сьогодні можна обрати час щонайменше за годину від зараз." };
  if (!how) return { error: "Оберіть: самовивіз чи таксі." };
  if (how === "taxi" && address.length < 5) return { error: "Вкажіть адресу, куди відправити таксі." };
  const number = orderNumber();
  const text = "Нове замовлення №" + number + " «Тортенятко»\n\n" + lines.join("\n") + "\n\nРазом: " + total + " грн\n" +
    (how === "taxi" ? "🚕 ТАКСІ (ціну доставки узгодити з клієнтом)\nАдреса: " + address : "📍 САМОВИВІЗ") +
    (gift ? "\n🎁 ПОДАРУНКОВЕ ПАКУВАННЯ: зателефонуйте клієнту, щоб уточнити деталі" : "\n📦 Пакування: звичайне") +
    "\nДата: " + date.split("-").reverse().join(".") + ", " + time + "\nІм’я: " + name + "\nТелефон: " + phone + (comment ? "\nКоментар: " + comment : "");
  return { text, total, number };
}

exports.handler = async (e) => {
  const origin = originOf(e);
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(origin), body: "" };
  if (e.httpMethod !== "POST") return json(405, origin, { error: "Method Not Allowed" });
  if (!allowed(origin)) return json(403, origin, { error: "Замовлення приймаємо лише з нашого сайту." });
  if ((e.body || "").length > 8000) return json(413, origin, { error: "Задовге замовлення." });
  let b;
  try { b = JSON.parse(e.body || "{}"); } catch (x) { return json(400, origin, { error: "Помилка в даних замовлення." }); }
  // Пастка для ботів: людина не бачить поле website, бот його заповнює.
  if (b && b.website) return json(200, origin, { ok: true });
  if (!rateOk("order:" + ipOf(e), 5, 10 * 60 * 1000)) return json(429, origin, { error: "Забагато спроб. Спробуйте за кілька хвилин або напишіть нам в Instagram." });
  if (!(await captchaOk(b.captcha, ipOf(e)))) return json(403, origin, { error: CAPTCHA_ERROR });
  const o = buildOrder(b);
  if (o.error) return json(400, origin, { error: o.error });
  if (!process.env.TELEGRAM_TOKEN || !process.env.CHAT_ID) return json(500, origin, { error: "Сервер замовлень не налаштований." });
  const r = await sendTelegram(o.text, { reply_markup: ORDER_BUTTONS });
  if (r.ok) await ensureWebhook((e.headers || {}).host).catch(() => {}); // щоб кнопки «Прийняти / Готово» працювали
  return r.ok ? json(200, origin, { ok: true, total: o.total, number: o.number })
    : json(502, origin, { error: "Не вдалося надіслати замовлення. Спробуйте ще раз або напишіть нам в Instagram чи Facebook." });
};
exports._buildOrder = buildOrder;
