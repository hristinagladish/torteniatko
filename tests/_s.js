const { chromium } = require("playwright");
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const { readData } = require("../netlify/shared/datafile"); const fs = require("fs");
  const data = { menu: readData(fs.readFileSync("menu.js","utf8")), news: readData(fs.readFileSync("news.js","utf8")), reviews: readData(fs.readFileSync("reviews.js","utf8")), gallery: readData(fs.readFileSync("gallery.js","utf8")) };
  await p.route(/\/functions\/admin/, (r) => { const q = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(q.action === "me" ? { ok: true, email: "m@g.com", name: "Мар’яна" } : { ok: true, data }) }); });
  await p.route(/accounts\.google|fonts\./, r => r.abort());
  await p.goto("http://localhost:8776/admin.html?test=1"); await p.waitForSelector("#app:not([hidden])");
  await p.click('.tabs button[data-t="gallery"]'); await p.waitForTimeout(800);
  await p.screenshot({ path: "/tmp/adm_gal.png" }); await b.close(); })().catch(e => console.log(e.message));
