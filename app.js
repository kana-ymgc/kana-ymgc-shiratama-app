// シラタマ（スマホ）：非公開の要約 feed.json を「読むだけの鍵」で取ってきて見せる。外へは何も送らない
// 画面は5つのタブ（きょう・やること・予定・お知らせ・みんな）＋設定。最初の「きょう」は、今日の並びを一枚だけ
"use strict";
const REPO = "https://api.github.com/repos/kana-ymgc/kana-ymgc-phone-feed/contents/";
const FEED = REPO + "feed.json";
const $ = (id) => document.getElementById(id);
const store = {
  get token() { return localStorage.getItem("token") || ""; },
  set token(v) { v ? localStorage.setItem("token", v) : localStorage.removeItem("token"); keepTokenForWorker(v); },
  get feed() { try { return JSON.parse(localStorage.getItem("feed")); } catch { return null; } },
  set feed(v) { localStorage.setItem("feed", JSON.stringify(v)); },
  get seen() { try { return new Set(JSON.parse(localStorage.getItem("seen") || "[]")); } catch { return new Set(); } },
  set seen(v) { localStorage.setItem("seen", JSON.stringify([...v].slice(-500))); },
};
async function keepTokenForWorker(v) { // 裏で見る時（通知）のため。このスマホの中だけ
  const c = await caches.open("shiratama-config");
  v ? await c.put("/token", new Response(v)) : await c.delete("/token");
}

const TITLES = { chat: "シラタマとお話", home: "きょう", tasks: "やること", plans: "予定", news: "お知らせ", team: "みんな", settings: "設定" };
const today = () => new Date(new Date().toDateString());
const days = (d) => Math.round((new Date(d) - today()) / 86400000);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const tag = (text, cls) => el("span", text, "tag" + (cls ? " " + cls : ""));
const dueText = (d) => (d < 0 ? "過ぎた" : d === 0 ? "今日" : d === 1 ? "明日" : `あと${d}日`);

function card(title, items, render, opt = {}) {
  const c = el("section", null, "card");
  const h = el("h2", title);
  if (opt.more && items.length > (opt.limit || 99)) { const a = el("a", `ぜんぶ見る（${items.length}）›`); a.href = opt.more; h.append(a); }
  c.append(h);
  const shown = opt.limit ? items.slice(0, opt.limit) : items;
  if (!shown.length) { c.append(el("p", opt.empty || "いまはないよ", "empty")); return c; }
  const ul = el("ul");
  for (const it of shown) { const li = el("li"); render(li, it); ul.append(li); }
  c.append(ul);
  return c;
}
function chips(box, names, current, onPick) {
  box.replaceChildren();
  for (const n of names) { const b = el("button", n, n === current ? "on" : ""); b.onclick = () => onPick(n); box.append(b); }
}

