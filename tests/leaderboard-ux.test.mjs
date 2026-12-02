// Run: node --test tests/leaderboard-ux.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), grading = createRequire(import.meta.url)("../assets/grading.js"), read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const files = { "./exams/manifest.json": read("exams/manifest.json"), "./exams/zebro.json": read("exams/zebro.json"), "./exams/leaderboard.json": read("exams/leaderboard.json") }, examSrc = read("assets/exam.js");
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
const defer = () => { let resolve, reject; return { promise: new Promise((res, rej) => { resolve = res; reject = rej; }), resolve, reject }; }, okJson = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
const STATIC_IDS = ["paper-select", "toolbar-subtitle", "exam-sheet", "progress-text", "score-pill", "btn-hall", "btn-leaderboard", "btn-lb-enter", "btn-mode", "btn-print", "btn-reset", "btn-submit", "toggle-print-key", "unseal-overlay", "unseal-pack-list", "btn-unseal", "btn-unseal-leaderboard", "leaderboard-overlay", "btn-lb-close", "lb-tabs", "lb-body", "btn-rage-quit", "cheat-guard-overlay", "btn-cheat-cancel", "btn-cheat-confirm", "rage-quit-overlay", "rage-crimson-seal", "rage-quit-caption", "btn-rage-copy", "btn-rage-submit", "btn-rage-resume", "rage-copy-feedback"];

