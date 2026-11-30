#!/usr/bin/env node
/**
 * Deterministic validator for Linguistics Exam for GPT packs.
 * Zero external dependencies (Node >= 18).
 *
 * Usage:
 *   node skills/make-gpt-exam/scripts/validate-exam.mjs exams/<slug>.json [--manifest exams/manifest.json]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
let examPath = null;
let manifestPath = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--manifest") {
    const next = args[++i];
    if (!next || next.startsWith("-")) {
      console.error("Missing path after --manifest");
      process.exit(2);
    }
    manifestPath = next;
  } else if (!args[i].startsWith("-")) {
    if (examPath) {
      console.error(`Unexpected extra argument: ${args[i]}`);
      process.exit(2);
    }
    examPath = args[i];
  } else {
    console.error(`Unknown option: ${args[i]}`);
    process.exit(2);
  }
}

if (!examPath) {
  console.error("Usage: node skills/make-gpt-exam/scripts/validate-exam.mjs <exam.json> [--manifest exams/manifest.json]");
  process.exit(2);
}

const errors = [];
const warnings = [];
const err = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set(["manifest", "leaderboard"]);
const OPT_KEY_RE = /^[A-D]$/;
const VALID_SUB_TYPES = new Set([
  "true_false",
  "model_mcq",
  "listening",
  "reading",
  "cloze",
  "translation_mcq",
  "writing",
]);

const LEAK_RULES = [
  { name: "macOS/Linux home path", re: /(?:^|[^A-Za-z0-9._/-])\/(?:Users|home|private\/var)\/[^\s"'`)\u3000-\u303F\uFF00-\uFFEF]+/g },
  { name: "Windows user path", re: /[A-Za-z]:\\Users\\[^\s"'`)\u3000-\u303F\uFF00-\uFFEF]+/g },
  { name: "Email address", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { name: "API key or token", re: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g },
  { name: "Private key header", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "UUID / threadId leak", re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi },
  { name: "Internal threadId field", re: /\bthreadId\b/g },
  { name: "Private draft path", re: /\.private\//g },
];

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function readJsonObject(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (e) {
    err(`Cannot read ${label}: ${e.code || "read error"}`);
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    err(`Invalid JSON syntax in ${label}`);
    return null;
  }
  if (!isPlainObject(parsed)) {
    err(`${label}: top-level JSON value must be an object`);
    return null;
  }
  return parsed;
}

const KNOWN_KEYS = new Set([
  "meta", "id", "paperLabel", "paperType", "examTitle", "subjectTitle", "subtitle",
  "author", "version", "flavorAuditor", "notices", "astraBlindBenchmark", "astraBenchmark",
  "model", "part1Score", "part1Max", "score", "max", "summary", "sections", "title",
  "shortTitle", "intro", "subsections", "type", "instruction", "questions", "number",
  "points", "prompt", "excerpt", "options", "key", "text", "answer", "sourceModel",
  "astraBlind", "hit", "correct", "pick", "note", "explanation", "textLabel", "dialogue",
  "speaker", "passages", "label", "paragraphs", "passageLabel", "scenario", "rubric",
  "sampleAnswer", "commentary", "papers", "file",
]);

function scanStrings(node, loc) {
  if (typeof node === "string") {
    for (const rule of LEAK_RULES) {
      rule.re.lastIndex = 0;
      if (rule.re.test(node)) {
        // Never print matched values or unknown object keys to stdout/stderr
        err(`Potential leak [${rule.name}] at ${loc}`);
      }
    }
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) => scanStrings(item, `${loc}[${idx}]`));
    return;
  }
  if (isPlainObject(node)) {
    Object.entries(node).forEach(([k, v], idx) => {
      const safeKey = KNOWN_KEYS.has(k) ? k : `<key#${idx}>`;
      scanStrings(v, `${loc}.${safeKey}`);
    });
  }
}

function validateBenchmark(bench, loc) {
  if (!isPlainObject(bench)) {
    err(`${loc}: must be an object when present`);
    return;
  }
  const score = bench.part1Score ?? bench.score;
  const max = bench.part1Max ?? bench.max;
  if (!Number.isFinite(score) || score < 0) {
    err(`${loc}: score/part1Score must be a finite non-negative number`);
  }
  if (!Number.isFinite(max) || max <= 0) {
    err(`${loc}: max/part1Max must be a finite positive number`);
  }
  if (Number.isFinite(score) && Number.isFinite(max) && score > max) {
    err(`${loc}: score (${score}) exceeds max (${max})`);
  }
  if (!isNonEmptyString(bench.summary)) {
    err(`${loc}.summary: required non-empty string`);
  }
  if (bench.model !== undefined && !isNonEmptyString(bench.model)) {
    err(`${loc}.model: must be a non-empty string when present`);
  }
}

function validateObjectiveQuestion(q, loc, expectedOptCount) {
  if (!Number.isInteger(q?.number) || q.number < 1) {
    err(`${loc}: missing positive integer "number"`);
  }
  if (!Number.isFinite(q?.points) || q.points <= 0) {
    err(`${loc}: "points" must be a finite positive number`);
  }
  if (!Array.isArray(q?.options) || q.options.length < 2) {
    err(`${loc}: "options" must be an array of at least 2 items`);
  } else {
    if (expectedOptCount && q.options.length !== expectedOptCount) {
      err(`${loc}: expected ${expectedOptCount} options, got ${q.options.length}`);
    }
    const keys = new Set();
    for (const [i, opt] of q.options.entries()) {
      if (!isNonEmptyString(opt?.key) || !isNonEmptyString(opt?.text)) {
        err(`${loc}.options[${i}]: must have non-empty "key" and "text"`);
      } else if (!OPT_KEY_RE.test(opt.key)) {
        err(`${loc}.options[${i}]: "key" must be a single letter A-D`);
      } else if (keys.has(opt.key)) {
        err(`${loc}.options[${i}]: duplicate option key`);
      } else {
        keys.add(opt.key);
      }
    }
    if (!keys.has(q.answer)) {
      err(`${loc}.answer: must match one of the question's option keys`);
    }
  }
  if (!isNonEmptyString(q?.explanation)) {
    err(`${loc}: missing non-empty "explanation"`);
  }
  if (q?.astraBlind !== undefined) {
    if (!isPlainObject(q.astraBlind)) {
      err(`${loc}.astraBlind: must be an object when present`);
    } else {
      if (!isNonEmptyString(q.astraBlind.note)) {
        err(`${loc}.astraBlind: missing non-empty "note"`);
      }
      if (typeof q.astraBlind.hit !== "boolean") {
        warn(`${loc}.astraBlind: missing boolean "hit" (renderer checks astraBlind.hit)`);
      }
    }
  }
}

const paper = readJsonObject(examPath, "exam");
let validPaperId = null;

if (paper) {
  // 1. Meta checks
  const meta = paper.meta;
  if (!isPlainObject(meta)) {
    err('Missing top-level "meta" object');
  } else {
    const requiredMeta = [
      "id",
      "paperLabel",
      "paperType",
      "examTitle",
      "subjectTitle",
      "subtitle",
      "author",
      "version",
      "flavorAuditor",
    ];
    for (const field of requiredMeta) {
      if (!isNonEmptyString(meta[field])) {
        err(`meta.${field}: required non-empty string`);
      }
    }
    if (isNonEmptyString(meta.id)) {
      const baseSlug = path.basename(examPath, ".json");
      if (!SLUG_RE.test(meta.id)) {
        err("meta.id: must be lowercase kebab-case (a-z, 0-9, -)");
      } else if (RESERVED_SLUGS.has(meta.id)) {
        err("meta.id: reserved name (manifest and leaderboard cannot be used as paper IDs)");
      } else {
        validPaperId = meta.id;
      }
      if (RESERVED_SLUGS.has(baseSlug)) {
        err("exam filename: reserved name (manifest.json and leaderboard.json cannot be used)");
      } else if (baseSlug !== meta.id) {
        err("exam filename slug does not match meta.id");
      }
    }
    if (!Array.isArray(meta.notices) || meta.notices.length === 0 || !meta.notices.every(isNonEmptyString)) {
      err("meta.notices: must be a non-empty array of strings");
    }
    if (meta.astraBlindBenchmark !== undefined) {
      validateBenchmark(meta.astraBlindBenchmark, "meta.astraBlindBenchmark");
    }
    if (meta.astraBenchmark !== undefined) {
      validateBenchmark(meta.astraBenchmark, "meta.astraBenchmark");
    }
  }

  // 2. Sections & questions checks
  if (!Array.isArray(paper.sections) || paper.sections.length === 0) {
    err('Missing non-empty top-level "sections" array');
  } else {
    const objectiveNums = [];
    const seenSectionIds = new Set();
    let totalPoints = 0;
    let writingCount = 0;

    for (const [si, sec] of paper.sections.entries()) {
      const sLoc = `sections[${si}]`;
      if (!isNonEmptyString(sec?.id)) {
        err(`${sLoc}.id: required non-empty string`);
      } else if (seenSectionIds.has(sec.id)) {
        err(`${sLoc}.id: duplicate section id`);
      } else {
        seenSectionIds.add(sec.id);
      }
      if (!isNonEmptyString(sec?.title)) err(`${sLoc}.title: required non-empty string`);
      if (!Number.isFinite(sec?.score) || sec.score <= 0) err(`${sLoc}.score: required finite positive number`);
      if (!Array.isArray(sec?.subsections) || sec.subsections.length === 0) {
        err(`${sLoc}.subsections: required non-empty array`);
        continue;
      }

      let secEarnedMax = 0;
      for (const [subi, sub] of sec.subsections.entries()) {
        const subLoc = `${sLoc}.subsections[${subi}]`;
        if (!VALID_SUB_TYPES.has(sub?.type)) {
          err(`${subLoc}.type: unsupported subsection type`);
          continue;
        }
        if (!isNonEmptyString(sub.title)) err(`${subLoc}.title: required non-empty string`);
        if (!isNonEmptyString(sub.instruction)) err(`${subLoc}.instruction: required non-empty string`);

        if (sub.type === "true_false" || sub.type === "model_mcq") {
          const expectedOpts = sub.type === "true_false" ? 2 : null;
          if (!Array.isArray(sub.questions) || sub.questions.length === 0) {
            err(`${subLoc}.questions: required non-empty array`);
            continue;
          }
          for (const [qi, q] of sub.questions.entries()) {
            const qLoc = `${subLoc}.questions[${qi}]`;
            validateObjectiveQuestion(q, qLoc, expectedOpts);
            if (sub.type === "model_mcq" && Array.isArray(q?.options) && q.options.length > 4) {
              err(`${qLoc}: model_mcq supports at most 4 options, got ${q.options.length}`);
            }
            if (!isNonEmptyString(q?.excerpt)) err(`${qLoc}.excerpt: required non-empty string`);
            if (!isNonEmptyString(q?.sourceModel)) err(`${qLoc}.sourceModel: required non-empty string`);
            if (Number.isInteger(q?.number)) objectiveNums.push(q.number);
            if (Number.isFinite(q?.points)) secEarnedMax += q.points;
          }
        } else if (sub.type === "listening") {
          if (!Array.isArray(sub.questions) || sub.questions.length === 0) {
            err(`${subLoc}.questions: required non-empty array`);
            continue;
          }
          for (const [qi, q] of sub.questions.entries()) {
            const qLoc = `${subLoc}.questions[${qi}]`;
            validateObjectiveQuestion(q, qLoc, 4);
            if (!isNonEmptyString(q?.textLabel)) err(`${qLoc}.textLabel: required non-empty string`);
            if (!isNonEmptyString(q?.prompt)) err(`${qLoc}.prompt: required non-empty string`);
            if (!Array.isArray(q?.dialogue) || q.dialogue.length === 0) {
              err(`${qLoc}.dialogue: required non-empty array`);
            } else {
              q.dialogue.forEach((turn, ti) => {
                if (!isNonEmptyString(turn?.speaker) || !isNonEmptyString(turn?.text)) {
                  err(`${qLoc}.dialogue[${ti}]: must have non-empty "speaker" and "text"`);
                }
              });
            }
            if (Number.isInteger(q?.number)) objectiveNums.push(q.number);
            if (Number.isFinite(q?.points)) secEarnedMax += q.points;
          }
        } else if (sub.type === "reading") {
          if (!Array.isArray(sub.passages) || sub.passages.length === 0) {
            err(`${subLoc}.passages: required non-empty array`);
            continue;
          }
          for (const [pi, p] of sub.passages.entries()) {
            const pLoc = `${subLoc}.passages[${pi}]`;
            if (!isNonEmptyString(p?.label)) err(`${pLoc}.label: required non-empty string`);
            if (!Array.isArray(p?.paragraphs) || p.paragraphs.length === 0 || !p.paragraphs.every(isNonEmptyString)) {
              err(`${pLoc}.paragraphs: required non-empty array of strings`);
            }
            if (!Array.isArray(p?.questions) || p.questions.length === 0) {
              err(`${pLoc}.questions: required non-empty array`);
              continue;
            }
            for (const [qi, q] of p.questions.entries()) {
              const qLoc = `${pLoc}.questions[${qi}]`;
              validateObjectiveQuestion(q, qLoc, 4);
              if (!isNonEmptyString(q?.prompt)) err(`${qLoc}.prompt: required non-empty string`);
              if (Number.isInteger(q?.number)) objectiveNums.push(q.number);
              if (Number.isFinite(q?.points)) secEarnedMax += q.points;
            }
          }
        } else if (sub.type === "cloze") {
          if (!Array.isArray(sub.paragraphs) || sub.paragraphs.length === 0 || !sub.paragraphs.every(isNonEmptyString)) {
            err(`${subLoc}.paragraphs: required non-empty array of strings`);
          }
          if (!Array.isArray(sub.questions) || sub.questions.length === 0) {
            err(`${subLoc}.questions: required non-empty array`);
            continue;
          }
          const qNumSet = new Set();
          for (const [qi, q] of sub.questions.entries()) {
            const qLoc = `${subLoc}.questions[${qi}]`;
            validateObjectiveQuestion(q, qLoc, 4);
            if (Number.isInteger(q?.number)) {
              objectiveNums.push(q.number);
              qNumSet.add(q.number);
            }
            if (Number.isFinite(q?.points)) secEarnedMax += q.points;
          }
          if (Array.isArray(sub.paragraphs)) {
            const placeholderNums = new Set();
            for (const para of sub.paragraphs) {
              if (typeof para !== "string") continue;
              for (const m of para.matchAll(/\{\{(\d+)\}\}/g)) {
                placeholderNums.add(Number(m[1]));
              }
            }
            for (const n of qNumSet) {
              if (!placeholderNums.has(n)) err(`${subLoc}: missing placeholder {{${n}}} in paragraphs`);
            }
            for (const n of placeholderNums) {
              if (!qNumSet.has(n)) err(`${subLoc}: placeholder {{${n}}} has no matching question`);
            }
          }
        } else if (sub.type === "translation_mcq") {
          if (!Array.isArray(sub.questions) || sub.questions.length === 0) {
            err(`${subLoc}.questions: required non-empty array`);
            continue;
          }
          for (const [qi, q] of sub.questions.entries()) {
            const qLoc = `${subLoc}.questions[${qi}]`;
            validateObjectiveQuestion(q, qLoc, 4);
            if (!isNonEmptyString(q?.excerpt)) err(`${qLoc}.excerpt: required non-empty string`);
            if (Number.isInteger(q?.number)) objectiveNums.push(q.number);
            if (Number.isFinite(q?.points)) secEarnedMax += q.points;
          }
        } else if (sub.type === "writing") {
          writingCount++;
          if (!Number.isFinite(sub.score) || sub.score <= 0) err(`${subLoc}.score: required finite positive number`);
          if (!isNonEmptyString(sub.scenario)) err(`${subLoc}.scenario: required non-empty string`);
          if (!isNonEmptyString(sub.sampleAnswer)) err(`${subLoc}.sampleAnswer: required non-empty string`);
          if (!Array.isArray(sub.rubric) || sub.rubric.length === 0) {
            err(`${subLoc}.rubric: required non-empty array`);
          } else {
            let rubricSum = 0;
            const rIds = new Set();
            for (const [ri, r] of sub.rubric.entries()) {
              if (!isNonEmptyString(r?.id) || !isNonEmptyString(r?.label) || !Number.isFinite(r?.points) || r.points <= 0) {
                err(`${subLoc}.rubric[${ri}]: must have non-empty id, label, and finite positive points`);
              } else {
                if (rIds.has(r.id)) err(`${subLoc}.rubric[${ri}]: duplicate rubric id`);
                rIds.add(r.id);
                rubricSum += r.points;
              }
            }
            if (Number.isFinite(sub.score) && rubricSum !== sub.score) {
              err(`${subLoc}.rubric points sum (${rubricSum}) !== sub.score (${sub.score})`);
            }
            secEarnedMax += rubricSum;
          }
        }
      }

      if (Number.isFinite(sec.score) && secEarnedMax !== sec.score) {
        err(`${sLoc}: declared score (${sec.score}) !== sum of items (${secEarnedMax})`);
      }
      totalPoints += secEarnedMax;
    }

    if (!seenSectionIds.has("part1")) err('Missing required section with id "part1"');
    if (writingCount !== 1) err(`Expected exactly 1 writing subsection, found ${writingCount}`);
    if (totalPoints !== 100) err(`Total exam points must equal 100, got ${totalPoints}`);

    // Strictly sequential 1..40 objective numbering in display order
    if (objectiveNums.length !== 40) {
      err(`Expected 40 objective questions, found ${objectiveNums.length}`);
    }
    for (let i = 0; i < objectiveNums.length; i++) {
      if (objectiveNums[i] !== i + 1) {
        err(`Objective questions must be strictly sequential 1..40 in display order (position #${i + 1} has number ${objectiveNums[i]})`);
        break;
      }
    }
  }

  // 3. Outbound sanitization scan (exam)
  scanStrings(paper, "exam");
}

// 4. Optional manifest check + sanitization scan
if (manifestPath !== null) {
  const manifest = readJsonObject(manifestPath, "manifest");
  if (manifest) {
    scanStrings(manifest, "manifest");
    if (!Array.isArray(manifest.papers)) {
      err('manifest.json: missing "papers" array');
    } else {
      const seen = new Set();
      let matched = null;
      for (const [i, entry] of manifest.papers.entries()) {
        if (!isNonEmptyString(entry?.id) || !isNonEmptyString(entry?.title) || !isNonEmptyString(entry?.author) || !isNonEmptyString(entry?.file)) {
          err(`manifest.papers[${i}]: requires non-empty id, title, author, and file`);
          continue;
        }
        if (!SLUG_RE.test(entry.id) || RESERVED_SLUGS.has(entry.id)) {
          err(`manifest.papers[${i}].id: must be a valid non-reserved kebab-case slug`);
        }
        if (seen.has(entry.id)) err(`manifest.papers[${i}].id: duplicate manifest paper id`);
        seen.add(entry.id);
        if (validPaperId && entry.id === validPaperId) matched = entry;
      }
      if (validPaperId) {
        if (!matched) {
          err("manifest.json: no entry found matching exam meta.id");
        } else {
          const expectedRel = `exams/${validPaperId}.json`;
          if (matched.file !== expectedRel) {
            err("manifest.json: entry file does not match exams/<meta.id>.json");
          }
        }
      }
    }
  }
}

// 5. Git check: ensure no .private/ files are tracked in the exam's repository
try {
  const examDir = path.dirname(path.resolve(examPath));
  const repoRoot = execFileSync("git", ["-C", examDir, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const trackedPrivate = execFileSync("git", ["-C", repoRoot, "ls-files", "--", ".private"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  if (trackedPrivate) {
    err("Tracked files found under .private/ (must never be committed)");
  }
} catch {
  warn("Skipped .private/ git tracking check (exam is outside a git repository or git is unavailable)");
}

if (warnings.length > 0) {
  console.log(`Warnings (${warnings.length}):`);
  for (const w of warnings) console.log(`  - ${w}`);
}

if (errors.length > 0) {
  console.error(`Validation FAILED (${errors.length} error${errors.length === 1 ? "" : "s"}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`Validation PASSED: ${examPath}${manifestPath ? ` (registered in ${manifestPath})` : ""}`);
