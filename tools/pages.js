// Робить окремі сторінки сайту з index.html (задача P1).
// index.html це «шаблон» і водночас головна сторінка. Скрипт копіює його в about.html, desserts.html тощо,
// ставить кожній свій заголовок, опис і адресу, а сайт показує на кожній сторінці лише її розділ.
//
// ЗАПУСКАТИ ПІСЛЯ КОЖНОЇ ЗМІНИ index.html:   node tools/pages.js
// Тест tests/pages.test.js перевіряє, що сторінки не забули перезібрати.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const SITE = "https://hristinagladish.github.io/torteniatko/";

const PAGES = {
  about: ["Про нас", "Історія сімейної кондитерської «Тортенятко» у Стрию: Мар’яна і Микола Гладиш, понад 20 000 тортів і 5 років разом із вами."],
  cakes: ["Торти на замовлення", "Торти на замовлення від «Тортенятка» у Стрию: бенто з написами, дитячі, святкові, весільні, на хрестини й перше причастя. Мар’яна зробила понад 20 000 тортів."],
  news: ["Новини", "Новини кондитерської «Тортенятко» у Стрию, свіжі дописи й рілси з Instagram і Facebook."],
  desserts: ["Десерти й макарони", "Корпусні десерти у формі фруктів і французькі макарони від «Тортенятка» у Стрию. Ціни, фото і замовлення онлайн."],
  bread: ["Бездріжджовий хліб", "Бездріжджовий хліб власного виробництва від «Тортенятка» у Стрию: фромаж, фітнес, класичний. Ціни і замовлення онлайн."],
  party: ["Смаколики на свято", "Десерти й макарони на день народження, хрестини чи корпоратив від «Тортенятка» у Стрию. Залиште запит онлайн."],
  gallery: ["Галерея", "Фото десертів, макаронів, хліба й тортів кондитерської «Тортенятко» у Стрию."],
  reviews: ["Відгуки гостей", "Справжні відгуки гостей про «Тортенятко» у Стрию: 4,9 на Google Картах. Залиште і свій відгук."],
  contacts: ["Контакти", "«Тортенятко»: вул. Б. Хмельницького, 68, Стрий. Працюємо щодня з 9:00 до 21:00. Карта, Instagram і Facebook."],
  order: ["Замовлення", "Оформіть замовлення десертів, макаронів і хліба «Тортенятка» онлайн: самовивіз у Стрию або таксі."],
};

function build(src, page) {
  const [title, desc] = PAGES[page];
  const full = title + " — Тортенятко — кондитерська та пекарня у Стрию";
  const url = SITE + page + ".html";
  let s = src;
  const rep = (re, to) => { if (!re.test(s)) throw new Error(page + ": не знайшла " + re); s = s.replace(re, to); };
  rep(/<title>[^<]*<\/title>/, "<title>" + full + "</title>");
  rep(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + desc + '">');
  rep(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + full + '">');
  rep(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + desc + '">');
  rep(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + url + '">');
  rep(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + url + '">');
  rep(/<body data-page="home">/, '<body data-page="' + page + '">');
  return "<!-- ЗГЕНЕРОВАНО з index.html скриптом tools/pages.js. Не змінюй цей файл: змінюй index.html і запусти node tools/pages.js -->\n" + s;
}

function all() {
  const src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const out = {};
  for (const p of Object.keys(PAGES)) out[p + ".html"] = build(src, p);
  return out;
}

if (require.main === module) {
  const out = all();
  for (const [f, html] of Object.entries(out)) fs.writeFileSync(path.join(ROOT, f), html);
  // карта сайту для Google
  const urls = [SITE].concat(Object.keys(PAGES).map((p) => SITE + p + ".html"));
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map((u) => "  <url><loc>" + u + "</loc></url>").join("\n") + "\n</urlset>\n");
  console.log("Готово: " + Object.keys(out).join(", ") + ", sitemap.xml");
}
module.exports = { all, PAGES };