// ── 並べ方 ──
function sorted(feed) {
  const tasks = feed?.tasks || [];
  const soon = tasks.filter((t) => t.due && days(t.due) <= 7).sort((a, b) => a.due.localeCompare(b.due));
  const plans = (feed?.schedule || []).filter((s) => days(s.until?.length === 5 ? s.date.slice(0, 5) + s.until : s.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const working = (feed?.requests || []).filter((r) => !/^済み/.test(r.state));
  const waitingMe = working.filter((r) => /わたし|見立て待ち|関所待ち/.test(r.state));
  const twins = (feed?.twins || []).slice().reverse();
  const courses = (feed?.courses || []).slice().sort((a, b) => b.isNew - a.isNew);
  return { tasks, soon, plans, working, waitingMe, twins, courses };
}
const taskRow = (li, t) => {
  if (t.due) { const d = days(t.due); li.append(tag(dueText(d), d <= 3 ? "warn" : "")); }
  if (t.doing) li.append(tag("進行中"));
  li.append(t.title);
  const meta = [t.due, t.priority && "優先度 " + t.priority, t.note].filter(Boolean).join("・");
  if (meta) li.append(el("div", meta, "meta"));
};
const planRow = (li, s) => {
  if (s.recommend) li.append(tag("おすすめ", "new"));
  li.append(s.text);
  li.append(el("div", s.date + (s.until ? "〜" + s.until : ""), "meta"));
};
const reqRow = (li, r) => { li.append(tag(r.state)); li.append(r.ask); li.append(el("div", `${r.who}${r.due ? "・締め " + r.due : ""}`, "meta")); };

// ── 1. きょう：今日の並びを一枚だけ ──
function renderHome(feed) {
  const s = sorted(feed), box = $("home-cards");
  box.replaceChildren();
  const b = $("bubble");
  if (!feed) { b.textContent = "はじめまして。右上の ⚙️ で鍵を入れてね"; return; }
  const top = s.soon[0];
  b.textContent = top ? `「${top.title}」、${days(top.due) < 0 ? "締め切り過ぎてるよ…！" : dueText(days(top.due)) + (days(top.due) <= 1 ? "までだよ！" : "だよ")}`
    : s.waitingMe.length ? `あなたの返事を待ってる事が${s.waitingMe.length}つあるよ` : "いまは急ぎの事はないよ。のんびりいこう";

  const st = el("div", null, "stats");
  for (const [n, label, href] of [[s.soon.length, "締め切り近い", "#tasks"], [s.plans.length, "これからの予定", "#plans"], [s.waitingMe.length, "あなた待ち", "#team"]]) {
    const a = el("a"); a.href = href; a.append(el("div", String(n), "big-num"), el("span", label, "meta")); st.append(a);
  }
  box.append(st);
  box.append(card("🔔 今日まず見る", s.soon, taskRow, { limit: 3, more: "#tasks", empty: "1週間以内の締め切りはないよ" }));
  box.append(card("📅 次の予定", s.plans, planRow, { limit: 1, more: "#plans", empty: "予定はまだないよ" }));
  if (s.waitingMe.length) box.append(card("🙋 あなたの返事待ち", s.waitingMe, reqRow, { limit: 2, more: "#team" }));
}

// ── 2. やること ──
let taskFilter = "ぜんぶ";
function renderTasks(feed) {
  const s = sorted(feed);
  const groups = { "ぜんぶ": s.tasks, "締め切りあり": s.tasks.filter((t) => t.due), "優先度 高": s.tasks.filter((t) => t.priority === "高") };
  chips($("task-chips"), Object.keys(groups), taskFilter, (n) => { taskFilter = n; renderTasks(feed); });
  const list = groups[taskFilter].slice().sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  $("tasks-list").replaceChildren(card(`📋 ${taskFilter}（${list.length}）`, list, taskRow, { empty: "やることはないよ" }));
}

// ── 3. 予定 ──
function renderPlans(feed) {
  const s = sorted(feed), box = $("plans-list");
  box.replaceChildren();
  const byMonth = {};
  for (const p of s.plans) (byMonth[p.date.slice(0, 7)] ||= []).push(p);
  if (!s.plans.length) box.append(card("📅 これからの予定", [], planRow, { empty: "予定はまだないよ" }));
  for (const [m, items] of Object.entries(byMonth)) box.append(card(`📅 ${+m.slice(0, 4)}年${+m.slice(5)}月`, items, planRow));
}

// ── 4. お知らせ（TWINS と おすすめ授業） ──
let newsFilter = "TWINS";
function renderNews(feed) {
  const s = sorted(feed);
  const cats = [...new Set(s.courses.map((c) => c.cat))];
  chips($("news-chips"), ["TWINS", ...cats], newsFilter, (n) => { newsFilter = n; renderNews(feed); });
  const list = $("news-list");
  if (newsFilter === "TWINS") list.replaceChildren(card("🎓 TWINS のお知らせ", s.twins, (li, t) => { li.append(t.title); li.append(el("div", t.date, "meta")); }, { empty: "まだ見張りができていないよ（カステラが手元で作る予定）" }));
  else list.replaceChildren(card(`✨ ${newsFilter} の面白そうな授業`, s.courses.filter((c) => c.cat === newsFilter), (li, c) => {
    if (c.isNew) li.append(tag("new", "new"));
    li.append(c.name); li.append(el("div", `${c.when}・${c.credits}単位`, "meta"));
  }));
}

// ── 5. みんな（頼みの表） ──
function renderTeam(feed) {
  const s = sorted(feed), box = $("team-list");
  box.replaceChildren();
  box.append(card("🙋 あなたの返事待ち", s.waitingMe, reqRow, { empty: "あなた待ちの事はないよ" }));
  box.append(card("🐾 動いているお仕事", s.working.filter((r) => !s.waitingMe.includes(r)), reqRow, { empty: "いまは静かだよ" }));
}

function renderAll() { const f = store.feed; renderHome(f); renderTasks(f); renderPlans(f); renderNews(f); renderTeam(f); }

// ── お話（スマホ → chat/inbox.json、パソコンのシラタマ → chat/replies.json） ──
const api = (file, opt = {}) => fetch(REPO + file, { ...opt, cache: "no-store", headers: { Authorization: "Bearer " + store.token, Accept: "application/vnd.github+json", ...(opt.headers || {}) } });
const b64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
const myMsgs = () => { try { return JSON.parse(localStorage.getItem("chat") || "[]"); } catch { return []; } };
let replies = {};
function renderChat() {
  const log = $("chat-log");
  log.replaceChildren();
  const msgs = myMsgs();
  if (!msgs.length) log.append(el("div", "なあに？ なんでも話してね。", "msg cat"));
  for (const m of msgs.slice(-40)) {
    const me = el("div", m.text, "msg me"); log.append(me);
    const r = replies[m.id];
    if (r) log.append(el("div", r.text, "msg cat"));
    else {
      const late = Date.now() - Date.parse(m.at) > 3 * 60 * 1000;
      log.append(el("div", m.failed ? "送れなかったみたい…（" + m.failed + "）" : late ? "パソコンのシラタマが寝てるかも。起きたら返事するね" : "考え中…🐾", "msg wait"));
    }
  }
  if (location.hash === "#chat") window.scrollTo(0, document.body.scrollHeight);
}
async function loadReplies() {
  if (!store.token) return;
  try {
    const r = await api("chat/replies.json");
    if (r.ok) { const j = await r.json(); replies = JSON.parse(unb64(j.content)); localStorage.setItem("replies", JSON.stringify(replies)); renderChat(); }
  } catch {}
}
async function sendChat(text) {
  const msg = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, at: new Date().toISOString() };
  const all = myMsgs(); all.push(msg); localStorage.setItem("chat", JSON.stringify(all.slice(-100)));
  renderChat();
  for (let i = 0; i < 3; i++) {
    const g = await api("chat/inbox.json");
    let inbox = [], sha;
    if (g.ok) { const j = await g.json(); sha = j.sha; inbox = JSON.parse(unb64(j.content)); }
    else if (g.status !== 404) { return markFailed(msg, g.status === 401 ? "鍵が使えない" : "読めなかった " + g.status); }
    inbox.push(msg);
    const p = await api("chat/inbox.json", { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "スマホから", content: b64(JSON.stringify(inbox.slice(-50), null, 1) + "\n"), ...(sha ? { sha } : {}) }) });
    if (p.ok) return;
    if (p.status === 403) return markFailed(msg, "鍵に書く権限がないよ。Contents を Read and write に");
    if (p.status !== 409 && p.status !== 422) return markFailed(msg, "送れなかった " + p.status);
  }
  markFailed(msg, "混んでた。もう一回送ってね");
}
function markFailed(msg, why) {
  const all = myMsgs(); const m = all.find((x) => x.id === msg.id); if (m) m.failed = why;
  localStorage.setItem("chat", JSON.stringify(all)); renderChat();
}
$("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = $("chat-text").value.trim();
  if (!t) return;
  if (!store.token) { $("status").textContent = "鍵がまだだよ（右上の ⚙️）"; return; }
  $("chat-text").value = ""; sendChat(t);
});
$("chat-text").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("chat-form").requestSubmit(); } });
try { replies = JSON.parse(localStorage.getItem("replies") || "{}"); } catch {}
setInterval(() => { if (location.hash === "#chat" && document.visibilityState === "visible") loadReplies(); }, 8000);

