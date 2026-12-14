// Адмінка «Тортенятка»: зміни меню, новин і відгуків без коду.
//
// Як це працює:
// 1) На сторінці admin.html власник входить через Google. Google видає підписаний «квиток» (ID token).
// 2) Ця функція перевіряє квиток у самого Google і пускає лише пошти зі списку ADMIN_EMAILS.
// 3) Зміни записуються у файли menu.js, news.js чи reviews.js у репозиторії GitHub.
//    GitHub Pages за хвилину-дві оновлює сайт.
//
// Налаштування в Netlify (Site configuration → Environment variables). У код їх НЕ вписуємо:
//   GOOGLE_CLIENT_ID  ідентифікатор входу Google (…apps.googleusercontent.com)
//   ADMIN_EMAILS      пошти, яким можна в адмінку, через кому
//   GITHUB_TOKEN      ключ GitHub з правом змінювати лише цей репозиторій (Contents: Read and write)
//   GITHUB_REPO       необов'язково, за замовчуванням hristinagladish/torteniatko
//   GITHUB_BRANCHES   необов'язково, за замовчуванням "main,api" (гілки, яких немає, пропускаються)
// Після зміни цих змінних сервер треба перезібрати: Netlify бачить нові значення лише в новій збірці.

const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");
const { readData, writeData } = require("../shared/datafile");

const FILES = { menu: "menu.js", news: "news.js", reviews: "reviews.js", gallery: "gallery.js" };
const NAMES = { menu: "меню", news: "новини", reviews: "відгуки", gallery: "галерею" };
const repo = () => process.env.GITHUB_REPO || "hristinagladish/torteniatko";
const branches = () => (process.env.GITHUB_BRANCHES || "main,api").split(",").map((x) => x.trim()).filter(Boolean);
const admins = () => (process.env.ADMIN_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

// ---------- Вхід через Google ----------
const seen = new Map(); // токен → {email, exp}, щоб не питати Google на кожен натиск
async function verify(token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) return { error: "Увійдіть через Google." };
  if (!process.env.GOOGLE_CLIENT_ID || !admins().length) return { error: "Адмінка ще не налаштована: немає GOOGLE_CLIENT_ID або ADMIN_EMAILS." };
  const now = Math.floor(Date.now() / 1000);
  const c = seen.get(token);
  if (c && c.exp > now) return c;
  let info;
  try {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { error: "Вхід застарів. Увійдіть через Google ще раз.", relogin: true };
    info = await r.json();
  } catch (x) {
    return { error: "Google зараз не відповідає. Спробуйте за хвилину." };
  }
  const email = String(info.email || "").toLowerCase();
  if (info.aud !== process.env.GOOGLE_CLIENT_ID) return { error: "Цей вхід не для нашої адмінки.", relogin: true };
  if (!["accounts.google.com", "https://accounts.google.com"].includes(info.iss)) return { error: "Незнайомий вхід.", relogin: true };
  if (!(info.email_verified === true || info.email_verified === "true")) return { error: "Пошта Google не підтверджена." };
  if (!(Number(info.exp) > now)) return { error: "Вхід застарів. Увійдіть через Google ще раз.", relogin: true };
  if (!admins().includes(email)) return { error: "Пошта " + email + " не має доступу до адмінки.", denied: true };
  const ok = { email, name: String(info.given_name || info.name || "").slice(0, 40), exp: Number(info.exp) };
  if (seen.size > 200) seen.clear();
  seen.set(token, ok);
  return ok;
}

