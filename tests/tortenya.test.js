// Тести «мозку» Тортеняти без ключа Claude (tortenya.js): різні формулювання одних і тих самих питань.
const test = require("node:test");
const assert = require("node:assert");
const MENU = require("../menu.js");
const T = require("../tortenya.js");
const A = (q) => T.answer(q, MENU);
const price = (cat, name) => MENU[cat].find((x) => x.name === name).price;

test("рахує суму з цифрами й словами", () => {
  let r = A("скільки буде 3 груші і 2 манго");
  assert.match(r.text, /Груша \(десерт\) × 3/);
  assert.match(r.text, /Манго \(десерт\) × 2/);
  assert.match(r.text, new RegExp("Разом: " + (price("desserts", "Груша") * 3 + price("desserts", "Манго") * 2) + " грн"));
  assert.deepEqual(r.add.map((x) => x.q), [3, 2]);
  r = A("дві малини макарон, один фромаж");
  assert.match(r.text, /Малина \(макарон\) × 2/);
  assert.match(r.text, /Фромаж \(хліб\) × 1/);
});

test("сума понад ліміт: попереджає і не пропонує кошик", () => {
  const r = A("10 груш і 10 кокосових десертів");
  assert.match(r.text, /до 1000 грн/);
  assert.equal(r.add, undefined);
});

test("ціна й наявність окремого смаколика, різні формулювання", () => {
  for (const q of ["скільки коштує груша?", "а груші є?", "Груша ціна", "почому грушка"]) {
    const r = A(q);
    assert.ok(r, q);
    assert.match(r.text, /Груша \(десерт\): \d+ грн/, q);
  }
  const r = A("ферреро");
  assert.match(r.text, /Ферреро Роше \(макарон\): 79 грн/);
  assert.equal(r.add[0].id, MENU.macarons.find((x) => x.name === "Ферреро Роше").id);
});

test("неоднозначна назва (Малина є і десертом, і макароном) показує обидва", () => {
  const r = A("скільки коштує малина");
  assert.match(r.text, /Малина \(десерт\)/);
  assert.match(r.text, /Малина \(макарон\)/);
  assert.match(A("кокосовий макарон").text, /Кокос \(макарон\): 79 грн/);
});

test("меню за розділами", () => {
  assert.match(A("які макарони у вас є?").text, /Апельсин 79 грн/);
  assert.match(A("який хліб маєте").text, /Фромаж/);
  assert.match(A("покажи десерти").text, /Груша/);
});

test("поради за смаком і приводом", () => {
  assert.match(A("хочу щось кисленьке").text, /Лайм|Малина|Смородина|Апельсин/);
  assert.match(A("люблю шоколад").text, /Ферреро Роше|Снікерс|Орео/);
  assert.match(A("що порадиш?").text, /хіти/);
  assert.match(A("що взяти на день народження").text, /свято|«На свято»/i);
  assert.match(A("подарунок для мами").text, /подарункове пакування/);
  assert.match(A("що взяти дитині").text, /Малечі/);
});

test("не вигадує: склад, алергени, оплата, торти на замовлення, дієти → телефон", () => {
  for (const q of ["чи є глютен?", "який склад груші", "можна оплатити карткою?", "хочу торт на замовлення з написом", "це корисно при діабеті?"]) {
    const r = A(q);
    assert.ok(r, q);
    assert.match(r.text, /\+380 63 725 91 30/, q);
  }
});

test("привітання, подяка, «хто ти»", () => {
  assert.match(A("привіт").text, /Тортеня/);
  assert.match(A("дякую!").text, /радий/);
  assert.match(A("ти хто").text, /Тортеня/);
});

test("незнайоме питання → null, а fallback підказує, що вміє, і дає телефони", () => {
  assert.equal(A("яка погода в Парижі"), null);
  assert.match(T.fallback(), /\+380 63 725 91 30/);
});

test("товар «тимчасово немає» Тортеня не пропонує в кошик", () => {
  const x = MENU.desserts.find((d) => d.name === "Груша");
  x.off = true;
  try {
    const r = A("скільки коштує груша");
    assert.match(r.text, /тимчасово немає/);
    assert.equal(r.add, undefined);
  } finally { delete x.off; }
});

test("кількості без коми, «5 макаронів» без смаку, поради «до чаю» і «фруктове»", () => {
  let r = A("2 орео 3 снікерс");
  assert.match(r.text, /Орео \(макарон\) × 2/);
  assert.match(r.text, /Снікерс \(макарон\) × 3/);
  r = A("скільки коштують 5 макарон");
  assert.match(r.text, /5 × 79 грн = 395 грн/);
  assert.match(A("щось до чаю").text, /макарони/);
  assert.doesNotMatch(A("хочу щось фруктове").text, /Карамельна кава/);
});

test("торти: ціна індивідуально, загальне питання, «тортенятко» не плутає з тортом", () => {
  const txt = (q) => { const a = A(q); return a && (a.text || a); };
  assert.match(txt("скільки коштує торт?"), /індивідуально/);
  assert.match(txt("які торти ви робите"), /20 000/);
  assert.doesNotMatch(String(txt("де знаходиться тортенятко") || ""), /20 000 тортів/);
});

test("розділ «Десерти»: впізнає за повною назвою, не плутає з малиною, дає справжню ціну", () => {
  const txt = (q) => { const a = A(q); return a && (a.text || a); };
  assert.match(txt("скільки коштує малина пломбір"), new RegExp("Малина-пломбір.*" + price("sweets", "Малина-пломбір") + " грн"));
  assert.doesNotMatch(txt("скільки коштує малина пломбір"), /160 грн/);
  assert.match(txt("скільки коштує малина"), /Малина/);
  assert.doesNotMatch(txt("скільки коштує малина"), /пломбір/i);
  assert.doesNotMatch(String(txt("2 макарони малина") || ""), /пломбір/i);
  assert.match(txt("скільки коштує геліодор"), new RegExp(price("sweets", "Геліодор") + " грн"));
});

test("десерти лише у вітрині (без ціни) не дають ціну 0", () => {
  const M = JSON.parse(JSON.stringify(MENU)); Object.assign(M, { all: MENU.all, min: MENU.min, priceText: MENU.priceText, hits: MENU.hits });
  M.sweets[0] = Object.assign({}, M.sweets[0], { price: 0, off: true });
  const a = T.answer("скільки коштує " + M.sweets[0].name.toLowerCase(), M), t = a && (a.text || a);
  assert.match(t, /уточнюйте/);
  assert.doesNotMatch(t, /(^|\s|:)0 грн/);
});

test("різноманітність: одне й те саме питання двічі поспіль дає різне формулювання", () => {
  let same = 0;
  for (let i = 0; i < 20; i++) { const a = A("скільки коштує груша").text, b = A("скільки коштує груша").text; if (a === b) same++; }
  assert.equal(same, 0);
  assert.match(A("скільки коштує груша").text, /Груша/);
});
