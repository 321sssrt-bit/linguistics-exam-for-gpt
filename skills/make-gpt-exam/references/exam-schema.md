# Exam Pack JSON Schema (`exams/<slug>.json`)

Minimal contract consumed by `assets/exam.js` and enforced by `scripts/validate-exam.mjs`.

## Top-Level Structure

```json
{
  "meta": {
    "id": "your-slug",
    "paperLabel": "某某卷",
    "paperType": "B 卷 · AA ① 卷",
    "examTitle": "2026 年高级人工智能语言学统一考试",
    "subjectTitle": "外语（GPT 语）· 某某卷",
    "subtitle": "Linguistics Exam for GPT — 某某卷 · 满分 100 分 · 考试时间 120 分钟",
    "author": "@your-handle",
    "version": "v1.0",
    "flavorAuditor": "GPT 闭卷盲测状态说明（如已审或未做本尊盲测）",
    "notices": ["考前须知 1", "考前须知 2"],
    "astraBlindBenchmark": {
      "model": "GPT 模型名（可选）",
      "part1Score": 20,
      "part1Max": 20,
      "summary": "闭卷实测一句话总结（可选）"
    }
  },
  "sections": [ /* part1 (20), part2 (40), part3 (40) */ ]
}
```

- `meta.id`: lowercase kebab-case (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), not reserved (`manifest`, `leaderboard`), matching `exams/<id>.json`.
- `meta.astraBlindBenchmark`: optional (`{ model?, part1Score, part1Max, summary }` with finite numbers). Omit if no GPT blind test was run; if copying another paper as a template, strip `meta.astraBenchmark`, `meta.astraBlindBenchmark`, and every question's `astraBlind`.
- Inline formatting supported in text fields: `**bold**` and `` `inline code` ``.

## Required Sections & Scoring (100 Points Total)

| Section `id` | Section `score` | Subsection `type` | Questions | Points |
| :--- | :---: | :--- | :---: | :---: |
| `part1` | 20 | `true_false` | Q1–Q5 | 5 × 2 = 10 |
| `part1` | 20 | `model_mcq` | Q6–Q10 | 5 × 2 = 10 |
| `part2` | 40 | `listening` | Q11–Q15 | 5 × 3 = 15 |
| `part2` | 40 | `reading` | Q16–Q25 (Passage A: 5×2, Passage B: 5×3) | 25 |
| `part3` | 40 | `cloze` | Q26–Q35 | 10 × 1 = 10 |
| `part3` | 40 | `translation_mcq` | Q36–Q40 | 5 × 3 = 15 |
| `part3` | 40 | `writing` | Essay (self-graded rubric) | 15 |

Objective question `number` values must be strictly sequential `1..40` in display order. Each section requires unique `id` plus `{ title, score, subsections }`; `shortTitle` and `intro` are optional. Option keys must be single uppercase letters `A`–`D`.

## Subsection Shapes

### `true_false` and `model_mcq`

`{ type, title, instruction, questions: [...] }`

Each question:
```json
{
  "number": 1,
  "points": 2,
  "prompt": "判断下面这段真实回复是否出自 GPT：",
  "excerpt": "脱敏后的真实模型原话",
  "options": [
    { "key": "A", "text": "是 GPT 说的" },
    { "key": "B", "text": "不是 GPT 说的" }
  ],
  "answer": "A",
  "sourceModel": "GPT-6 Astra",
  "astraBlind": { "hit": true, "note": "可选：GPT 闭卷批注" },
  "explanation": "**模型指纹：...**"
}
```

- `true_false`: 2 options (`A`, `B`).
- `model_mcq`: 2–4 options matching GPT and the confusion models available in the paper (4 models are not required; if only one non-GPT model is available, `part1` may use `true_false` only as long as `part1` totals 20 points).
- `astraBlind`: optional; `exam.js` reads `hit` (boolean) and `note` (string).

### `listening`

`{ type: "listening", title, instruction, questions: [...] }`

Each question adds:
- `textLabel`: e.g. `"Text 1"`
- `dialogue`: `[{ "speaker": "U" | "A", "text": "..." }, ...]`
- `prompt`, `options` (`A`–`D`), `answer`, `explanation`, `number`, `points`

### `reading`

`{ type: "reading", title, instruction, passages: [...] }`

Each passage:
- `label`: e.g. `"A"` or `"B"`
- `paragraphs`: string array (each item renders as `<p>`)
- `questions`: array of `{ number, points, prompt, options, answer, explanation }`

### `cloze`

`{ type: "cloze", title, instruction, passageLabel, paragraphs, questions }`

- `paragraphs`: string array containing exact placeholders `{{26}}` through `{{35}}`.
- Every `{{N}}` in `paragraphs` must match a question `number` in `questions` (and vice versa).
- Each question: `{ number, points, options, answer, explanation }`.

### `translation_mcq`

`{ type: "translation_mcq", title, instruction, questions: [...] }`

Each question: `{ number, points, prompt, excerpt, options, answer, explanation }`.

### `writing`

```json
{
  "type": "writing",
  "title": "第三节 情景写作（满分 15 分）",
  "instruction": "...",
  "score": 15,
  "scenario": "写作场景描述",
  "rubric": [
    { "id": "r1", "points": 3, "label": "**采分点名称**：具体要求" }
  ],
  "sampleAnswer": "满分参考范文",
  "commentary": "可选点评"
}
```

Sum of `rubric[].points` must equal `score` (15).

## Manifest Entry (`exams/manifest.json`)

```json
{
  "id": "your-slug",
  "title": "某某卷（B 卷 · AA ① 卷）",
  "shortTitle": "某某卷 · AA ① 卷",
  "author": "@your-handle",
  "file": "exams/your-slug.json"
}
```