function makeEl(doc, id = "", init = {}) {
  const ls = {}, cls = new Set(), noop = () => {};
  const el = {
    id, tagName: (init.tagName || "DIV").toUpperCase(), value: init.value ?? "", textContent: init.textContent ?? "", href: init.href ?? "", open: Boolean(init.open),
    disabled: Boolean(init.disabled), checked: Boolean(init.checked), inert: false, scrollTop: 0, focusOpts: null, scrolledIntoView: false, dataset: init.dataset || {}, offsetWidth: 0, selectionStart: null, selectionEnd: null, selectionDirection: "none",
    classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => ((f ?? !cls.has(c)) ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    addEventListener: (t, fn) => (ls[t] ||= []).push(fn), setAttribute: noop, closest: () => null, scrollIntoView: () => { el.scrolledIntoView = true; }, querySelectorAll: () => [], querySelector: () => null, contains: (n) => n === el,
    focus(opts) { if (!el.disabled && !init.isHidden?.()) { doc.activeElement = el; el.focusOpts = opts || null; } },
    select() { if (!el.disabled && !init.isHidden?.()) { doc.activeElement = el; el.selectionStart = 0; el.selectionEnd = String(el.value).length; } },
    setSelectionRange(s, e, d = "none") { el.selectionStart = s; el.selectionEnd = e; el.selectionDirection = d; },
    async fire(t) { for (const fn of ls[t] || []) await fn({ target: el }); },
    async click() { if (!el.disabled) { el.focus(); await el.fire("click"); } },
  };
  return el;
}
function attachContainer(doc, box) {
  let html = "", kids = [], byId = {};
  Object.defineProperty(box, "innerHTML", {
    get: () => html,
    set(next) {
      if (kids.includes(doc.activeElement)) doc.activeElement = doc.body; // mirror browser focus drop on DOM detach
      html = String(next); kids = []; byId = {};
      const dm = html.match(/<details\b([^>]*)id="lb-fallback"([^>]*)>/), detEl = dm ? makeEl(doc, "lb-fallback", { tagName: "details", open: /\bopen\b/.test(dm[1] + dm[2]) }) : null;
      if (detEl) { kids.push(detEl); byId["lb-fallback"] = detEl; }
      for (const m of html.matchAll(/<(button|a|summary|pre)\b([^>]*)>([\s\S]*?)<\/\1>|<(input)\b([^>]*)\/?>/g)) {
        const tag = (m[1] || m[4]).toLowerCase(), attrs = {}, dataset = {};
        for (const a of (m[2] ?? m[5] ?? "").matchAll(/([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] === undefined ? true : a[2].replace(/&quot;/g, '"').replace(/&amp;/g, "&");
        for (const [k, v] of Object.entries(attrs)) if (k.startsWith("data-")) dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
        const id = typeof attrs.id === "string" ? attrs.id : "", inClosed = detEl && (id === "btn-lb-copy-json" || id === "btn-lb-github-issue") ? () => !detEl.open : null;
        const el = makeEl(doc, id, { tagName: tag, value: typeof attrs.value === "string" ? attrs.value : "", textContent: (m[3] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), href: typeof attrs.href === "string" ? attrs.href : "", disabled: Boolean(attrs.disabled), dataset, isHidden: inClosed });
        kids.push(el); if (id) byId[id] = el;
      }
    },
  });
  box.contains = (n) => n === box || kids.includes(n);
  box.querySelectorAll = (sel) => (sel === "[data-lb-paper]" ? kids.filter((e) => e.dataset.lbPaper) : sel === "[data-lb-pick]" ? kids.filter((e) => e.dataset.lbPick) : []);
  box.querySelector = (sel) => (sel === "#lb-fallback summary" ? kids.find((e) => e.tagName === "SUMMARY") || null : null);
  return { html: () => html, byId: (id) => byId[id] || null };
}
async function bootExam({ localScores = [], onFetch, url = "https://example.test/?paper=zebro&skip=1" } = {}) {
  const store = new Map(localScores.length ? [["gpt_exam_local_scores_v1", JSON.stringify(localScores)]] : []), requests = [];
  const initUrl = new URL(url);
  const location = { href: initUrl.href, search: initUrl.search, hash: initUrl.hash, hostname: initUrl.hostname };
  const doc = { body: null, activeElement: null, querySelector: (s) => (s === 'meta[name="leaderboard-api"]' ? { content: "https://api.test" } : null), addEventListener: () => {} };
  doc.body = makeEl(doc, "body", { tagName: "BODY" }); doc.activeElement = doc.body;
  const byId = Object.fromEntries(STATIC_IDS.map((id) => [id, makeEl(doc, id)]));
  for (const id of ["leaderboard-overlay", "cheat-guard-overlay", "rage-quit-overlay"]) byId[id].classList.add("hidden");
  const tabs = attachContainer(doc, byId["lb-tabs"]), body = attachContainer(doc, byId["lb-body"]); let sheetDyn = {};
  Object.defineProperty(byId["exam-sheet"], "innerHTML", { set(h) { sheetDyn = {}; for (const id of ["scorecard", "cand-name"]) if (h.includes(`id="${id}"`)) sheetDyn[id] = makeEl(doc, id); } });
  doc.getElementById = (id) => body.byId(id) || tabs.byId(id) || sheetDyn[id] || byId[id] || null;
  vm.runInNewContext(examSrc, {
    window: { ExamGrading: grading, crypto: { subtle: globalThis.crypto.subtle, getRandomValues: (a) => globalThis.crypto.getRandomValues(a) }, scrollTo: () => {}, print: () => {}, history: { replaceState: (_, __, next) => { const u = new URL(String(next), location.href); location.href = u.href; location.search = u.search; location.hash = u.hash; } }, location, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } },
    document: doc, fetch: async (u, o = {}) => { requests.push({ u, m: (o.method || "GET").toUpperCase() }); return u in files ? { ok: true, status: 200, text: async () => files[u], json: async () => JSON.parse(files[u]) } : onFetch(u, o); },
    URL, URLSearchParams, TextEncoder, Uint8Array, Uint32Array, DataView, AbortController, setTimeout, clearTimeout, navigator: { clipboard: { writeText: async () => {} } },
  });
  await flush();
  return { doc, byId, requests, location, html: body.html, el: (id) => doc.getElementById(id), picks: () => byId["lb-body"].querySelectorAll("[data-lb-pick]"), submit: async () => { await byId["btn-submit"].click(); await flush(); }, reset: async () => { await byId["btn-reset"].click(); await flush(); } };
}
test("three-state online API shows loading without fallback flicker, then transitions to ready or unavailable", async () => {
  const okGet = defer(), app = await bootExam({ onFetch: () => okGet.promise });
  await app.submit(); const p = app.byId["btn-lb-enter"].click(); await flush();
  assert.match(app.html(), /正在连接在线金榜/); assert.match(app.html(), /正在加载在线金榜/);
  assert.doesNotMatch(app.html(), /暂不可用|暂时连不上|一键生成登榜申请|GITHUB ISSUE/);
  assert.deepEqual([app.el("lb-json-preview"), app.el("btn-lb-submit-online").disabled], [null, true]);
  okGet.resolve(okJson({ entries: [{ id: "e1", handle: "OnlineAce", totalScore: 95, objScore: 80, part1Score: 18, writingScore: 15, answerSha256: "a".repeat(64), date: "2026-12-01" }], total: 1 }));
  await p; await flush(); assert.match(app.html(), /ONLINE · SERVER REGRADED.*OnlineAce/s);
  assert.deepEqual([app.el("btn-lb-submit-online").disabled, app.el("btn-lb-submit-online").textContent], [false, "直接提交上榜"]);
  const failGet = defer(), appFail = await bootExam({ onFetch: () => failGet.promise });
  await appFail.submit(); const pf = appFail.byId["btn-lb-enter"].click(); await flush();
  assert.doesNotMatch(appFail.html(), /暂不可用|GITHUB ISSUE/);
  failGet.reject(Object.assign(new Error("timeout"), { name: "AbortError" })); await pf; await flush();
  assert.match(appFail.html(), /在线金榜暂不可用/); assert.ok(appFail.el("btn-lb-copy-json") && appFail.el("btn-lb-github-issue"));
});
test("preserves focus, handle draft, and open fallback disclosure across async GET DOM redraws", async () => {
  for (const [trigger, check] of [["btn-lb-enter", (a) => assert.equal(a.doc.activeElement.id, "btn-lb-submit-exam")], ["btn-leaderboard", (a) => assert.equal(a.doc.activeElement.dataset.lbPaper, "zebro")]]) {
    const g = defer(), app = await bootExam({ onFetch: () => g.promise }), p = app.byId[trigger].click();
    await flush(); check(app); g.resolve(okJson({ entries: [], total: 0 })); await p; await flush(); check(app); assert.notEqual(app.doc.activeElement, app.doc.body);
  }
  let g = defer(); const app = await bootExam({ onFetch: () => g.promise });
  await app.submit(); let p = app.byId["btn-lb-enter"].click(); await flush();
  const inp = app.el("lb-handle-input"); inp.value = "Alice "; inp.setSelectionRange(3, 3); await inp.fire("input");
  g.resolve(okJson({ entries: [], total: 0 })); await p; await flush();
  assert.deepEqual([app.doc.activeElement.id, app.el("lb-handle-input").value, app.el("lb-handle-input").selectionStart], ["lb-handle-input", "Alice ", 3]);
  await app.byId["btn-lb-close"].click(); g = defer(); p = app.byId["btn-lb-enter"].click(); await flush();
  const det = app.el("lb-fallback"); det.open = true; await det.fire("toggle"); app.el("btn-lb-copy-json").focus();
  g.resolve(okJson({ entries: [], total: 0 })); await p; await flush();
  assert.deepEqual([app.el("lb-fallback").open, app.doc.activeElement.id], [true, "btn-lb-copy-json"]);
});
test("binds '提交中' strictly to the pending attempt; pre-submit copy and legacy records are explicit", async () => {
  const postDef = defer(), saved = { id: "h1", handle: "Tester", paperId: "zebro", totalScore: 80, totalMax: 100, objScore: 70, part1Score: 16, writingScore: 10, peekedAnswers: false, answerString: "1:A;2:B", answerSha256: "b".repeat(64), rubricIds: ["r1"], date: "2026-12-01", timestamp: Date.now() - 60000 };
  const legacy = { id: "old1", handle: "Old", paperId: "zebro", totalScore: 76, totalMax: 100, objScore: 66, part1Score: 14, writingScore: 10, peekedAnswers: false, answerSha256: "c".repeat(64), date: "2026-11-28" };
  const app = await bootExam({ localScores: [saved, legacy], onFetch: async (_, o) => ((o.method || "GET").toUpperCase() === "POST" ? postDef.promise : okJson({ entries: [], total: 0 })) });
  await app.byId["btn-lb-enter"].click(); await flush();
  assert.doesNotMatch(app.html(), /直接交卷并上榜|交卷并上榜/); assert.match(app.el("btn-lb-submit-exam").textContent, /本地交卷.*署名/); assert.match(app.html(), /本地交卷不会自动上传/);
  assert.equal(app.picks().filter((b) => b.dataset.lbPick === "old1").length, 0); assert.match(app.html(), /不可在线补交.*缺少完整答题字符串/s);
  app.byId["lb-body"].scrollTop = 320;
  await app.picks().find((b) => b.dataset.lbPick === "h1").click(); await flush(); assert.match(app.html(), /已选中/); assert.doesNotMatch(app.html(), /提交中|正在提交/);
  assert.deepEqual([app.byId["lb-body"].scrollTop, app.doc.activeElement.id, app.doc.activeElement.focusOpts?.preventScroll, app.doc.activeElement.scrolledIntoView], [320, "lb-handle-input", false, true]);
  const submitP = app.el("btn-lb-submit-online").click(); await flush(); assert.match(app.html(), /提交中/);
  await app.byId["btn-lb-close"].click(); await app.reset(); await app.submit(); await app.byId["btn-lb-enter"].click(); await flush();
  assert.deepEqual([app.picks().some((b) => b.dataset.lbPick === "h1"), app.el("btn-clear-local-scores").disabled], [false, true]);
  assert.ok(app.picks().some((b) => b.dataset.lbPick !== "h1" && b.disabled));
  const oldDet = app.el("lb-fallback"); oldDet.open = true; await oldDet.fire("toggle"); oldDet.open = false; // closed before queued toggle fires
  postDef.reject(Object.assign(new Error("down"), { network: true })); await submitP; await flush(); await oldDet.fire("toggle");
  assert.deepEqual([app.el("lb-fallback").open, /提交中|正在提交/.test(app.html())], [true, false]);
  const app2 = await bootExam({ onFetch: async () => okJson({ entries: [], total: 0 }) });
  await app2.byId["btn-lb-enter"].click(); await flush(); await app2.el("btn-lb-submit-exam").click(); await flush();
  assert.deepEqual([app2.requests.filter((r) => r.m === "POST").length, app2.doc.activeElement.id], [0, "lb-handle-input"]);
});
test("envelope button and URL deep links open leaderboard without unsealing, keeping Astra benchmark on top", async () => {
  const okBoard = async () => okJson({ entries: [], total: 0 });
  const env = await bootExam({ url: "https://example.test/?paper=removed", onFetch: okBoard });
  assert.deepEqual([env.byId["unseal-overlay"].classList.contains("hidden"), env.byId["unseal-overlay"].inert, env.byId["leaderboard-overlay"].classList.contains("hidden")], [false, false, true]);
  await env.byId["btn-unseal-leaderboard"].click(); await flush();
  assert.deepEqual([env.byId["leaderboard-overlay"].classList.contains("hidden"), env.byId["unseal-overlay"].classList.contains("hidden"), env.byId["unseal-overlay"].inert], [false, false, true]);
  assert.ok(env.html().includes("GPT-6.2 Astra") && env.html().indexOf("AI 基准线") < env.html().indexOf("社区金榜"));
  await env.byId["btn-lb-close"].click();
  assert.deepEqual([env.byId["leaderboard-overlay"].classList.contains("hidden"), env.byId["unseal-overlay"].classList.contains("hidden"), env.byId["unseal-overlay"].inert], [true, false, false]);
  for (const [deepUrl, expectedAfterClose] of [
    ["https://example.test/?leaderboard=1", "https://example.test/"],
    ["https://example.test/#LEADERBOARD", "https://example.test/"],
    ["https://example.test/?paper=zebro&Leaderboard=true", "https://example.test/?paper=zebro"],
  ]) {
    const d = await bootExam({ url: deepUrl, onFetch: okBoard });
    assert.deepEqual([d.byId["leaderboard-overlay"].classList.contains("hidden"), d.byId["unseal-overlay"].classList.contains("hidden"), d.byId["unseal-overlay"].inert], [false, false, true]);
    assert.ok(d.html().includes("GPT-6.2 Astra") && d.html().indexOf("AI 基准线") < d.html().indexOf("社区金榜"));
    await d.byId["btn-lb-close"].click();
    assert.deepEqual([d.byId["leaderboard-overlay"].classList.contains("hidden"), d.byId["unseal-overlay"].classList.contains("hidden"), d.byId["unseal-overlay"].inert, d.location.href], [true, false, false, expectedAfterClose]);
  }
  const neg = await bootExam({ url: "https://example.test/?leaderboard=0", onFetch: okBoard });
  assert.equal(neg.byId["leaderboard-overlay"].classList.contains("hidden"), true);
  const g = defer(), enter = await bootExam({ onFetch: () => g.promise });
  enter.byId["lb-body"].scrollTop = 240;
  const openP = enter.byId["btn-lb-enter"].click(); await flush();
  const h = enter.html();
  assert.ok(h.indexOf("AI 基准线") >= 0 && h.indexOf("AI 基准线") < h.indexOf("提交成绩上榜") && h.indexOf("提交成绩上榜") < h.indexOf("社区金榜"));
  assert.deepEqual([enter.doc.activeElement.id, enter.doc.activeElement.focusOpts?.preventScroll, enter.byId["lb-body"].scrollTop], ["btn-lb-submit-exam", true, 0]);
  enter.byId["lb-body"].scrollTop = 180;
  g.resolve(okJson({ entries: [], total: 0 })); await openP; await flush();
  assert.equal(enter.byId["lb-body"].scrollTop, 180);
});
