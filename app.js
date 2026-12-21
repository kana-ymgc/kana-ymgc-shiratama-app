// シラタマ（スマホ）：非公開の要約 feed.json を「読むだけの鍵」で取ってきて見せる。外へは何も送らない
"use strict";
const FEED = "https://api.github.com/repos/kana-ymgc/kana-ymgc-phone-feed/contents/feed.json";
const $ = (id) => document.getElementById(id);
const store = {
  get token() { return localStorage.getItem("token") || ""; },
  set token(v) { v ? localStorage.setItem("token", v) : localStorage.removeItem("token"); keepTokenForWorker(v); },
  get feed() { try { return JSON.parse(localStorage.getItem("feed")); } catch { return null; } },
  set feed(v) { localStorage.setItem("feed", JSON.stringify(v)); },
  get seen() { try { return new Set(JSON.parse(localStorage.getItem("seen") || "[]")); } catch { return new Set(); } },
  set seen(v) { localStorage.setItem("seen", JSON.stringify([...v].slice(-500))); },
};
// 裏で新しくする時（通知）のために、鍵を Service Worker からも読める所に置く（このスマホの中だけ）
async function keepTokenForWorker(v) {
  const c = await caches.open("shiratama-config");
  v ? await c.put("/token", new Response(v)) : await c.delete("/token");
}

const today = () => new Date(new Date().toDateString());
const days = (d) => Math.round((new Date(d) - today()) / 86400000);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
function tag(text, cls) { return el("span", text, "tag" + (cls ? " " + cls : "")); }

function card(title, items, render, emptyText) {
  const c = el("section", null, "card");
  c.append(el("h2", title));
  if (!items.length) { c.append(el("p", emptyText || "いまはないよ", "empty")); return c; }
  const ul = el("ul");
  for (const it of items) { const li = el("li"); render(li, it); ul.append(li); }
  c.append(ul);
  return c;
}

function render(feed) {
  const main = $("cards");
  main.replaceChildren();
  if (!feed) {
    main.append(card("はじめまして", [], null, "下の ⚙️ 設定で「読むだけの鍵」を入れると、タスクや予定が出てくるよ。"));
    return;
  }
  const open = feed.tasks || [];
  const soon = open.filter((t) => t.due && days(t.due) <= 7).sort((a, b) => a.due.localeCompare(b.due));
  const rest = open.filter((t) => !soon.includes(t));
  const future = (feed.schedule || []).filter((s) => days(s.until && s.until.length === 5 ? s.date.slice(0, 5) + s.until : s.date) >= 0);
  const working = (feed.requests || []).filter((r) => !/^済み/.test(r.state));
  const courses = [...(feed.courses || [])].sort((a, b) => (b.isNew - a.isNew));

  // 吹き出し：いちばん大事な事を一言
  const b = $("bubble");
  if (soon.length) { const t = soon[0]; const d = days(t.due); b.textContent = `「${t.title}」${d < 0 ? "の締め切り、過ぎてるよ…！" : d === 0 ? "、今日までだよ！" : `、あと${d}日だよ`}`; }
  else if ((feed.twins || []).length) b.textContent = "TWINS のお知らせ、見ておいたよ。";
  else b.textContent = "いまは急ぎの事はないよ。のんびりいこう。";

  main.append(card("🔔 締め切りが近い", soon, (li, t) => {
    const d = days(t.due);
    li.append(tag(d < 0 ? "過ぎた" : d === 0 ? "今日" : `あと${d}日`, "warn"), t.title);
    li.append(el("div", `${t.due}${t.priority ? "・優先度 " + t.priority : ""}`, "meta"));
  }, "1週間以内の締め切りはないよ"));
  main.append(card("📋 やること", rest, (li, t) => {
    if (t.doing) li.append(tag("進行中"));
    li.append(t.title);
    if (t.note || t.due) li.append(el("div", [t.due, t.note].filter(Boolean).join("・"), "meta"));
  }));
  main.append(card("📅 これからの予定", future, (li, s) => {
    if (s.recommend) li.append(tag("おすすめ", "new"));
    li.append(s.text);
    li.append(el("div", s.date + (s.until ? "〜" + s.until : ""), "meta"));
  }));
  main.append(card("🎓 TWINS のお知らせ", (feed.twins || []).slice().reverse(), (li, t) => {
    li.append(t.title); li.append(el("div", t.date, "meta"));
  }, "まだ見張りができていないよ（カステラが手元で作る予定）"));
  main.append(card("🐾 みんなのお仕事", working, (li, r) => {
    li.append(tag(r.state)); li.append(r.ask);
    li.append(el("div", `${r.who}${r.due ? "・締め " + r.due : ""}`, "meta"));
  }));
  main.append(card("✨ 面白そうな授業", courses, (li, c) => {
    if (c.isNew) li.append(tag("new", "new"));
    li.append(`${c.cat.split(" ")[0]} ${c.name}`);
    li.append(el("div", `${c.when}・${c.credits}単位`, "meta"));
  }));
}