// ---------- GitHub ----------
async function gh(path, opt) {
  if (!process.env.GITHUB_TOKEN) throw new Error("Немає GITHUB_TOKEN у налаштуваннях Netlify.");
  const r = await fetch("https://api.github.com/repos/" + repo() + path, Object.assign({
    headers: { Authorization: "Bearer " + process.env.GITHUB_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "tortenyatko-admin", "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
  }, opt || {}));
  const body = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { status: r.status, body };
}
async function getFile(path, branch) {
  const r = await gh("/contents/" + encodeURI(path) + "?ref=" + encodeURIComponent(branch));
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Error("GitHub не віддав " + path + " (" + r.status + ").");
  return { sha: r.body.sha, text: Buffer.from(r.body.content || "", "base64").toString("utf8") };
}
async function putFile(path, branch, text, sha, message, b64) {
  const r = await gh("/contents/" + encodeURI(path), {
    method: "PUT",
    body: JSON.stringify({ message, branch, sha: sha || undefined, content: b64 || Buffer.from(text, "utf8").toString("base64"),
      committer: { name: "Адмінка Тортенятка", email: "admin@tortenyatko.invalid" } }),
  });
  if (r.status === 409) throw new Error("Хтось щойно змінив цей файл. Оновіть сторінку адмінки й спробуйте ще раз.");
  if (r.status !== 200 && r.status !== 201) throw new Error("GitHub не зберіг " + path + " (" + r.status + ").");
}
async function branchExists(b) {
  const r = await gh("/branches/" + encodeURIComponent(b));
  return r.status === 200;
}

// ---------- Перевірка даних ----------
const NO_TAGS = /[<>]/;
const str = (v, min, max, label) => {
  const s = String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (s.length < min || s.length > max) throw new Error(label + ": від " + min + " до " + max + " символів.");
  if (NO_TAGS.test(s)) throw new Error(label + ": не можна використовувати знаки < і >.");
  return s;
};
const IMG_RE = /^[a-z0-9][a-z0-9-]{0,40}(\.(jpg|webp))?$/;
const img = (v, label) => {
  const s = String(v || "").trim();
  if (s && !IMG_RE.test(s)) throw new Error(label + ": неправильна назва фото.");
  return s;
};
const bool = (v) => v === true;

// I9: святковий графік. Минулі дні прибираємо самі, щоб список не ріс.
const HM_RE = /^([01]\d|2[0-3]):(00|30)$/;
function checkSpecial(list) {
  if (list == null) return [];
  if (!Array.isArray(list) || list.length > 40) throw new Error("Святковий графік: до 40 днів.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(new Date());
  const seen = new Set();
  return list.map((x, i) => {
    const where = "Святковий графік, день " + (i + 1);
    const date = String(x && x.date || "");
    if (!/^20\d\d-\d\d-\d\d$/.test(date) || isNaN(Date.parse(date))) throw new Error(where + ": оберіть дату.");
    if (seen.has(date)) throw new Error(where + ": " + date.split("-").reverse().join(".") + " уже є в списку.");
    seen.add(date);
    const o = { date };
    if (x.closed === true) o.closed = true;
    else {
      const from = String(x.from || ""), to = String(x.to || "");
      if (!HM_RE.test(from) || !HM_RE.test(to) || from >= to || from < "09:00" || to > "21:00") throw new Error(where + ": години роботи мають бути між 9:00 і 21:00 (кратні 30 хвилинам), «з» раніше за «до».");
      o.from = from; o.to = to;
    }
    const note = str(x.note, 0, 60, where + " (пояснення)");
    if (note) o.note = note;
    return o;
  }).filter((o) => o.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1));
}
function checkMenu(d, old) {
  if (!d || typeof d !== "object") throw new Error("Порожнє меню.");
  const out = { limit: old.limit, cats: old.cats, prefix: old.prefix };
  const ids = new Set();
  for (const c of ["desserts", "sweets", "macarons", "bread"]) {
    const list = d[c] == null && c === "sweets" ? [] : d[c];
    const cname = (old.cats && old.cats[c]) || (c === "sweets" ? "Десерти" : c);
    if (!Array.isArray(list) || list.length > 60) throw new Error(cname + ": неправильний список.");
    out[c] = list.map((x, i) => {
      const where = cname + ", позиція " + (i + 1);
      const id = String(x && x.id || "");
      if (!/^[a-z0-9-]{1,24}$/.test(id)) throw new Error(where + ": неправильний код товару.");
      if (ids.has(id)) throw new Error(where + ": код «" + id + "» уже є в меню.");
      ids.add(id);
      const price = Number(x.price);
      if (!Number.isInteger(price) || price < 0 || price > 5000 || (price === 0 && x.off !== true)) throw new Error(where + ": ціна має бути цілим числом від 1 до 5000 грн (0 можна лише з позначкою «немає в наявності»).");
      const o = { id, name: str(x.name, 1, 40, where + " (назва)"), price, img: img(x.img, where), desc: str(x.desc, 0, 200, where + " (опис)") };
      if (!o.img) throw new Error(where + ": додайте фото.");
      if (bool(x.off)) o.off = true;
      if (c === "desserts" && bool(x.hit)) o.hit = true;
      return o;
    });
  }
  if (!out.desserts.length && !out.sweets.length && !out.macarons.length && !out.bread.length) throw new Error("Меню не може бути зовсім порожнім.");
  out.special = checkSpecial(d.special);
  return out;
}

const IG_RE = /^https:\/\/(www\.)?instagram\.com\/(p|reel|reels)\/[A-Za-z0-9_-]{5,40}\/?(\?.*)?$/;
const FB_RE = /^https:\/\/(www\.|m\.)?facebook\.com\/[A-Za-z0-9_.\/?=&%-]{2,200}$/;
function checkNews(d) {
  if (!d || typeof d !== "object") throw new Error("Порожні новини.");
  const out = { banner: str(d.banner, 0, 80, "Рядок угорі сайту") };
  const fb = String(d.facebook || "").trim();
  if (fb && !FB_RE.test(fb)) throw new Error("Facebook: вставте адресу сторінки, що починається з https://www.facebook.com/");
  out.facebook = fb;
  if (!Array.isArray(d.instagram) || d.instagram.length > 12) throw new Error("Instagram: не більше 12 дописів.");
  out.instagram = d.instagram.map((u) => {
    const s = String(u || "").trim().replace(/\?.*$/, "");
    if (!IG_RE.test(s)) throw new Error("Instagram: «" + s.slice(0, 60) + "» не схоже на посилання на допис чи рілс.");
    return s.replace("/reels/", "/reel/").replace(/\/?$/, "/");
  });
  if (!Array.isArray(d.items) || d.items.length > 40) throw new Error("Новин забагато (до 40).");
  const ids = new Set();
  out.items = d.items.map((x, i) => {
    const where = "Новина " + (i + 1);
    const id = String(x && x.id || "");
    if (!/^[a-z0-9-]{1,24}$/.test(id) || ids.has(id)) throw new Error(where + ": неправильний код.");
    ids.add(id);
    const date = String(x.date || "");
    if (!/^20\d\d-\d\d-\d\d$/.test(date)) throw new Error(where + ": оберіть дату.");
    // Кілька фото: imgs (до 10). img = перше фото, для старих частин сайту.
    const list = Array.isArray(x.imgs) ? x.imgs : (x.img ? [x.img] : []);
    if (list.length > 10) throw new Error(where + ": не більше 10 фото.");
    const imgs = list.map((k) => img(k, where)).filter(Boolean);
    const o = { id, date, title: str(x.title, 2, 80, where + " (заголовок)"), text: str(x.text, 0, 700, where + " (текст)"), img: imgs[0] || "" };
    if (imgs.length > 1) o.imgs = imgs;
    if (x.promo === true) o.promo = true;
    const link = String(x.link || "").trim();
    if (link && !/^(#[a-z]{2,20}|https:\/\/[^\s<>"']{4,300})$/.test(link)) throw new Error(where + ": посилання має починатися з https:// або бути сторінкою сайту, як #desserts.");
    o.link = link;
    return o;
  });
  return out;
}

const LIKES_RE = /^[A-Za-zА-Яа-яІіЇїЄєҐґ’' -]{2,20}$/;
function checkReviews(d, old) {
  if (!d || typeof d !== "object" || !Array.isArray(d.list) || d.list.length > 80) throw new Error("Неправильний список відгуків.");
  return {
    google: old.google,
    list: d.list.map((x, i) => {
      const where = "Відгук " + (i + 1);
      const stars = Number(x && x.stars);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error(where + ": оцінка від 1 до 5.");
      const likes = Array.isArray(x.likes) ? x.likes.map(String).filter((l) => LIKES_RE.test(l)).slice(0, 6) : [];
      return { name: str(x.name, 2, 40, where + " (ім’я)"), stars, src: x.src === "Google" ? "Google" : "Сайт", likes, text: str(x.text, 5, 800, where + " (текст)") };
    }),
  };
}

// I10: галерея. Фото з адмінки (u-…) або вже наявні (gallery/…), до 60 штук, у кожного підпис.
const GAL_RE = /^(gallery\/)?[a-z0-9][a-z0-9-]{0,40}(\.(jpg|webp))?$/;
function checkGallery(d) {
  if (!d || typeof d !== "object" || !Array.isArray(d.photos)) throw new Error("Неправильна галерея.");
  if (d.photos.length > 60) throw new Error("У галереї до 60 фото. Приберіть кілька старих.");
  const seen = new Set();
  return {
    photos: d.photos.map((x, i) => {
      const where = "Фото " + (i + 1);
      const k = String(x && x.img || "").trim();
      if (!GAL_RE.test(k)) throw new Error(where + ": неправильна назва фото.");
      if (seen.has(k)) throw new Error(where + ": це фото вже є в галереї.");
      seen.add(k);
      return { img: k, alt: str(x.alt, 2, 120, where + " (підпис)") };
    }),
  };
}

// I17: допис у Telegram-канал. Фото береться прямо з GitHub (сайт оновлюється ще хвилину-дві),
// якщо Telegram фото не прийме, надсилаємо просто текст.
const SITE_URL = "https://torteniatko.com.ua/";
async function postToChannel(x) {
  const { tgApi } = require("../shared/telegram");
  const url = /^https:/.test(x.link || "") ? x.link : /^#[a-z]+$/.test(x.link || "") && x.link !== "#home" ? SITE_URL + (x.link === "#macarons" ? "desserts.html#macarons" : x.link.slice(1) + ".html") : SITE_URL + "order.html";
  const text = (x.promo ? "🎉 " : "") + x.title + (x.text ? "\n\n" + x.text : "");
  const reply_markup = { inline_keyboard: [[{ text: "🛒 Замовити на сайті", url }]] };
  const chat_id = process.env.TG_CHANNEL_ID;
  if (x.img) {
    const file = /\.(jpg|webp)$/.test(x.img) ? x.img : x.img + ".webp";
    const photo = "https://raw.githubusercontent.com/" + repo() + "/main/img/" + file;
    const r = await tgApi("sendPhoto", { chat_id, photo, caption: text.slice(0, 1024), reply_markup });
    if (r.ok) return true;
  }
  const r = await tgApi("sendMessage", { chat_id, text: text.slice(0, 4000), reply_markup });
  return r.ok;
}

// ---------- Дії ----------
async function load() {
  const out = {};
  for (const k of Object.keys(FILES)) {
    const f = await getFile(FILES[k], "main");
    if (!f) throw new Error("Не знайшла " + FILES[k] + " на GitHub.");
    out[k] = readData(f.text);
  }
  return out;
}

async function save(kind, data, who) {
  const path = FILES[kind];
  if (!path) throw new Error("Невідомий розділ.");
  const main = await getFile(path, "main");
  const old = readData(main.text);
  const clean = kind === "menu" ? checkMenu(data, old) : kind === "news" ? checkNews(data) : kind === "gallery" ? checkGallery(data) : checkReviews(data, old);
  const msg = "Адмінка: оновлено " + NAMES[kind] + " (" + who + ")";
  let changed = false;
  // I17: нові новини з галочкою «Надіслати в Telegram» ідуть у канал (TG_CHANNEL_ID). Сама позначка tg у файл не пишеться.
  const fresh = kind === "news" ? clean.items.filter((x) => !(old.items || []).some((o) => o.id === x.id) && (data.items || []).some((r) => r && r.id === x.id && r.tg === true)) : [];
  for (const b of branches()) {
    const f = b === "main" ? main : (await branchExists(b)) ? await getFile(path, b) : null;
    if (!f) continue;
    const next = writeData(f.text, clean);
    if (next === f.text) continue;
    await putFile(path, b, next, f.sha, msg);
    changed = true;
  }
  let tg;
  if (fresh.length) tg = process.env.TG_CHANNEL_ID ? (await Promise.all(fresh.map(postToChannel))).filter(Boolean).length : "nochannel";
  return { ok: true, changed, data: clean, tg };
}

async function upload(b, who) {
  const m = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image || ""));
  if (!m) throw new Error("Фото має бути у форматі WebP або JPEG.");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length < 500 || bytes.length > 700 * 1024) throw new Error("Фото завелике: до 700 КБ (адмінка сама зменшує фото, спробуйте ще раз).");
  const okSig = m[1] === "webp" ? bytes.slice(0, 4).toString("ascii") === "RIFF" && bytes.slice(8, 12).toString("ascii") === "WEBP" : bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!okSig) throw new Error("Це не схоже на фото.");
  const base = String(b.name || "foto").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "foto";
  const key = "u-" + base + "-" + Date.now().toString(36);
  const ext = m[1] === "webp" ? "webp" : "jpg";
  // Фото потрібні лише сторінкам сайту, тож тільки в main.
  await putFile("img/" + key + "." + ext, "main", "", null, "Адмінка: нове фото " + key + " (" + who + ")", m[2]);
  return { ok: true, img: ext === "webp" ? key : key + ".jpg" };
}

