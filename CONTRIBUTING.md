# 投稿新卷指南（Contributing an Exam Pack）

欢迎各位推友与开发者提交你自己的 **GPT 语真题卷**！本仓库采用「静态考卷渲染器 + 声明式 JSON 卷包」架构，新增一套卷不需要改一行 HTML/CSS/JS。

## 新增一套卷的步骤

> **快捷方式**：也可以直接调用本仓库内置的自制卷 Skill [`skills/make-gpt-exam/SKILL.md`](skills/make-gpt-exam/SKILL.md)，让你的编程代理按两道人工闸门协助完成控量挖料、发推级脱敏、出卷与校验。字段规范见 [`skills/make-gpt-exam/references/exam-schema.md`](skills/make-gpt-exam/references/exam-schema.md)。

1. 复制 `exams/zebro.json` 为 `exams/<your-slug>.json`（仅用小写字母、数字和短横线，且不得使用保留名 `manifest` 或 `leaderboard`），并清除样卷里的 `meta.astraBenchmark`、`meta.astraBlindBenchmark` 与各题的 `astraBlind` 盲测批注（仅在完成你自己的盲测后再填写）。
2. 按满分 **100 分**（默认 20 分口音辨识 + 40 分 GPT 语阅读理解 + 40 分语言运用，也可在 `sections` 内微调小题但请确保总分为 100）填写你自己的真实语录与解析。
3. 在 `exams/manifest.json` 的 `papers` 数组中追加一条索引记录：
   ```json
   {
     "id": "your-slug",
     "title": "你的卷名（如：某人卷 · B 卷）",
     "shortTitle": "你的卷名 · AA ① 卷",
     "author": "@your-handle",
     "file": "exams/your-slug.json"
   }
   ```
4. 运行零依赖校验脚本，检查 100 分结构、题号连续性、`manifest.json` 一致性与常见隐私泄露模式：
   ```sh
   node skills/make-gpt-exam/scripts/validate-exam.mjs exams/<your-slug>.json --manifest exams/manifest.json
   ```
5. 本地启动仅监听回环且不暴露 `.private/` 的安全预览服务，验证渲染、自动判分与印刷视图：
   ```sh
   node skills/make-gpt-exam/scripts/preview-exam.mjs exams/<your-slug>.json
   ```
6. 提 PR！

## 出题与脱敏红线（PR 必查）

- **原句保真**：语料须来自对应模型的真实回复，严禁为了好笑而编造“伪 GPT 语”或篡改原句的标点、衔接词与模型口癖。
- **发推级脱敏**：提交前必须移除私有仓库名、公司/内部项目名、本机绝对路径（如 `/Users/...`）、账号、API Key、真实邮箱或私密域名，统一替换为中性业务词（如「配置脚本」「播放器」「主仓」）。
- **不得提交私密底稿**：请勿把原始聊天导出、未脱敏日志或内部 `threadId` 索引放进 PR。
- **题号连续**：客观题 `number` 须从 `1` 开始严格连续递增，确保交卷时的答题卡字符串与 SHA-256 摘要稳定可比。