// ── タブ ──
function route() {
  const name = (location.hash.slice(1) || "home");
  const key = TITLES[name] ? name : "home";
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("on", p.id === "p-" + key));
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === key));
  $("title").textContent = TITLES[key];
  window.scrollTo(0, 0);
  if (key === "chat") { renderChat(); loadReplies(); setTimeout(() => $("chat-text").focus(), 100); }
}
addEventListener("hashchange", route);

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
  if (first || !fresh.length || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker?.ready;
  reg?.showNotification("シラタマ", { body: fresh.slice(0, 4).join("\n") + (fresh.length > 4 ? `\nほか${fresh.length - 4}件` : ""), icon: "art/icon-192.png", tag: "shiratama" });
}

async function refresh() {
  if (!store.token) { $("status").textContent = "鍵がまだだよ（右上の ⚙️）"; renderAll(); return; }
  $("status").textContent = "見に行ってるよ…";
  try {
    const r = await fetch(FEED, { headers: { Authorization: "Bearer " + store.token, Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
    if (r.status === 401) throw new Error("鍵が使えないみたい（期限切れ？）。⚙️ で入れ直してね");
    if (r.status === 404) throw new Error("要約が見つからないよ（鍵の対象のリポジトリ、合ってる？）");
    if (!r.ok) throw new Error("取ってこられなかった（" + r.status + "）");
    const feed = await r.json();
    store.feed = feed;
    renderAll();
    notifyNew(feed);
    $("status").textContent = `${new Date(feed.updated).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} の様子`;
  } catch (e) {
    renderAll();
    $("status").textContent = (e.message || "うまくいかなかった") + (store.feed ? "（前の様子を出してるよ）" : "");
  }
}

$("cat").addEventListener("click", () => { const c = $("cat"); c.src = "art/shiratama.webp?" + Date.now(); setTimeout(() => (c.src = "art/shiratama-idle.webp"), 3000); });
$("refresh").addEventListener("click", refresh);
$("save").addEventListener("click", () => {
  const v = $("token").value.trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(v)) { $("status").textContent = "鍵の形がちがうみたい（github_pat_ で始まるよ）"; return; }
  store.token = v; $("token").value = ""; location.hash = "#home"; refresh();
});
$("forget").addEventListener("click", () => { store.token = ""; localStorage.removeItem("feed"); renderAll(); $("status").textContent = "鍵を消したよ"; });
$("notify").addEventListener("click", async () => {
  if (typeof Notification === "undefined") { $("status").textContent = "このブラウザは通知ができないみたい"; return; }
  const p = await Notification.requestPermission();
  $("status").textContent = p === "granted" ? "通知オン。新しい締め切りやお知らせを知らせるね" : "通知はオフのままだよ";
  if (p === "granted") { const reg = await navigator.serviceWorker?.ready; try { await reg?.periodicSync?.register("shiratama-feed", { minInterval: 6 * 3600 * 1000 }); } catch {} }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
route();
renderAll();
refresh();
