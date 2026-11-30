#!/usr/bin/env node
/**
 * Safe loopback-only preview server for Linguistics Exam for GPT.
 * Serves ONLY real files verified on every request inside the public allowlist
 * (index.html, assets/, exams/*.json), blocks symlinks escaping those directories,
 * and injects an unregistered draft exam from exams/ into the in-memory manifest.
 *
 * Usage:
 *   node skills/make-gpt-exam/scripts/preview-exam.mjs [exams/<slug>.json] [--port 8765]
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set(["manifest", "leaderboard"]);

const args = process.argv.slice(2);
let draftArg = null;
let port = 8765;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port") {
    const raw = args[++i];
    if (!raw || !/^\d+$/.test(raw)) {
      console.error("Invalid --port value");
      process.exit(2);
    }
    port = Number(raw);
  } else if (!args[i].startsWith("-")) {
    if (draftArg) {
      console.error(`Unexpected extra argument: ${args[i]}`);
      process.exit(2);
    }
    draftArg = args[i];
  } else {
    console.error(`Unknown option: ${args[i]}`);
    process.exit(2);
  }
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = fs.realpathSync(path.resolve(scriptDir, "..", "..", ".."));
const assetsReal = fs.realpathSync(path.join(repoRoot, "assets"));
const examsReal = fs.realpathSync(path.join(repoRoot, "exams"));

function resolveAllowedPublicReal(rel) {
  let expectedDir = null;
  if (rel === "index.html") {
    expectedDir = repoRoot;
  } else if (/^assets\/[A-Za-z0-9._-]+$/.test(rel)) {
    expectedDir = assetsReal;
  } else if (/^exams\/[A-Za-z0-9._-]+\.json$/.test(rel)) {
    expectedDir = examsReal;
  } else {
    return null;
  }

  const candidate = path.resolve(repoRoot, rel);
  let real;
  try {
    real = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  if (path.dirname(real) !== expectedDir) return null;
  if (rel === "index.html" && path.basename(real) !== "index.html") return null;
  try {
    if (!fs.statSync(real).isFile()) return null;
  } catch {
    return null;
  }
  return real;
}

let draftEntry = null;

if (draftArg) {
  let resolved;
  try {
    resolved = fs.realpathSync(path.resolve(draftArg));
  } catch (e) {
    console.error(`Cannot resolve draft exam file: ${e.message}`);
    process.exit(2);
  }
  if (path.dirname(resolved) !== examsReal || !resolved.endsWith(".json") || !fs.statSync(resolved).isFile()) {
    console.error("Draft exam must be a real .json file directly inside exams/");
    process.exit(2);
  }
  const baseSlug = path.basename(resolved, ".json");
  if (!SLUG_RE.test(baseSlug) || RESERVED_SLUGS.has(baseSlug)) {
    console.error("Draft exam filename must be a valid non-reserved slug (not manifest or leaderboard)");
    process.exit(2);
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(resolved, "utf8"));
  } catch (e) {
    console.error(`Invalid JSON in draft exam: ${e.message}`);
    process.exit(2);
  }
  const id = typeof raw?.meta?.id === "string" ? raw.meta.id : baseSlug;
  if (!SLUG_RE.test(id) || RESERVED_SLUGS.has(id) || id !== baseSlug) {
    console.error("Draft exam meta.id must match its non-reserved filename slug");
    process.exit(2);
  }
  draftEntry = {
    id,
    title: raw?.meta?.paperLabel
      ? `${raw.meta.paperLabel}${raw.meta.paperType ? `（${raw.meta.paperType}）` : ""}`
      : id,
    shortTitle: raw?.meta?.paperLabel || id,
    author: raw?.meta?.author || "draft",
    file: `exams/${id}.json`,
  };
}

const server = http.createServer((req, res) => {
  let rel;
  try {
    const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }
  if (rel === "") rel = "index.html";

  if (rel === "exams/manifest.json") {
    const manifestReal = resolveAllowedPublicReal("exams/manifest.json");
    if (!manifestReal) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestReal, "utf8"));
      if (draftEntry && Array.isArray(manifest.papers) && !manifest.papers.some((p) => p.id === draftEntry.id)) {
        manifest.papers.push(draftEntry);
      }
      res.writeHead(200, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
      res.end(JSON.stringify(manifest, null, 2));
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Failed to load manifest");
    }
    return;
  }

  // Unified per-request public-allowlist + realpath boundary check for index.html, assets/, and exams/*.json (including draft)
  const targetReal = resolveAllowedPublicReal(rel);
  if (!targetReal) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(targetReal).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(targetReal).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  const qs = draftEntry ? `/?paper=${encodeURIComponent(draftEntry.id)}` : "/";
  console.log(`Preview server (loopback-only, public allowlist): http://127.0.0.1:${port}${qs}`);
  if (draftEntry) {
    console.log(`Draft paper active in memory: ${draftEntry.id}`);
  }
});
