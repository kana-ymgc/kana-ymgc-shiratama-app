// シラタマ（スマホ）の Service Worker：画面の部品をしまっておく（電波がなくても開く）・ときどき裏で要約を見て知らせる
const VERSION = "shiratama-v3";
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "art/shiratama-idle.webp", "art/shiratama.webp", "art/icon-192.png", "art/icon-512.png"];
const FEED = "https://api.github.com/repos/kana-ymgc/kana-ymgc-phone-feed/contents/feed.json";

self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== "shiratama-config").map((k) => caches.delete(k)))));
  self.clients.claim();
});
// 画面の部品は、しまってある物を先に出し、裏で新しい物に入れ替える。GitHub への問い合わせはしまわない
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
// 裏で見る（Android の Chrome で、ホーム画面に入れた時だけ。間隔は Chrome が決める）
self.addEventListener("periodicsync", (e) => { if (e.tag === "shiratama-feed") e.waitUntil(check()); });
async function check() {
  const tok = await (await caches.open("shiratama-config")).match("/token");
  if (!tok) return;
  const r = await fetch(FEED, { headers: { Authorization: "Bearer " + (await tok.text()), Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
  if (!r.ok) return;
  const feed = await r.json();
  const c = await caches.open("shiratama-config");
  const last = await c.match("/last-updated");
  const lastText = last ? await last.text() : "";
  if (feed.updated && feed.updated !== lastText) {
    await c.put("/last-updated", new Response(feed.updated));
    if (lastText) {
      const soon = (feed.tasks || []).filter((t) => t.due && (new Date(t.due) - Date.now()) / 86400000 <= 3);
      const body = soon.length ? `締め切りが近いよ：${soon.map((t) => t.title).slice(0, 3).join("、")}` : "新しい様子が届いたよ";
      await self.registration.showNotification("シラタマ", { body, icon: "art/icon-192.png", tag: "shiratama" });
    }
  }
}
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(self.clients.openWindow("./")); });
