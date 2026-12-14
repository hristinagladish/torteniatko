// Автотести сайту в справжньому браузері (задача Q1).
// Робот сам клацає «+», дивиться суму, пробує замовити понад 1000 грн і перевіряє форму.
// Запуск: node --test tests/*.test.js   (потрібен Playwright: cd tests && npm install && npx playwright install chromium)
// Справжні замовлення НЕ надсилаються: запити до сервера підміняються.
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".xml": "application/xml" };
let server, base, browser;

test.before(async () => {
  server = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
    if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  base = "http://localhost:" + server.address().port + "/";
  browser = await chromium.launch();
  // Q5: жоден тест не ходить у справжній Cloudflare Turnstile (на localhost він дає помилку 110200).
  // Кожен новий контекст браузера отримує заглушку, яка одразу видає «пропуск». Тест може перекрити її своєю page.route.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const ctx = await newContext(Object.assign({ serviceWorkers: "block" }, o));
    await ctx.route(/challenges\.cloudflare\.com/, (r) => /turnstile\/v0\/api\.js/.test(r.request().url())
      ? r.fulfill({ status: 200, contentType: "text/javascript", body: "window.turnstile={render:function(el,o){setTimeout(function(){o&&o.callback&&o.callback('tok-1234567890')},0);return 1},getResponse:function(){return 'tok-1234567890'},reset:function(){},remove:function(){}};window.onTs&&window.onTs();" })
      : r.abort());
    return ctx;
  };
});
test.after(async () => { await browser.close(); server.close(); });

// Нова сторінка з підміненим сервером. orders збирає те, що сайт «надіслав».

