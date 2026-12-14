// «Мозок» Тортеняти без ключа Claude: розуміє питання своїми словами й відповідає готовими,
// але «живими» відповідями. Усі назви й ціни бере з menu.js, тож після змін в адмінці знає нове саме.
// Уміє: рахувати суму («3 груші і 2 макарони апельсин»), казати ціну й наявність, радити за смаком
// і приводом, показувати меню за розділами, підказувати графік, адресу, телефони, таксі, пакування.
// Не вигадує: про склад, алергени, оплату й торти на замовлення чесно радить зателефонувати.
// Якщо питання зовсім незнайоме, повертає null (тоді сайт пробує сервер, а потім fallback()).
(function (root) {
  var PHONES = "+380 63 725 91 30 або +380 68 626 83 01";
  var ADDR = "вул. Б. Хмельницького, 68, м. Стрий";
  var KIND = { desserts: "десерт", sweets: "десерт", macarons: "макарон", bread: "хліб" };
  var NUM = { "один": 1, "одна": 1, "одну": 1, "одне": 1, "одного": 1, "два": 2, "дві": 2, "двоє": 2, "пару": 2, "пара": 2, "три": 3, "троє": 3,
    "чотири": 4, "п'ять": 5, "пять": 5, "шість": 6, "сім": 7, "вісім": 8, "дев'ять": 9, "девять": 9, "десять": 10 };
  var CAT_RE = { macarons: /^макар/, desserts: /^(десерт|тістеч|тортик)/, bread: /^(хліб|хлiб|буханц|батон)/ };

  function norm(s) {
    return String(s || "").toLowerCase().replace(/[’ʼ`´]/g, "'").replace(/ё/g, "е").replace(/[^a-zа-яіїєґ0-9'\s+,.-]/g, " ").replace(/\s+/g, " ").trim();
  }
  function tokens(s) { return norm(s).split(/[\s,.+-]+/).filter(Boolean); }
  function stem(w) { var L = w.length; return w.slice(0, Math.max(3, Math.min(L - 1, 5))); }

  // Для кожного товару: «основи» слів назви. Назва з кількох слів збігається, якщо збігся
  // хоч один характерний корінь (від 4 літер) або всі короткі.
  function catalog(M) {
    var out = [];
    ["desserts", "sweets", "macarons", "bread"].forEach(function (c) {
      (M[c] || []).forEach(function (x) {
        var ws = tokens(x.name).filter(function (w) { return w.length >= 3; });
        out.push({ x: x, cat: c, stems: ws.map(stem) });
      });
    });
    return out;
  }
  function hasStem(toks, st) { for (var i = 0; i < toks.length; i++) if (toks[i].indexOf(st) === 0) return true; return false; }
  function matches(toks, it) {
    if (!it.stems.length) return false;
    // розділ «Десерти» (Малина-пломбір, Три шоколади…) і десерти «лише у вітрині» впізнаємо тільки за повною назвою,
    // щоб «малина» не плуталась з «Малина-пломбір», а «шоколад» з «Три шоколади»
    if (it.cat === "sweets" || (it.x.off && !(it.x.price > 0))) return it.stems.every(function (s) { return hasStem(toks, s); });
    var long = it.stems.filter(function (s) { return s.length >= 4; });
    if (long.some(function (s) { return hasStem(toks, s); })) return true;
    return it.stems.every(function (s) { return hasStem(toks, s); });
  }
  function catOf(toks) {
    for (var c in CAT_RE) for (var i = 0; i < toks.length; i++) if (CAT_RE[c].test(toks[i])) return c;
    return null;
  }
  function numOf(toks) {
    for (var i = 0; i < toks.length; i++) {
      if (/^\d{1,2}$/.test(toks[i])) return Number(toks[i]);
      if (NUM[toks[i]]) return NUM[toks[i]];
    }
    return null;
  }
  // Знайти товари в шматку тексту. Якщо назва є і в десертах, і в макаронах (Малина, Кокос),
  // беремо розділ, названий поруч, або десерт за замовчуванням і позначаємо, що варто уточнити.
  function find(C, chunk) {
    var toks = tokens(chunk), cat = catOf(toks), hits = C.filter(function (it) { return matches(toks, it); });
    // якщо збіглась довша назва («Малина-пломбір»), коротшу, що в ній міститься («Малина»), не показуємо
    hits = hits.filter(function (it) { var n = norm(it.x.name); return !hits.some(function (h) { var m = norm(h.x.name); return m !== n && m.length > n.length && m.indexOf(n) === 0; }); });
    var byName = {};
    hits.forEach(function (it) { var k = norm(it.x.name); (byName[k] = byName[k] || []).push(it); });
    var res = [];
    Object.keys(byName).forEach(function (k) {
      var g = byName[k], pick = g.filter(function (it) { return it.cat === cat; })[0];
      if (!pick) pick = g.length > 1 ? g.filter(function (it) { return it.cat === "desserts"; })[0] || g[0] : g[0];
      res.push({ it: pick, ambiguous: g.length > 1 && !g.some(function (it) { return it.cat === cat; }), all: g });
    });
    return { res: res, cat: cat, n: numOf(toks) };
  }
  function label(it) { return it.x.name + " (" + KIND[it.cat] + ")"; }
  function grn(n) { return n > 0 ? n + " грн" : "ціну уточнюйте в кондитерській"; }
  function list(M, c) {
    return M[c].map(function (x) { return x.name + " " + grn(x.price) + (x.off && x.price > 0 ? " (тимчасово немає)" : x.off ? " (лише у вітрині)" : ""); }).join(", ");
  }
  function kyiv() {
    var o = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).forEach(function (p) { o[p.type] = p.value; });
    return Number(o.hour) * 60 + Number(o.minute);
  }
  function pickTasty(C, re) {
    return C.filter(function (it) { return !it.x.off && re.test(norm(it.x.name + " " + it.x.desc)); });
  }
  function names(arr) { return arr.slice(0, 4).map(function (it) { return label(it) + " за " + grn(it.x.price); }).join(", "); }
  var R = function (text, add) { return add && add.length ? { text: text, add: add } : { text: text }; };

  function answer(q, M) {
    M = M || root.MENU;
    var t = norm(q), toks = tokens(q), C = catalog(M);
    if (!t) return null;
    var has = function (re) { return re.test(t); };

    // 1. Привітання, подяки, «хто ти»
    if (toks.length <= 4 && has(/^(привіт|вітаю|добр(ий|ого)|здрастуйте|хай|hello|hi)(\s|$|!|,|\.)/))
      return R("Привіт! Я Тортеня 🍰 Можу порадити десерт, порахувати замовлення чи підказати, як нас знайти. Що вас цікавить?");
    if (has(/(дякую|дякі|спасибі|спс)/) && toks.length <= 6) return R("Завжди радий допомогти! Смачного дня 🍒");
    if (has(/(бувай|до побачення|па-па)/)) return R("До зустрічі! Заходьте по смаколики 💛");
    if (has(/(хто ти|ти хто|ти бот|ти робот|як тебе звати)/)) return R("Я Тортеня, маленький тортик із вишенькою і жартівливий «солодкий нутриціолог» «Тортенятка». Знаю все меню й ціни, а на складні питання кличу на допомогу людей 😉");
    if (has(/(як справи|як ти|що робиш)/)) return R("Чудово! Стою у вітрині й рахую макарони. Поки що їх 7 смаків, і всі мої улюблені 😄 Чим допомогти?");

    // 2a. Склад, алергени, оплата, торти на замовлення: чесно кличемо людей
    if (has(/(алерг|склад|глютен|лактоз|веган|яйц|молок|інгредієнт)/)) return R("Склад і алергени краще уточнити в нас особисто, щоб не помилитися: " + PHONES + " 📞 Ми все підкажемо.");
    if (has(/(оплат|карт|готівк|переказ|розрахув|передоплат)/)) return R("Як зручніше оплатити, підкажемо, коли зателефонуємо щодо замовлення. Або дзвоніть самі: " + PHONES + ".");
    var CAKE = /(^|\s)(торт|торти|торта|тортів|тортом|торту|тортах|тортами|бенто)(\s|$|\?|!|,|\.)/;
    if (has(CAKE) && has(/(скільки|ціна|ціну|ціни|вартіст|кошту|прайс)/)) return R("Ціна на торт формується індивідуально для кожної заявки. Вартість складається з вибору основи для торта, ваги та складності оформлення. Зателефонуйте нам: " + PHONES + ", і ми допоможемо підібрати начинку й дизайн та розрахуємо ваш унікальний торт 🎂");
    if (has(CAKE) && has(/(замов|індивід|напис|фото|ярус|весіл|на замовл)/)) return R("Торти на замовлення обговорюємо особисто: смак, розмір, оформлення. Телефонуйте " + PHONES + " або залиште запит на сторінці «На свято» 🎂 Фото наших тортів дивіться на сторінці «Торти».");
    if (has(CAKE)) return R("Торти: наша головна гордість! Мар’яна зробила вже понад 20 000 тортів 🎂 Робимо на замовлення: бенто з написами, дитячі, святкові й ювілейні, весільні, на хрестини й перше причастя. Фото на сторінці «Торти», а замовити можна за телефоном " + PHONES + ".");
    if (has(/(зберіг|холодильн|свіж|скільки днів|термін)/)) return R("Як і скільки зберігати десерти, найкраще підкажуть кондитери: " + PHONES + ". Але чесно, у нас вони рідко доживають до завтра 😄");

    if (has(/(діє|схуд|калор|без цукр|діабет|корисн|здоров)/)) return R("Я лише жартівливий нутриціолог 😄 Калорій не рахую і медичних порад не даю. Якщо є обмеження у харчуванні, уточніть склад телефоном: " + PHONES + ". А з корисного точно знаю: увесь наш хліб бездріжджовий!");
    // 2. Порахувати суму: «3 груші і 2 апельсинових макарони», «скільки буде ...»
    var t2 = t.replace(/\s(?=(\d{1,2}|один|одна|одну|два|дві|три|чотири|п'ять|пять|шість|сім|вісім|дев'ять|десять)\s)/g, ",");
    var chunks = t2.split(/,|\sі\s|\sта\s|\sй\s|\+|\sплюс\s/);
    var order = [], unsure = [];
    chunks.forEach(function (ch) {
      var f = find(C, ch);
      if (f.res.length === 1 && (f.n || chunks.length > 1 || has(/(скільки буде|скільки вийде|порахуй|разом|загалом|коштуватим|коштуват)/))) {
        order.push({ it: f.res[0].it, q: f.n || 1 });
        if (f.res[0].ambiguous) unsure.push(f.res[0]);
      }
    });
    var wantsCalc = order.length && (order.length > 1 || order[0].q > 1 || has(/(скільки буде|скільки вийде|порахуй|разом|загалом|коштуватим)/));
    if (wantsCalc) {
      var sum = 0, lines = [], add = [], offs = [];
      order.forEach(function (o) {
        if (o.it.x.off) { offs.push(o.it.x.name); return; }
        var q2 = Math.min(o.q, 50); sum += o.it.x.price * q2;
        lines.push(label(o.it) + " × " + q2 + " = " + grn(o.it.x.price * q2)); add.push({ id: o.it.x.id, q: q2 });
      });
      var txt = lines.length ? "Рахую 🧮 " + lines.join("; ") + ". Разом: " + grn(sum) + "." : "";
      if (offs.length) txt += (txt ? " " : "") + offs.join(", ") + ": на жаль, тимчасово немає.";
      if (unsure.length) txt += " «" + unsure.map(function (u) { return u.it.x.name; }).join("», «") + "» я порахував як десерт; є також макарон за " + grn(unsure[0].all.filter(function (a) { return a.cat === "macarons"; })[0].x.price) + ", якщо треба, напишіть «макарон».";
      if (sum > (M.limit || 1000)) txt += " Онлайн можна замовити до " + grn(M.limit || 1000) + " за раз: на більше напишіть нам в Instagram чи Facebook.";
      return R(txt.trim() || "Не знайшов цих смаколиків у меню 🤔", sum && sum <= (M.limit || 1000) ? add : null);
    }

    // 2b. «Скільки коштують 5 макаронів» без смаку: якщо всі ціни в розділі однакові
    var fc = find(C, t);
    if (!fc.res.length && fc.cat && fc.n) {
      var ps = M[fc.cat].filter(function (x) { return !x.off; }).map(function (x) { return x.price; });
      if (ps.length && ps.every(function (p) { return p === ps[0]; }))
        return R(fc.n + " × " + grn(ps[0]) + " = " + grn(fc.n * ps[0]) + ". Смаки можна міксувати як завгодно: " + list(M, fc.cat) + ". Напишіть, які смаки, і я додам у кошик 😉");
      return R("Ціни залежать від смаку: " + list(M, fc.cat) + ". Напишіть, які саме, і я порахую 🧮");
    }

    // 3. Ціна й наявність конкретних смаколиків: «скільки коштує груша», «є манго?»
    var f1 = find(C, t);
    if (f1.res.length && !has(/(порад|рекоменд|що взят|що спробув)/)) {
      var parts = [];
      f1.res.forEach(function (r) {
        var group = r.ambiguous ? r.all : [r.it];
        group.forEach(function (it) {
          parts.push(label(it) + ": " + grn(it.x.price) + (it.x.off ? (it.x.price > 0 ? ", на жаль, тимчасово немає" : ", є у вітрині, онлайн поки не замовити") : ", є 😋") + (it.x.desc && it.cat !== "desserts" ? " " + it.x.desc : ""));
        });
      });
      var addable = f1.res.filter(function (r) { return !r.ambiguous && !r.it.x.off; }).map(function (r) { return { id: r.it.x.id, q: 1 }; });
      return R(parts.join(" ") + (addable.length ? " Додати в кошик?" : ""), addable);
    }

    // 4. Меню за розділами
    var cat = catOf(toks);
    if (cat && has(/(які|який|яка|що є|що маєте|асортимент|меню|смаки|види|список|покажи|є у вас|маєте)/))
      return R({ desserts: "Наші корпусні десерти у формі фруктів: ", macarons: "Макарони, усі по однаковій ціні: ", bread: "Увесь хліб бездріжджовий: " }[cat] + list(M, cat) + "." + (cat === "desserts" && (M.sweets || []).length ? " А ще тістечка й муси: " + list(M, "sweets") + "." : ""));
    if (has(/(меню|асортимент|прайс|ціни|ціна|вартість|скільки кошт)/)) return R(M.priceText());

    // 5. Поради за смаком і приводом
    if (has(/(кисл|кислинк|освіж|цитрус)/)) { var a = pickTasty(C, /(лайм|малин|смород|апельс)/); if (a.length) return R("Для любителів кислинки раджу " + names(a) + ". Освіжає краще за лимонад 🍋"); }
    if (has(/(шоколад|какао)/)) { var b = pickTasty(C, /(шоколад|ферреро|снікерс|орео)/); if (b.length) return R("Шоколадний настрій? Тоді " + names(b) + ". Наукою доведено: шоколад піднімає настрій, принаймні мені 😄"); }
    if (has(/(фрукт|ягід|ягод|легк|не дуже солодк|не солодк)/)) { var c2 = pickTasty(C.filter(function (it) { return it.cat === "desserts"; }), /^(?!.*кав)/); if (c2.length) return R("Тоді наші корпусні десерти у формі фруктів: " + names(c2) + ". Виглядають як справжні фрукти, а всередині ніжний мус 🍐"); }
    if (has(/(кав|капучин|еспресо)/) && !has(/кава\s*\(/)) { var k = pickTasty(C, /(кав)/); if (k.length) return R("Кавоману раджу десерт " + names(k) + ". А напої краще уточнити телефоном: " + PHONES + " ☕"); }
    if (has(/(горіх|фісташ|кокос)/)) { var g = pickTasty(C, /(фісташ|кокос|ферреро)/); if (g.length) return R("Горіхово-кокосові смаки: " + names(g) + " 🥥 Якщо питання через алергію, краще уточніть склад телефоном: " + PHONES + "."); }
    if (has(/(до чаю|до кави|до кавусі|чаювання)/)) { var tm = pickTasty(C.filter(function (it) { return it.cat === "macarons"; }), /./); if (tm.length) return R("До чаю чи кави ідеально пасують макарони: " + names(tm) + ". Візьміть кілька різних і влаштуйте дегустацію ☕"); }
    if (has(/(сніданок|бутерброд|сендвіч|бездріжд|дріжд)/)) return R("Увесь наш хліб бездріжджовий! До сніданку раджу Фромаж із сиром і цибулею (особливо теплий 🧀) або Фітнес із насінням і морквою. Повний список: " + list(M, "bread") + ".");
    if (has(/(дит|малеч|синов|доньц|онук)/)) { var d = pickTasty(C, /(орео|кока|снікерс|манго|груш)/); if (d.length) return R("Малечі зазвичай найбільше смакують " + names(d) + ". Яскраво, весело і дуже смачно 🧒"); }
    if (has(/(день народж|днюх|свят|ювіле|корпоратив|хрестин|весіл|гост)/)) return R("На свято раджу мікс: кілька корпусних десертів (вау-ефект гарантую 🎉) і набір макаронів різних смаків. Для великої компанії залиште запит на сторінці «На свято», і ми все підберемо. А ще можна обрати подарункове пакування 🎁");
    if (has(/(подарун|мамі|татові|подруз|коханій|коханому|дівчині|хлопцю|вчител)/)) return R("Для подарунка: набір макаронів різних смаків або пара корпусних десертів, наприклад Груша й Малина. У формі замовлення оберіть 🎁 подарункове пакування, і ми зателефонуємо, щоб уточнити деталі.");
    if (has(/(порад|рекоменд|що взят|що спробув|що з.?їсти|хіт|найпопуляр|найсмачн|улюблен)/)) {
      var hits = (M.hits ? M.hits() : M.desserts.slice(0, 3)).map(function (x) { return x.name + " за " + grn(x.price); });
      return R("Моя солодка порада: наші хіти " + hits.join(", ") + ". А до кави візьміть макарон Ферреро Роше, мій таємний улюбленець 🤫");
    }

    // 7. Графік і «чи працюєте зараз»
    if (has(/(зараз|сьогодні|ще)/) && has(/(працю|відкрит|відчинен|зачинен)/)) {
      var m = kyiv(), open = m >= 540 && m < 1260;
      return R(open ? "Так, ми зараз відчинені до 21:00! Чекаємо на " + ADDR + " 🧁" : "Зараз ми зачинені, працюємо щодня з 9:00 до 21:00. Але замовлення на сайті можна оформити вже зараз 😉");
    }
    return null;
  }

  function fallback() {
    return "Ой, цього я ще не знаю 🙈 Можу порахувати замовлення («скільки буде 2 груші і 3 макарони»), назвати ціну («скільки коштує манго»), порадити смаколик або підказати адресу й графік. А для складних питань телефонуйте: " + PHONES + ".";
  }

  /* Різноманітність: щоб готові відповіді не звучали щоразу однаково, додаємо різні початки й кінцівки
     і не повторюємо той самий варіант двічі поспіль. */
  var OPEN = ["", "Залюбки підкажу! ", "О, гарне питання 🍒 ", "Тримайте: ", "Кажу як солодкий нутриціолог: ", "Ловіть відповідь 😊 ", "Ага, зараз розкажу. ", "Секундочку, вже знаю! ", "Із радістю! "];
  var CLOSE = ["", "", " Ще щось підказати?", " Питайте ще, я тут 🍰", " Смачного дня!", " Якщо що, я поруч 😉", " Гарного настрою!"];
  var last = {};
  function pick(list, key) {
    if (list.length < 2) return list[0] || "";
    var i;
    do { i = Math.floor(Math.random() * list.length); } while (i === last[key]);
    last[key] = i;
    return list[i];
  }
  function vary(t) {
    if (!t || typeof t !== "string") return t;
    var o = pick(OPEN, "o"), c = pick(CLOSE, "c");
    if (o && /^(Привіт|Вітаю|Дякую|Будь ласка|Ой|Рахую)/.test(t)) o = "";
    if (c && /[?]\s*$/.test(t)) c = "";
    return o + t + c;
  }
  function answerVaried(q, M) {
    var r = answer(q, M);
    if (r && typeof r === "object" && r.text) r.text = vary(r.text);
    return r;
  }

  var api = { answer: answerVaried, fallback: fallback, vary: vary, _norm: norm };
  if (typeof module !== "undefined") module.exports = api;
  else root.TBRAIN = api;
})(typeof window !== "undefined" ? window : this);
