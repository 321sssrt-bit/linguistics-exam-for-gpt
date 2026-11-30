# Standalone, Host-Agnostic Exam-Maker Skill

We ship the community exam-building workflow as a minimal, standalone Agent Skill under `skills/make-gpt-exam/` with zero dependency on Tower (`tower-retro` / `tower-console`) or T3 Code tools. It preserves only the core disciplined pipeline — metadata-first scoping, bounded sharded read-only mining, two human approval gates, optional blind GPT flavor auditing, a loopback-only public-allowlist preview server (`scripts/preview-exam.mjs`), and a zero-dependency validator (`scripts/validate-exam.mjs`) — so any contributor on Claude Code, Codex, or another agent host can produce a sanitized, PR-ready exam pack.

## Considered Options

- **Adapt `tower-retro` directly on top of Tower / T3 Code**: Reuses existing Tower routing and thread tools, but makes the skill unusable for open-source contributors who do not run T3 Code or Tower, and drags unrelated retrospective/ticketing machinery into a single-purpose workflow.
- **Standalone host-agnostic skill in `skills/make-gpt-exam/` (chosen)**: Keeps `SKILL.md` minimal and portable, discloses the JSON contract to `references/exam-schema.md`, enforces structural and leak checks mechanically with a zero-dependency Node script, and degrades cleanly when parallel subagents or automated GPT channels are unavailable.

## Consequences

- Contributors do not need Tower or T3 Code installed; the skill works with local agent logs or user-supplied transcripts and falls back to sequential bounded reads and manual blind-test handoff when needed.
- Schema changes in `assets/exam.js` should be mirrored in `skills/make-gpt-exam/references/exam-schema.md` and `skills/make-gpt-exam/scripts/validate-exam.mjs`.
