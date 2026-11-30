---
name: make-gpt-exam
description: Mine real chat history, sanitize it, and build a 100-point GPT-ese exam pack.
disable-model-invocation: true
---

# Make GPT Exam

Build a 100-point Chinese GPT-ese exam pack (`exams/<slug>.json`) from the user's real chat history.

- Keep raw transcripts, source maps, and blind packets in `.private/<slug>/` (verify `.private/` is in `.gitignore` first; never commit it).
- Write subagent prompts in English, talk to the user in their language, and write the exam in Chinese.

## 1. Scope (Metadata Only)

List candidate local history sources (e.g. `~/.claude/projects/`, `~/.codex/sessions/`, `~/.gemini/`, or user-supplied paths) by metadata only — do not read chat text yet. Confirm with the user:
- Paper `slug` (kebab-case; not `manifest` or `leaderboard`), title, and author handle.
- Allowed sources, date range, and excluded private/NDA projects.
- Available models: **GPT + at least 1 non-GPT model** (four distinct models are not required). If only GPT history exists, collect non-GPT replies via supplemental sampling (`补采样本` — send real Chinese prompts to another model and record its genuine replies) before drafting Part I.

## 2. Sharded Read-Only Mining

Split approved sources into bounded read-only shards (run parallel subagents if available, otherwise sequentially). Quota: **5–8 verbatim Chinese quotes per shard**, targeting ~18–20 GPT excerpts (short replies, dialogues, 2 long updates) plus non-GPT excerpts for Part I. Keep wording, punctuation, and hedges verbatim (`原句保真`) and save raw outputs under `.private/<slug>/raw/`.

## 3. Sanitize — Gate 1

Write `.private/<slug>/sanitized-corpus.md` with public sanitization (`发推级脱敏`): replace private repo/company/project names, local paths, handles, emails, domains, IDs, and secrets with neutral nouns while keeping phrasing intact. Show the selected excerpts and redaction table, then **stop for explicit user approval** before drafting questions.

## 4. Draft & Optional Blind Audit

Read [`references/exam-schema.md`](references/exam-schema.md) and write `exams/<slug>.json` strictly from the approved corpus (40 sequential objective items + 1 writing task = 100 pts). Adapt Part I to the models available (2–4 options in `model_mcq`, or all `true_false` when only one non-GPT model is present).

Export a spoiler-free blind copy (no answers, `sourceModel`, or explanations) to `.private/<slug>/blind-exam.md`:
- If an isolated GPT model is available, run blind `味道审核` and record results.
- Otherwise give `.private/<slug>/blind-exam.md` to the user for manual testing, or skip and note it in `meta.flavorAuditor`.

## 5. Validate, Preview & Publish — Gate 2

1. Run `node skills/make-gpt-exam/scripts/validate-exam.mjs exams/<slug>.json` and fix all errors.
2. Confirm `.private/` is untracked in `git status`.
3. Show the validation report and safe loopback preview command (serves only public files, never `.private/`, and loads the unregistered draft in memory):
   `node skills/make-gpt-exam/scripts/preview-exam.mjs exams/<slug>.json`
   Then **stop for explicit user approval** after the user verifies the rendered paper title and content.
4. Only after approval, register the pack in `exams/manifest.json`, re-run the validator with `--manifest exams/manifest.json`, and run any Git/PR steps the user approved.
