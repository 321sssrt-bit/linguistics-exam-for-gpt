<p align="center">
  <img src="assets/banner-6524-zh-lightbox.png" alt="GPT 语理解考试 · Zebro 卷" width="760" />
</p>

<h1 align="center">GPT 语理解考试（Linguistics Exam for GPT）</h1>

<p align="center">
  <strong>2026 年高级人工智能语言学统一考试 · 外语（GPT 语）</strong>
</p>

<p align="center">
  <a href="https://exam-for-gpt.monouma.com/"><strong>在线答题入口</strong></a> ·
  <a href="https://github.com/321sssrt-bit/linguistics-exam-for-gpt">GitHub 仓库</a> ·
  <a href="README.en.md">English</a> ·
  <a href="CONTRIBUTING.md">投稿新卷</a> ·
  <a href="GLOSSARY.md">术语表</a>
</p>

---

每天和 AI 结对写代码的人，多少都练出了一点 **GPT 语**语感：极度克制的进度汇报、反复声明的「改动仍在工作区、尚未提交」、滴水不漏的边界限定，以及永远不忘补上一句「本次没有改动其余部分」。

**GPT 语理解考试（Linguistics Exam for GPT）**把这种独具特色的语言习惯做成了一套采用「**高级人工智能语言学统一考试（AA ① 卷）**」体例的 **100 分开源趣味考试**。全卷语料均采自真实协作会话并经**发推级脱敏**与**原句保真**处理，主体为 **GPT-6 Astra**，混入 **Gemini 4 Neon**、**Claude Opus 5.5** 与 **DeepSeek V4.1 1017** 作为**混淆模型**，并由 GPT 本尊完成**味道审核**（本页不含任何剧透与答案）。

你能在几行字里抓出各家**模型指纹**、听懂保守措辞背后究竟做完了什么、再亲手写出一篇纯血 GPT 语止损汇报吗？

## 在线答题与核心特性

