// Run: node --test tests/exam-freeze.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { gradeSubmission } from "../server/leaderboard-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const grading = createRequire(import.meta.url)("../assets/grading.js");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const files = { "./exams/manifest.json": read("exams/manifest.json"), "./exams/zebro.json": read("exams/zebro.json"), "./exams/leaderboard.json": read("exams/leaderboard.json") };
const examSrc = read("assets/exam.js");
const paper = JSON.parse(files["./exams/zebro.json"]);
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

function makeEl(id = "", init = {}) {
  const ls = {}, cls = new Set(), noop = () => {};
  const el = {
    id, value: "", textContent: "", disabled: Boolean(init.disabled), checked: Boolean(init.checked), dataset: init.dataset || {}, offsetWidth: 0,
    classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => ((f ?? !cls.has(c)) ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    addEventListener: (t, fn) => (ls[t] ||= []).push(fn), setAttribute: noop, closest: () => null, scrollIntoView: noop, focus: noop, select: noop, querySelectorAll: () => [],
    async fire(type) { for (const fn of ls[type] || []) await fn({ target: el }); },
    async click() { if (!el.disabled) await el.fire("click"); },
  };
  return el;
}

async function bootExam() {
  const store = new Map();
  const byId = new Proxy({}, { get: (t, k) => (typeof k === "string" ? (t[k] ??= makeEl(k)) : undefined) });
  for (const id of ["unseal-overlay", "leaderboard-overlay", "cheat-guard-overlay", "rage-quit-overlay"]) byId[id].classList.add("hidden");
  let dyn = { opts: [], rubrics: [], byId: {} }, holdDigest = null;
  const sheet = byId["exam-sheet"];
  Object.defineProperty(sheet, "innerHTML", {
    set(html) {
      dyn = { opts: [], rubrics: [], byId: {} };
      for (const m of html.matchAll(/<button\b([^>]*data-q="(\d+)"[^>]*data-key="([^"]+)"[^>]*)>/g)) dyn.opts.push(makeEl("", { dataset: { q: m[2], key: m[3] }, disabled: /\bdisabled\b/.test(m[1]) }));
      for (const m of html.matchAll(/<input\b([^>]*data-rubric="([^"]+)"[^>]*)>/g)) dyn.rubrics.push(makeEl("", { dataset: { rubric: m[2] }, checked: /\bchecked\b/.test(m[1]), disabled: /\bdisabled\b/.test(m[1]) }));
      const wm = html.match(/<textarea\b([^>]*id="writing-input"[^>]*)>/);
      if (wm) dyn.byId["writing-input"] = makeEl("writing-input", { disabled: /\bdisabled\b/.test(wm[1]) });
      for (const id of ["writing-count", "scorecard"]) if (html.includes(`id="${id}"`)) dyn.byId[id] = makeEl(id);
    },
  });
  sheet.querySelectorAll = (sel) => (sel === ".opt-btn" ? dyn.opts : sel === "[data-rubric]" ? dyn.rubrics : []);
  const subtle = { async digest(alg, data) { if (holdDigest) { const p = holdDigest; holdDigest = null; await p; } return globalThis.crypto.subtle.digest(alg, data); } };
  vm.runInNewContext(examSrc, {
    window: {
      ExamGrading: grading, crypto: { subtle, getRandomValues: (a) => globalThis.crypto.getRandomValues(a) }, scrollTo: () => {}, print: () => {}, history: { replaceState: () => {} },
      location: { href: "https://example.test/?paper=zebro&skip=1", search: "?paper=zebro&skip=1", hostname: "example.test" },
      localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    },
    document: { body: makeEl("body"), activeElement: null, querySelector: () => null, getElementById: (id) => dyn.byId[id] || byId[id], addEventListener: () => {} },
    fetch: async (u) => ({ ok: u in files, status: u in files ? 200 : 404, text: async () => files[u], json: async () => JSON.parse(files[u]) }),
    URL, URLSearchParams, TextEncoder, Uint8Array, Uint32Array, DataView, AbortController, setTimeout, clearTimeout, navigator: { clipboard: { writeText: async () => {} } },
  });
  await flush();
  const findOpts = (q, key) => dyn.opts.filter((b) => b.dataset.q === String(q) && b.dataset.key === key);
  return {
    byId, findOpts, optBtns: () => dyn.opts, writing: () => dyn.byId["writing-input"], rubric: (id) => dyn.rubrics.find((r) => r.dataset.rubric === id),
    scores: () => JSON.parse(store.get("gpt_exam_local_scores_v1") || "[]"),
    pauseNextDigest: () => { let release; holdDigest = new Promise((r) => { release = r; }); return release; },
    pick: async (pairs) => { for (const [q, k] of pairs) await findOpts(q, k)[0].click(); },
    submit: async () => { await byId["btn-submit"].click(); await flush(); },
    reset: async () => { await byId["btn-reset"].click(); await flush(); },
  };
}

test("closed-book submit freezes objective snapshot, keeps subjective rubric editable, and isolates reset retakes", async () => {
  const app = await bootExam();
  await app.pick([[5, "A"], [10, "B"], [15, "A"], [25, "A"], [26, "A"], [35, "B"], [40, "A"]]);
  await app.submit();
  assert.ok(app.optBtns().length >= 40 && app.optBtns().every((b) => b.disabled));
  assert.deepEqual([app.byId["btn-submit"].disabled, app.byId["btn-rage-submit"].disabled], [true, true]);
  const [snap] = app.scores();
  assert.deepEqual([snap.peekedAnswers, snap.answerSha256], [false, sha256(snap.answerString)]);
  for (const [q, key] of [[5, "B"], [10, "A"], [15, "D"], [25, "C"], [26, "B"], [35, "A"], [40, "B"]])
    for (const btn of app.findOpts(q, key)) { await btn.click(); await btn.fire("click"); }
  for (const id of ["btn-submit", "btn-rage-submit", "btn-cheat-confirm"]) await app.byId[id].fire("click");
  await flush();
  assert.deepEqual(app.scores(), [snap]);
  assert.equal(app.writing().disabled, false);
  app.writing().value = "结论先行：测试还没过，改动仍在工作区。"; await app.writing().fire("input");
  const r1 = app.rubric("r1");
  assert.equal(r1.disabled, false); r1.checked = true; await r1.fire("change"); await flush();
  const [graded] = app.scores();
  assert.deepEqual([app.scores().length, graded.id, graded.objScore, graded.part1Score, graded.answerString, graded.answerSha256, graded.peekedAnswers, graded.writingScore, graded.totalScore, graded.rubricIds], [1, snap.id, snap.objScore, snap.part1Score, snap.answerString, snap.answerSha256, false, 3, snap.objScore + 3, ["r1"]]);
  const srv = gradeSubmission(paper, graded.answerString, graded.rubricIds);
  assert.deepEqual([srv.totalScore, sha256(srv.answerString)], [graded.totalScore, graded.answerSha256]);
  await app.reset();
  assert.ok(!app.byId["btn-submit"].disabled && app.optBtns().every((b) => !b.disabled));
  await app.pick([[5, "B"], [40, "B"]]); await app.submit();
  const [second, first] = app.scores();
  assert.deepEqual([app.scores().length, first], [2, graded]);
  assert.ok(second.id !== graded.id && second.answerString !== graded.answerString);
});

test("open-book stays unfrozen and delayed open-book saves cannot overwrite a later closed-book record", async () => {
  const app = await bootExam();
  await app.byId["btn-cheat-confirm"].click(); await flush();
  await app.pick([[5, "A"]]); await app.submit();
  const [open1] = app.scores();
  assert.deepEqual([app.optBtns().some((b) => b.disabled), open1.peekedAnswers, open1.answerSha256], [false, true, sha256(`${open1.answerString}|PEEKED`)]);
  await app.pick([[5, "B"]]); await flush();
  const [open2] = app.scores();
  assert.deepEqual([open2.id, open2.answerSha256], [open1.id, sha256(`${open2.answerString}|PEEKED`)]);
  assert.notEqual(open2.answerString, open1.answerString);
  await app.reset(); await app.byId["btn-cheat-confirm"].click(); await flush();
  await app.pick([[5, "B"]]); const release = app.pauseNextDigest(); const staleSave = app.byId["btn-submit"].click();
  await app.reset(); await app.pick([[5, "A"]]); await app.submit();
  const [closed] = app.scores(); release(); await staleSave; await flush();
  assert.deepEqual(app.scores(), [closed, open2]);
  assert.deepEqual([closed.peekedAnswers, closed.answerSha256], [false, sha256(closed.answerString)]);
});
