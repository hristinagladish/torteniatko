// Тести адмінки (netlify/functions/admin.js) і нових правил сервера (O6, Q4, I5).
// Google і GitHub підміняються, тож нічого справжнього не змінюється.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const guard = require("../netlify/shared/guard");
const { readData, writeData } = require("../netlify/shared/datafile");

process.env.TELEGRAM_TOKEN = "test-token";
process.env.CHAT_ID = "123";
process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
process.env.ADMIN_EMAILS = "mama@gmail.com, Tato@gmail.com";
process.env.GITHUB_TOKEN = "test-gh";

const ROOT = path.join(__dirname, "..");
const SITE = "https://hristinagladish.github.io";
let files, puts, tg, googleOk, branches;
function reset() {
  files = {}; puts = []; tg = []; googleOk = { email: "mama@gmail.com" }; branches = ["main", "api"];
  for (const b of ["main", "api"]) for (const f of ["menu.js", "news.js", "reviews.js", "gallery.js"]) files[b + ":" + f] = { text: fs.readFileSync(path.join(ROOT, f), "utf8"), sha: "sha-" + b + f };
}
global.fetch = async (url, opt = {}) => {
  const u = String(url);
  if (u.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
    if (!googleOk) return { ok: false, status: 400, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ aud: process.env.GOOGLE_CLIENT_ID, iss: "https://accounts.google.com", email_verified: "true", exp: String(Math.floor(Date.now() / 1000) + 3600), given_name: "Мар’яна", ...googleOk }) };
  }
  if (u.startsWith("https://api.github.com/")) {
    assert.equal(opt.headers && opt.headers.Authorization, "Bearer test-gh");
    let m = /\/branches\/(\w+)$/.exec(u);
    if (m) return { ok: true, status: branches.includes(m[1]) ? 200 : 404, json: async () => ({}) };
    m = /\/contents\/([^?]+)(\?ref=(\w+))?$/.exec(u);
    const p = decodeURI(m[1]);
    if ((opt.method || "GET") === "GET") {
      const f = files[m[3] + ":" + p];
      return f ? { ok: true, status: 200, json: async () => ({ sha: f.sha, content: Buffer.from(f.text).toString("base64") }) } : { ok: false, status: 404, json: async () => ({}) };
    }
    const b = JSON.parse(opt.body);
    puts.push({ path: p, branch: b.branch, message: b.message, text: Buffer.from(b.content, "base64").toString("utf8") });
    files[b.branch + ":" + p] = { text: Buffer.from(b.content, "base64").toString("utf8"), sha: "new" };
    return { ok: true, status: 200, json: async () => ({}) };
  }
  if (u.startsWith("https://api.telegram.org/")) { tg.push(JSON.parse(opt.body)); return { ok: true, status: 200, json: async () => ({}) }; }
  throw new Error("Неочікуваний запит " + u);
};

const admin = require("../netlify/functions/admin.js");
const order = require("../netlify/functions/order.js");
const review = require("../netlify/functions/review.js");
const call = (fn, body, origin = SITE) => fn.handler({ httpMethod: "POST", headers: { origin, "x-nf-client-connection-ip": "9.9.9.9" }, body: JSON.stringify(body) });
const res = async (p) => { const r = await p; return { status: r.statusCode, body: JSON.parse(r.body) }; };
const TOKEN = "x".repeat(40);
test.beforeEach(() => { reset(); guard._reset(); admin._reset(); });

