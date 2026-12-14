// I14: рейтинг і свіжі відгуки з Google Карт (Places API New).
// Потрібні змінні в Netlify: GOOGLE_PLACES_KEY (ключ, обмежений лише Places API) і PLACE_ID (Place ID «Тортенятка»).
// Поки їх немає, функція відповідає {ok:false}, і сайт показує відгуки з reviews.js, як раніше.
// Відповідь Google тримаємо в пам'яті 6 годин: так виходить кілька десятків запитів на місяць (безкоштовно).
const { originOf, allowed, cors, rateOk, ipOf, json } = require("../shared/guard");

let cache = null; // {t, data}
const TTL = 6 * 60 * 60 * 1000;

function pick(p) {
  const reviews = (p.reviews || []).slice(0, 5).map((r) => ({
    name: String((r.authorAttribution && r.authorAttribution.displayName) || "Гість").slice(0, 60),
    author: String((r.authorAttribution && r.authorAttribution.uri) || "").slice(0, 300),
    stars: Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5))),
    text: String((r.originalText && r.originalText.text) || (r.text && r.text.text) || "").slice(0, 800),
    when: String(r.relativePublishTimeDescription || "").slice(0, 40),
    date: String(r.publishTime || "").slice(0, 10),
    url: String(r.googleMapsUri || "").slice(0, 300),
  })).filter((r) => r.text);
  return { ok: true, rating: Number(p.rating) || null, count: Number(p.userRatingCount) || null, url: String(p.googleMapsUri || ""), reviews };
}

exports.handler = async (e) => {
  const origin = originOf(e);
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(origin), body: "" };
  if (e.httpMethod !== "GET" && e.httpMethod !== "POST") return json(405, origin, { error: "Method Not Allowed" });
  if (!allowed(origin)) return json(403, origin, { error: "forbidden" });
  if (!process.env.GOOGLE_PLACES_KEY || !process.env.PLACE_ID) return json(200, origin, { ok: false, reason: "not-configured" });
  const now = exports._now ? exports._now() : Date.now();
  if (cache && now - cache.t < TTL) return json(200, origin, cache.data);
  if (!rateOk("grev:" + ipOf(e), 30, 60 * 60 * 1000)) return json(429, origin, { error: "too many" });
  try {
    const id = encodeURIComponent(String(process.env.PLACE_ID).trim());
    const r = await fetch("https://places.googleapis.com/v1/places/" + id + "?languageCode=uk", {
      headers: { "X-Goog-Api-Key": process.env.GOOGLE_PLACES_KEY, "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri" },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return json(200, origin, cache ? cache.data : { ok: false, reason: "google " + r.status });
    const data = pick(await r.json());
    cache = { t: now, data };
    return json(200, origin, data);
  } catch (x) {
    return json(200, origin, cache ? cache.data : { ok: false, reason: "timeout" });
  }
};
exports._reset = () => { cache = null; };
