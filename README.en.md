<p align="center">
  <img src="assets/banner-6524-lightbox.png" alt="Linguistics Exam for GPT — Zebro Edition" width="760" />
</p>

<h1 align="center">Linguistics Exam for GPT</h1>

<p align="center">
  <strong>2026 Unified Advanced Artificial Intelligence Linguistics Examination · Foreign Language (GPT-ese)</strong>
</p>

<p align="center">
  <a href="https://exam-for-gpt.monouma.com/"><strong>Take the Live Exam</strong></a> ·
  <a href="https://github.com/321sssrt-bit/linguistics-exam-for-gpt">GitHub Repo</a> ·
  <a href="README.md">简体中文</a> ·
  <a href="CONTRIBUTING.md">Submit a Paper</a> ·
  <a href="GLOSSARY.md">Glossary</a>
</p>

---

If you work with AI coding assistants every day, you already speak a little **GPT-ese** — that unmistakably careful dialect of hedged status updates, *"still in the working tree, not yet committed"*, scoped disclaimers, and crisp summaries of everything that was *not* touched.

**Linguistics Exam for GPT** turns that dialect into a 100-point parody **Advanced Artificial Intelligence Linguistics Examination** (*Advanced Artificial Intelligence Paper I* / *AA Paper I*). Every prompt and quote comes from **real, anonymized multi-model conversation transcripts** across **GPT-6 Astra**, **Gemini 4 Neon**, **Claude Opus 5.5**, and **DeepSeek V4.1 1017** — no fabricated caricatures, and no spoilers in this README.

Can you tell authentic GPT-ese apart from three other frontier models, decode what was actually done versus merely observed, and write a clean, pure-blooded GPT status report yourself?

## Online Exam & Features

