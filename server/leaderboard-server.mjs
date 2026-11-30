#!/usr/bin/env node
// Linguistics Exam for GPT — online leaderboard service.
// Zero dependencies (Node >= 18). Regrades every submission with the same
// grading code the page uses (assets/grading.js), so clients cannot post
// arbitrary scores.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const grading = require(process.env.GRADING_JS || path.join(HERE, "..", "assets", "grading.js"));

export function loadConfig(env = process.env) {
  return {
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 8787),
    dataFile: path.resolve(env.DATA_FILE || path.join(HERE, "data", "leaderboard.json")),
    examsDir: path.resolve(env.EXAMS_DIR || path.join(HERE, "..", "exams")),
    allowedOrigins: String(
      env.ALLOWED_ORIGINS || "https://exam-for-gpt.monouma.com,http://localhost:4173,http://127.0.0.1:4173",
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    adminToken: env.ADMIN_TOKEN || "",
    // Only enable behind a reverse proxy that overwrites X-Forwarded-For (Caddy does by default).
    trustProxy: env.TRUST_PROXY === "1",
    rateLimitMax: Number(env.RATE_LIMIT_MAX || 10),
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS || 10 * 60 * 1000),
  };
}

const MAX_BODY_BYTES = 4096;
export const LEADERBOARD_PAGE_SIZE = 200; // keep in sync with LB_ONLINE_LIMIT in assets/exam.js

// ---------- exam packs ----------

// Score an answer-card string exactly like the page does.
export function gradeSubmission(paper, answerString, rubricIds) {
  const answers = grading.answersFromString(paper, answerString);
  const rubricChecked = Object.fromEntries(rubricIds.map((id) => [id, true]));
  const g = grading.gradePaper(paper, answers, rubricChecked);
  return { ...grading.summarize(g), answerString: g.answerString };
}

function createPaperStore(examsDir) {
  const cache = new Map(); // paperId -> { mtimeMs, paper, questionCount }
  function resolvePaperFile(paperId) {
    const manifest = JSON.parse(fs.readFileSync(path.join(examsDir, "manifest.json"), "utf8"));
    const list = Array.isArray(manifest) ? manifest : manifest.papers || [];
    const entry = list.find((p) => p && p.id === paperId);
    if (!entry) return null;
    const rel = String(entry.file || `exams/${paperId}.json`).replace(/^exams\//, "");
    const file = path.resolve(examsDir, rel);
    if (!file.startsWith(examsDir + path.sep)) return null;
    return file;
  }
  return {
    get(paperId) {
      if (!/^[a-z0-9-]{1,64}$/.test(paperId)) return null;
      const file = resolvePaperFile(paperId);
      if (!file || !fs.existsSync(file)) return null;
      const { mtimeMs } = fs.statSync(file);
      const hit = cache.get(paperId);
      if (hit && hit.mtimeMs === mtimeMs) return hit;
      const paper = JSON.parse(fs.readFileSync(file, "utf8"));
      const fresh = { mtimeMs, paper, questionCount: grading.getAllObjectiveQuestions(paper).length };
      cache.set(paperId, fresh);
      return fresh;
    },
  };
}

// ---------- storage (single JSON file; disk first, then memory) ----------

export function createStore(dataFile, { writeFile = fs.writeFileSync } = {}) {
  let entries = [];
  if (fs.existsSync(dataFile)) {
    const db = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    entries = Array.isArray(db.entries) ? db.entries : [];
  }
  // Persist the candidate state atomically; only swap it in once it is on disk.
  function commit(next) {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const tmp = `${dataFile}.${process.pid}.tmp`;
    writeFile(tmp, JSON.stringify({ schemaVersion: 1, entries: next }, null, 2));
    fs.renameSync(tmp, dataFile);
    entries = next;
  }
  return {
    all: () => entries,
    findByHandle: (paperId, handleKey) =>
      entries.find((e) => e.paperId === paperId && e.handleKey === handleKey) || null,
    upsert(entry) {
      const next = entries.filter((e) => !(e.paperId === entry.paperId && e.handleKey === entry.handleKey));
      next.push(entry);
      commit(next);
    },
    remove(id) {
      const next = entries.filter((e) => e.id !== id);
      if (next.length === entries.length) return false;
      commit(next);
      return true;
    },
  };
}

// ---------- helpers ----------

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

function compareEntries(a, b) {
  return (
    b.totalScore - a.totalScore ||
    b.part1Score - a.part1Score ||
    b.objScore - a.objScore ||
    String(a.submittedAt).localeCompare(String(b.submittedAt))
  );
}

function publicEntry(e) {
  const { handleKey, ownerHash, ...rest } = e;
  return rest;
}

function hkDate(d = new Date()) {
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"] || 0);
    if (declared > MAX_BODY_BYTES) {
      req.resume(); // drain without buffering so the 413 response is delivered
      reject(new HttpError(413, "body_too_large", "请求体过大"));
      return;
    }
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on("data", (c) => {
      if (tooLarge) return;
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (tooLarge) return reject(new HttpError(413, "body_too_large", "请求体过大"));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new HttpError(400, "bad_json", "请求体不是合法 JSON"));
      }
    });
    req.on("error", reject);
  });
}