test("дані menu.js, news.js і reviews.js читаються і записуються без змін", () => {
  for (const f of ["menu.js", "news.js", "reviews.js", "gallery.js"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.equal(writeData(src, readData(src)), src, f);
  }
});

test("адмінка: без входу через Google нічого не можна", async () => {
  const r = await res(call(admin, { action: "load" }));
  assert.equal(r.status, 401);
});

test("адмінка: пошта не зі списку не має доступу", async () => {
  googleOk = { email: "chuzhyi@gmail.com" };
  const r = await res(call(admin, { token: TOKEN, action: "load" }));
  assert.equal(r.status, 403); assert.match(r.body.error, /не має доступу/);
});

test("адмінка: квиток для чужого сайту не підходить", async () => {
  googleOk = { email: "mama@gmail.com", aud: "inshyi.apps.googleusercontent.com" };
  const r = await res(call(admin, { token: TOKEN, action: "load" }));
  assert.equal(r.status, 401);
});

test("адмінка: чужий сайт не може звертатись", async () => {
  const r = await res(call(admin, { token: TOKEN, action: "load" }, "https://evil.example"));
  assert.equal(r.status, 403);
});

test("адмінка: власник бачить меню, новини й відгуки", async () => {
  const r = await res(call(admin, { token: TOKEN, action: "load" }));
  assert.equal(r.status, 200);
  assert.ok(r.body.data.menu.desserts.length > 0);
  assert.ok(Array.isArray(r.body.data.news.items));
  assert.ok(r.body.data.reviews.list.length > 0);
  const me = await res(call(admin, { token: TOKEN, action: "me" }));
  assert.equal(me.body.email, "mama@gmail.com");
});

test("адмінка: нова ціна і «тимчасово немає» зберігаються в обидві гілки", async () => {
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.menu;
  d.desserts[0].price = 95; d.desserts[1].off = true;
  const r = await res(call(admin, { token: TOKEN, action: "save", kind: "menu", data: d }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(puts.map((p) => p.branch).sort(), ["api", "main"]);
  const saved = readData(puts[0].text);
  assert.equal(saved.desserts[0].price, 95); assert.equal(saved.desserts[1].off, true);
  assert.equal(saved.limit, 1000, "ліміт адмінка змінити не може");
  assert.match(puts[0].message, /Адмінка: оновлено меню \(Мар’яна\)/);
  assert.ok(!puts.some((x) => /@/.test(x.message)), "S12: пошти в назві коміту немає");
});

test("адмінка: гілки, якої немає, пропускає", async () => {
  branches = ["main"];
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.menu;
  d.bread[0].price = 50;
  await res(call(admin, { token: TOKEN, action: "save", kind: "menu", data: d }));
  assert.deepEqual(puts.map((p) => p.branch), ["main"]);
});

test("адмінка: неправильні дані не зберігаються", async () => {
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data;
  const bad = [
    ["menu", { ...d.menu, desserts: [{ ...d.menu.desserts[0], price: -5 }] }, /ціна/],
    ["menu", { ...d.menu, desserts: [{ ...d.menu.desserts[0], name: "<script>" }] }, /< і >/],
    ["menu", { ...d.menu, desserts: [d.menu.desserts[0], d.menu.desserts[0]] }, /уже є/],
    ["news", { ...d.news, instagram: ["https://evil.example/p/abc"] }, /Instagram/],
    ["news", { ...d.news, items: [{ id: "a", date: "2026-12-10", title: "Ок", text: "", link: "javascript:alert(1)" }] }, /посилання/],
    ["reviews", { list: [{ name: "Оля", stars: 9, text: "Смачно дуже" }] }, /оцінка/],
  ];
  for (const [kind, data, re] of bad) {
    const r = await res(call(admin, { token: TOKEN, action: "save", kind, data }));
    assert.equal(r.status, 400, kind + " " + JSON.stringify(r.body)); assert.match(r.body.error, re);
  }
  assert.equal(puts.length, 0);
});

test("адмінка: новина і допис Instagram зберігаються лише в main", async () => {
  branches = ["main", "api"];
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.news;
  d.items.unshift({ id: "n9", date: "2026-12-20", title: "Святковий графік", text: "31 грудня працюємо до 18:00.", img: "", link: "" });
  d.instagram = ["https://www.instagram.com/reel/ABCdef123/?igsh=xyz"];
  const r = await res(call(admin, { token: TOKEN, action: "save", kind: "news", data: d }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const saved = readData(files["main:news.js"].text);
  assert.equal(saved.items[0].title, "Святковий графік");
  assert.deepEqual(saved.instagram, ["https://www.instagram.com/reel/ABCdef123/"]);
});

test("адмінка: новина з кількома фото (до 10)", async () => {
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.news;
  d.items.unshift({ id: "n10", date: "2026-12-20", title: "Наш день народження", text: "Дякуємо!", img: "", imgs: ["u-a-1.jpg", "u-b-2", "u-c-3.jpg"], link: "" });
  const r = await res(call(admin, { token: TOKEN, action: "save", kind: "news", data: d }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const saved = readData(files["main:news.js"].text).items[0];
  assert.deepEqual(saved.imgs, ["u-a-1.jpg", "u-b-2", "u-c-3.jpg"]);
  assert.equal(saved.img, "u-a-1.jpg", "перше фото = обкладинка");
  d.items[0].imgs = Array.from({ length: 11 }, (_, i) => "u-x-" + i);
  const bad = await res(call(admin, { token: TOKEN, action: "save", kind: "news", data: d }));
  assert.equal(bad.status, 400); assert.match(bad.body.error, /10 фото/);
});

test("адмінка: фото завантажується в папку img", async () => {
  const jpg = "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 1)]).toString("base64");
  const r = await res(call(admin, { token: TOKEN, action: "upload", name: "Tort Medovyk", image: jpg }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.img, /^u-tort-medovyk-[a-z0-9]+\.jpg$/);
  assert.match(puts[0].path, /^img\/u-tort-medovyk-/);
  const bad = await res(call(admin, { token: TOKEN, action: "upload", name: "x", image: "data:image/jpeg;base64," + Buffer.alloc(2000, 1).toString("base64") }));
  assert.equal(bad.status, 400);
});

// ---------- I5 / O6 / Q4 на сервері замовлень ----------
const future = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
const good = { items: [{ id: "grusha", q: 1 }], name: "Оля", phone: "+380501234567", date: future, time: "12:00", how: "pickup" };

test("O6: сервер не приймає час після 20:30 і раніше 9:00", async () => {
  for (const t of ["21:00", "21:30", "8:30", "12:15"]) {
    const r = await res(call(order, { ...good, time: t }));
    assert.equal(r.status, 400, t); assert.match(r.body.error, /9:00 до 20:30/);
  }
  assert.equal((await res(call(order, { ...good, time: "20:30" }))).status, 200);
});

test("O6: на сьогодні лише щонайменше за годину від зараз", async () => {
  order._now = () => new Date("2026-12-10T10:00:00Z"); // 12:00 у Києві
  try {
    const today = "2026-12-10";
    assert.equal((await res(call(order, { ...good, date: today, time: "12:30" }))).status, 400);
    assert.equal((await res(call(order, { ...good, date: today, time: "13:00" }))).status, 200);
  } finally { delete order._now; }
});

test("I5: товар з позначкою «тимчасово немає» замовити не можна", async () => {
  const MENU = require("../menu.js");
  const x = MENU.desserts[0];
  x.off = true;
  delete require.cache[require.resolve("../netlify/functions/order.js")];
  const order2 = require("../netlify/functions/order.js");
  try {
    const r = await res(call(order2, { ...good, items: [{ id: x.id, q: 1 }] }));
    assert.equal(r.status, 400); assert.match(r.body.error, /тимчасово немає/);
  } finally { delete x.off; }
});

test("Q4: якщо Telegram мовчить, сервер відповідає зрозуміло, а не падає", async () => {
  const f = global.fetch;
  global.fetch = async () => { throw new Error("timeout"); };
  try {
    const r = await res(call(order, good));
    assert.equal(r.status, 502); assert.match(r.body.error, /Instagram/);
  } finally { global.fetch = f; }
});

test("відгук у Telegram має посилання «Опублікувати» з даними для адмінки", async () => {
  const r = await res(call(review, { name: "Оля", stars: 5, likes: ["Кава"], text: "Дуже смачно і затишно!" }));
  assert.equal(r.status, 200);
  const m = /admin\.html#rv=([A-Za-z0-9_-]+)/.exec(tg[0].text);
  assert.ok(m, "є посилання");
  assert.deepEqual(JSON.parse(Buffer.from(m[1], "base64url").toString("utf8")), { name: "Оля", stars: 5, likes: ["Кава"], text: "Дуже смачно і затишно!" });
});

test("G2: власний домен можна дозволити змінною ALLOWED_ORIGINS", () => {
  assert.equal(guard.allowed("https://tortenyatko.com.ua"), false);
  process.env.ALLOWED_ORIGINS = "https://tortenyatko.com.ua";
  try { assert.equal(guard.allowed("https://tortenyatko.com.ua"), true); } finally { delete process.env.ALLOWED_ORIGINS; }
});

test("S10: з TURNSTILE_SECRET сервер не пропускає форми без перевірки «я не робот»", async () => {
  const f = global.fetch;
  const verified = [];
  global.fetch = async (url, opt) => {
    if (String(url).startsWith("https://challenges.cloudflare.com/turnstile/v0/siteverify")) {
      const p = new URLSearchParams(String(opt.body));
      verified.push(p.get("response"));
      return { ok: true, status: 200, json: async () => ({ success: p.get("response") === "good-token-1234567" && p.get("secret") === "ts-secret" }) };
    }
    return f(url, opt);
  };
  process.env.TURNSTILE_SECRET = "ts-secret";
  try {
    let r = await res(call(order, good));
    assert.equal(r.status, 403, "без токена"); assert.match(r.body.error, /не робот/);
    r = await res(call(order, { ...good, captcha: "bad-token-12345678" }));
    assert.equal(r.status, 403, "з поганим токеном");
    r = await res(call(order, { ...good, captcha: "good-token-1234567" }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    r = await res(call(review, { name: "Оля", stars: 5, likes: [], text: "Дуже смачно!", captcha: "good-token-1234567" }));
    assert.equal(r.status, 200);
    assert.ok(verified.length >= 3);
  } finally { delete process.env.TURNSTILE_SECRET; global.fetch = f; }
});

test("S10: якщо Cloudflare не відповідає, замовлення не губиться", async () => {
  const f = global.fetch;
  global.fetch = async (url, opt) => {
    if (String(url).includes("challenges.cloudflare.com")) throw new Error("timeout");
    return f(url, opt);
  };
  process.env.TURNSTILE_SECRET = "ts-secret";
  try {
    const r = await res(call(order, { ...good, captcha: "some-token-123456" }));
    assert.equal(r.status, 200);
  } finally { delete process.env.TURNSTILE_SECRET; global.fetch = f; }
});

test("Telegram: біля назви видно, що це (десерт, макарон, хліб), і вказано пакування", async () => {
  const MENU = require("../menu.js");
  const mac = MENU.macarons[0], br = MENU.bread[0], de = MENU.desserts.find((x) => !x.off);
  let r = await res(call(order, { ...good, items: [{ id: de.id, q: 1 }, { id: mac.id, q: 2 }, { id: br.id, q: 1 }] }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const txt = tg[tg.length - 1].text;
  assert.match(txt, new RegExp(de.name + " \\(десерт\\) × 1"));
  assert.match(txt, new RegExp(mac.name + " \\(макарон\\) × 2"));
  assert.match(txt, new RegExp(br.name + " \\(хліб\\) × 1"));
  assert.match(txt, /📦 Пакування: звичайне/);
  r = await res(call(order, { ...good, pack: "gift" }));
  assert.equal(r.status, 200);
  assert.match(tg[tg.length - 1].text, /🎁 ПОДАРУНКОВЕ ПАКУВАННЯ: зателефонуйте клієнту/);
});

test("S13: «пропуск» з чужого сайту сервер не приймає", async () => {
  const f = global.fetch;
  let host = "evil.example.com";
  global.fetch = async (url, opt) => String(url).includes("siteverify") ? { ok: true, status: 200, json: async () => ({ success: true, hostname: host }) } : f(url, opt);
  process.env.TURNSTILE_SECRET = "ts-secret";
  try {
    let r = await res(call(order, { ...good, captcha: "good-token-1234567" }));
    assert.equal(r.status, 403, "чужий сайт");
    host = "torteniatko.com.ua";
    r = await res(call(order, { ...good, captcha: "good-token-1234567" }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const { hostOk } = require("../netlify/shared/captcha");
    assert.ok(hostOk("www.torteniatko.com.ua") && hostOk("localhost") && !hostOk("torteniatko.com.ua.evil.com"));
  } finally { delete process.env.TURNSTILE_SECRET; global.fetch = f; }
});

test("I11: нове замовлення приходить з кнопками «Прийняти / Готово / Скасувати»", async () => {
  const r = await res(call(order, good));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const kb = tg[tg.length - 1].reply_markup.inline_keyboard[0].map((b) => b.callback_data);
  assert.deepEqual(kb, ["acc", "done", "cancel"]);
});

test("I11: натиск кнопки оновлює повідомлення лише з нашого чату і з правильним секретом", async () => {
  const tgf = require("../netlify/functions/tg.js");
  const { webhookSecret } = require("../netlify/shared/telegram");
  const upd = (data, chat = 123, text = "Нове замовлення\nГруша × 1") => ({ httpMethod: "POST", headers: { "x-telegram-bot-api-secret-token": webhookSecret() }, body: JSON.stringify({ callback_query: { id: "q1", data, from: { first_name: "Микола" }, message: { message_id: 7, chat: { id: chat }, text } } }) });
  assert.equal((await tgf.handler({ ...upd("acc"), headers: { "x-telegram-bot-api-secret-token": "wrong" } })).statusCode, 403);
  assert.equal(tg.length, 0);
  await tgf.handler(upd("acc", 999));
  assert.ok(!tg.some((m) => m.message_id), "чужий чат не редагуємо");
  tg.length = 0;
  await tgf.handler(upd("acc"));
  const ed = tg.find((m) => m.message_id === 7);
  assert.match(ed.text, /Груша × 1\n\n— Статус —\n✅ Прийняв\(ла\): Микола, /);
  assert.deepEqual(ed.reply_markup.inline_keyboard[0].map((b) => b.callback_data), ["done", "cancel"]);
  tg.length = 0;
  await tgf.handler(upd("done", 123, ed.text));
  const ed2 = tg.find((m) => m.message_id === 7);
  assert.match(ed2.text, /✅ Прийняв\(ла\): Микола, .*\n🎂 Готово: Микола, /);
  assert.equal((ed2.text.match(/— Статус —/g) || []).length, 1);
  assert.deepEqual(ed2.reply_markup.inline_keyboard, []);
});

test("I11: адмінка вмикає кнопки (webhook на цей самий сервер із секретом)", async () => {
  const r = await res(admin.handler({ httpMethod: "POST", headers: { origin: SITE, host: "deploy-preview-5--tortenyatko.netlify.app", "x-nf-client-connection-ip": "9.9.9.9" }, body: JSON.stringify({ token: TOKEN, action: "tgsetup" }) }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const w = tg[tg.length - 1];
  assert.equal(w.url, "https://deploy-preview-5--tortenyatko.netlify.app/.netlify/functions/tg");
  assert.equal(w.secret_token, require("../netlify/shared/telegram").webhookSecret());
  assert.deepEqual(w.allowed_updates, ["callback_query"]);
});

test("I10: галерея зберігається з адмінки; неправильні фото й порожні підписи відхиляються", async () => {
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.gallery;
  assert.ok(d.photos.length >= 5);
  d.photos.unshift({ img: "u-galereya-1-abc", alt: "Торт на хрестини" });
  d.photos.pop();
  let r = await res(call(admin, { token: TOKEN, action: "save", kind: "gallery", data: d }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(puts.map((p) => p.path), ["gallery.js", "gallery.js"]);
  assert.match(puts[0].message, /галерею/);
  const saved = readData(puts[0].text);
  assert.equal(saved.photos[0].img, "u-galereya-1-abc");
  for (const bad of [{ img: "../secret", alt: "Опис" }, { img: "u-x", alt: "" }, { img: "javascript:x", alt: "Опис" }]) {
    r = await res(call(admin, { token: TOKEN, action: "save", kind: "gallery", data: { photos: [bad] } }));
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  r = await res(call(admin, { token: TOKEN, action: "save", kind: "gallery", data: { photos: [{ img: "a1", alt: "Опис" }, { img: "a1", alt: "Опис" }] } }));
  assert.equal(r.status, 400, "дубль");
});

test("I9: святковий графік зберігається з меню: минулі дні зникають, години перевіряються", async () => {
  const { checkSpecial } = admin._check;
  const later = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  const out = checkSpecial([{ date: later(10), from: "09:00", to: "18:00", note: "Святвечір" }, { date: "2020-01-01", closed: true }, { date: later(3), closed: true }]);
  assert.deepEqual(out.map((x) => x.date), [later(3), later(10)]);
  assert.deepEqual(out[1], { date: later(10), from: "09:00", to: "18:00", note: "Святвечір" });
  for (const bad of [[{ date: "", closed: true }], [{ date: later(2), from: "18:00", to: "10:00" }], [{ date: later(2), from: "08:00", to: "10:00" }], [{ date: later(2), from: "10:15", to: "12:00" }], [{ date: later(2), closed: true }, { date: later(2), closed: true }]])
    assert.throws(() => checkSpecial(bad), JSON.stringify(bad));
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.menu;
  d.special = [{ date: later(4), closed: true, note: "Різдво" }];
  const r = await res(call(admin, { token: TOKEN, action: "save", kind: "menu", data: d }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(readData(puts[0].text).special, [{ date: later(4), closed: true, note: "Різдво" }]);
});

test("I17: нова новина з галочкою йде в Telegram-канал з фото і кнопкою; без галочки й старі — ні", async () => {
  const d = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.news;
  d.items.unshift({ id: "n-new1", date: "2026-12-14", title: "Знижка на макарони", text: "Лише в суботу", img: "u-foto-1", link: "#desserts", tg: true, promo: true });
  d.items.unshift({ id: "n-new2", date: "2026-12-14", title: "Дрібна новина", text: "", img: "", link: "" });
  let r = await res(call(admin, { token: TOKEN, action: "save", kind: "news", data: d }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(tg.length, 0, "без TG_CHANNEL_ID нічого не шлемо");
  assert.equal(r.body.tg, "nochannel");
  assert.ok(!puts[0].text.includes('"tg"'), "позначка tg у файл не пишеться");
  assert.equal(readData(puts[0].text).items.find((x) => x.id === "n-new1").promo, true);
  reset();
  process.env.TG_CHANNEL_ID = "@torteniatko_test";
  try {
    const d2 = (await res(call(admin, { token: TOKEN, action: "load" }))).body.data.news;
    d2.items.unshift({ id: "n-new3", date: "2026-12-14", title: "Знижка на макарони", text: "Лише в суботу", img: "u-foto-1", link: "#desserts", tg: true, promo: true });
    d2.items.unshift({ id: "n-new4", date: "2026-12-14", title: "Без галочки", text: "", img: "", link: "" });
    d2.items[2].tg = true; // стара новина з галочкою не повторюється
    r = await res(call(admin, { token: TOKEN, action: "save", kind: "news", data: d2 }));
    assert.equal(r.body.tg, 1);
    assert.equal(tg.length, 1);
    assert.equal(tg[0].chat_id, "@torteniatko_test");
    assert.equal(tg[0].photo, "https://raw.githubusercontent.com/hristinagladish/torteniatko/main/img/u-foto-1.webp");
    assert.match(tg[0].caption, /^🎉 Знижка на макарони\n\nЛише в суботу$/);
    assert.equal(tg[0].reply_markup.inline_keyboard[0][0].url, "https://torteniatko.com.ua/desserts.html");
  } finally { delete process.env.TG_CHANNEL_ID; }
});

test("I11: після замовлення сервер сам вмикає кнопки (webhook), якщо Telegram їх ще не знає", async () => {
  const T = require("../netlify/shared/telegram"); T._resetHook();
  const withHost = (body) => order.handler({ httpMethod: "POST", headers: { origin: SITE, host: "deploy-preview-5--tortenyatko.netlify.app", "x-nf-client-connection-ip": "9.9.9.8" }, body: JSON.stringify(body) });
  const r = await res(withHost(good));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const hook = tg.find((m) => m.url);
  assert.equal(hook.url, "https://deploy-preview-5--tortenyatko.netlify.app/.netlify/functions/tg");
  assert.deepEqual(hook.allowed_updates, ["callback_query"]);
  const n = tg.length;
  await res(withHost({ ...good }));
  assert.equal(tg.filter((m) => m.url).length, 1, "вдруге протягом години не перевіряємо");
  assert.ok(tg.length > n);
});

test("I11: адмінка показує стан кнопок", async () => {
  const r = await res(admin.handler({ httpMethod: "POST", headers: { origin: SITE, host: "x.netlify.app", "x-nf-client-connection-ip": "9.9.9.9" }, body: JSON.stringify({ token: TOKEN, action: "tgstatus" }) }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ok, true);
});
