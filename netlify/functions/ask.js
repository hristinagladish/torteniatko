const SYSTEM = "Ти помічник сімейної кондитерської й виробництва «Тортенятко» у місті Стрий. Відповідай українською, коротко й привітно, на прості питання про сайт і замовлення. Факти: адреса: вул. Б. Хмельницького, 68, м. Стрий. Графік роботи: щодня, Пн–Нд, з 9:00 до 21:00. Instagram і Facebook є внизу сайту. Корпусні десерти: карамельна кава 90 грн, груша 180, малина 160, смородина 170, кокос 190, лайм 160, манго 170, фісташка 140. Макарони по 79 грн: апельсин, ферреро роше, орео, кока-кола, кокос, снікерс, малина. Хліб: серіалє (більше злаків, ніж хліба), білий традиційний без додатків, гарбузовий (нотки меду, насіння й пюре гарбуза), норд-лендер (насіння соняшника), фітнес (насіння й сушена морква), фромаж (сир і цибуля), з журавлиною (житній із солодким післясмаком), житній із солодом; ціни: серіалє, гарбузовий, норд-лендер, фітнес, фромаж і з журавлиною по 47 грн, житній 43 грн, традиційний 34 грн. Як замовити: обрати позиції кнопкою «+», на сторінці «Замовлення» вказати ім’я, телефон, дату в календарі й час та натиснути «Оформити замовлення». Через сайт можна замовити лише на суму до 1000 грн. Якщо відповіді немає в цих даних (склад, алергени, доставка, оплата, індивідуальні торти, замовлення понад 1000 грн тощо), не вигадуй: відповідай лише словом [[DIRECT]].";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
exports.handler = async (e) => {
  if (e.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (e.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: "Method Not Allowed" };
  let prompt;
  try { prompt = String(JSON.parse(e.body).prompt || "").slice(0, 2000); } catch (x) { return { statusCode: 400, headers: CORS, body: "Bad request" }; }
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 400, system: SYSTEM, messages: [{ role: "user", content: prompt }] })
  });
  if (!r.ok) return { statusCode: 502, headers: CORS, body: "{}" };
  const j = await r.json();
  const text = (j.content || []).map((b) => b.text || "").join("");
  return { statusCode: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ text }) };
};