function createRateLimiter(max, windowMs, maxKeys = 10000) {
  const hits = new Map(); // ip -> timestamps (oldest first); Map keeps insertion order
  function sweep(now) {
    for (const [ip, list] of hits) {
      if (!list.length || now - list[list.length - 1] >= windowMs) hits.delete(ip);
    }
  }
  return (ip) => {
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    const allowed = list.length < max;
    if (allowed) list.push(now);
    hits.delete(ip);
    hits.set(ip, list); // move to most-recent position
    if (hits.size > maxKeys) {
      sweep(now);
      // Still too many active IPs: evict least-recently-seen ones, never the whole table.
      for (const key of hits.keys()) {
        if (hits.size <= maxKeys) break;
        hits.delete(key);
      }
    }
    return allowed;
  };
}

// ---------- app ----------

export function createApp(config, deps = {}) {
  const papers = createPaperStore(config.examsDir);
  const store = deps.store || createStore(config.dataFile);
  const allowSubmit = createRateLimiter(config.rateLimitMax, config.rateLimitWindowMs);

  function clientIp(req) {
    if (config.trustProxy) {
      const xff = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
      if (xff) return xff;
    }
    return req.socket.remoteAddress || "unknown";
  }

  function rankOf(entry) {
    const list = store.all().filter((e) => e.paperId === entry.paperId).sort(compareEntries);
    return list.findIndex((e) => e.id === entry.id) + 1;
  }

  function handleSubmission(body) {
    const paperId = String(body.paperId || "");
    const pack = papers.get(paperId);
    if (!pack) throw new HttpError(400, "unknown_paper", "未知卷册");

    if (body.peekedAnswers) throw new HttpError(403, "open_book", "开卷参考成绩不计入闭卷金榜");

    const answers = String(body.answers || "");
    if (answers.length !== pack.questionCount || !/^[A-Z-]+$/.test(answers)) {
      throw new HttpError(400, "bad_answers", `作答串必须是 ${pack.questionCount} 位 A–Z 或 “-”`);
    }
    // Unknown ids score nothing; the 4 KB body cap bounds the list size.
    const rubricIds = Array.isArray(body.rubric) ? body.rubric.filter((id) => typeof id === "string") : [];

    const handle = grading.cleanHandle(body.handle);
    if (!handle) throw new HttpError(400, "bad_handle", "请填写上榜署名");
    if (grading.isReservedHandle(handle)) throw new HttpError(400, "reserved_handle", "该署名不可用，请换一个");
    const handleKey = handle.toLowerCase();

    const ownerToken = String(body.ownerToken || "");
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(ownerToken)) {
      throw new HttpError(400, "bad_owner_token", "缺少本机署名凭据");
    }
    const ownerHash = sha256(`owner:${ownerToken}`);

    const { answerString, ...scores } = gradeSubmission(pack.paper, answers, rubricIds);
    const answerSha256 = sha256(answerString);
    if (body.answerSha256 && body.answerSha256 !== answerSha256) {
      throw new HttpError(409, "hash_mismatch", "作答 SHA-256 与作答串不一致");
    }
    if (Number.isFinite(body.totalScore) && body.totalScore !== scores.totalScore) {
      throw new HttpError(409, "score_mismatch", "服务器复核分数与本地不一致，可能试卷已更新，请刷新后重考");
    }

    const existing = store.findByHandle(paperId, handleKey);
    if (existing && existing.ownerHash !== ownerHash) {
      throw new HttpError(409, "handle_taken", "该署名已被其他考生占用，请换一个");
    }
    const now = new Date();
    const candidate = {
      id: existing ? existing.id : crypto.randomUUID(),
      handle,
      handleKey,
      ownerHash,
      paperId,
      ...scores,
      answerSha256,
      date: hkDate(now),
      submittedAt: now.toISOString(),
    };
    if (existing && compareEntries(existing, candidate) <= 0) {
      // Existing record is at least as good: keep the personal best.
      return {
        status: 200,
        body: { ok: true, improved: false, created: false, entry: publicEntry(existing), rank: rankOf(existing) },
      };
    }
    store.upsert(candidate);
    return {
      status: existing ? 200 : 201,
      body: { ok: true, improved: true, created: !existing, entry: publicEntry(candidate), rank: rankOf(candidate) },
    };
  }

  async function route(req, url) {
    if (req.method === "GET" && url.pathname === "/api/health") {
      return { status: 200, body: { ok: true } };
    }
    if (req.method === "GET" && url.pathname === "/api/leaderboard") {
      const paperId = url.searchParams.get("paperId");
      const all = store
        .all()
        .filter((e) => !paperId || e.paperId === paperId)
        .sort(compareEntries);
      const entries = all.slice(0, LEADERBOARD_PAGE_SIZE).map(publicEntry);
      return { status: 200, body: { schemaVersion: 1, total: all.length, entries }, cache: "no-cache" };
    }
    if (req.method === "POST" && url.pathname === "/api/submissions") {
      // Rate-limit before reading the body so floods cost as little as possible.
      if (!allowSubmit(clientIp(req))) {
        req.resume();
        throw new HttpError(429, "rate_limited", "提交太频繁，请稍后再试");
      }
      const body = await readJsonBody(req);
      return handleSubmission(body);
    }
    const del = url.pathname.match(/^\/api\/entries\/([0-9a-f-]{36})$/);
    if (req.method === "DELETE" && del) {
      const auth = Buffer.from(String(req.headers.authorization || ""));
      const expected = Buffer.from(`Bearer ${config.adminToken}`);
      const ok = config.adminToken && auth.length === expected.length && crypto.timingSafeEqual(auth, expected);
      if (!ok) throw new HttpError(401, "unauthorized", "需要管理员令牌");
      if (!store.remove(del[1])) throw new HttpError(404, "not_found", "条目不存在");
      return { status: 200, body: { ok: true } };
    }
    throw new HttpError(404, "not_found", "Not found");
  }

  return async function handler(req, res) {
    const origin = req.headers.origin;
    const originAllowed = Boolean(origin && config.allowedOrigins.includes(origin));
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      Vary: "Origin",
    };
    if (originAllowed) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
      headers["Access-Control-Allow-Headers"] = "Content-Type";
      headers["Access-Control-Max-Age"] = "86400";
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, headers);
      res.end();
      return;
    }
    // Browsers always send Origin on cross-site POSTs; this blocks other websites.
    // Non-browser clients (no Origin) are still subject to regrading and rate limits.
    if (req.method === "POST" && origin && !originAllowed) {
      req.resume();
      res.writeHead(403, headers);
      res.end(JSON.stringify({ ok: false, error: "origin_not_allowed", message: "来源不在白名单" }));
      return;
    }
    try {
      const result = await route(req, new URL(req.url, "http://localhost"));
      headers["Cache-Control"] = result.cache || "no-store";
      res.writeHead(result.status, headers);
      res.end(JSON.stringify(result.body));
    } catch (err) {
      const known = err instanceof HttpError;
      if (!known) console.error(err);
      res.writeHead(known ? err.status : 500, { ...headers, "Cache-Control": "no-store" });
      res.end(
        JSON.stringify({
          ok: false,
          error: known ? err.code : "internal",
          message: known ? err.message : "服务器内部错误",
        }),
      );
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  if (!config.adminToken) console.warn("[leaderboard] ADMIN_TOKEN 未设置：删除条目接口将不可用");
  http.createServer(createApp(config)).listen(config.port, config.host, () => {
    console.log(`[leaderboard] listening on http://${config.host}:${config.port} (exams: ${config.examsDir})`);
  });
}
