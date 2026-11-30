// Run: node --test server/leaderboard-server.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createApp, createStore, loadConfig, gradeSubmission } from "./leaderboard-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const grading = require("../assets/grading.js");
const EXAMS_DIR = path.join(HERE, "..", "exams");
const paper = JSON.parse(fs.readFileSync(path.join(EXAMS_DIR, "zebro.json"), "utf8"));
const questions = grading.getAllObjectiveQuestions(paper);
const perfect = questions.map((q) => q.answer).join("");
const allRubric = grading.getWritingSubsection(paper).sub.rubric.map((r) => r.id);
const ORIGIN = "https://exam-for-gpt.monouma.com";

let server;
let base;
let tmpDir;

function baseConfig(extra = {}) {
  return { ...loadConfig({}), examsDir: EXAMS_DIR, adminToken: "test-admin-token", rateLimitMax: 1000, ...extra };
}

async function listen(app) {
  const s = http.createServer(app);
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { s, url: `http://127.0.0.1:${s.address().port}` };
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-test-"));
  ({ s: server, url: base } = await listen(createApp(baseConfig({ dataFile: path.join(tmpDir, "leaderboard.json") }))));
});

after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const token = () => crypto.randomBytes(18).toString("base64url");

async function submit(body, { origin = ORIGIN, url = base } = {}) {
  const res = await fetch(`${url}/api/submissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}

test("server scoring equals the page's gradePaper() for random answer cards", () => {
  const letters = ["A", "B", "C", "D", "-"];
  for (let n = 0; n < 200; n++) {
    const answers = {};
    for (const q of questions) {
      const ch = letters[crypto.randomInt(letters.length)];
      if (ch !== "-") answers[q.number] = ch;
    }
    const rubricChecked = Object.fromEntries(allRubric.filter(() => crypto.randomInt(2)).map((id) => [id, true]));
    const page = grading.gradePaper(paper, answers, rubricChecked);
    const srv = gradeSubmission(paper, page.answerString, Object.keys(rubricChecked));
    assert.deepEqual({ ...grading.summarize(page), answerString: page.answerString }, srv);
  }
  const full = gradeSubmission(paper, perfect, allRubric);
  assert.equal(full.totalScore, 100);
  assert.equal(full.part1Score, 20);
});

test("grading rules for unusual packs: first writing subsection only, part1 max from section score", () => {
  const odd = {
    sections: [
      { id: "part1", score: 20, subsections: [{ type: "true_false", questions: [{ number: 1, answer: "A", points: 2 }] }] },
      {
        id: "part3",
        score: 30,
        subsections: [
          { type: "writing", rubric: [{ id: "r1", points: 5 }] },
          { type: "writing", rubric: [{ id: "r9", points: 50 }] },
        ],
      },
    ],
  };
  const s = gradeSubmission(odd, "A", ["r1", "r9"]);
  assert.equal(s.part1Max, 20);
  assert.equal(s.writingScore, 5);
  assert.equal(s.writingMax, 5);
});

test("handle cleaning matches what the page shows", () => {
  assert.equal(grading.cleanHandle("  a\tb  <c>\u0007 "), "a b c");
  assert.equal(Array.from(grading.cleanHandle("😀".repeat(30))).length, 24);
  assert.ok(grading.isReservedHandle("匿名考生"));
});

test("server regrades and ignores client-claimed scores", async () => {
  const answers = perfect.slice(0, -1) + "-";
  const r = await submit({ paperId: "zebro", handle: "Tester", answers, rubric: [], ownerToken: token() });
  assert.equal(r.status, 201);
  assert.equal(r.body.entry.totalScore, gradeSubmission(paper, answers, []).totalScore);
  assert.equal(r.body.entry.answerSha256, crypto.createHash("sha256").update(answers).digest("hex"));
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(r.body.entry.ownerHash, undefined);
});

test("mismatched claimed score is rejected", async () => {
  const r = await submit({ paperId: "zebro", handle: "Liar", answers: perfect, rubric: [], totalScore: 100, ownerToken: token() });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "score_mismatch");
});

test("open-book runs are blocked", async () => {
  const r = await submit({ paperId: "zebro", handle: "Peeker", answers: perfect, peekedAnswers: true, ownerToken: token() });
  assert.equal(r.status, 403);
});

test("handle is owned by the first submitter; personal best is kept", async () => {
  const mine = token();
  const low = "-".repeat(perfect.length);
  assert.equal((await submit({ paperId: "zebro", handle: "Owner", answers: perfect, rubric: allRubric, ownerToken: mine })).status, 201);
  const again = await submit({ paperId: "zebro", handle: "owner", answers: low, ownerToken: mine });
  assert.equal(again.body.improved, false);
  assert.equal(again.body.entry.totalScore, 100);
  const thief = await submit({ paperId: "zebro", handle: "OWNER", answers: perfect, rubric: allRubric, ownerToken: token() });
  assert.equal(thief.status, 409);
  assert.equal(thief.body.error, "handle_taken");
});

test("bad input, oversized bodies and foreign origins are rejected with proper codes", async () => {
  assert.equal((await submit({ paperId: "nope", handle: "x", answers: perfect, ownerToken: token() })).status, 400);
  assert.equal((await submit({ paperId: "zebro", handle: "x", answers: "ABC", ownerToken: token() })).status, 400);
  assert.equal((await submit({ paperId: "zebro", handle: "匿名考生", answers: perfect, ownerToken: token() })).status, 400);
  assert.equal((await submit({ paperId: "zebro", handle: "x", answers: perfect, ownerToken: token() }, { origin: "https://evil.example" })).status, 403);
  const big = await submit(JSON.stringify({ pad: "x".repeat(10000) }));
  assert.equal(big.status, 413);
  assert.equal(big.body.error, "body_too_large");
});

test("rate limit applies before the body is read", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-rl-"));
  const { s, url } = await listen(createApp(baseConfig({ dataFile: path.join(dir, "lb.json"), rateLimitMax: 2 })));
  try {
    await submit("{}", { url });
    await submit("{}", { url });
    const r = await submit("not even json", { url });
    assert.equal(r.status, 429);
  } finally {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed disk write leaves memory untouched and a retry succeeds", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-io-"));
  let failNext = true;
  const store = createStore(path.join(dir, "lb.json"), {
    writeFile: (file, data) => {
      if (failNext) {
        failNext = false;
        throw new Error("disk full");
      }
      fs.writeFileSync(file, data);
    },
  });
  const { s, url } = await listen(createApp(baseConfig({ dataFile: path.join(dir, "lb.json") }), { store }));
  const origError = console.error;
  console.error = () => {};
  try {
    const body = { paperId: "zebro", handle: "Retry", answers: perfect, rubric: [], ownerToken: token() };
    assert.equal((await submit(body, { url })).status, 500);
    const list = await (await fetch(`${url}/api/leaderboard`)).json();
    assert.equal(list.entries.length, 0);
    const retry = await submit(body, { url });
    assert.equal(retry.status, 201);
    assert.equal(retry.body.improved, true);
    const onDisk = JSON.parse(fs.readFileSync(path.join(dir, "lb.json"), "utf8"));
    assert.equal(onDisk.entries.length, 1);
  } finally {
    console.error = origError;
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("packs with more than 50 rubric items score every checked item", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-rubric-"));
  const rubric = Array.from({ length: 60 }, (_, i) => ({ id: `r${i + 1}`, points: 1 }));
  const big = {
    sections: [
      { id: "part1", score: 2, subsections: [{ type: "true_false", questions: [{ number: 1, answer: "A", points: 2 }] }] },
      { id: "part3", score: 60, subsections: [{ type: "writing", rubric }] },
    ],
  };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ papers: [{ id: "big", file: "exams/big.json" }] }));
  fs.writeFileSync(path.join(dir, "big.json"), JSON.stringify(big));
  const { s, url } = await listen(createApp(baseConfig({ examsDir: dir, dataFile: path.join(dir, "lb.json") })));
  try {
    const ids = rubric.map((r) => r.id);
    const r = await submit({ paperId: "big", handle: "Rubric", answers: "A", rubric: ids, totalScore: 62, ownerToken: token() }, { url });
    assert.equal(r.status, 201);
    assert.equal(r.body.entry.writingScore, 60);
    assert.equal(r.body.created, true);
    const list = await (await fetch(`${url}/api/leaderboard?paperId=big`)).json();
    assert.equal(list.total, 1);
  } finally {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("leaderboard is sorted and admin can delete", async () => {
  const list = await (await fetch(`${base}/api/leaderboard?paperId=zebro`)).json();
  assert.ok(list.entries.length >= 2);
  assert.equal(list.entries[0].handle, "Owner");
  const target = list.entries[0].id;
  const denied = await fetch(`${base}/api/entries/${target}`, { method: "DELETE" });
  assert.equal(denied.status, 401);
  const ok = await fetch(`${base}/api/entries/${target}`, {
    method: "DELETE",
    headers: { Authorization: "Bearer test-admin-token" },
  });
  assert.equal(ok.status, 200);
  const afterList = await (await fetch(`${base}/api/leaderboard?paperId=zebro`)).json();
  assert.ok(!afterList.entries.some((e) => e.id === target));
});
