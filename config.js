// Адреса сервера (Netlify Functions) для сайту й адмінки. Одне місце, щоб не забути змінити двічі.
// ТИМЧАСОВО: поки основна публікація Netlify на паузі (скінчились кредити), сервер працює
// з попереднього перегляду чорнового PR #5 (гілка api, див. PREVIEW.md).
// Коли Netlify відновиться і опублікує main, поверни https://tortenyatko.netlify.app/.netlify/functions/ (задача P4).
var API = "https://deploy-preview-5--tortenyatko.netlify.app/.netlify/functions/";
// Вхід через Google для адмінки: ідентифікатор клієнта (НЕ секрет, його бачить кожен браузер).
// Створюється в Google Cloud Console → APIs & Services → Credentials (див. ADMIN.md).
var GOOGLE_CLIENT_ID = "144885938251-vk7cavv909v6pta4lr5sl95rr3a2cfeo.apps.googleusercontent.com";
// Рік, коли Мар’яна почала пекти (T8). Звідси сайт сам рахує «N років досвіду».
// Те саме число записане в netlify/functions/ask.js (SINCE), щоб Тортеня казав так само.
var SINCE = 2013;
// S10: публічний ключ сайту для перевірки «я не робот» Cloudflare Turnstile (НЕ секрет).
// Секретна пара до нього лежить лише в Netlify (TURNSTILE_SECRET).
var TURNSTILE_SITEKEY = "0x4AAAAAAGrO1J7sBahjDE-o";

// I17: адреса Telegram-каналу (наприклад "https://t.me/torteniatko_stryi"). Поки порожньо, посилання внизу сайту немає.
var TG_CHANNEL_URL = "";

// I15: адреса JSON-стрічки Instagram з Behold.so (наприклад "https://feeds.behold.so/AbCdEf123"). Поки порожньо, на сторінці «Новини» дописи з адмінки, як раніше.
var BEHOLD_FEED_URL = "";
