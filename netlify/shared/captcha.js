// S10: перевірка «я не робот» Cloudflare Turnstile на сервері.
// Секретний ключ лише в Netlify: змінна TURNSTILE_SECRET (у код його не вписуємо!).
// Поки змінної немає, перевірка вимкнена, і форми працюють як раніше.
// Після додавання чи зміни TURNSTILE_SECRET сервер треба перезібрати.
// Якщо Cloudflare не відповідає, замовлення не губимо: пропускаємо (захищають ще пастка й ліміт запитів).
const HOSTS = ["torteniatko.com.ua", "www.torteniatko.com.ua", "hristinagladish.github.io", "localhost", "127.0.0.1"];
function hostOk(h) {
  const extra = String(process.env.TURNSTILE_HOSTS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return HOSTS.concat(extra).includes(String(h).toLowerCase());
}
async function captchaOk(token, ip) {
  if (!process.env.TURNSTILE_SECRET) return true;
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: token });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return true;
    const j = await r.json();
    if (j.success !== true) return false;
    // S13: «пропуск» має бути виданий саме на нашому сайті, а не на чужому з тим самим віджетом.
    return !j.hostname || hostOk(j.hostname);
  } catch (x) {
    return true;
  }
}
const CAPTCHA_ERROR = "Не вдалося перевірити, що ви не робот. Оновіть сторінку й спробуйте ще раз або напишіть нам в Instagram.";
module.exports = { captchaOk, hostOk, CAPTCHA_ERROR };
