// Приймає замовлення з сайту і пересилає його в Telegram.
// Сервер сам рахує суму за своїм прайсом (браузеру не довіряємо)
// і сам складає текст повідомлення.
// Токен бота і ID чату беруться лише з налаштувань Netlify:
// TELEGRAM_TOKEN і CHAT_ID. У код їх не вписуємо!

const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");

// Прайс: id з сайту -> [назва, ціна]. Має збігатися з меню на сайті (див. задачу P2).
const PRICES = {
  kava: ["Карамельна кава", 90], grusha: ["Груша", 180], malyna: ["Малина", 160], smorodyna: ["Смородина", 170],
  kokos: ["Кокос", 190], laym: ["Лайм", 160], mango: ["Манго", 170], fistashka: ["Фісташка", 140],
  m1: ["Макарон Апельсин", 79], m2: ["Макарон Ферреро Роше", 79], m3: ["Макарон Орео", 79], m4: ["Макарон Кока-кола", 79],
  m5: ["Макарон Кокос", 79], m6: ["Макарон Снікерс", 79], m7: ["Макарон Малина", 79],
  b1: ["Хліб Серіалє", 47], b2: ["Хліб Традиційний", 34], b3: ["Хліб Гарбузовий", 47], b4: ["Хліб Норд-лендер", 47],
  b5: ["Хліб Фітнес", 47], b6: ["Хліб Фромаж", 47], b7: ["Хліб З журавлиною", 47], b8: ["Хліб Житній", 43],
};
const LIMIT = 1000;
const TIME_RE = /^(1\d|2[0-1]|0?9):(00|30)$/;

const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

function kyivToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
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
    total += p[1] * q;
    lines.push("• " + p[0] + " × " + q + " = " + p[1] * q + " грн");
  }
  if (total > LIMIT) return { error: "Онлайн можна замовити до " + LIMIT + " грн за одне замовлення. Більше? Напишіть нам в Instagram або Facebook." };
  const name = clean(b.name, 60), phone = clean(b.phone, 25), date = clean(b.date, 10), time = clean(b.time, 5);
  const how = b.how === "taxi" ? "taxi" : b.how === "pickup" ? "pickup" : "";
  const address = clean(b.address, 200), comment = clean(b.comment, 500);
  if (name.length < 2) return { error: "Вкажіть ім’я." };
  if (phone.replace(/\D/g, "").length < 10) return { error: "Вкажіть номер телефону: мінімум 10 цифр." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < kyivToday()) return { error: "Оберіть дату, яка ще не минула." };
  if (!TIME_RE.test(time)) return { error: "Оберіть час отримання." };
  if (!how) return { error: "Оберіть: самовивіз чи таксі." };
  if (how === "taxi" && address.length < 5) return { error: "Вкажіть адресу, куди відправити таксі." };
  const text = "Нове замовлення «Тортенятко»\n\n" + lines.join("\n") + "\n\nРазом: " + total + " грн\n" +
    (how === "taxi" ? "🚕 ТАКСІ (ціну доставки узгодити з клієнтом)\nАдреса: " + address : "📍 САМОВИВІЗ") +
    "\nДата: " + date.split("-").reverse().join(".") + ", " + time + "\nІм’я: " + name + "\nТелефон: " + phone + (comment ? "\nКоментар: " + comment : "");
  return { text, total };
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
  const o = buildOrder(b);
  if (o.error) return json(400, origin, { error: o.error });
  if (!process.env.TELEGRAM_TOKEN || !process.env.CHAT_ID) return json(500, origin, { error: "Сервер замовлень не налаштований." });
  const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_TOKEN + "/sendMessage", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.CHAT_ID, text: o.text }),
  });
  return r.ok ? json(200, origin, { ok: true, total: o.total }) : json(502, origin, { error: "Telegram не відповів. Спробуйте ще раз." });
};
exports._buildOrder = buildOrder;
