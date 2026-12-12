// P1: окремі сторінки мають бути перезібрані після кожної зміни index.html.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { all, PAGES } = require("../tools/pages.js");

test("сторінки about.html, desserts.html… зібрані з поточного index.html (node tools/pages.js)", () => {
  for (const [f, html] of Object.entries(all())) {
    const cur = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.ok(cur === html, f + " застарів: запусти node tools/pages.js");
  }
});

test("у кожної сторінки свій заголовок, опис і адреса", () => {
  for (const p of Object.keys(PAGES)) {
    const html = fs.readFileSync(path.join(__dirname, "..", p + ".html"), "utf8");
    assert.match(html, new RegExp('<body data-page="' + p + '">'));
    assert.match(html, new RegExp("<title>" + PAGES[p][0]));
    assert.match(html, new RegExp('rel="canonical" href="[^"]+/' + p + '\\.html"'));
  }
});

test("на сайті не лишилось старих посилань виду href=\"#desserts\"", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.doesNotMatch(html, /href="#(home|about|news|desserts|macarons|bread|party|gallery|reviews|contacts|order)"/);
});

test("власний домен: CNAME, robots.txt і канонічні адреси на torteniatko.com.ua", () => {
  const fs = require("fs"), path = require("path"), R = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  assert.equal(R("CNAME").trim(), "torteniatko.com.ua");
  assert.match(R("robots.txt"), /Sitemap: https:\/\/torteniatko\.com\.ua\/sitemap\.xml/);
  for (const f of ["index.html", "desserts.html", "cakes.html", "sitemap.xml"]) {
    assert.doesNotMatch(R(f), /hristinagladish\.github\.io\/torteniatko/, f);
  }
  assert.match(R("desserts.html"), /<link rel="canonical" href="https:\/\/torteniatko\.com\.ua\/desserts\.html">/);
});