// P1: сторінки тепер окремі файли. U("#desserts") -> "desserts.html", U("#macarons") -> "desserts.html#macarons".
function U(h) {
  if (!h) return "";
  if (h === "#macarons") return "desserts.html#macarons";
  if (h === "#home") return "";
  return /^#[a-z]+$/.test(h) ? h.slice(1) + ".html" : h;
}
async function open(hash = "", opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (opts.time) await page.clock.setFixedTime(new Date(opts.time));
  await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps/, (r) => r.abort());
  const orders = [];
  await page.route(/\/functions\/order/, (r) => {
    orders.push(JSON.parse(r.request().postData()));
    r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, number: "0101-123" }) });
  });
  const feedback = [], requests = [];
  page.feedback = feedback; page.requests = requests;
  await page.route(/\/functions\/feedback/, (r) => { feedback.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{\"ok\":true}" }); });
  const reviews = []; page.reviews = reviews;
  await page.route(/\/functions\/review/, (r) => { reviews.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{\"ok\":true}" }); });
  await page.route(/\/functions\/request/, (r) => { requests.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{\"ok\":true}" }); });
  await page.route(/\/functions\/ask/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ text: "[[DIRECT]]" }) }));
  await page.goto(base + U(hash));
  return { page, ctx, orders, errors };
}
const plus = (page, id) => page.click(`#g-${id.startsWith("m") ? "m" : id.startsWith("b") ? "b" : "d"} button[data-id="${id}"][data-d="1"]`);
const future = () => { const d = new Date(Date.now() + 3 * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
async function fillForm(page, how = "pickup") {
  await page.goto(base + "order.html");
  await page.fill("#n", "Тест");
  await page.fill("#p", "+380501234567");
  await page.fill("#d", future());
  await page.dispatchEvent("#d", "change");
  await page.click('label[for="t1200"]');
  await page.check(`input[name=how][value=${how}]`);
}

test("каталог будується з menu.js і сторінка без помилок", async () => {
  const { page, ctx, errors } = await open("#desserts");
  const n = await page.evaluate(() => [MENU.desserts.length, MENU.macarons.length, MENU.bread.length]);
  assert.equal(await page.locator("#g-d .card").count(), n[0]);
  assert.equal(await page.locator("#g-m .card").count(), n[1]);
  assert.equal(await page.locator("#g-b .card").count(), n[2]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("кнопка «+» додає товар, сума правильна", async () => {
  const { page, ctx } = await open("#desserts");
  await plus(page, "grusha"); await plus(page, "grusha"); await plus(page, "kava");
  const price = await page.evaluate(() => { const p = (id) => MENU.all().find((x) => x.id === id).price; return 2 * p("grusha") + p("kava"); });
  assert.equal(await page.textContent("#fab .cnt"), "3");
  assert.match(await page.textContent("#sum .tot"), new RegExp(price + " грн"));
  await ctx.close();
});

test("кошик лишається після оновлення сторінки", async () => {
  const { page, ctx } = await open("#macarons");
  await plus(page, "m1"); await plus(page, "m2");
  await page.reload();
  assert.equal(await page.textContent("#fab .cnt"), "2");
  await ctx.close();
});

test("понад 1000 грн: попередження в кошику і замовлення не надсилається", async () => {
  const { page, ctx, orders } = await open("#desserts");
  for (let i = 0; i < 6; i++) { await plus(page, "kokos"); if (await page.isVisible("#lim")) break; }
  assert.ok(await page.isVisible("#lim"), "вибачення на весь екран, щойно сума понад 1000");
  assert.match(await page.textContent("#lim"), /Вибачте/);
  assert.match(await page.textContent("#lim"), /торта/);
  assert.ok(await page.$('#lim a[href*="ig.me"]') && await page.$('#lim a[href^="tel:"]'));
  await page.keyboard.press("Escape");
  assert.ok(!(await page.isVisible("#lim")));
  for (let i = 0; i < 2; i++) await plus(page, "kokos");
  assert.ok(!(await page.isVisible("#lim")), "не вискакує повторно на кожен «+»");
  await fillForm(page);
  assert.ok(await page.isVisible("#sum .over"));
  await page.click("#f button[type=submit]");
  assert.ok(await page.isVisible("#lim"));
  await page.click("#limx");
  assert.match(await page.textContent("#err"), /1000 грн/);
  assert.equal(orders.length, 0);
  assert.match(await page.textContent(".topnote"), /торт/i);
  await ctx.close();
});

test("без телефону: помилка, нічого не надсилається", async () => {
  const { page, ctx, orders } = await open("#desserts");
  await plus(page, "grusha");
  await fillForm(page);
  await page.fill("#p", "");
  await page.click("#f button[type=submit]");
  assert.match(await page.textContent("#err"), /телефон/i);
  assert.equal(orders.length, 0);
  await ctx.close();
});

test("таксі вимагає адресу", async () => {
  const { page, ctx, orders } = await open("#desserts");
  await plus(page, "grusha");
  await fillForm(page, "taxi");
  assert.ok(await page.isVisible("#taxid #ta"), "після вибору таксі відкривається віконце з адресою");
  await page.click("#tacancel");
  await page.click("#f button[type=submit]");
  assert.match(await page.textContent("#err"), /адресу/);
  assert.ok(await page.isVisible("#taxid #ta"), "без адреси віконце відкривається знову");
  await page.click("#tago");
  assert.match(await page.textContent("#taerr"), /вулицю/);
  await page.fill("#ta", "Стрий, вул. Шевченка, 10");
  await page.click("#tago");
  assert.equal(await page.textContent("#tasum"), "Стрий, вул. Шевченка, 10");
  await page.click("#f button[type=submit]");
  await page.waitForFunction(() => /Дякуємо/.test(document.querySelector("#err").textContent));
  assert.equal(orders[0].how, "taxi");
  assert.equal(orders[0].address, "Стрий, вул. Шевченка, 10");
  await ctx.close();
});

test("успішне замовлення: сайт надсилає список товарів, показує номер і очищає кошик", async () => {
  const { page, ctx, orders } = await open("#desserts");
  await plus(page, "grusha"); await plus(page, "grusha");
  await fillForm(page);
  await page.click("#f button[type=submit]");
  await page.waitForFunction(() => /Дякуємо/.test(document.querySelector("#err").textContent));
  assert.deepEqual(orders[0].items, [{ id: "grusha", q: 2 }]);
  assert.equal(orders[0].website, "", "поле-пастка порожнє");
  assert.match(await page.textContent("#err"), /№0101-123/);
  assert.equal(await page.evaluate(() => localStorage.getItem("tt-cart")), "{}");
  await ctx.close();
});

test("на сьогодні минулий час недоступний", async () => {
  const { page, ctx } = await open("#order", { time: "2026-12-09T15:10:00+02:00" });
  await page.fill("#d", "2026-12-09");
  await page.dispatchEvent("#d", "change");
  assert.ok(await page.isDisabled("#t1500"), "15:00 вже минуло");
  assert.ok(await page.isDisabled("#t1600"), "16:00 менше ніж за годину");
  assert.ok(await page.isEnabled("#t1630"));
  await ctx.close();
});

test("Тортеня відповідає про ціни з menu.js без сервера", async () => {
  const { page, ctx } = await open("");
  await page.click("#aib");
  await page.fill("#q", "Які ціни?");
  await page.press("#q", "Enter");
  const g = await page.evaluate(() => MENU.desserts.find((x) => x.id === "grusha").price);
  await page.waitForFunction((g) => document.querySelector("#log").textContent.includes("Груша " + g + " грн"), g);
  await ctx.close();
});

test("сайт зручний на телефоні, планшеті й комп'ютері: нічого не вилазить за край", async () => {
  const sizes = [[360, 740], [768, 1024], [1024, 768], [1200, 800], [1280, 800], [1440, 900]];
  for (const [w, h] of sizes) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100 });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps/, (r) => r.abort());
    for (const hash of ["", "#desserts", "#party", "#gallery", "#about", "#news", "#reviews", "#contacts", "#order"]) {
      await page.goto(base + U(hash));
      const r = await page.evaluate(() => ({
        sw: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, ...[...document.querySelectorAll("header *")].map((e) => Math.ceil(e.getBoundingClientRect().right))),
        vw: document.documentElement.clientWidth,
        logo: document.querySelector(".logo").getBoundingClientRect().width,
      }));
      assert.ok(r.sw <= r.vw, `${w}px ${hash || "#home"}: сторінка ширша за екран (${r.sw} > ${r.vw})`);
      assert.ok(r.logo >= 120, `${w}px: логотип стиснувся (${r.logo}px)`);
    }
    // меню: на планшеті й телефоні бургер, на великому екрані пункти в рядок
    const burger = await page.isVisible("#burger");
    assert.equal(burger, w <= 1180, `${w}px: бургер-меню`);
    await ctx.close();
  }
});

test("A2: під відповіддю Тортеняти є оцінка, і вона надсилається", async () => {
  const { page, ctx } = await open("");
  await page.click("#aib");
  await page.fill("#q", "Який графік?");
  await page.press("#q", "Enter");
  await page.click(".fb button:first-child");
  await page.waitForFunction(() => /Дякую за оцінку/.test(document.querySelector("#log").textContent));
  assert.equal(page.feedback[0].vote, "up");
  assert.equal(page.feedback[0].q, "Який графік?");
  await ctx.close();
});

