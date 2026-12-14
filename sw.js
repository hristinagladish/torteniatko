// I13: «застосунок» Тортенятка. Сайт завжди береться свіжий з інтернету;
// копія останньої відкритої сторінки потрібна лише тоді, коли інтернету немає.
// Замовлення, Тортеня й інші запити на сервер сюди не потрапляють і не кешуються.
const CACHE = "tt-v1";
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/img/icon-192.png"])).catch(() => {})); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || r.mode !== "navigate" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); } return res; })
    .catch(() => caches.match(r).then((m) => m || caches.match("/"))));
});
