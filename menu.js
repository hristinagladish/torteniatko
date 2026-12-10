// Меню і ціни «Тортенятка». ЄДИНЕ місце, де вони записані (задача P2 у беклозі).
// Звідси беруть дані: сайт (каталог, кошик, тексти «від 90 грн»), швидкі відповіді Тортеняти,
// сервер замовлень (netlify/functions/order.js) і сервер Тортеняти (netlify/functions/ask.js).
//
// Найпростіше змінювати меню в адмінці (admin.html): ціни, «тимчасово немає», нові десерти, фото.
// Вручну теж можна: дані нижче (після «var MENU =») мають лишатися правильним JSON (лапки, коми).
// Поля товару: id (латиницею, унікальний), name, price (грн), img (назва фото в папці img),
// desc (опис), off: true = «тимчасово немає», hit: true = показувати серед хітів на головній.
var MENU = /*ДАНІ*/{
  "limit": 1000,
  "cats": {
    "desserts": "Корпусні десерти",
    "macarons": "Макарони",
    "bread": "Бездріжджовий хліб"
  },
  "prefix": {
    "desserts": "",
    "macarons": "Макарон ",
    "bread": "Хліб "
  },
  "desserts": [
    {"id": "kava", "name": "Карамельна кава", "price": 90, "img": "kava", "desc": "Корпусний десерт"},
    {"id": "grusha", "name": "Груша", "price": 180, "img": "grusha", "desc": "Корпусний десерт", "hit": true},
    {"id": "malyna", "name": "Малина", "price": 160, "img": "malyna", "desc": "Корпусний десерт"},
    {"id": "smorodyna", "name": "Смородина", "price": 170, "img": "smorodyna", "desc": "Корпусний десерт"},
    {"id": "kokos", "name": "Кокос", "price": 190, "img": "kokos", "desc": "Корпусний десерт"},
    {"id": "laym", "name": "Лайм", "price": 160, "img": "laym", "desc": "Корпусний десерт", "hit": true},
    {"id": "mango", "name": "Манго", "price": 170, "img": "mango", "desc": "Корпусний десерт", "hit": true},
    {"id": "fistashka", "name": "Фісташка", "price": 140, "img": "fistashka", "desc": "Корпусний десерт"}
  ],
  "macarons": [
    {"id": "m1", "name": "Апельсин", "price": 79, "img": "orange", "desc": "З сушеною часточкою апельсина."},
    {"id": "m2", "name": "Ферреро Роше", "price": 79, "img": "ferrero", "desc": "Шоколадний крем із золотистим акцентом."},
    {"id": "m3", "name": "Орео", "price": 79, "img": "oreo", "desc": "З шматочком печива орео."},
    {"id": "m4", "name": "Кока-кола", "price": 79, "img": "cola", "desc": "З желейною пляшечкою кока-коли."},
    {"id": "m5", "name": "Кокос", "price": 79, "img": "coconut", "desc": "У кокосовій стружці."},
    {"id": "m6", "name": "Снікерс", "price": 79, "img": "snickers", "desc": "У шоколаді із золотими цятками."},
    {"id": "m7", "name": "Малина", "price": 79, "img": "rasp", "desc": "З білим шоколадом і малиною."}
  ],
  "bread": [
    {"id": "b1", "name": "Серіалє", "price": 47, "img": "b1", "desc": "Бездріжджовий. Більше злаків, ніж самого хліба: ви побачите це, щойно розрізаєте."},
    {"id": "b2", "name": "Традиційний", "price": 34, "img": "b2", "desc": "Бездріжджовий білий хліб без додатків."},
    {"id": "b3", "name": "Гарбузовий", "price": 47, "img": "b3", "desc": "Бездріжджовий. Нотки меду, а насіння й пюре гарбуза надають хлібу особливого характеру."},
    {"id": "b4", "name": "Норд-лендер", "price": 47, "img": "b4", "desc": "Бездріжджовий, з насінням соняшника."},
    {"id": "b5", "name": "Фітнес", "price": 47, "img": "b5", "desc": "Бездріжджовий, з насінням і сушеною морквою."},
    {"id": "b6", "name": "Фромаж", "price": 47, "img": "b6", "desc": "Бездріжджовий, зі шматочками твердого сиру й цибулі. Ще теплий, він просто не відпускає."},
    {"id": "b7", "name": "З журавлиною", "price": 47, "img": "b7", "desc": "Бездріжджовий житній хліб, де журавлина дає солодкий післясмак."},
    {"id": "b8", "name": "Житній", "price": 43, "img": "b8", "desc": "Бездріжджовий, із солодом, без інших компонентів."}
  ]
}/*КІНЕЦЬ*/;

// Усі товари одним списком: [{id, name, price, img, desc, cat}]
MENU.all = function () {
  var out = [];
  ["desserts", "macarons", "bread"].forEach(function (c) { MENU[c].forEach(function (x) { out.push(Object.assign({ cat: c }, x)); }); });
  return out;
};
MENU.min = function (cat) { return Math.min.apply(null, MENU[cat].map(function (x) { return x.price; })); };
// Текст з усіма цінами для Тортеняти: «Корпусні десерти: Груша 180 грн, ...»
MENU.priceText = function () {
  return ["desserts", "macarons", "bread"].map(function (c) {
    return MENU.cats[c] + ": " + MENU[c].map(function (x) { return x.name + " " + x.price + " грн" + (x.off ? " (тимчасово немає)" : ""); }).join(", ");
  }).join(". ") + ".";
};

// Хіти для головної: десерти з позначкою hit, а якщо таких немає, то перші три.
MENU.hits = function () {
  var h = MENU.desserts.filter(function (x) { return x.hit && !x.off; });
  return (h.length ? h : MENU.desserts.filter(function (x) { return !x.off; })).slice(0, 3);
};

if (typeof module !== "undefined") module.exports = MENU;
