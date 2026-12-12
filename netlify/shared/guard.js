// Спільний «охоронець» для функцій order і ask.
// 1) Приймаємо запити лише з наших сайтів (перевірка Origin).
// 2) Обмежуємо кількість запитів з однієї IP-адреси.
//    Лічильник живе в пам'яті функції: це простий захист від спаму,
//    а не ідеальний (після перезапуску функції він обнуляється).

const ALLOWED = [
  /^https:\/\/hristinagladish\.github\.io$/,
  /^https:\/\/(www\.)?torteniatko\.com\.ua$/, // власний домен (G2)
  /^https:\/\/tortenyatko\.netlify\.app$/,
  /^https:\/\/[a-z0-9-]+--tortenyatko\.netlify\.app$/, // попередні перегляди Netlify
  /^http:\/\/localhost(:\d+)?$/,
];

function originOf(e) {
  const h = e.headers || {};
  return h.origin || h.Origin || "";
}

// Власний домен (задача G2) додається без зміни коду: у Netlify змінна ALLOWED_ORIGINS,
// наприклад "https://tortenyatko.com.ua,https://www.tortenyatko.com.ua".
function extra() {
  return (process.env.ALLOWED_ORIGINS || "").split(",").map((x) => x.trim().replace(/\/$/, "")).filter((x) => /^https:\/\/[a-z0-9.-]+$/.test(x));
}

function allowed(origin) {
  return ALLOWED.some((re) => re.test(origin)) || extra().includes(origin);
}

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": allowed(origin) ? origin : "https://hristinagladish.github.io",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

const buckets = new Map();
// true, якщо ще можна; false, якщо забагато запитів за вікно часу
function rateOk(key, limit, windowMs) {
  const now = Date.now();
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) { buckets.set(key, list); return false; }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 5000) buckets.clear(); // щоб пам'ять не росла безкінечно
  return true;
}

function ipOf(e) {
  const h = e.headers || {};
  return h["x-nf-client-connection-ip"] || (h["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
}

function json(status, origin, obj) {
  return { statusCode: status, headers: { ...cors(origin), "content-type": "application/json" }, body: JSON.stringify(obj) };
}

module.exports = { originOf, allowed, cors, rateOk, ipOf, json, _reset: () => buckets.clear() };