// I11: увімкнути кнопки під замовленнями: кажемо Telegram, куди надсилати натиски (на цей самий сервер).
async function tgSetup(e) {
  const { ensureWebhook } = require("../shared/telegram");
  const r = await ensureWebhook((e.headers || {}).host, true);
  return r.ok ? { ok: true, url: r.url } : { error: r.reason === "no-host" ? "Не вдалося визначити адресу сервера." : "Telegram не прийняв налаштування" + (r.description ? ": " + r.description : ".") };
}
// Стан кнопок: куди Telegram надсилає натиски і чи були помилки.
async function tgStatus(e) {
  const { tgApi } = require("../shared/telegram");
  const i = await tgApi("getWebhookInfo", {});
  if (!i.ok) return { error: "Telegram не відповів. Перевірте TELEGRAM_TOKEN у Netlify." };
  const w = i.result || {};
  return { ok: true, url: w.url || "", pending: w.pending_update_count || 0, lastError: w.last_error_message || "", lastErrorAt: w.last_error_date || 0 };
}

exports.handler = async (e) => {
  const origin = originOf(e);
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(origin), body: "" };
  if (e.httpMethod !== "POST") return json(405, origin, { error: "Method Not Allowed" });
  if (!allowed(origin)) return json(403, origin, { error: "Адмінка працює лише з нашого сайту." });
  if ((e.body || "").length > 1100 * 1024) return json(413, origin, { error: "Завеликий запит." });
  if (!rateOk("admin:" + ipOf(e), 60, 10 * 60 * 1000)) return json(429, origin, { error: "Забагато дій за 10 хвилин. Зачекайте трохи." });
  let b;
  try { b = JSON.parse(e.body || "{}"); } catch (x) { return json(400, origin, { error: "Помилка в даних." }); }
  const who = await verify(b && b.token);
  if (who.error) return json(who.denied ? 403 : 401, origin, { error: who.error, relogin: !!who.relogin });
  try {
    if (b.action === "me") return json(200, origin, { ok: true, email: who.email, name: who.name });
    if (b.action === "load") return json(200, origin, { ok: true, data: await load() });
    if (b.action === "save") return json(200, origin, await save(b.kind, b.data, who.name || "адмінка"));
    if (b.action === "tgsetup") return json(200, origin, await tgSetup(e));
    if (b.action === "tgstatus") return json(200, origin, await tgStatus(e));
    if (b.action === "upload") return json(200, origin, await upload(b, who.name || "адмінка"));
    return json(400, origin, { error: "Невідома дія." });
  } catch (x) {
    return json(400, origin, { error: x.message || "Щось пішло не так." });
  }
};
exports._check = { checkSpecial, checkMenu, checkNews, checkReviews, checkGallery };
exports._reset = () => seen.clear();