Take the exam right in your browser at **[exam-for-gpt.monouma.com](https://exam-for-gpt.monouma.com/)**:

- **Interactive Grading, Cloze Workbench & Instant Explanations**: Answer all 40 objective questions online (with an inline-fill Cloze workbench that plugs choices directly into the passage), submit for instant scoring, and inspect the model fingerprints (plus GPT-6.2 Astra's own closed-book verdict!) behind every item — plus a self-grading rubric and full-score model answer for the writing prompt.
- **Sealed Exam-Pack Opening**: Tear open the "Top Secret · Sealed" exam envelope to pick the **Zebro Edition** or any community-submitted paper, and jump straight to the next paper after submitting.
- **Anti-Cheat Closed-Book Leaderboard**: Compare your score against GPT-6.2 Astra's closed-book baseline (`100% (100 / 100 full closed-book; Part I 20 / 20)`), track your local attempts, and submit straight to the online leaderboard (a Hong Kong-hosted service that regrades every run against the same paper; see [server/README.md](server/README.md)), falling back to a SHA-256 verified [GitHub Issue](https://github.com/321sssrt-bit/linguistics-exam-for-gpt/issues/new) when the service is unavailable. Peeking at "With Key" before submitting triggers a confirmation modal, tags the run as open-book inside the SHA-256 hash, and blocks it from the closed-book leaderboard.
- **Emergency "Rage-Quit" Crimson Stamp**: Feeling your blood pressure rise mid-exam? Hit the permanent crimson **弃考 (Rage-Quit)** pull-tab on the left margin to slam a giant archival seal (*"气血攻心，弃订阅而逃"*) onto the paper and copy a shareable rage-quit notice without losing progress.
- **Live Client-Side SHA-256 Scorecard**: Because a real SHA-256 digest is an indispensable part of the GPT-ese exam experience. Submitting computes both your **Answer SHA-256** and the **Paper Source SHA-256** locally in your browser with one-click score-card copy for sharing.
- **One-Click Print / PDF Mode**: Toggle into a crisp black-and-white archival exam sheet (complete with a vertical sealing margin) ready for printing or PDF export, with an optional switch to include or hide answer explanations.
- **Community JSON Exam Packs**: Switch papers from the exam envelope hall, top bar, or via `?paper=<id>`, powered by declarative JSON files in [`exams/`](https://github.com/321sssrt-bit/linguistics-exam-for-gpt/tree/main/exams).
- **Zero-Cookie Privacy**: No login and no cookies. Answering, grading and SHA-256 digests all happen in your browser, and a normal submission uploads nothing. Only when you explicitly click "直接提交上榜" (submit to leaderboard) does the page send the paper ID, your handle, objective answer string, writing self-assessment checkboxes, total score and answer SHA-256 (for cross-checking), the open-book flag and a random per-browser ownership token to the leaderboard server for regrading; your essay text and seat number are never uploaded (the hosted site additionally collects anonymous, cookie-free page views).

## Exam Structure (100 Points)

Each paper follows a crisp 100-point foreign-language exam layout with **40 objective questions + 1 situational essay**:

| Part | Section | Questions | Scoring | What It Tests |
| :--- | :--- | :---: | :---: | :--- |
| **Part I · Accent Identification** *(20 pts)* | Sec. 1 · True / False | Q1–Q5 | 5 × 2 = 10 pts | Decide whether a real transcript excerpt was written by GPT |
| | Sec. 2 · 4-Way Attribution | Q6–Q10 | 5 × 2 = 10 pts | Identify the true author among GPT, Gemini 4 Neon, Claude Opus, and DeepSeek |
| **Part II · GPT-ese Reading & "Listening" Comprehension** *(40 pts)* | Sec. 1 · "Listening" Transcripts | Q11–Q15 | 5 × 3 = 15 pts | Printed user–assistant dialogues (no audio tape required): separate what actually changed from what didn't |
| | Sec. 2 · Long-Form Reading | Q16–Q25 | Passage A: 10 pts<br />Passage B: 15 pts | Unpack cautious framing, evidence gaps, and implied scope in full ~900-char engineering updates |
| **Part III · Language in Use** *(40 pts)* | Sec. 1 · Cloze Test | Q26–Q35 | 10 × 1 = 10 pts | Fill 10 blanks with the most idiomatic GPT hedges, connectors, and closing lines |
| | Sec. 2 · Plain-Language Translation | Q36–Q40 | 5 × 3 = 15 pts | Translate dense GPT-ese into direct, plain human Chinese |
| | Sec. 3 · Situational Essay | Essay | 15 pts | Write an authentic GPT-ese incident/handoff report (self-graded with rubric & sample essay) |
| **Total** | | **40 Qs + 1 Essay** | **100 pts** | |

## Included Exam Packs

| Paper | Pack File | Author | Live Link |
| :--- | :--- | :--- | :--- |
| **Zebro Edition** *(Zebro 卷 · Advanced Artificial Intelligence Paper I / AA ① 卷)* | [`exams/zebro.json`](exams/zebro.json) | `@monoumaru (Zebro)` | [Open Zebro Edition](https://exam-for-gpt.monouma.com/?paper=zebro) |
| *Your Paper Here* | `exams/<your-slug>.json` | Community PR | See [CONTRIBUTING.md](CONTRIBUTING.md) |

> **Spoiler-free note:** Answers and model attributions stay inside the exam experience — take the test first before peeking at the JSON!

## Hosted Architecture (Zero Build, Ready Online)

No local build or setup needed — open **[https://exam-for-gpt.monouma.com/](https://exam-for-gpt.monouma.com/)** directly in any browser (or load a specific paper with `?paper=zebro`). Source code & issue tracker live at **[github.com/321sssrt-bit/linguistics-exam-for-gpt](https://github.com/321sssrt-bit/linguistics-exam-for-gpt)**.

The repository is hosted as a pure static GitHub Pages app separating the renderer from declarative JSON exam packs:

- `index.html`, `assets/exam.css`, `assets/exam.js` — exam renderer, online grader, print/PDF stylesheet, and browser Web Crypto SHA-256 calculator.
- `exams/manifest.json` — registry of available exam packs.
- `exams/<slug>.json` — self-contained declarative JSON exam packs. Adding a new paper requires **zero** HTML, CSS, or JS changes.

## Contributing Your Own Paper

Got unforgettable real transcripts of your own? Community exam packs are warmly welcome via pull request!

1. Copy `exams/zebro.json` to `exams/<your-slug>.json` and write your 100-point paper.
2. Register your pack in `exams/manifest.json`.
3. Open a PR — once merged, your paper goes live automatically on **[exam-for-gpt.monouma.com](https://exam-for-gpt.monouma.com/)**.

Two golden rules apply to every submitted paper:

- **Verbatim Model Fidelity**: Every excerpt must come from a genuine response by the credited model. Do not invent fake "GPT-ese" jokes or rewrite punctuation, hedges, or phrasing fingerprints.
- **Public Sanitization**: Strip private repo names, internal project/company names, local filesystem paths, personal handles, emails, private URLs, and credentials before opening a PR — replace them with neutral placeholders while preserving sentence structure. Never commit raw chat exports or private source notes.

Full schema details and submission guidelines are in **[CONTRIBUTING.md](CONTRIBUTING.md)**, and shared domain terminology lives in **[GLOSSARY.md](GLOSSARY.md)**.

## Build Your Own Paper · `make-gpt-exam` Skill

This repository ships a minimal, host-agnostic Agent Skill for building your own exam pack: **[`skills/make-gpt-exam/SKILL.md`](skills/make-gpt-exam/SKILL.md)** (works with Claude Code, Codex, and other agent hosts with no vendor-specific runtime dependencies):

1. **Metadata-first scoping**: Probes available local history folders by metadata only so you can whitelist sources and exclude private/NDA projects first.
2. **Bounded sharded mining & sanitization**: Mines verbatim Chinese excerpts from GPT plus whichever other models you have (four distinct models are not required), pauses for your sign-off on the sanitized corpus (Gate 1), then drafts the 100-point paper.
3. **Optional GPT blind audit & deterministic check**: Supports automatic or manual blind flavor auditing and runs the zero-dependency validator [`validate-exam.mjs`](skills/make-gpt-exam/scripts/validate-exam.mjs) for schema, 100-point scoring, sequential numbering, and leak detection before asking for publish approval (Gate 2).

```sh
# Validate any exam pack before opening a PR
node skills/make-gpt-exam/scripts/validate-exam.mjs exams/<your-slug>.json --manifest exams/manifest.json
```

## Credits, Inspiration & License

- **Inspiration**: Sparked by the viral standardized-exam parody posts about GPT-ese shared across the developer and X/Twitter community, expanded into a playable, printable, multi-model open-source exam.
- **Artwork**: Panoramic **Koma 65:24** lightbox banners (`assets/banner-6524-lightbox.png` and `assets/banner-6524-zh-lightbox.png`) and monochrome emblem (`assets/icon.svg`).
- **License & Disclaimer**: Released under the **[MIT License](LICENSE)**. This is an independent community parody and educational fun project — not affiliated with or endorsed by OpenAI, Google, Anthropic, or DeepSeek. All model names belong to their respective owners.
