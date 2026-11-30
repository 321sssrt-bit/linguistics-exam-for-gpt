# Data-Driven Static Exam Packs for Community Submissions

We separate the GitHub Pages frontend into a single static HTML/CSS/JS exam renderer (`index.html`) and declarative JSON exam packs (`exams/*.json`, indexed by `exams/manifest.json`), starting with the Zebro paper (`exams/zebro.json`). This keeps the site zero-build for GitHub Pages while letting external contributors submit their own papers via pull request as pure data without modifying application code or introducing untrusted script execution.

## Considered Options

- **Hardcoded single-file HTML**: Simpler for a one-off paper and works directly via `file://`, but makes community submissions merge-conflict-prone and forces every contributor to duplicate layout and scoring logic.
- **Declarative JSON exam packs + static renderer (chosen)**: Keeps contributor PRs strictly to data files, enables a paper switcher in the header, and supports both interactive grading (with live client-side SHA-256) and a clean print/PDF view across every paper.

## Consequences

- Local preview should run over a lightweight static HTTP server (or GitHub Pages) so `fetch()` loads `exams/manifest.json` cleanly; we can also keep a clean error hint if opened directly via `file://`.
- Contributor documentation (`CONTRIBUTING.md`) must document the JSON schema and sanitization rules required before opening a PR.