test("I1: сторінка «На свято» надсилає запит", async () => {
  const { page, ctx, errors } = await open("#party");
  await page.fill("#rn", "Оля");
  await page.fill("#rp", "+380501234567");
  await page.fill("#rd", future());
  await page.check('input[name=rw][value="Набір макаронів"]');
  await page.click("#rf button[type=submit]");
  assert.match(await page.textContent("#rerr"), /побажання/);
  await page.fill("#rwish", "Різні смаки на день народження");
  await page.click("#rf button[type=submit]");
  await page.waitForFunction(() => /Дякуємо/.test(document.querySelector("#rerr").textContent));
  assert.equal(page.requests[0].what, "Набір макаронів");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("I2: окрема сторінка «Відгуки»: 3 відгуки, кнопка «Показати всі» і форма з тортиками", async () => {
  const { page, ctx, errors } = await open("#reviews");
  const n = await page.evaluate(() => REVIEWS.list.length);
  assert.equal(await page.locator("#rvgrid .rvc").count(), 3);
  await page.click("#rvmore");
  assert.equal(await page.locator("#rvgrid .rvc").count(), n);
  assert.ok(await page.isHidden("#rvmore"));
  assert.match(await page.textContent("#rvsum"), /Google/);
  await page.fill("#rvn", "Оля");
  await page.fill("#rvt", "Дуже смачно і затишно!");
  await page.click("#rvf button[type=submit]");
  assert.match(await page.textContent("#rverr"), /тортиків/);
  await page.click('#cherries button[data-v="5"]');
  assert.match(await page.textContent("#moodt"), /танцює/);
  await page.click('#likes button[data-l="Кава"]');
  await page.click("#rvf button[type=submit]");
  await page.waitForFunction(() => /на перевірку/.test(document.querySelector("#rverr").textContent));
  assert.equal(page.reviews[0].stars, 5);
  assert.deepEqual(page.reviews[0].likes, ["Кава"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Тортеня-наліпка з підказками є на сторінках і показує наступну пораду", async () => {
  const { page, ctx, errors } = await open("#desserts");
  const st = page.locator("#v-desserts .stk");
  const first = await st.locator(".stk-b").textContent();
  await st.locator(".stk-m").click();
  const second = await st.locator(".stk-b").textContent();
  assert.notEqual(first, second);
  for (const h of ["#macarons", "#bread", "#party", "#gallery", "#about", "#reviews", "#contacts", "#order"]) {
    await page.goto(base + U(h));
    assert.ok(await page.isVisible(".view.on .stk .stk-b"), h + ": наліпка видна");
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("макарони на сторінці «Десерти», країна для телефону, «Про нас» після «Головна»", async () => {
  const { page, ctx, errors } = await open("#macarons");
  assert.ok(await page.isVisible("#v-desserts #grp-mac"), "макарони показуються на сторінці десертів");
  const nav = await page.$$eval("nav.main a", (a) => a.map((x) => x.textContent.trim()));
  assert.deepEqual(nav.slice(0, 4), ["Головна", "Про нас", "Торти", "Новини"]);
  assert.ok(!nav.includes("Макарони"));
  assert.equal(await page.evaluate(() => { document.querySelector("#p").value = "0501234567"; return fullTel("#pc", "#p"); }), "+380 501234567");
  await page.goto(base + "order.html");
  await page.selectOption("#pc", "48");
  assert.equal(await page.evaluate(() => { document.querySelector("#p").value = "501234567"; return fullTel("#pc", "#p"); }), "+48 501234567");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("на телефоні підказка Тортеняти — широка картка, а не вузький стовпчик", async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps/, (r) => r.abort());
  for (const h of ["", "#desserts", "#about", "#reviews", "#order"]) {
    await page.goto(base + U(h));
    for (const st of await page.$$(".view.on .stk")) {
      const r = await st.evaluate((e) => { const b = e.querySelector(".stk-b").getBoundingClientRect(); return { w: b.width, h: b.height }; });
      assert.ok(r.w >= 200, `${h || "#home"}: хмаринка завузька (${Math.round(r.w)}px)`);
      assert.ok(r.h <= 100, `${h || "#home"}: хмаринка зависока (${Math.round(r.h)}px)`);
    }
  }
  await ctx.close();
});

// ---------- Адмінка (admin.html) з підміненим сервером ----------
async function openAdmin(hash = "", vp = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com|accounts\.google\.com/, (r) => r.abort());
  const { readData } = require("../netlify/shared/datafile");
  const data = { menu: readData(fs.readFileSync(path.join(ROOT, "menu.js"), "utf8")), news: readData(fs.readFileSync(path.join(ROOT, "news.js"), "utf8")), reviews: readData(fs.readFileSync(path.join(ROOT, "reviews.js"), "utf8")), gallery: readData(fs.readFileSync(path.join(ROOT, "gallery.js"), "utf8")) };
  const saves = []; page.saves = saves;
  await page.route(/\/functions\/admin/, (r) => {
    const b = JSON.parse(r.request().postData());
    const ok = (o) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(o) });
    if (b.action === "me") return ok({ ok: true, email: "mama@gmail.com", name: "Мар’яна" });
    if (b.action === "load") return ok({ ok: true, data });
    if (b.action === "save") { saves.push(b); return ok({ ok: true, changed: true, data: b.data }); }
    if (b.action === "upload") return ok({ ok: true, img: "u-test-1.jpg" });
    if (b.action === "tgsetup") { saves.push(b); return ok({ ok: true }); }
  });
  await page.goto(base + "admin.html?test=1" + hash);
  await page.waitForSelector("#app:not([hidden])");
  return { page, ctx, errors };
}

test("адмінка: зміна ціни і «немає в наявності» зберігаються", async () => {
  const { page, ctx, errors } = await openAdmin();
  assert.match(await page.textContent("#who"), /mama@gmail.com/);
  await page.fill("#p-desserts1", "199");
  await page.uncheck('.item[data-c="desserts"][data-i="0"] [data-f="avail"]');
  assert.equal(await page.isEnabled("#save"), true);
  await page.click("#save");
  await page.waitForFunction(() => /Збережено/.test(document.querySelector("#st").textContent));
  const m = page.saves[0];
  assert.equal(m.kind, "menu");
  assert.equal(m.data.desserts[1].price, 199);
  assert.equal(m.data.desserts[0].off, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("адмінка: нова новина і допис Instagram", async () => {
  const { page, ctx, errors } = await openAdmin();
  await page.click('.tabs button[data-t="news"]');
  await page.click("#nn-go");
  assert.match(await page.textContent("#nn-err"), /заголовок/);
  assert.equal(page.saves.length, 0);
  await page.fill("#nn-t", "Святковий графік");
  await page.fill("#nn-x", "31 грудня працюємо до 18:00.");
  await page.selectOption("#nn-l", "#order");
  await page.click("#nn-go");
  await page.waitForFunction(() => /опубліковано/.test(document.querySelector("#st").textContent));
  const n = page.saves[0].data;
  assert.equal(n.items[0].title, "Святковий графік");
  assert.equal(n.items[0].link, "#order");
  assert.equal(await page.inputValue("#nn-t"), "", "форма очищається після публікації");
  await page.click("#addig");
  await page.fill('[data-ig="0"]', "https://www.instagram.com/reel/ABCdef123/");
  await page.click("#save");
  await page.waitForFunction(() => /Збережено/.test(document.querySelector("#st").textContent));
  assert.deepEqual(page.saves[1].data.instagram, ["https://www.instagram.com/reel/ABCdef123/"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("адмінка: відгук із посилання в Telegram публікується одним натиском", async () => {
  const rv = Buffer.from(JSON.stringify({ name: "Оля", stars: 5, likes: ["Кава"], text: "Дуже смачно і затишно!" }), "utf8").toString("base64url");
  const { page, ctx, errors } = await openAdmin("#rv=" + rv);
  assert.ok(await page.isVisible("#pub"), "відкривається вкладка «Відгуки» з новим відгуком");
  await page.click("#pub");
  await page.click("#save");
  await page.waitForFunction(() => /Збережено/.test(document.querySelector("#st").textContent));
  const r = page.saves[0];
  assert.equal(r.kind, "reviews");
  assert.deepEqual(r.data.list[0], { name: "Оля", stars: 5, likes: ["Кава"], text: "Дуже смачно і затишно!", src: "Сайт" });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("сайт: «тимчасово немає» — сіра картка без «+», а сторінка «Новини» показує новини", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps|instagram\.com|facebook\.com/, (r) => r.abort());
  await page.route(/\/menu\.js(\?|$)/, async (r) => {
    const src = fs.readFileSync(path.join(ROOT, "menu.js"), "utf8").replace('"id": "kava", "name": "Карамельна кава", "price": 90, "img": "kava", "desc": "Корпусний десерт"', '"id": "kava", "name": "Карамельна кава", "price": 90, "img": "kava", "desc": "Корпусний десерт", "off": true');
    r.fulfill({ status: 200, contentType: "text/javascript", body: src });
  });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "desserts.html");
  const kava = page.locator("#g-d .card").first();
  assert.match(await kava.getAttribute("class"), /off/);
  assert.match(await kava.textContent(), /Тимчасово немає/);
  assert.equal(await kava.locator("button[data-d]").count(), 0);
  await page.goto(base + "news.html");
  const NEWS = require("../news.js");
  assert.equal(await page.locator("#nwlist .nw").count(), NEWS.items.length);
  assert.ok(await page.isVisible("#fbshow"));
  assert.match(await page.textContent(".topnote"), new RegExp(NEWS.banner.slice(0, 10)));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("P1: меню веде на окремі сторінки, а старі адреси з # перекидають", async () => {
  const { page, ctx, errors } = await open("");
  await page.click('nav.main a[data-v="about"]');
  await page.waitForURL(/about\.html$/);
  assert.ok(await page.isVisible("#v-about"));
  assert.match(await page.title(), /^Про нас/);
  await page.goto(base + "#reviews");
  await page.waitForURL(/reviews\.html$/);
  assert.ok(await page.isVisible("#v-reviews"));
  await page.goto(base + "#macarons");
  await page.waitForURL(/desserts\.html#macarons$/);
  assert.ok(await page.isVisible("#grp-mac"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("адмінка: до нової новини можна додати кілька фото одразу", async () => {
  const { page, ctx, errors } = await openAdmin();
  let n = 0;
  await page.unroute(/\/functions\/admin/);
  const { readData } = require("../netlify/shared/datafile");
  const data = { menu: readData(fs.readFileSync(path.join(ROOT, "menu.js"), "utf8")), news: readData(fs.readFileSync(path.join(ROOT, "news.js"), "utf8")), reviews: readData(fs.readFileSync(path.join(ROOT, "reviews.js"), "utf8")) };
  const saves = [];
  await page.route(/\/functions\/admin/, (r) => {
    const b = JSON.parse(r.request().postData());
    const ok = (o) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(o) });
    if (b.action === "upload") return ok({ ok: true, img: "u-foto-" + (++n) + ".jpg" });
    if (b.action === "save") { saves.push(b); return ok({ ok: true, changed: true, data: b.data }); }
    return ok({ ok: true, data });
  });
  await page.click('.tabs button[data-t="news"]');
  const img = fs.readFileSync(path.join(ROOT, "img", "icon.png"));
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click('[data-padd="new"]')]);
  await fc.setFiles([1, 2, 3].map((i) => ({ name: "f" + i + ".png", mimeType: "image/png", buffer: img })));
  await page.waitForFunction(() => document.querySelectorAll('[data-pg="new"] .pgi').length === 3);
  await page.click('[data-pg="new"] [data-first="2"]');
  await page.fill("#nn-t", "Фотозвіт зі свята");
  await page.click("#nn-go");
  await page.waitForFunction(() => /опубліковано/.test(document.querySelector("#st").textContent));
  const it = saves[0].data.items[0];
  assert.deepEqual(it.imgs, ["u-foto-3.jpg", "u-foto-1.jpg", "u-foto-2.jpg"]);
  assert.equal(it.img, "u-foto-3.jpg");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("сайт: новина з кількома фото показує мініатюри й відкриває їх на весь екран", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps|instagram\.com|facebook\.com/, (r) => r.abort());
  await page.route(/\/news\.js(\?|$)/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: 'var NEWS={"banner":"","facebook":"","instagram":[],"items":[{"id":"a","date":"2026-12-20","title":"Свято","text":"Фото","img":"grusha","imgs":["grusha","mango","laym","kava","malyna","ferrero"],"link":""}]};' }));
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "news.html");
  assert.equal(await page.locator("#nwlist .nwth .nwp").count(), 4);
  assert.match(await page.textContent("#nwlist .nwc"), /6/);
  await page.click('#nwlist .nwth .nwp[data-k="2"]');
  assert.ok(await page.isVisible("#lb"));
  assert.match(await page.textContent("#lb p"), /3 з 6/);
  await page.keyboard.press("ArrowRight");
  assert.match(await page.textContent("#lb p"), /4 з 6/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("S10: на сторінках із формами вантажиться перевірка «я не робот» і рендериться в кожну форму", async () => {
  for (const [file, key] of [["order.html", "order"], ["party.html", "req"], ["reviews.html", "rev"]]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps|cloudflareinsights/, (r) => r.abort());
    // підміняємо скрипт Cloudflare: фіксуємо, куди він малює перевірку
    await page.route(/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/, (r) => r.fulfill({ status: 200, contentType: "text/javascript",
      body: "window.turnstile={render:function(el,o){window.__ts=(window.__ts||[]).concat(el.dataset.ts+':'+o.sitekey);return 1},getResponse:function(){return 'tok-1234567890'},reset:function(){}};window.onTs&&window.onTs();" }));
    await page.goto(base + file);
    await page.waitForFunction(() => window.__ts && window.__ts.length > 0);
    const r = await page.evaluate(() => window.__ts);
    assert.deepEqual(r, [key + ":" + (await page.evaluate(() => TURNSTILE_SITEKEY))], file);
    assert.equal(await page.evaluate((k) => tsToken(k), key), "tok-1234567890");
    await ctx.close();
  }
});

test("швидкість: сторінки на телефоні не «стрибають» під час завантаження (CLS < 0.1)", async () => {
  for (const file of ["", "about.html", "gallery.html", "desserts.html", "order.html", "reviews.html"]) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|google\.com\/maps|cloudflare/, (r) => r.abort());
    await page.goto(base + file);
    await page.waitForTimeout(800);
    const cls = await page.evaluate(() => window.__cls);
    assert.ok(cls < 0.1, (file || "головна") + ": зсув " + cls.toFixed(3));
    await ctx.close();
  }
});

test("сторінка 404 існує і веде на головну", () => {
  const html = fs.readFileSync(path.join(ROOT, "404.html"), "utf8");
  assert.match(html, /href="\/"/);
  assert.doesNotMatch(html, /\/torteniatko\//, "на власному домені сайт у корені");
  assert.match(html, /noindex/);
});

test("замовлення: подарункове пакування показує помітну примітку і йде на сервер", async () => {
  const { page, ctx, errors } = await open("#order");
  assert.ok(await page.isChecked('input[name=pack][value=simple]'), "за замовчуванням звичайне");
  assert.ok(await page.isHidden("#giftw"));
  assert.ok(await page.isHidden("#taxiw"), "блок адреси таксі схований, поки таксі не вибране");
  await page.check('input[name=pack][value=gift]');
  assert.ok(await page.isVisible("#giftw"));
  assert.match(await page.textContent("#giftw"), /зателефонуємо вам особисто/);
  await page.check('input[name=pack][value=simple]');
  assert.ok(await page.isHidden("#giftw"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Тортеня без ключа: рахує суму, і кнопка «Додати в кошик» кладе смаколики в кошик", async () => {
  const { page, ctx, errors } = await open("");
  await page.route(/\/functions\/ask/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ text: "[[DIRECT]]" }) }));
  await page.click("#aib");
  await page.fill("#q", "скільки буде 2 груші і 3 макарони орео");
  await page.press("#q", "Enter");
  const last = page.locator("#log .m.a").last();
  await page.waitForFunction(() => /Разом/.test([...document.querySelectorAll("#log .m.a")].pop().textContent));
  assert.match(await last.textContent(), /Груша \(десерт\) × 2/);
  await last.locator(".tadd").click();
  assert.match(await last.locator(".tadd").textContent(), /Додано \(5\)/);
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem("tt-cart")));
  assert.equal(cart.grusha, 2);
  await page.fill("#q", "яка погода в Парижі");
  await page.press("#q", "Enter");
  await page.waitForFunction(() => /цього я ще не знаю/.test([...document.querySelectorAll("#log .m.a")].pop().textContent));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Торти: окрема сторінка з групами, 20 000+, питання про ціну, Тортеня знає про торти", async () => {
  const { page, ctx, errors } = await open("");
  await page.goto(base + "cakes.html");
  assert.ok(await page.isVisible("#v-cakes .pride"));
  assert.match(await page.textContent("#v-cakes .pride"), /20 000/);
  assert.equal(await page.$$eval("#cakes .ckc", (x) => x.length), 6);
  assert.deepEqual(await page.$$eval("#cakes .ckc", (x) => x.map((c) => c.querySelectorAll(".ckcp img").length)), [3, 3, 3, 3, 3, 3]);
  assert.equal(await page.$$eval("#cakes .ckg:not([hidden])", (x) => x.length), 0);
  assert.ok(await page.$$eval("#cakes .ck img", (x) => x.length) >= 150);
  const srcs = await page.$$eval("#cakes .ck img", (x) => x.map((e) => e.getAttribute("src")));
  assert.equal(new Set(srcs).size, srcs.length);
  assert.ok(!srcs.some((s) => /\/(pusheen|kpop|crown|jubilee65)\.webp/.test(s)));
  await page.click('.ckc[data-open="baptism"]');
  assert.equal(await page.$$eval("#cakes .ckg:not([hidden])", (x) => x.map((e) => e.id).join()), "baptism");
  assert.ok(await page.isHidden("#cakes .ckfold"));
  await page.click('#baptism .ck');
  assert.ok(await page.isVisible("#lb.on"));
  await page.keyboard.press("Escape");
  await page.click("#baptism .ckback");
  assert.ok(await page.isVisible("#cakes .ckfold"));
  await page.click('#cgrps button[data-g="girls"]');
  assert.equal(await page.$$eval("#cakes .ckg:not([hidden])", (x) => x.map((e) => e.id).join()), "girls");
  assert.match(await page.textContent(".ckfaq"), /Ціна на торт формується індивідуально/);
  const a = await page.evaluate(() => faq("Скільки коштує торт на замовлення?"));
  assert.match(typeof a === "object" ? a.text : a, /індивідуально/);
  const b = await page.evaluate(() => faq("хочу замовити торт"));
  assert.match(typeof b === "object" ? b.text : b, /телеф|\+380/i);
  const nav = await page.$$eval("nav.main a", (x) => x.map((e) => e.textContent.trim()));
  assert.ok(nav.includes("Торти"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Різдво: шапка Тортеняти й сніжинки лише в сезон (?xmas=1 / ?xmas=0)", async () => {
  const { page, ctx, errors } = await open("");
  await page.goto(base + "cakes.html?xmas=1");
  assert.ok(await page.evaluate(() => XMAS && mascot("wave").includes("#D2333F")));
  assert.ok(await page.$(".snow i"));
  await page.goto(base + "cakes.html?xmas=0");
  assert.ok(await page.evaluate(() => !XMAS && !mascot("wave").includes("#D2333F")));
  assert.equal(await page.$(".snow"), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Тортеня: спершу питає Claude (різні відповіді), а якщо Claude мовчить, відповідає сам", async () => {
  const { page, ctx, errors } = await open("");
  let calls = 0;
  await page.route(/\/functions\/ask/, (r) => { calls++; r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ text: calls === 1 ? "Відповідь від Claude №1" : "[[DIRECT]]" }) }); });
  await page.click("#aib");
  await page.fill("#q", "Ціни");
  await page.press("#q", "Enter");
  await page.waitForFunction(() => /Claude №1/.test(document.querySelector("#log").textContent));
  await page.fill("#q", "Ціни");
  await page.press("#q", "Enter");
  await page.waitForFunction(() => [...document.querySelectorAll("#log .m.a")].pop().textContent.match(/грн/));
  assert.equal(calls, 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Торти: зверху посилання на Instagram і Facebook з іншими фото", async () => {
  const { page, ctx, errors } = await open("");
  await page.goto(base + "cakes.html");
  assert.ok(await page.isVisible("#v-cakes .ckmore"));
  const hrefs = await page.$$eval("#v-cakes .ckmore a", (x) => x.map((a) => a.href));
  assert.ok(hrefs.some((h) => h.includes("instagram.com/torteniatko")));
  assert.ok(hrefs.some((h) => h.includes("facebook.com")));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("O10: у формі замовлення не можна вибрати дату далі ніж за 60 днів, у «На свято» — за рік", async () => {
  const { page, ctx, errors } = await open("");
  await page.goto(base + "order.html");
  const [min, max] = await page.$eval("#d", (e) => [e.min, e.max]);
  assert.equal((new Date(max) - new Date(min)) / 864e5, 60);
  await page.goto(base + "party.html");
  const r = await page.$eval("#rd", (e) => [e.min, e.max]);
  assert.equal((new Date(r[1]) - new Date(r[0])) / 864e5, 365);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("G3: на сторінці десертів є меню з цінами для Google (schema.org Menu) з menu.js", async () => {
  const { page, ctx, errors } = await open("#desserts");
  const ld = JSON.parse(await page.$eval("#ld-menu", (e) => e.textContent));
  assert.equal(ld["@type"], "Menu");
  const items = ld.hasMenuSection.flatMap((s) => s.hasMenuItem);
  const menu = await page.evaluate(() => MENU);
  assert.equal(items.length, menu.desserts.length + menu.sweets.length + menu.macarons.length + menu.bread.length);
  const grusha = items.find((i) => i.name === "Груша");
  assert.equal(grusha.offers.price, String(menu.desserts.find((d) => d.id === "grusha").price));
  assert.equal(grusha.offers.priceCurrency, "UAH");
  assert.ok(items.some((i) => i.name === "Геліодор" && i.offers.price === String(menu.sweets.find((d) => d.id === "heliodor").price)));
  const bakery = JSON.parse(await page.$eval('script[type="application/ld+json"]:not(#ld-menu)', (e) => e.textContent));
  assert.equal(bakery.hasMenu, "https://torteniatko.com.ua/desserts.html");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("I12: після замовлення можна одним натиском повторити його; того, чого немає, не додаємо", async () => {
  const { page, ctx, errors } = await open("");
  await page.goto(base + "order.html");
  assert.ok(await page.isHidden("#again"), "без минулого замовлення кнопки немає");
  await page.route(/menu\.js/, async (r) => { const src = fs.readFileSync(path.join(ROOT, "menu.js"), "utf8"); r.fulfill({ status: 200, contentType: "text/javascript", body: src + "\nMENU.desserts.find(function(d){return d.id==='laym'}).off=true;" }); });
  const offItem = { id: "laym", name: "Лайм" };
  await page.evaluate((off) => localStorage.setItem("tt-last", JSON.stringify({ items: [{ id: "grusha", q: 2 }, { id: off, q: 1 }, { id: "nema-takoho", q: 1 }], date: "2026-12-01" })), offItem.id);
  await page.reload();
  assert.ok(await page.isVisible("#again"));
  assert.match(await page.textContent("#againtx"), /Груша × 2/);
  await page.click("#againbtn");
  assert.deepEqual(await page.evaluate(() => Q), { grusha: 2 });
  assert.match(await page.textContent("#againnote"), new RegExp("Зараз немає: " + offItem.name));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("I13: сайт можна встановити як застосунок: маніфест, іконки, apple-touch-icon", async () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.equal(m.short_name, "Тортенятко"); assert.equal(m.display, "standalone");
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(ROOT, i.src)), i.src);
  assert.ok(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  for (const f of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html") && !/^(admin|backlog|google)/.test(f))) {
    const h = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.match(h, /<link rel="manifest" href="\/?manifest.webmanifest">/, f);
    assert.match(h, /apple-touch-icon/, f);
  }
  assert.ok(fs.existsSync(path.join(ROOT, "sw.js")));
  const { page, ctx, errors } = await open("");
  assert.equal(await page.evaluate(async () => (await fetch("manifest.webmanifest")).status), 200);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("I11: в адмінці (Новини) є кнопка «Увімкнути кнопки в Telegram»", async () => {
  const { page, ctx, errors } = await openAdmin();
  await page.click('.tabs button[data-t="news"]');
  await page.click("#tgsetup");
  await page.waitForFunction(() => /Готово/.test(document.querySelector("#tgerr").textContent));
  assert.ok(page.saves.some((s) => s.action === "tgsetup"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("I10: галерея береться з gallery.js, а в адмінці фото можна додати, поставити першим і прибрати", async () => {
  const { page, ctx, errors } = await open("#gallery");
  const g = await page.evaluate(() => GALLERY.photos);
  const first = await page.$eval("#gl .gi img", (e) => e.getAttribute("src"));
  assert.ok(first.endsWith(g[0].img + ".webp"));
  await page.goto(base);
  assert.equal(await page.$$eval("#gt .gi", (x) => x.length), 8);
  await ctx.close();
  const a = await openAdmin();
  await a.page.click('.tabs button[data-t="gallery"]');
  assert.equal(await a.page.$$eval("#p-gallery .gph", (x) => x.length), g.length);
  await a.page.click('#p-gallery [data-gfirst="2"]');
  assert.equal(await a.page.$eval("#ga0", (e) => e.value), g[2].alt);
  a.page.once("dialog", (d) => d.accept());
  await a.page.click('#p-gallery [data-gdel="1"]');
  assert.equal(await a.page.$$eval("#p-gallery .gph", (x) => x.length), g.length - 1);
  await a.page.fill("#ga0", "Новий підпис");
  await a.page.click("#save");
  await a.page.waitForFunction(() => /Збережено/.test(document.querySelector("#st").textContent));
  const sv = a.page.saves.find((s) => s.kind === "gallery");
  assert.equal(sv.data.photos[0].alt, "Новий підпис");
  assert.equal(sv.data.photos.length, g.length - 1);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(errors, []);
  await a.ctx.close();
});

test("I9: святковий графік: на зачинений день час не вибрати, графік видно в «Контактах», адмінка його зберігає", async () => {
  const later = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  const sp = [{ date: later(5), closed: true, note: "Новий рік" }, { date: later(6), from: "10:00", to: "18:00" }];
  const { page, ctx, errors } = await open("");
  await page.route(/menu\.js/, async (r) => { const src = fs.readFileSync(path.join(ROOT, "menu.js"), "utf8"); r.fulfill({ status: 200, contentType: "text/javascript", body: src + "\nMENU.special=" + JSON.stringify(sp) + ";" }); });
  await page.goto(base + "order.html");
  await page.fill("#d", later(5)); await page.dispatchEvent("#d", "change");
  assert.equal(await page.$$eval("#times input:not(:disabled)", (x) => x.length), 0);
  assert.match(await page.textContent("#tnote"), /зачинено \(Новий рік\)/);
  await page.fill("#d", later(6)); await page.dispatchEvent("#d", "change");
  const on = await page.$$eval("#times input:not(:disabled)", (x) => x.map((e) => e.value));
  assert.equal(on[0], "10:00"); assert.equal(on[on.length - 1], "17:30");
  await page.goto(base + "contacts.html");
  assert.match(await page.textContent("#hrs"), /Святковий графік:.*зачинено \(Новий рік\).*з 10:00 до 18:00/);
  assert.deepEqual(errors, []);
  await ctx.close();
  const a = await openAdmin();
  await a.page.click("#spadd");
  await a.page.fill("#spd0", later(7)); await a.page.dispatchEvent("#spd0", "change");
  await a.page.selectOption("#spm0", "hours");
  await a.page.selectOption("#spt0", "16:00");
  await a.page.fill("#spn0", "Святвечір");
  await a.page.click("#save");
  await a.page.waitForFunction(() => /Збережено/.test(document.querySelector("#st").textContent));
  assert.deepEqual(a.page.saves.find((s) => s.kind === "menu").data.special, [{ date: later(7), from: "09:00", to: "16:00", note: "Святвечір" }]);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
});

test("I17: в адмінці новина має галочки «Надіслати в Telegram» і «Акція»; акція видно на сайті", async () => {
  const a = await openAdmin();
  await a.page.click('.tabs button[data-t="news"]');
  assert.ok(await a.page.isChecked("#nn-tg"));
  await a.page.check("#nn-promo");
  await a.page.fill("#nn-t", "Знижка на макарони");
  await a.page.click("#nn-go");
  await a.page.waitForFunction(() => /опубліковано/.test(document.querySelector("#st").textContent));
  const it = a.page.saves.find((s) => s.kind === "news").data.items[0];
  assert.equal(it.tg, true); assert.equal(it.promo, true);
  await a.ctx.close();
  const { page, ctx, errors } = await open("");
  await page.route(/news\.js/, async (r) => { const src = fs.readFileSync(path.join(ROOT, "news.js"), "utf8"); r.fulfill({ status: 200, contentType: "text/javascript", body: src + "\nNEWS.items[0].promo=true;" }); });
  await page.goto(base + "news.html");
  assert.ok(await page.isVisible("#nwlist .nw.promo .nwpromo"));
  assert.ok(await page.isHidden("#tgch"), "без адреси каналу посилання немає");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("I14: свіжий рейтинг і відгуки з Google Карт з'являються на сторінці «Відгуки», а без Google — як раніше", async () => {
  const { page, ctx, errors } = await open("");
  await page.route(/\/functions\/greviews/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, rating: 4.8, count: 41, url: "https://maps.google.com/?cid=1", reviews: [{ name: "Олена К.", author: "https://www.google.com/maps/contrib/1", stars: 5, text: "Найсмачніші макарони в Стрию! <b>", when: "тиждень тому", url: "https://maps.google.com/r1" }] }) }));
  await page.goto(base + "reviews.html");
  await page.waitForSelector("#grev:not([hidden])");
  assert.match(await page.textContent("#rvsum"), /4,8.*41 відгуків/);
  assert.match(await page.textContent("#grevgrid"), /Найсмачніші макарони в Стрию! <b>/);
  assert.match(await page.textContent("#grev"), /надає Google/);
  await ctx.close();
  const b = await open("");
  await b.page.route(/\/functions\/greviews/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{\"ok\":false}" }));
  await b.page.goto(base + "reviews.html");
  await b.page.waitForTimeout(300);
  assert.ok(await b.page.isHidden("#grev"));
  assert.match(await b.page.textContent("#rvsum"), /4,9/);
  assert.deepEqual(errors.concat(b.errors), []);
  await b.ctx.close();
});

test("I15: якщо підключено стрічку Behold, нові дописи Instagram показуються самі", async () => {
  const { page, ctx, errors } = await open("");
  await page.route(/config\.js/, async (r) => { const src = fs.readFileSync(path.join(ROOT, "config.js"), "utf8"); r.fulfill({ status: 200, contentType: "text/javascript", body: src + '\nBEHOLD_FEED_URL="https://feeds.behold.so/TestFeed123";' }); });
  await page.route(/feeds\.behold\.so/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ posts: [{ permalink: "https://www.instagram.com/p/ABC123/", mediaType: "IMAGE", sizes: { medium: { mediaUrl: "https://behold.pictures/x.jpg" } }, prunedCaption: "Нові макарони!" }, { permalink: "https://evil.example/p", mediaUrl: "https://x/y.jpg" }] }) }));
  await page.route(/behold\.pictures/, (r) => r.abort());
  await page.goto(base + "news.html");
  await page.waitForSelector("#iglist .igp");
  assert.equal(await page.$$eval("#iglist .igp", (x) => x.length), 1);
  assert.equal(await page.$eval("#iglist .igp", (a) => a.href), "https://www.instagram.com/p/ABC123/");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Десерти окремим розділом: Геліодор, Lave та інші з цінами, можна додати в кошик", async () => {
  const { page, ctx, errors } = await open("#desserts");
  const names = await page.$$eval("#g-s .card h3", (x) => x.map((e) => e.textContent.trim()));
  assert.equal(names.length, 7);
  assert.ok(names.includes("Геліодор") && names.includes("Lave"));
  assert.equal(await page.$$eval("#g-d .card h3", (x) => x.filter((e) => /Геліодор|Lave/.test(e.textContent)).length), 0, "не серед корпусних");
  assert.equal(await page.$$eval("#g-s .card.off, #g-s .card.vonly", (x) => x.length), 0);
  await page.click('#g-s button[data-id="heliodor"][data-d="1"]');
  assert.equal(await page.evaluate(() => Q.heliodor), 1);
  assert.match(await page.textContent("#g-s"), /Мигдальна меренга, вершково-сметанковий крем з цикорієм/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Сайт не надсилає замовлення без правильного телефону", async () => {
  const { page, ctx, orders, errors } = await open("");
  await fillForm(page);
  await page.evaluate(() => { Q.grusha = 1; render(); });
  for (const v of ["", "1234567", "50 12"]) {
    await page.fill("#p", v);
    await page.click('#f button[type="submit"]');
    assert.match(await page.textContent("#err"), /правильний номер телефону/, v);
  }
  assert.equal(orders.length, 0);
  await page.fill("#p", "50 123 45 67");
  await page.click('#f button[type="submit"]');
  await page.waitForFunction(() => /Дякуємо/.test(document.querySelector("#err").textContent));
  assert.equal(orders.length, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});