// 新しく出てきた物（締め切り・お知らせ・おすすめ）だけ知らせる
async function notifyNew(feed) {
  const seen = store.seen, fresh = [];
  const keys = [
    ...(feed.tasks || []).map((t) => ["task:" + t.title, `📋 ${t.title}${t.due ? "（" + t.due + "）" : ""}`]),
    ...(feed.twins || []).map((t) => ["twins:" + t.date + t.title, `🎓 ${t.title}`]),
    ...(feed.schedule || []).filter((s) => s.recommend).map((s) => ["rec:" + s.date + s.text, `✨ ${s.text}`]),
  ];
  const first = seen.size === 0;
  for (const [k, text] of keys) if (!seen.has(k)) { seen.add(k); fresh.push(text); }
  store.seen = seen;
  if (first || !fresh.length || Notification?.permission !== "granted") return;
  const reg = await navigator.serviceWorker?.ready;
  reg?.showNotification("シラタマ", { body: fresh.slice(0, 4).join("\n") + (fresh.length > 4 ? `\nほか${fresh.length - 4}件` : ""), icon: "art/icon-192.png", badge: "art/icon-192.png", tag: "shiratama" });
}

async function refresh() {
  if (!store.token) { $("status").textContent = "鍵がまだだよ（⚙️ 設定）"; render(store.feed); return; }
  $("status").textContent = "見に行ってるよ…";
  try {
    const r = await fetch(FEED, { headers: { Authorization: "Bearer " + store.token, Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
    if (r.status === 401) throw new Error("鍵が使えないみたい（期限切れ？）。⚙️ 設定で入れ直してね");
    if (r.status === 404) throw new Error("要約が見つからないよ（鍵の対象のリポジトリ、合ってる？）");
    if (!r.ok) throw new Error("取ってこられなかった（" + r.status + "）");
    const feed = await r.json();
    store.feed = feed;
    render(feed);
    notifyNew(feed);
    $("status").textContent = `${new Date(feed.updated).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} の様子`;
  } catch (e) {
    render(store.feed);
    $("status").textContent = (e.message || "うまくいかなかった") + (store.feed ? "（前の様子を出してるよ）" : "");
  }
}

// ふれあい：猫をタップすると、お仕事中の姿に少しだけなる
$("cat").addEventListener("click", () => {
  const cat = $("cat");
  cat.src = "art/shiratama.webp?" + Date.now();
  setTimeout(() => (cat.src = "art/shiratama-idle.webp"), 3000);
});
$("refresh").addEventListener("click", refresh);
$("save").addEventListener("click", () => {
  const v = $("token").value.trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(v)) { $("status").textContent = "鍵の形がちがうみたい（github_pat_ で始まるよ）"; return; }
  store.token = v; $("token").value = ""; $("settings").open = false; refresh();
});
$("forget").addEventListener("click", () => { store.token = ""; localStorage.removeItem("feed"); render(null); $("status").textContent = "鍵を消したよ"; });
$("notify").addEventListener("click", async () => {
  if (!("Notification" in window)) { $("status").textContent = "このブラウザは通知ができないみたい"; return; }
  const p = await Notification.requestPermission();
  $("status").textContent = p === "granted" ? "通知オン。新しい締め切りやお知らせを知らせるね" : "通知はオフのままだよ";
  if (p === "granted") {
    const reg = await navigator.serviceWorker?.ready;
    try { await reg?.periodicSync?.register("shiratama-feed", { minInterval: 6 * 60 * 60 * 1000 }); } catch {}
  }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
render(store.feed);
refresh();
