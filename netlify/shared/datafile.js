// Файли з даними сайту (menu.js, reviews.js, news.js) мають блок між позначками /*ДАНІ*/ і /*КІНЕЦЬ*/.
// Усередині звичайний JSON. Адмінка читає його, змінює і записує назад у тому ж охайному вигляді.
// Позначка шукається разом зі знаком «=», щоб випадково не зачепити коментар.
const START = "= /*ДАНІ*/", END = "/*КІНЕЦЬ*/";

function readData(src) {
  const i = src.indexOf(START), j = src.indexOf(END, i);
  if (i < 0 || j < i) throw new Error("У файлі немає блоку /*ДАНІ*/ … /*КІНЕЦЬ*/");
  return JSON.parse(src.slice(i + START.length, j));
}

// Охайний JSON: ключі верхнього рівня з нового рядка, кожен товар/відгук/новина в один рядок.
function fmt(v, ind) {
  ind = ind || "";
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    if (v.every((x) => x === null || typeof x !== "object")) return JSON.stringify(v).replace(/","/g, "\", \"");
    return "[\n" + v.map((x) => ind + "  " + JSON.stringify(x).replace(/,"/g, ", \"").replace(/":/g, "\": ")).join(",\n") + "\n" + ind + "]";
  }
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (!keys.length) return "{}";
    return "{\n" + keys.map((k) => ind + "  " + JSON.stringify(k) + ": " + fmt(v[k], ind + "  ")).join(",\n") + "\n" + ind + "}";
  }
  return JSON.stringify(v);
}

function writeData(src, data) {
  const i = src.indexOf(START), j = src.indexOf(END, i);
  if (i < 0 || j < i) throw new Error("У файлі немає блоку /*ДАНІ*/ … /*КІНЕЦЬ*/");
  return src.slice(0, i + START.length) + fmt(data) + src.slice(j);
}

module.exports = { readData, writeData, fmt };