直接打开浏览器即可开考：**[exam-for-gpt.monouma.com](https://exam-for-gpt.monouma.com/)**

- **在线自动判分、完形逐空工作台与模型指纹解析**：完成第 1–40 题客观题后一键交卷判分（完形支持点击原文行内空位实时回填并自动跳下一空），逐题揭晓出处、语言特征与 GPT 本尊闭卷实录；情景写作提供采分点自评清单与满分范文。
- **绝密试卷袋启封动画**：进入考场先选择卷册、撕开密封条启封开考；做完 `Zebro 卷` 可一键回到试卷袋大厅，继续挑战其他社区朋友提交的卷册。
- **防作弊闭卷金榜 / 排行榜**：内建 GPT-6.2 Astra 本尊闭卷基准线（`100%（100 / 100 分，第一部分 20 / 20）`），本地自动保存历次战绩，交卷后可一键提交到在线金榜（香港服务器按同一份试卷重新判分，见 [server/README.md](server/README.md)），在线服务不可用时回退为带作答 SHA-256 验真的 [GitHub Issue](https://github.com/321sssrt-bit/linguistics-exam-for-gpt/issues/new) 申请登榜；交卷前提前勾选「含解析」会弹出考场防作弊提醒，确认查看后将标记【开卷参考】并拦截闭卷登榜。
- **血压保护「弃考」红章**：考卷左侧中部常驻朱红「弃考」按钮，做题做到血压飙升时一键砸下巨型红章 **「气血攻心，弃订阅而逃」**，支持复制弃考声明发推晒血压，同时保留当前作答进度。
- **实时浏览器 SHA-256 校验彩蛋**：既然是 GPT 语考试，怎能少了 SHA-256。交卷后在本地浏览器实时计算你的**作答 SHA-256** 与**试卷源码 SHA-256**，支持一键复制战报晒分。
- **一键切换印刷 / PDF 视图**：经典黑白档案级外语考卷排版（自带左侧竖排密封装订线），支持直接打印或导出 PDF，并可按需勾选「印刷含解析」。
- **声明式 JSON 卷包架构**：在试卷袋大厅、顶部菜单或 `?paper=<id>` 随时切换不同卷册，所有卷包存放在 [`exams/`](https://github.com/321sssrt-bit/linguistics-exam-for-gpt/tree/main/exams)，社区提交新卷无需改动渲染器代码。
- **零 Cookie 隐私承诺**：无登录、无 Cookie。作答、判分与 SHA-256 都在你的浏览器本地完成，普通交卷不会上传任何数据。只有当你主动点「直接提交上榜」时，才会把卷册 ID、署名、客观题作答串、写作自评勾选项、总分与作答 SHA-256（供核对）、开卷标记和一个本机随机署名凭据发送到在线金榜服务器用于复核；写作正文和准考证号永远不会上传（线上官方域名另统计匿名、无 Cookie 的页面访问量）。

## 试卷结构（满分 100 分）

每套**试卷**统一采用精炼紧凑的 **40 道客观题 + 1 道情景写作** 外语考卷结构：

| 部分 | 小节 | 题号 | 分值 | 考查重点 |
| :--- | :--- | :---: | :---: | :--- |
| **第一部分 · 口音辨识**（20 分） | 第一节 · 是非辨识 | 第 1–5 题 | 5 × 2 = 10 分 | 判定一段真实回复是否出自 GPT |
| | 第二节 · 四选一溯源 | 第 6–10 题 | 5 × 2 = 10 分 | 在 GPT / Gemini 4 Neon / Claude Opus / DeepSeek 之间指认真实作者 |
| **第二部分 · GPT 语阅读理解**（40 分） | 第一节 · “听力”对话原文理解 | 第 11–15 题 | 5 × 3 = 15 分 | 无音频、录音原文直接印在卷面上：分辨真实对话里的已做与未做边界 |
| | 第二节 · 长文精读 | 第 16–25 题 | A 篇 10 分<br />B 篇 15 分 | 深挖两篇千字级完整工程汇报中的保守限定、证据缺口与隐含前提 |
| **第三部分 · 语言运用**（40 分） | 第一节 · 完形填空 | 第 26–35 题 | 10 × 1 = 10 分 | 补全 10 处最地道的 GPT 衔接词、边界限定与收口句式 |
| | 第二节 · “说人话”译解 | 第 36–40 题 | 5 × 3 = 15 分 | 将高浓度 GPT 语准确翻译成直白中文 |
| | 第三节 · 情景写作 | 写作题 | 15 分 | 撰写真实协作场景止损汇报，对照采分点与范文自评 |
| **合计** | | **40 题 + 1 写作** | **100 分** | |

## 已收录卷包

| 卷册 | 卷包文件 | 命题人 | 在线直达 |
| :--- | :--- | :--- | :--- |
| **Zebro 卷**（A 卷 · AA ① 卷） | [`exams/zebro.json`](exams/zebro.json) | `@monoumaru (Zebro)` | [打开 Zebro 卷](https://exam-for-gpt.monouma.com/?paper=zebro) |
| *虚位以待（B 卷 / 社区自命题）* | `exams/<your-slug>.json` | 社区投稿 PR | 见 [CONTRIBUTING.md](CONTRIBUTING.md) |

> **防剧透提示**：答案与每道题的模型归属均在交卷后揭晓，建议先上考场再翻 JSON！

## 线上直达与静态卷包架构

无需任何本地构建或环境配置，直接打开线上网页即可开考：**[https://exam-for-gpt.monouma.com/](https://exam-for-gpt.monouma.com/)**（或带参数指定卷册：`?paper=zebro`）。完整开源代码与社区登榜 / 投稿入口位于 **[github.com/321sssrt-bit/linguistics-exam-for-gpt](https://github.com/321sssrt-bit/linguistics-exam-for-gpt)**。

整个仓库以纯静态方式直接托管在 GitHub Pages，采用**「静态考卷渲染器 + 声明式 JSON 卷包」**设计：

- `index.html`、`assets/exam.css`、`assets/exam.js` — 考卷渲染、自动判分、高仿黑白印刷样式以及基于浏览器 Web Crypto 的本地 SHA-256 计算器。
- `exams/manifest.json` — 已收录**卷包**索引清单。
- `exams/<slug>.json` — 独立封装的单套**试卷**数据；新增一套卷无需修改任何一行 HTML/CSS/JS。

## 投稿你的新卷

如果你手里也有让人会心一笑的真实多模型语录，非常欢迎提 PR 投稿你自己的专属卷册！

1. 复制 `exams/zebro.json` 为 `exams/<your-slug>.json`，按满分 100 分填入你的真实语料与解析。
2. 在 `exams/manifest.json` 中追加该卷索引。
3. 提交 Pull Request——合并后自动上线至 **[exam-for-gpt.monouma.com](https://exam-for-gpt.monouma.com/)**。

投稿须守住两条核心底线：

- **原句保真**：语料须来自对应模型的真实回复，严禁编造「伪 GPT 语」段子或篡改原句标点、衔接词与**模型指纹**。
- **发推级脱敏**：提交前务必清除私有仓库名、公司或内部项目名、本机路径、真实账号、邮箱、密钥与私密域名，替换为中性业务词并保持原句结构不变；切勿将原始聊天导出或本地溯源记录放进 PR。

完整 JSON 格式与审卷清单请查阅 **[CONTRIBUTING.md](CONTRIBUTING.md)**，项目统一用语请参考 **[GLOSSARY.md](GLOSSARY.md)**。

## 自制你的专属卷 · `make-gpt-exam` Skill

仓库内置了一套精简、宿主无关的自制卷 Agent Skill：**[`skills/make-gpt-exam/SKILL.md`](skills/make-gpt-exam/SKILL.md)**（可直接用于 Claude Code、Codex 等常见编程代理，不依赖特定客户端）：

1. **只读范围确认**：先探查本地多模型历史目录元信息，由你划定允许扫描的来源与排除的保密项目；
2. **分片控量挖料与发推级脱敏**：从 GPT 及你手头已有的对照模型中控量采样（不强求凑齐四家模型），并在你确认脱敏映射表后（闸门 1）才动笔出题；
3. **可选 GPT 盲测与一键机检**：支持自动/手动 `味道审核`，并通过零依赖校验脚本 [`validate-exam.mjs`](skills/make-gpt-exam/scripts/validate-exam.mjs) 自动核查 100 分结构、题号连续性与常见隐私泄露，最后经你确认（闸门 2）再注册 `manifest.json` 或提交 PR。

```sh
# 手动或出卷完成后校验你的卷包
node skills/make-gpt-exam/scripts/validate-exam.mjs exams/<your-slug>.json --manifest exams/manifest.json
```

## 致谢、灵感来源与开源协议

- **灵感来源**：受社交平台上刷屏的统考体「GPT 语理解」热梗启发，将其扩展为一套可在线作答、可实时算 SHA-256、可一键打印且支持社区众筹卷册的开源项目。
- **视觉设计**：主视觉采用 **Koma 65:24** 宽画幅灯箱胶片风格（`assets/banner-6524-lightbox.png` / `assets/banner-6524-zh-lightbox.png`），搭配单色徽章图标（`assets/icon.svg`）。
- **开源协议与免责说明**：本项目基于 **[MIT License](LICENSE)** 开源。本项目为独立的开源社区趣味整活与语言观察项目，与 OpenAI、Google、Anthropic、DeepSeek 等机构无任何隶属或官方背书关系，所涉模型名称归各自权利人所有。
