(() => {
  const LOCAL_SCORES_KEY = "gpt_exam_local_scores_v1";
  const GITHUB_ISSUES_NEW_URL = "https://github.com/321sssrt-bit/linguistics-exam-for-gpt/issues/new";
  const OWNER_TOKEN_KEY = "gpt_exam_lb_owner_token_v1";
  // Online leaderboard API (server/leaderboard-server.mjs). Configured via
  // <meta name="leaderboard-api"> in index.html; empty disables it and falls
  // back to the static exams/leaderboard.json + GitHub Issue flow.
  const LB_API_BASE = (() => {
    const meta = document.querySelector('meta[name="leaderboard-api"]');
    return meta && meta.content ? meta.content.trim().replace(/\/+$/, "") : "";
  })();

  const state = {
    manifest: [],
    currentPaperId: null,
    paper: null,
    rawJsonText: "",
    paperSha256: "",
    answers: {},
    writingText: "",
    rubricChecked: {},
    submitted: false,
    printMode: false,
    printWithKey: false,
    candidate: { name: "", seat: "", room: "" },
    // online[paperId] = { entries, total }; pinned = this session's confirmed submissions;
    // reqSeq / appliedSeq / minValidSeq order GET responses per paper (stale ones are dropped).
    leaderboard: {
      benchmarks: [],
      staticEntries: [],
      online: {},
      pinned: {},
      reqSeq: {},
      appliedSeq: {},
      minValidSeq: {},
      loadingSeq: {},
      apiReqSeq: 0,
    },
    lbSubmit: { pending: false, attemptId: null, record: null, message: "", fallbackOpen: false },
    leaderboardLoaded: false,
    leaderboardError: "",
    leaderboardTabPaperId: null,
    // Opened via 「我要上榜」: keep the submit card/guide visible, highlighted, and focused.
    leaderboardFocusSubmit: false,
    // Local record picked via 「提交这次」 (null = this session's attempt).
    lbSubmitAttemptId: null,
    // Three-state online API status: "loading" | "ready" | "unavailable".
    leaderboardApiStatus: LB_API_BASE ? "loading" : "unavailable",
    leaderboardApiError: "",
    currentAttemptId: null,
    lastSubmission: null,
    closedBookSnapshot: null,
    activeCloze: null,
    clozeShowAll: false,
    peekedAnswers: false,
    rageQuit: false,
  };

  const els = {
    select: document.getElementById("paper-select"),
    subtitle: document.getElementById("toolbar-subtitle"),
    sheet: document.getElementById("exam-sheet"),
    progress: document.getElementById("progress-text"),
    scorePill: document.getElementById("score-pill"),
    btnHall: document.getElementById("btn-hall"),
    btnLeaderboard: document.getElementById("btn-leaderboard"),
    btnLbEnter: document.getElementById("btn-lb-enter"),
    btnMode: document.getElementById("btn-mode"),
    btnPrint: document.getElementById("btn-print"),
    btnReset: document.getElementById("btn-reset"),
    btnSubmit: document.getElementById("btn-submit"),
    togglePrintKey: document.getElementById("toggle-print-key"),
    unsealOverlay: document.getElementById("unseal-overlay"),
    unsealPackList: document.getElementById("unseal-pack-list"),
    btnUnseal: document.getElementById("btn-unseal"),
    btnUnsealLeaderboard: document.getElementById("btn-unseal-leaderboard"),
    lbOverlay: document.getElementById("leaderboard-overlay"),
    lbClose: document.getElementById("btn-lb-close"),
    lbTabs: document.getElementById("lb-tabs"),
    lbBody: document.getElementById("lb-body"),
    btnRageQuit: document.getElementById("btn-rage-quit"),
    cheatGuardOverlay: document.getElementById("cheat-guard-overlay"),
    btnCheatCancel: document.getElementById("btn-cheat-cancel"),
    btnCheatConfirm: document.getElementById("btn-cheat-confirm"),
    rageQuitOverlay: document.getElementById("rage-quit-overlay"),
    rageCrimsonSeal: document.getElementById("rage-crimson-seal"),
    rageQuitCaption: document.getElementById("rage-quit-caption"),
    btnRageCopy: document.getElementById("btn-rage-copy"),
    btnRageSubmit: document.getElementById("btn-rage-submit"),
    btnRageResume: document.getElementById("btn-rage-resume"),
    rageCopyFeedback: document.getElementById("rage-copy-feedback"),
  };
  let selectedPackId = null;
  let attemptSeq = 0;
  let saveSeq = 0;

  // Pure-JS SHA-256 fallback (for non-secure contexts like file:// or plain HTTP LAN)
  function sha256Fallback(str) {
    const utf8 = new TextEncoder().encode(str);
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const bitLen = utf8.length * 8;
    const padLen = ((utf8.length + 9 + 63) >> 6) << 6;
    const msg = new Uint8Array(padLen);
    msg.set(utf8);
    msg[utf8.length] = 0x80;
    const dv = new DataView(msg.buffer);
    dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(padLen - 4, bitLen >>> 0, false);
    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < padLen; i += 64) {
      for (let t = 0; t < 16; t++) W[t] = dv.getUint32(i + t * 4, false);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H = [
        (H[0] + a) >>> 0, (H[1] + b) >>> 0, (H[2] + c) >>> 0, (H[3] + d) >>> 0,
        (H[4] + e) >>> 0, (H[5] + f) >>> 0, (H[6] + g) >>> 0, (H[7] + h) >>> 0,
      ];
    }
    return H.map((x) => x.toString(16).padStart(8, "0")).join("");
  }

  async function sha256Hex(str) {
    if (window.crypto && window.crypto.subtle) {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
      } catch (_) {
        return sha256Fallback(str);
      }
    }
    return sha256Fallback(str);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatInline(text) {
    return esc(text)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  // Grading lives in assets/grading.js so the leaderboard server can reuse it verbatim.
  const { getAllObjectiveQuestions } = window.ExamGrading;

  function createAttemptId() {
    attemptSeq += 1;
    return `${Date.now()}-${attemptSeq}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function isClosedBookFrozen() {
    return Boolean(state.closedBookSnapshot);
  }

  function getEffectiveAnswers() {
    return state.closedBookSnapshot ? state.closedBookSnapshot.answers : state.answers;
  }

  function computeGrade() {
    return window.ExamGrading.gradePaper(state.paper, getEffectiveAnswers(), state.rubricChecked);
  }

  function freezeClosedBookSnapshot() {
    if (!state.paper || state.peekedAnswers || state.closedBookSnapshot) return state.closedBookSnapshot;
    const frozenAnswers = Object.freeze({ ...state.answers });
    state.answers = frozenAnswers;
    const g = window.ExamGrading.gradePaper(state.paper, frozenAnswers, {});
    const part1 = g.bySection.part1 || { earned: 0, max: 20 };
    const now = new Date();
    const attemptId = state.currentAttemptId || createAttemptId();
    state.currentAttemptId = attemptId;
    const snapshot = {
      attemptId,
      answers: frozenAnswers,
      answerString: g.answerString,
      answerSha256: "",
      answerSha256Promise: null,
      objScore: g.objScore,
      objMax: g.objMax,
      part1Score: part1.earned,
      part1Max: part1.max,
      paperId: state.currentPaperId,
      paperLabel: (state.paper.meta && state.paper.meta.paperLabel) || state.currentPaperId,
      paperSha256: state.paperSha256,
      rageQuit: Boolean(state.rageQuit),
      date: formatDateYmd(now),
      timestamp: now.getTime(),
    };
    snapshot.answerSha256Promise = sha256Hex(snapshot.answerString).then((hash) => {
      snapshot.answerSha256 = hash;
      return hash;
    });
    state.closedBookSnapshot = snapshot;
    return snapshot;
  }

  async function resolveAnswerSha256(g) {
    if (state.closedBookSnapshot) {
      return state.closedBookSnapshot.answerSha256 || (await state.closedBookSnapshot.answerSha256Promise);
    }
    const hashInput = state.peekedAnswers ? `${g.answerString}|PEEKED` : g.answerString;
    return sha256Hex(hashInput);
  }

  async function submitCurrentExam() {
    if (!state.paper) return null;
    if (isClosedBookFrozen()) return state.lastSubmission;
    state.submitted = true;
    if (!state.peekedAnswers) freezeClosedBookSnapshot();
    const record = await saveOrUpdateCurrentAttempt();
    if (!record) return null;
    await render();
    return record;
  }

  function getRank(total) {
    if (total >= 90) return { title: "首席收口架构师（已与 GPT 达成最小闭环）", desc: "你不仅一眼识破各家模型口癖，还能把“改动还在工作区”瞬间翻译成真实状态。" };
    if (total >= 75) return { title: "资深 GPT 语考官（证据链清晰）", desc: "对 GPT 的保守限定、边界声明与收口话术极度敏感，偶有被高仿 Opus / Neon 迷惑。" };
    if (total >= 60) return { title: "合格工作区协作者（基础通过）", desc: "能读懂大部分 GPT 汇报潜台词，但在多模型口音混战里还容易踩坑。" };
    return { title: "仍需留在工作区观察（因果关系未确定）", desc: "目前还不能断定你读懂了 GPT 语。建议对照答案里的模型指纹逐题复盘，本次不扣发准考证。" };
  }

  function updateToolbar() {
    if (!state.paper) return;
    const qs = getAllObjectiveQuestions(state.paper);
    const answers = getEffectiveAnswers();
    const answered = qs.filter((q) => Boolean(answers[q.number])).length;
    const frozen = isClosedBookFrozen();
    const isPeeked = frozen ? false : state.peekedAnswers;
    els.progress.textContent = `${answered} / ${qs.length}`;
    if (state.submitted) {
      const g = computeGrade();
      els.scorePill.textContent = `${g.total}/${g.totalMax} 分`;
      els.scorePill.classList.add("graded");
    } else {
      els.scorePill.textContent = "未交卷";
      els.scorePill.classList.remove("graded");
    }
    if (els.btnSubmit) {
      els.btnSubmit.disabled = frozen;
    }
    if (els.btnRageSubmit) {
      els.btnRageSubmit.disabled = frozen;
    }
    if (els.btnLbEnter) {
      const ready = state.submitted && !isPeeked;
      els.btnLbEnter.classList.toggle("ready", ready);
      els.btnLbEnter.title = ready
        ? "成绩已出炉：署名后提交，服务器复核后登上金榜"
        : state.submitted
          ? "本次已标记开卷参考，不能登上闭卷金榜"
          : "交卷后提交本次成绩，服务器复核后登上金榜";
    }
  }

  function renderOptionButtons(q, compactClass) {
    const locked = isClosedBookFrozen();
    const chosen = getEffectiveAnswers()[q.number];
    return `
      <div class="options-list ${compactClass || ""}">
        ${q.options.map((opt) => {
          let cls = "opt-btn";
          if (state.submitted) {
            if (opt.key === q.answer) cls += " correct";
            else if (opt.key === chosen && chosen !== q.answer) cls += " wrong";
          } else if (opt.key === chosen) {
            cls += " selected";
          }
          return `
            <button type="button" class="${cls}" data-q="${esc(q.number)}" data-key="${esc(opt.key)}"${locked ? " disabled" : ""}>
              <span class="opt-letter">${esc(opt.key)}.</span>
              <span>${formatInline(opt.text)}</span>
            </button>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderAnalysis(q) {
    if (!state.submitted && !state.printWithKey) return "";
    const chosen = getEffectiveAnswers()[q.number];
    const ok = chosen === q.answer;
    const verdict = state.submitted
      ? (chosen ? (ok ? `<span class="verdict-tag ok">✓ 回答正确（+${esc(q.points)} 分）</span>` : `<span class="verdict-tag err">✗ 你的选择：${esc(chosen)} ｜ 正确答案：${esc(q.answer)}</span>`) : `<span class="verdict-tag err">○ 未作答 ｜ 正确答案：${esc(q.answer)}</span>`)
      : `<span class="verdict-tag ok">参考答案：${esc(q.answer)}</span>`;
    const modelTag = q.sourceModel ? `<span class="truth-badge">真身：${esc(q.sourceModel)}</span>` : "";
    const blindNote = q.astraBlind
      ? `<div class="astra-blind ${q.astraBlind.hit ? "hit" : "miss"}">${formatInline(q.astraBlind.note)}</div>`
      : "";
    return `
      <div class="analysis-box">
        <div class="analysis-meta">${verdict}${modelTag}</div>
        <div>${formatInline(q.explanation)}</div>
        ${blindNote}
      </div>
    `;
  }

  function renderSubsection(sub) {
    if (sub.type === "true_false" || sub.type === "model_mcq") {
      const compact = sub.type === "true_false" ? "compact-2" : "compact-4";
      return `
        <div class="subsection">
          <h3 class="subsection-title">${esc(sub.title)}</h3>
          <p class="subsection-intro">${esc(sub.instruction)}</p>
          ${sub.questions.map((q) => `
            <div class="q-item" id="q-${esc(q.number)}">
              <div class="q-header">
                <span class="q-num">${esc(q.number)}.</span>
                <p class="q-prompt">${formatInline(q.prompt || "判断下列真实语录的出处：")}</p>
              </div>
              <div class="excerpt-box">${formatInline(q.excerpt)}</div>
              ${renderOptionButtons(q, compact)}
              ${renderAnalysis(q)}
            </div>
          `).join("")}
        </div>
      `;
    }

    if (sub.type === "listening") {
      return `
        <div class="subsection">
          <h3 class="subsection-title">${esc(sub.title)}</h3>
          <p class="subsection-intro">${esc(sub.instruction)}</p>
          ${sub.questions.map((q) => `
            <div class="q-item" id="q-${esc(q.number)}">
              <div class="dialogue-box">
                <div class="dialogue-tag">【录音原文 · ${esc(q.textLabel)}】</div>
                ${q.dialogue.map((turn) => `
                  <div class="dialogue-line">
                    <span class="dialogue-speaker">${esc(turn.speaker)}:</span>
                    <span>${formatInline(turn.text)}</span>
                  </div>
                `).join("")}
              </div>
              <div class="q-header">
                <span class="q-num">${esc(q.number)}.</span>
                <p class="q-prompt">${formatInline(q.prompt)}</p>
              </div>
              ${renderOptionButtons(q, "")}
              ${renderAnalysis(q)}
            </div>
          `).join("")}
        </div>
      `;
    }

    if (sub.type === "reading") {
      return `
        <div class="subsection">
          <h3 class="subsection-title">${esc(sub.title)}</h3>
          <p class="subsection-intro">${esc(sub.instruction)}</p>
          ${sub.passages.map((p) => `
            <div class="passage-card">
              <h4 class="passage-label">${esc(p.label)}</h4>
              <div class="passage-box">
                ${p.paragraphs.map((para) => `<p>${formatInline(para)}</p>`).join("")}
              </div>
            </div>
            ${p.questions.map((q) => `
              <div class="q-item" id="q-${esc(q.number)}">
                <div class="q-header">
                  <span class="q-num">${esc(q.number)}.</span>
                  <p class="q-prompt">${formatInline(q.prompt)}</p>
                </div>
                ${renderOptionButtons(q, "")}
                ${renderAnalysis(q)}
              </div>
            `).join("")}
          `).join("")}
        </div>
      `;
    }

    if (sub.type === "cloze") {
      const qMap = Object.fromEntries(sub.questions.map((q) => [q.number, q]));
      const qNums = sub.questions.map((q) => q.number);
      const activeNum = state.activeCloze && qMap[state.activeCloze] ? state.activeCloze : qNums[0];
      const activeQ = qMap[activeNum];
      const activeIdx = qNums.indexOf(activeNum);
      const answers = getEffectiveAnswers();
      const answeredCount = qNums.filter((n) => Boolean(answers[n])).length;

      const renderedParagraphs = sub.paragraphs.map((para) => {
        const html = formatInline(para).replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
          const num = Number(numStr);
          const q = qMap[num];
          const chosen = answers[num];
          let label = ` ${num} `;
          let cls = "cloze-blank";
          if (chosen && q) {
            const found = q.options.find((o) => o.key === chosen);
            if (found) {
              label = `${num} · ${found.text}`;
              cls += " filled";
            }
          }
          if (!state.printMode && num === activeNum) {
            cls += " active";
          }
          if (state.submitted && q) {
            cls += chosen === q.answer ? " is-correct" : " is-wrong";
          }
          return `<button type="button" class="${cls}" data-cloze-focus="${num}" title="点击填写第 ${num} 空">${esc(label)}</button>`;
        });
        return `<p>${html}</p>`;
      }).join("");

      const workbenchHtml = state.printMode ? "" : `
        <div class="cloze-workbench no-print" id="cloze-workbench" data-cloze-nums="${esc(qNums.join(","))}">
          <div class="cloze-wb-top">
            <div class="cloze-chips" role="tablist" aria-label="完形空位切换">
              ${qNums.map((num) => {
                const q = qMap[num];
                const chosen = answers[num];
                let chipCls = "cloze-chip";
                if (num === activeNum) chipCls += " active";
                if (chosen) chipCls += " answered";
                if (state.submitted && q) chipCls += chosen === q.answer ? " is-correct" : " is-wrong";
                return `<button type="button" class="${chipCls}" data-cloze-focus="${esc(num)}">${esc(num)}</button>`;
              }).join("")}
            </div>
            <div class="cloze-wb-nav">
              <span class="cloze-wb-count">${answeredCount} / ${qNums.length}</span>
              <button type="button" class="nav-link" data-cloze-step="-1" ${activeIdx <= 0 ? "disabled" : ""}>上一空</button>
              <button type="button" class="nav-link" data-cloze-step="1" ${activeIdx >= qNums.length - 1 ? "disabled" : ""}>下一空</button>
              <button type="button" class="nav-link" id="btn-cloze-toggle-all">${state.clozeShowAll ? "收起列表" : "展开全部"}</button>
            </div>
          </div>
          <div class="cloze-wb-body" id="q-wb-${esc(activeQ.number)}">
            <div class="q-header">
              <span class="q-num">${esc(activeQ.number)}.</span>
              <p class="q-prompt">点击上方原文空位或编号切换，为第 ${esc(activeQ.number)} 空选出最纯血的 GPT 措辞：</p>
            </div>
            ${renderOptionButtons(activeQ, "compact-4")}
            ${renderAnalysis(activeQ)}
          </div>
        </div>
      `;

      const showFullGrid = state.printMode || state.clozeShowAll || state.submitted;
      return `
        <div class="subsection">
          <h3 class="subsection-title">${esc(sub.title)}</h3>
          <p class="subsection-intro">${esc(sub.instruction)}</p>
          <div class="passage-card">
            <h4 class="passage-label">${esc(sub.passageLabel || "完形原文")}</h4>
            <div class="passage-box">${renderedParagraphs}</div>
          </div>
          ${workbenchHtml}
          <div class="cloze-grid${showFullGrid ? "" : " print-only-grid"}">
            ${sub.questions.map((q) => `
              <div class="q-item" id="q-${esc(q.number)}">
                <div class="q-header">
                  <span class="q-num">${esc(q.number)}.</span>
                  <p class="q-prompt">请选择第 ${esc(q.number)} 空最符合纯血 GPT 语境的措辞：</p>
                </div>
                ${renderOptionButtons(q, "compact-4")}
                ${renderAnalysis(q)}
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    if (sub.type === "translation_mcq") {
      return `
        <div class="subsection">
          <h3 class="subsection-title">${esc(sub.title)}</h3>
          <p class="subsection-intro">${esc(sub.instruction)}</p>
          ${sub.questions.map((q) => `
            <div class="q-item" id="q-${esc(q.number)}">
              <div class="q-header">
                <span class="q-num">${esc(q.number)}.</span>
                <p class="q-prompt">${formatInline(q.prompt || "将下列真实 GPT 语准确翻译为直白人话：")}</p>
              </div>
              <div class="excerpt-box">${formatInline(q.excerpt)}</div>
              ${renderOptionButtons(q, "")}
              ${renderAnalysis(q)}
            </div>
          `).join("")}
        </div>
      `;
    }

    if (sub.type === "writing") {
      const charCount = state.writingText.replace(/\s+/g, "").length;
      const showRubric = state.submitted || state.printWithKey;
      return `
        <div class="subsection">
          <h3 class="subsection-title">${esc(sub.title)}</h3>
          <p class="subsection-intro">${esc(sub.instruction)}</p>
          <div class="excerpt-box">${formatInline(sub.scenario)}</div>
          <div class="writing-box">
            <textarea id="writing-input" class="writing-textarea" placeholder="在此用 80–120 字写一段纯血 GPT 语汇报（例如：先收口边界、给出实测证据、区分已验证与未确认项、明确本次未改什么）……">${esc(state.writingText)}</textarea>
            <div class="writing-meta">
              <span>建议字数：80–120 字</span>
              <span id="writing-count">当前字数：${charCount} 字</span>
            </div>
            <div class="print-lines">
              ${Array.from({ length: 7 }).map(() => `<div class="print-line"></div>`).join("")}
            </div>
          </div>
          ${showRubric ? `
            <div class="rubric-box">
              <strong>写作采分点自评（交卷后按实际命中项勾选，计入总分，共 ${esc(sub.score)} 分）：</strong>
              ${sub.rubric.map((r) => `
                <label class="rubric-item">
                  <input type="checkbox" data-rubric="${esc(r.id)}" ${state.rubricChecked[r.id] ? "checked" : ""} />
                  <span><strong>+${esc(r.points)} 分</strong> · ${formatInline(r.label)}</span>
                </label>
              `).join("")}
              <div class="sample-essay">
                <strong>【满分纯血 GPT 语参考范文】</strong><br />
                ${formatInline(sub.sampleAnswer)}
              </div>
              ${sub.commentary ? `<p style="margin:8px 0 0;color:var(--ink-muted)">${formatInline(sub.commentary)}</p>` : ""}
            </div>
          ` : ""}
        </div>
      `;
    }
    return "";
  }

  async function renderScorecardHtml() {
    if (!state.submitted) return "";
    const snapshot = state.closedBookSnapshot;
    const g = computeGrade();
    const rank = getRank(g.total);
    const ansHash = await resolveAnswerSha256(g);
    const answerString = snapshot ? snapshot.answerString : g.answerString;
    const isPeeked = snapshot ? false : Boolean(state.peekedAnswers);
    const candRaw = `${state.candidate.name}${state.candidate.seat}${state.candidate.room}`;
    const candHash = candRaw ? await sha256Hex(candRaw) : "（未填写考生信息，跳过摘要）";
    const shareLines = [
      `【2026 高级人工智能语言学统一考试 · 外语（GPT 语）· ${state.paper.meta.paperLabel}】`,
      `成绩：${g.total} / ${g.totalMax}（客观 ${g.objScore}/${g.objMax} + 写作自评 ${g.writingEarned}/${g.writingMax}）`,
      `定级：${rank.title}`,
    ];
    if (isPeeked) {
      shareLines.push("考场状态：开卷参考（交卷前曾提前开启「含解析」，不计入闭卷金榜）");
    }
    if (state.rageQuit) {
      shareLines.push("血压记录：盘中曾盖章【气血攻心，弃订阅而逃】");
    }
    shareLines.push(`选择题作答 SHA-256：${ansHash}`);
    shareLines.push(`试卷源码 SHA-256：${state.paperSha256}`);
    const shareText = shareLines.join("\n");

    const rawBench = state.paper.meta.astraBlindBenchmark || state.paper.meta.astraBenchmark;
    const rawScore = rawBench ? (rawBench.part1Score ?? rawBench.score) : null;
    const rawMax = rawBench ? (rawBench.part1Max ?? rawBench.max ?? 20) : 20;
    const astraScore = Number.isFinite(rawScore) ? rawScore : null;
    const astraMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : null;
    const benchModel = rawBench && rawBench.model ? rawBench.model : "GPT 闭卷基准";
    const part1Earned = g.bySection.part1 ? g.bySection.part1.earned : null;
    const benchHtml = rawBench && astraScore !== null && astraMax !== null && part1Earned !== null
      ? `<div class="astra-bench">
          <strong>彩蛋对照 · ${esc(benchModel)}：第一部分 ${esc(astraScore)} / ${esc(astraMax)} 分</strong>（你的第一部分：<strong>${esc(part1Earned)} / ${esc(astraMax)} 分</strong>${part1Earned > astraScore ? " · 恭喜，你比 GPT 本尊更懂 GPT！" : part1Earned === astraScore ? " · 与 GPT 本尊打成平手！" : " · 本次略逊于 GPT 本尊，快去下面看它逐题批注！"}）<br />
          <span>${esc(rawBench.summary)}</span>
        </div>`
      : "";

    const peekNoticeHtml = isPeeked
      ? `<div class="anti-cheat-banner">
          <strong>考场防作弊标记 · 开卷参考：</strong>你在交卷前曾提前开启「含解析」，本次成绩与 SHA-256 已标记为开卷模式，<strong>不计入常规闭卷金榜</strong>。点击顶栏「重做」可重新开始干净闭卷挑战。
        </div>`
      : "";

    return `
      <section class="scorecard" id="scorecard" aria-live="polite">
        ${peekNoticeHtml}
        <div class="scorecard-top">
          <div>
            <div class="score-big">${esc(g.total)} <span>/ ${esc(g.totalMax)} 分</span></div>
            <div class="rank-title">${esc(rank.title)}</div>
            <p class="rank-desc">${esc(rank.desc)}</p>
          </div>
        </div>
        <div class="breakdown-grid">
          ${Object.values(g.bySection).map((s) => `
            <div class="breakdown-cell">
              <div class="k">${esc(s.title)}</div>
              <div class="v">${esc(s.earned)} / ${esc(s.max)}</div>
            </div>
          `).join("")}
        </div>
        ${benchHtml}
        <div class="sha-report">
          <div><strong>选择题作答串（1–${esc(g.totalCount)}）：</strong>${esc(answerString)}${isPeeked ? " （已标记开卷）" : ""}</div>
          <div><strong>作答 SHA-256：</strong>${ansHash}</div>
          <div><strong>考生信息 SHA-256：</strong>${candHash}</div>
          <div><strong>试卷源码 SHA-256：</strong>${state.paperSha256}</div>
        </div>
        <div class="scorecard-actions">
          <button type="button" class="btn btn-primary" id="btn-copy-share" data-share="${esc(shareText)}">复制战报（晒分用）</button>
          <button type="button" class="btn btn-secondary" id="btn-open-leaderboard">${isPeeked ? "查看金榜（本次开卷不登榜）" : "查看金榜 / 提交成绩上榜"}</button>
          <button type="button" class="btn btn-secondary" id="btn-switch-pack">启封其他卷册</button>
          <span class="copy-feedback" id="copy-feedback"></span>
        </div>
      </section>
    `;
  }

  async function render() {
    if (!state.paper) return;
    const p = state.paper;
    const scorecardHtml = await renderScorecardHtml();

    els.sheet.innerHTML = `
      ${state.rageQuit ? `<div class="sheet-rage-stamp no-print" aria-label="已盖章：气血攻心，弃订阅而逃">气血攻心<br />弃订阅而逃</div>` : ""}
      <div class="paper-top-meta">
        <span class="secret-stamp">绝密 ★ 启用前</span>
        <span class="paper-type">${esc(p.meta.paperType)}</span>
      </div>

      <div class="paper-title-block">
        <h1 class="paper-super-title">${esc(p.meta.examTitle)}</h1>
        <h2 class="paper-subject">${esc(p.meta.subjectTitle)}</h2>
        <p class="paper-meta-line">${esc(p.meta.subtitle)} · 命题：${esc(p.meta.author)}</p>
      </div>

      <div class="candidate-bar">
        <div class="candidate-field">
          <label for="cand-name">姓名/ID</label>
          <input id="cand-name" type="text" placeholder="选填" value="${esc(state.candidate.name)}" />
        </div>
        <div class="candidate-field">
          <label for="cand-seat">准考证号</label>
          <input id="cand-seat" type="text" placeholder="如 20260401" value="${esc(state.candidate.seat)}" />
        </div>
        <div class="candidate-field">
          <label for="cand-room">考场/座位</label>
          <input id="cand-room" type="text" placeholder="如 01-07" value="${esc(state.candidate.room)}" />
        </div>
      </div>

      <section class="notices">
        <p class="notices-heading">注意事项：</p>
        <ol>
          ${p.meta.notices.map((n) => `<li>${formatInline(n)}</li>`).join("")}
        </ol>
        <div class="hash-block">
          <div>试卷源码 SHA-256（实时校验）：${state.paperSha256}</div>
          <div>卷包版本：${esc(p.meta.version)} · 味道审核：${esc(p.meta.flavorAuditor)}</div>
        </div>
      </section>

      ${scorecardHtml}

      ${p.sections.map((sec) => `
        <section class="exam-section">
          <h2 class="section-title">${esc(sec.title)}</h2>
          ${sec.intro ? `<p class="section-intro">${esc(sec.intro)}</p>` : ""}
          ${sec.subsections.map((sub) => renderSubsection(sub)).join("")}
        </section>
      `).join("")}
    `;

    bindSheetEvents();
    updateToolbar();
  }

  function bindSheetEvents() {
    els.sheet.querySelectorAll(".opt-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (state.printMode || isClosedBookFrozen()) return;
        const qNum = Number(btn.dataset.q);
        state.answers[qNum] = btn.dataset.key;
        const wb = btn.closest("#cloze-workbench");
        if (wb && !state.submitted) {
          const nums = (wb.dataset.clozeNums || "").split(",").map(Number).filter(Boolean);
          const idx = nums.indexOf(qNum);
          const nextUnanswered = nums.slice(idx + 1).find((n) => !state.answers[n])
            ?? nums.slice(0, idx).find((n) => !state.answers[n]);
          if (nextUnanswered) {
            state.activeCloze = nextUnanswered;
          } else {
            state.activeCloze = qNum;
          }
        }
        if (state.submitted) {
          const saved = await saveOrUpdateCurrentAttempt();
          if (!saved) return;
        }
        await render();
      });
    });

    els.sheet.querySelectorAll("[data-cloze-focus]").forEach((el) => {
      el.addEventListener("click", async () => {
        const num = Number(el.dataset.clozeFocus);
        if (!num) return;
        if (state.printMode) {
          const target = document.getElementById(`q-${num}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
        state.activeCloze = num;
        await render();
      });
    });

    els.sheet.querySelectorAll("[data-cloze-step]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const wb = document.getElementById("cloze-workbench");
        if (!wb) return;
        const nums = (wb.dataset.clozeNums || "").split(",").map(Number).filter(Boolean);
        const cur = state.activeCloze && nums.includes(state.activeCloze) ? state.activeCloze : nums[0];
        const nextIdx = nums.indexOf(cur) + Number(btn.dataset.clozeStep);
        if (nextIdx >= 0 && nextIdx < nums.length) {
          state.activeCloze = nums[nextIdx];
          await render();
        }
      });
    });

    const toggleAllBtn = document.getElementById("btn-cloze-toggle-all");
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener("click", async () => {
        state.clozeShowAll = !state.clozeShowAll;
        await render();
      });
    }

    const writingInput = document.getElementById("writing-input");
    if (writingInput) {
      writingInput.addEventListener("input", (e) => {
        state.writingText = e.target.value;
        const countEl = document.getElementById("writing-count");
        if (countEl) countEl.textContent = `当前字数：${state.writingText.replace(/\s+/g, "").length} 字`;
      });
    }

    els.sheet.querySelectorAll("[data-rubric]").forEach((chk) => {
      chk.addEventListener("change", async (e) => {
        state.rubricChecked[e.target.dataset.rubric] = e.target.checked;
        if (state.submitted) {
          const saved = await saveOrUpdateCurrentAttempt();
          if (!saved) return;
        }
        await render();
      });
    });

    const bindCand = (id, key) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", (e) => {
          state.candidate[key] = e.target.value;
          if (key === "name" && state.submitted && state.lastSubmission) {
            state.lastSubmission.handle = normalizeHandle(state.candidate.name);
            updateStoredAttemptHandle(state.currentAttemptId, state.lastSubmission.handle);
          }
        });
      }
    };
    bindCand("cand-name", "name");
    bindCand("cand-seat", "seat");
    bindCand("cand-room", "room");

    const copyBtn = document.getElementById("btn-copy-share");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const txt = copyBtn.dataset.share;
        const fb = document.getElementById("copy-feedback");
        try {
          await navigator.clipboard.writeText(txt);
          if (fb) fb.textContent = "已复制战报与 SHA-256，快去发推！";
        } catch (_) {
          if (fb) fb.textContent = "请手动复制上方黑色区块内容";
        }
      });
    }

    const openLbBtn = document.getElementById("btn-open-leaderboard");
    if (openLbBtn) {
      openLbBtn.addEventListener("click", () =>
        openLeaderboard(state.currentPaperId, { focusSubmit: !state.peekedAnswers }),
      );
    }

    const switchBtn = document.getElementById("btn-switch-pack");
    if (switchBtn) {
      switchBtn.addEventListener("click", () => openUnsealHall());
    }
  }

  // Same rules as the leaderboard server (assets/grading.js), so what you see is what gets listed.
  function normalizeHandle(raw) {
    return window.ExamGrading.cleanHandle(raw) || "匿名考生";
  }

  function formatDateYmd(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatShortTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return "";
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${formatDateYmd(d)} ${hh}:${mm}`;
  }

  function readLocalScores() {
    try {
      const raw = window.localStorage.getItem(LOCAL_SCORES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalScores(list) {
    try {
      const trimmed = Array.isArray(list) ? list.slice(0, 30) : [];
      window.localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(trimmed));
    } catch (_) {}
  }

  function clearLocalScores() {
    try {
      window.localStorage.removeItem(LOCAL_SCORES_KEY);
    } catch (_) {}
  }

  // A stored attempt can go to the online board if it was closed-book and kept its answer string.
  function isSubmittableRecord(r) {
    return Boolean(r && !r.peekedAnswers && typeof r.answerString === "string" && r.answerString);
  }

  function updateStoredAttemptHandle(attemptId, handle) {
    if (!attemptId) return;
    const scores = readLocalScores();
    const idx = scores.findIndex((item) => item && item.id === attemptId);
    if (idx >= 0) {
      scores[idx] = { ...scores[idx], handle };
      writeLocalScores(scores);
    }
  }

  async function saveOrUpdateCurrentAttempt() {
    if (!state.paper || !state.submitted) return null;
    const seq = ++saveSeq;
    const snapshot = state.closedBookSnapshot;
    const paperId = state.currentPaperId;
    if (!state.currentAttemptId) {
      state.currentAttemptId = snapshot ? snapshot.attemptId : createAttemptId();
    }
    const attemptId = snapshot ? snapshot.attemptId : state.currentAttemptId;
    const isPeeked = snapshot ? false : Boolean(state.peekedAnswers);
    const rubricIds = Object.keys(state.rubricChecked).filter((id) => state.rubricChecked[id]);
    const g = computeGrade();
    const ansHash = await resolveAnswerSha256(g);
    // Drop stale async writes if a reset, paper switch, or newer save superseded this attempt.
    if (
      seq !== saveSeq ||
      !state.submitted ||
      state.currentPaperId !== paperId ||
      state.currentAttemptId !== attemptId ||
      state.closedBookSnapshot !== snapshot
    ) {
      return null;
    }
    const part1 = g.bySection.part1 || { earned: 0, max: 20 };
    const now = new Date();
    const record = {
      id: attemptId,
      handle: normalizeHandle(state.candidate.name),
      paperId: snapshot ? snapshot.paperId : paperId,
      paperLabel: snapshot ? snapshot.paperLabel : (state.paper.meta && state.paper.meta.paperLabel) || paperId,
      totalScore: (snapshot ? snapshot.objScore : g.objScore) + g.writingEarned,
      totalMax: (snapshot ? snapshot.objMax : g.objMax) + g.writingMax,
      objScore: snapshot ? snapshot.objScore : g.objScore,
      objMax: snapshot ? snapshot.objMax : g.objMax,
      part1Score: snapshot ? snapshot.part1Score : part1.earned,
      part1Max: snapshot ? snapshot.part1Max : part1.max,
      writingScore: g.writingEarned,
      writingMax: g.writingMax,
      peekedAnswers: isPeeked,
      rageQuit: snapshot ? snapshot.rageQuit : Boolean(state.rageQuit),
      answerSha256: ansHash,
      answerString: snapshot ? snapshot.answerString : g.answerString,
      rubricIds,
      paperSha256: snapshot ? snapshot.paperSha256 : state.paperSha256,
      date: snapshot ? snapshot.date : formatDateYmd(now),
      timestamp: snapshot ? snapshot.timestamp : now.getTime(),
    };
    state.lastSubmission = record;

    const scores = readLocalScores();
    const existingIdx = scores.findIndex((item) => item && item.id === record.id);
    if (existingIdx >= 0) {
      scores[existingIdx] = record;
    } else {
      scores.unshift(record);
    }
    writeLocalScores(scores);
    return record;
  }

  async function fetchJson(url, options = {}) {
    const { timeoutMs, ...fetchOptions } = options;
    const ctrl = timeoutMs && typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    let resp;
    let text;
    try {
      // The timeout covers headers AND body: a server that stalls mid-response still times out.
      resp = await fetch(url, ctrl ? { ...fetchOptions, signal: ctrl.signal } : fetchOptions);
      text = await resp.text();
    } catch (err) {
      const netErr = new Error(err && err.name === "AbortError" ? "连接超时" : "网络错误");
      netErr.network = true;
      throw netErr;
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!resp.ok) {
      const err = new Error((data && data.message) || `HTTP ${resp.status}`);
      err.status = resp.status;
      err.code = data && data.error;
      throw err;
    }
    return data;
  }

  const LB_API_TIMEOUT_MS = 6000;

  // Same order as the server: total, part 1, objective, then earliest first.
  function compareLeaderboardEntries(a, b) {
    if ((b.totalScore || 0) !== (a.totalScore || 0)) return (b.totalScore || 0) - (a.totalScore || 0);
    if ((b.part1Score || 0) !== (a.part1Score || 0)) return (b.part1Score || 0) - (a.part1Score || 0);
    if ((b.objScore || 0) !== (a.objScore || 0)) return (b.objScore || 0) - (a.objScore || 0);
    return String(a.submittedAt || a.date || "").localeCompare(String(b.submittedAt || b.date || ""));
  }

  // Hand-curated entries (exams/leaderboard.json) + benchmarks. Local file, loads fast.
  async function loadStaticLeaderboard() {
    try {
      const data = await fetchJson("./exams/leaderboard.json", { cache: "no-store" });
      state.leaderboard.benchmarks = Array.isArray(data.benchmarks) ? data.benchmarks : [];
      state.leaderboard.staticEntries = (Array.isArray(data.entries) ? data.entries : [])
        .filter(Boolean)
        .map((e) => ({ ...e, source: "manual" }));
      state.leaderboardError = "";
    } catch (err) {
      state.leaderboardError = err && err.message ? err.message : "无法读取金榜数据";
    }
    state.leaderboardLoaded = true;
  }

  // Overlay this session's confirmed submissions on a server snapshot (pins are kept for
  // the whole session, so no snapshot order can hide or roll back our own result), then
  // keep only the top LB_ONLINE_LIMIT rows, exactly like the server's page.
  function applyPinnedEntries(paperId, entries) {
    const pins = state.leaderboard.pinned[paperId] || {};
    const out = entries.slice();
    for (const id of Object.keys(pins)) {
      const pin = pins[id];
      const idx = out.findIndex((e) => e.id === id);
      if (idx < 0) out.push(pin);
      else if (String(out[idx].submittedAt) < String(pin.submittedAt)) out[idx] = pin;
    }
    return out.sort(compareLeaderboardEntries).slice(0, LB_ONLINE_LIMIT);
  }

  // Server-regraded entries for one paper (top N + total). Never blocks the static board.
  async function loadOnlineLeaderboard(paperId) {
    if (!LB_API_BASE) {
      state.leaderboardApiStatus = "unavailable";
      state.leaderboardApiError = "";
      return;
    }
    const lb = state.leaderboard;
    const seq = (lb.reqSeq[paperId] = (lb.reqSeq[paperId] || 0) + 1);
    const apiSeq = ++lb.apiReqSeq;
    lb.loadingSeq[paperId] = seq;
    if (state.leaderboardApiStatus !== "ready") {
      state.leaderboardApiStatus = "loading";
      state.leaderboardApiError = "";
    }
    // A response is stale if a newer GET was already applied, or a POST succeeded after it was sent.
    const isStale = () => seq <= (lb.appliedSeq[paperId] || 0) || seq < (lb.minValidSeq[paperId] || 0);
    try {
      const data = await fetchJson(`${LB_API_BASE}/api/leaderboard?paperId=${encodeURIComponent(paperId)}`, {
        credentials: "omit",
        cache: "no-store",
        timeoutMs: LB_API_TIMEOUT_MS,
      });
      if (isStale()) return;
      lb.appliedSeq[paperId] = seq;
      // Sent after our last confirmed POST: the server is authoritative again (e.g. an admin deletion).
      if (seq >= (lb.minValidSeq[paperId] || 0)) delete lb.pinned[paperId];
      const entries = (Array.isArray(data.entries) ? data.entries : []).map((e) => ({ ...e, source: "online" }));
      state.leaderboard.online[paperId] = {
        entries: applyPinnedEntries(paperId, entries),
        total: Number.isFinite(data.total) ? data.total : entries.length,
      };
      state.leaderboardApiStatus = "ready";
      state.leaderboardApiError = "";
    } catch (err) {
      if (isStale()) return;
      lb.appliedSeq[paperId] = seq;
      if (apiSeq === lb.apiReqSeq) {
        state.leaderboardApiStatus = "unavailable";
        state.leaderboardApiError = (err && err.message) || "网络错误";
      }
    } finally {
      if (lb.loadingSeq[paperId] === seq) lb.loadingSeq[paperId] = 0;
    }
  }

  // Two rows are the "same result" only if handle, hash and every score match.
  function leaderboardEntryKey(e) {
    return [String(e.handle).toLowerCase(), e.answerSha256, e.totalScore, e.objScore, e.part1Score, e.writingScore].join("|");
  }

  function getVisibleManualEntries(paperId, online) {
    const seen = new Set(online.map(leaderboardEntryKey));
    return state.leaderboard.staticEntries.filter((e) => e.paperId === paperId && !seen.has(leaderboardEntryKey(e)));
  }

  // Merged board for one paper. When the server holds more online entries than it
  // returned, manual rows below the last returned online row are omitted, because
  // their true position is unknown.
  function getPaperBoard(paperId) {
    const snap = state.leaderboard.online[paperId] || { entries: [], total: 0 };
    const online = snap.entries;
    let manual = getVisibleManualEntries(paperId, online);
    const truncated = snap.total > online.length;
    if (truncated && online.length) {
      const last = online.slice().sort(compareLeaderboardEntries)[online.length - 1];
      manual = manual.filter((m) => compareLeaderboardEntries(m, last) < 0);
    }
    return {
      entries: online.concat(manual).sort(compareLeaderboardEntries),
      truncated,
      onlineTotal: snap.total,
    };
  }

  // Rank text for a confirmed submission. Inside the loaded top N the merged table
  // position is exact; beyond it we only know the server's online rank.
  function describeRank(entry, onlineRank) {
    if (onlineRank <= LB_ONLINE_LIMIT) {
      const pos = getPaperBoard(entry.paperId).entries.findIndex((e) => e.id === entry.id) + 1;
      if (pos > 0) return `第 ${pos} 名`;
    }
    return `在线第 ${onlineRank} 名（榜单仅显示前 ${LB_ONLINE_LIMIT} 名）`;
  }

  const LB_ONLINE_LIMIT = 200; // must match the server's GET page size

  function recordOnlineSubmission(entry, onlineRank, created) {
    const paperId = entry.paperId;
    const lb = state.leaderboard;
    lb.apiReqSeq += 1;
    lb.minValidSeq[paperId] = (lb.reqSeq[paperId] || 0) + 1; // GETs sent before now are stale
    const row = { ...entry, source: "online" };
    if (onlineRank <= LB_ONLINE_LIMIT) {
      state.leaderboard.pinned[paperId] = { ...(state.leaderboard.pinned[paperId] || {}), [entry.id]: row };
    }
    const snap = state.leaderboard.online[paperId] || { entries: [], total: 0 };
    const alreadyCounted = snap.entries.some((e) => e.id === entry.id);
    state.leaderboard.online[paperId] = {
      entries: onlineRank <= LB_ONLINE_LIMIT ? applyPinnedEntries(paperId, snap.entries) : snap.entries,
      total: Math.max(snap.total + (created && !alreadyCounted ? 1 : 0), onlineRank),
    };
  }

  function getOwnerToken() {
    try {
      let token = window.localStorage.getItem(OWNER_TOKEN_KEY);
      if (!token || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) {
        const bytes = new Uint8Array(24);
        window.crypto.getRandomValues(bytes);
        token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        window.localStorage.setItem(OWNER_TOKEN_KEY, token);
      }
      return token;
    } catch (_) {
      return "";
    }
  }

  async function submitToOnlineLeaderboard(record, handle) {
    return fetchJson(`${LB_API_BASE}/api/submissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      timeoutMs: LB_API_TIMEOUT_MS * 2,
      body: JSON.stringify({
        paperId: record.paperId,
        handle,
        answers: record.answerString,
        rubric: record.rubricIds || [],
        peekedAnswers: Boolean(record.peekedAnswers),
        answerSha256: record.answerSha256,
        totalScore: record.totalScore,
        ownerToken: getOwnerToken(),
      }),
    });
  }

  function buildLeaderboardEntryJson(record, handleOverride) {
    return {
      handle: normalizeHandle(handleOverride !== undefined ? handleOverride : record.handle),
      paperId: record.paperId,
      totalScore: record.totalScore,
      objScore: record.objScore,
      part1Score: record.part1Score,
      writingScore: record.writingScore,
      answerSha256: record.answerSha256,
      date: record.date || formatDateYmd(new Date()),
    };
  }

  function buildGithubIssueUrl(record, entryObj) {
    const title = `[金榜登榜] ${entryObj.handle} - ${entryObj.totalScore}分`;
    const body = [
      "### 金榜登榜申请",
      "",
      `- **卷册**：\`${entryObj.paperId}\` (${record.paperLabel || entryObj.paperId})`,
      `- **考生 ID**：${entryObj.handle}`,
      `- **总分**：${entryObj.totalScore} / ${record.totalMax || 100}（客观 ${entryObj.objScore}/${record.objMax || 85} · 口音辨识 ${entryObj.part1Score}/${record.part1Max || 20} · 写作自评 ${entryObj.writingScore}/${record.writingMax || 15}）`,
      `- **作答 SHA-256**：\`${entryObj.answerSha256}\``,
      `- **试卷源码 SHA-256**：\`${record.paperSha256 || state.paperSha256 || ""}\``,
      "",
      "### 标准化榜单条目（供合入 `exams/leaderboard.json`）",
      "",
      "```json",
      JSON.stringify(entryObj, null, 2),
      "```",
    ].join("\n");
    const params = new URLSearchParams({ title, body });
    return `${GITHUB_ISSUES_NEW_URL}?${params.toString()}`;
  }

  function getActiveLeaderboardPaperId() {
    if (state.leaderboardTabPaperId) return state.leaderboardTabPaperId;
    return state.currentPaperId || (state.manifest[0] && state.manifest[0].id) || "zebro";
  }

  function captureLeaderboardFocus() {
    const active = document.activeElement;
    if (!active || active === document.body) return null;
    if (active === els.lbClose) return { kind: "keep" };
    if (!els.lbTabs.contains(active) && !els.lbBody.contains(active)) return null;
    if (active.id === "lb-handle-input") {
      return {
        kind: "handle-input",
        targetId: (active.dataset && active.dataset.targetId) || "",
        value: active.value,
        selectionStart: typeof active.selectionStart === "number" ? active.selectionStart : null,
        selectionEnd: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
        selectionDirection: active.selectionDirection,
      };
    }
    if (active.id) return { kind: "id", id: active.id };
    if (active.dataset && active.dataset.lbPaper) return { kind: "tab", paperId: active.dataset.lbPaper };
    if (active.dataset && active.dataset.lbPick) return { kind: "pick", attemptId: active.dataset.lbPick };
    if (typeof active.closest === "function" && active.closest("#lb-fallback")) return { kind: "fallback-summary" };
    return { kind: "fallback" };
  }

  function focusLeaderboardDefault() {
    const activePaperId = getActiveLeaderboardPaperId();
    const activeTab =
      els.lbTabs &&
      Array.from(els.lbTabs.querySelectorAll("[data-lb-paper]")).find(
        (el) => el.dataset.lbPaper === activePaperId && !el.disabled,
      );
    if (activeTab) {
      activeTab.focus({ preventScroll: true });
      return true;
    }
    if (els.lbClose && !els.lbClose.disabled) {
      els.lbClose.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  // Focus the first actionable control of the submit section; preventScroll defaults to true so opening keeps the top benchmark visible.
  function focusLeaderboardSubmit({ preventScroll = true } = {}) {
    const ids = ["lb-handle-input", "btn-lb-pick-best", "btn-lb-submit-exam", "btn-lb-open-paper", "btn-lb-clean-retry"];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el || el.disabled) continue;
      el.focus({ preventScroll });
      if (!preventScroll) {
        ((typeof el.closest === "function" && el.closest(".lb-submit-card")) || el).scrollIntoView({ block: "start" });
      }
      if (id === "lb-handle-input" && typeof el.select === "function") el.select();
      return true;
    }
    return focusLeaderboardDefault();
  }

  function restoreLeaderboardFocus(captured) {
    if (!els.lbOverlay || els.lbOverlay.classList.contains("hidden")) return;
    if (!captured) {
      const active = document.activeElement;
      if (!active || active === document.body) {
        if (state.leaderboardFocusSubmit) focusLeaderboardSubmit();
        else focusLeaderboardDefault();
      }
      return;
    }
    if (captured.kind === "keep") return;
    let target = null;
    if (captured.kind === "handle-input") {
      target = document.getElementById("lb-handle-input");
    } else if (captured.kind === "id") {
      target = document.getElementById(captured.id);
    } else if (captured.kind === "tab") {
      target = Array.from(els.lbTabs.querySelectorAll("[data-lb-paper]")).find(
        (el) => el.dataset.lbPaper === captured.paperId,
      );
    } else if (captured.kind === "pick") {
      target = Array.from(els.lbBody.querySelectorAll("[data-lb-pick]")).find(
        (el) => el.dataset.lbPick === captured.attemptId,
      );
    } else if (captured.kind === "fallback-summary") {
      target = els.lbBody.querySelector("#lb-fallback summary");
    }
    if (target && !target.disabled) {
      target.focus({ preventScroll: true });
      if (document.activeElement === target) {
        if (captured.kind === "handle-input" && typeof target.setSelectionRange === "function") {
          const len = target.value.length;
          const start = captured.selectionStart === null ? len : Math.min(captured.selectionStart, len);
          const end = captured.selectionEnd === null ? start : Math.min(captured.selectionEnd, len);
          target.setSelectionRange(start, end, captured.selectionDirection || "none");
        }
        return;
      }
    }
    if (state.leaderboardFocusSubmit) focusLeaderboardSubmit();
    else focusLeaderboardDefault();
  }

  function renderLeaderboardModal({ syncFallback = true, resetScroll = false } = {}) {
    if (!els.lbTabs || !els.lbBody) return;
    const prevScrollTop = els.lbBody.scrollTop || 0;
    const capturedFocus = captureLeaderboardFocus();
    const prevFallback = syncFallback ? document.getElementById("lb-fallback") : null;
    const prevFallbackOpen = Boolean(prevFallback && prevFallback.open);
    const activePaperId = getActiveLeaderboardPaperId();
    const papers = state.manifest.length
      ? state.manifest
      : [{ id: activePaperId, title: activePaperId }];

    els.lbTabs.innerHTML = papers
      .map((p) => {
        const isActive = p.id === activePaperId;
        return `
          <button
            type="button"
            class="lb-tab ${isActive ? "active" : ""}"
            role="tab"
            aria-selected="${isActive}"
            data-lb-paper="${esc(p.id)}"
          >${esc(p.title)}</button>
        `;
      })
      .join("");

    els.lbTabs.querySelectorAll("[data-lb-paper]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const paperId = btn.dataset.lbPaper;
        state.leaderboardTabPaperId = paperId;
        if (!state.lbSubmit.pending) state.lbSubmitAttemptId = null;
        const onlinePromise = loadOnlineLeaderboard(paperId);
        renderLeaderboardModal({ syncFallback: false, resetScroll: true });
        await onlinePromise;
        if (!els.lbOverlay.classList.contains("hidden") && getActiveLeaderboardPaperId() === paperId) {
          renderLeaderboardModal();
        }
      });
    });

    const allLocal = readLocalScores();
    const paperLocal = allLocal.filter((item) => item && item.paperId === activePaperId);
    const liveAttempt =
      state.submitted && state.currentPaperId === activePaperId && state.lastSubmission
        ? state.lastSubmission
        : null;
    const latestPlayer = liveAttempt || paperLocal[0] || null;
    // What the submit form sends: the in-flight attempt if pending, else a picked local record, else this session's attempt.
    const pendingAttemptId = state.lbSubmit.pending ? state.lbSubmit.attemptId : null;
    const pendingRecord = pendingAttemptId && state.lbSubmit.record && state.lbSubmit.record.paperId === activePaperId ? state.lbSubmit.record : null;
    const pendingLocal = pendingAttemptId ? paperLocal.find((r) => r.id === pendingAttemptId && isSubmittableRecord(r)) || pendingRecord : null;
    const pickedLocal = !pendingLocal && state.lbSubmitAttemptId
      ? paperLocal.find((r) => r.id === state.lbSubmitAttemptId && isSubmittableRecord(r)) || null
      : null;
    const submitTarget = pendingLocal || pickedLocal || (liveAttempt && !liveAttempt.peekedAnswers ? liveAttempt : null);
    const isLiveTarget = Boolean(submitTarget && liveAttempt && submitTarget.id === liveAttempt.id);
    const isTargetPending = Boolean(submitTarget && pendingAttemptId && submitTarget.id === pendingAttemptId);
    const submittableLocal = paperLocal.filter(isSubmittableRecord);

    const benchmarks = (state.leaderboard.benchmarks || []).filter((b) => b.paperId === activePaperId);
    const board = getPaperBoard(activePaperId);
    const entries = board.entries;
    const onlineCount = entries.filter((e) => e.source === "online").length;
    const manualCount = entries.length - onlineCount;
    const hasOnlineCache = Boolean(state.leaderboard.online[activePaperId]);
    const isPaperLoading = Boolean(
      LB_API_BASE && (state.leaderboardApiStatus === "loading" || state.leaderboard.loadingSeq[activePaperId]),
    );

    const errorHtml = [
      state.leaderboardError
        ? `<div class="lb-error">金榜静态数据加载失败（${esc(state.leaderboardError)}），仍可查看本地战绩与生成登榜 JSON。</div>`
        : "",
      LB_API_BASE && state.leaderboardApiStatus === "unavailable" && state.leaderboardApiError
        ? `<div class="lb-error">${hasOnlineCache
            ? `在线金榜刷新失败（${esc(state.leaderboardApiError)}），下表保留上次加载的成绩。`
            : `在线金榜暂时连不上（${esc(state.leaderboardApiError)}），下表只显示人工核验记录。`}</div>`
        : "",
    ].join("");

    const benchHtml = benchmarks.length
      ? `
        <section class="lb-section">
          <div class="lb-section-head">
            <h3 class="lb-section-title">AI 基准线</h3>
            <span class="lb-section-meta">BENCHMARK</span>
          </div>
          ${benchmarks.map((b) => {
            const pct = b.part1Max ? Math.round((b.part1Score / b.part1Max) * 100) : 0;
            let compareHtml = `<span style="color:var(--ink-muted)">尚未提交本卷，交卷后自动与本尊盲测战绩对照。</span>`;
            if (latestPlayer && typeof latestPlayer.part1Score === "number") {
              const pMax = latestPlayer.part1Max || b.part1Max || 20;
              const diff = latestPlayer.part1Score - b.part1Score;
              const badgeCls = diff > 0 ? "win" : diff === 0 ? "tie" : "behind";
              const badgeText = diff > 0 ? `领先本尊 +${diff} 分` : diff === 0 ? "与本尊打平" : `落后本尊 ${Math.abs(diff)} 分`;
              compareHtml = `
                <span>你的最近一次第一部分：<strong>${latestPlayer.part1Score} / ${pMax}</strong>（${Math.round((latestPlayer.part1Score / pMax) * 100)}%）</span>
                <span class="lb-badge ${badgeCls}">${badgeText}</span>
              `;
            }
            return `
              <div class="lb-bench-card">
                <div class="lb-bench-top">
                  <span class="lb-bench-name">${esc(b.name)}</span>
                  <span class="lb-bench-score">第一部分 ${b.part1Score} / ${b.part1Max} <span>（${pct}%）</span></span>
                </div>
                ${b.note ? `<p class="lb-bench-note">${esc(b.note)}</p>` : ""}
                <div class="lb-bench-compare">${compareHtml}</div>
              </div>
            `;
          }).join("")}
        </section>
      `
      : "";

    let submitHtml = "";
    let submitMode = "unavailable";
    const submitCardClass = state.leaderboardFocusSubmit ? "lb-submit-card is-submit-focus" : "lb-submit-card";
    if (!pendingLocal && !pickedLocal && liveAttempt && liveAttempt.peekedAnswers) {
      submitHtml = `
        <section class="lb-section">
          <div class="lb-section-head">
            <h3 class="lb-section-title">防作弊金榜校验</h3>
            <span class="lb-section-meta">OPEN-BOOK BLOCKED</span>
          </div>
          <div class="anti-cheat-banner">
            <strong>本卷已标记为【开卷参考】：</strong>你在交卷前曾提前勾选「含解析」查看标准答案，为保证社区金榜公平性，本次成绩仅保存在本机记录中，不生成闭卷登榜申请。${submittableLocal.length ? "下方「我的本地战绩」里之前的闭卷记录仍可点「提交这次」上榜。" : ""}
            <div style="margin-top:10px">
              <button type="button" class="btn btn-primary btn-sm" id="btn-lb-clean-retry">重做本卷，开启干净闭卷挑战</button>
            </div>
          </div>
        </section>
      `;
    } else if (submitTarget) {
      const preservedHandleDraft =
        capturedFocus &&
        capturedFocus.kind === "handle-input" &&
        capturedFocus.targetId === submitTarget.id
          ? capturedFocus.value
          : null;
      const initialHandle =
        preservedHandleDraft !== null
          ? preservedHandleDraft
          : isLiveTarget
            ? state.candidate.name.trim() || submitTarget.handle || "匿名考生"
            : submitTarget.handle || state.candidate.name.trim() || "匿名考生";
      const entryObj = buildLeaderboardEntryJson(submitTarget, initialHandle);
      const entryJsonText = JSON.stringify(entryObj, null, 2);
      const issueUrl = buildGithubIssueUrl(submitTarget, entryObj);
      // A pending submission keeps the online UI even if a background refresh fails meanwhile.
      submitMode =
        !LB_API_BASE || !submitTarget.answerString
          ? "unavailable"
          : state.lbSubmit.pending || state.leaderboardApiStatus === "ready"
            ? "ready"
            : state.leaderboardApiStatus === "loading"
              ? "loading"
              : "unavailable";
      const onlineReady = submitMode === "ready";
      const onlineLoading = submitMode === "loading";
      if (prevFallback) state.lbSubmit.fallbackOpen = prevFallbackOpen;
      const targetNoteHtml = isLiveTarget
        ? ""
        : `
          <div class="lb-target-note">
            <span>${isTargetPending ? "正在提交本机记录" : "已选中本机记录"}：<strong>${esc(formatShortTime(submitTarget.timestamp) || submitTarget.date || "")}</strong> 交卷的那次</span>
            ${liveAttempt && !liveAttempt.peekedAnswers
              ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-lb-target-reset" ${state.lbSubmit.pending ? "disabled" : ""}>改回提交本次</button>`
              : `<button type="button" class="btn btn-ghost btn-sm" id="btn-lb-target-reset" ${state.lbSubmit.pending ? "disabled" : ""}>取消</button>`}
          </div>
        `;
      const onlineNote = onlineReady
        ? "服务器会用同一份试卷重新判分。提交内容：卷册 ID、署名、客观题作答串、写作自评勾选项、总分与作答 SHA-256（供服务器核对）、开卷标记和本机署名凭据；写作正文和准考证号不会上传。"
        : onlineLoading
          ? "正在连接在线金榜服务器，加载完成后即可直接提交上榜；你可以先填写署名。"
          : `在线金榜暂不可用${state.leaderboardApiError ? `（${esc(state.leaderboardApiError)}）` : ""}，可复制 JSON 或通过 GitHub Issue 申请登榜。`;
      const fallbackHtml = `
        <pre class="lb-code-preview" id="lb-json-preview">${esc(entryJsonText)}</pre>
        <div class="lb-submit-actions">
          <button type="button" class="btn ${onlineReady ? "btn-secondary" : "btn-primary"} btn-sm" id="btn-lb-copy-json">复制登榜 JSON</button>
          <a
            class="btn btn-secondary btn-sm"
            id="btn-lb-github-issue"
            href="${esc(issueUrl)}"
            target="_blank"
            rel="noopener"
          >提交 GitHub Issue 登榜 ↗</a>
        </div>
      `;
      submitHtml = `
        <section class="lb-section">
          <div class="lb-section-head">
            <h3 class="lb-section-title">${onlineReady || onlineLoading ? "提交成绩上榜" : "一键生成登榜申请"}</h3>
            <span class="lb-section-meta">${onlineReady ? "ONLINE · SERVER REGRADED" : onlineLoading ? "ONLINE · 加载中" : "GITHUB ISSUE / PR JSON"}</span>
          </div>
          <div class="${submitCardClass}">
            ${targetNoteHtml}
            <div class="lb-handle-row">
              <label for="lb-handle-input"><strong>上榜署名（Handle）：</strong></label>
              <input
                type="text"
                id="lb-handle-input"
                class="lb-handle-input"
                data-target-id="${esc(submitTarget.id)}"
                maxlength="40"
                placeholder="如 @yourname"
                value="${esc(initialHandle)}"
              />
              <span>当前成绩：<strong>${submitTarget.totalScore} / ${submitTarget.totalMax}</strong></span>
            </div>
            <p class="lb-submit-note">将以「<strong id="lb-handle-preview">${esc(entryObj.handle)}</strong>」上榜（最多 ${window.ExamGrading.HANDLE_MAX} 字，多余空白与尖括号会被去掉）。</p>
            <p class="lb-submit-note"${onlineLoading ? ` id="lb-api-loading-note" role="status" aria-live="polite"` : ""}>${onlineNote}</p>
            <div class="lb-submit-actions">
              ${onlineReady
                ? `<button type="button" class="btn btn-primary btn-sm" id="btn-lb-submit-online" ${state.lbSubmit.pending ? "disabled" : ""}>${isTargetPending ? "服务器复核中…" : state.lbSubmit.pending ? "另有提交正在复核…" : "直接提交上榜"}</button>`
                : onlineLoading
                  ? `<button type="button" class="btn btn-primary btn-sm" id="btn-lb-submit-online" disabled>正在连接在线金榜…</button>`
                  : ""}
              <span class="copy-feedback" id="lb-copy-feedback" aria-live="polite">${esc(state.lbSubmit.message)}</span>
            </div>
            ${onlineReady
              ? `<details class="lb-fallback" id="lb-fallback" ${state.lbSubmit.fallbackOpen ? "open" : ""}><summary>连不上服务器？备用：复制 JSON / GitHub Issue</summary>${fallbackHtml}</details>`
              : onlineLoading
                ? ""
                : fallbackHtml}
          </div>
        </section>
      `;
    } else if (state.leaderboardFocusSubmit) {
      // Opened via 「我要上榜」 with nothing to submit yet for this paper: show how to get there.
      const isCurrentPaper = activePaperId === state.currentPaperId && state.paper;
      const tabPaper = papers.find((p) => p.id === activePaperId);
      let guideBody;
      if (isCurrentPaper) {
        const qs = getAllObjectiveQuestions(state.paper);
        const answered = qs.filter((q) => Boolean(state.answers[q.number])).length;
        const unanswered = qs.length - answered;
        guideBody = `
          <p class="lb-submit-note">这次作答还没交卷。请先在本机交卷算分，随后再填写署名并确认上传到在线金榜（本地交卷不会自动上传）。</p>
          <p class="lb-submit-note">当前进度：已作答 <strong>${answered} / ${qs.length}</strong> 题${unanswered ? `，还有 <strong>${unanswered}</strong> 题空着（交卷后空题按 0 分计）` : "，可以交卷了"}。</p>
          <div class="lb-submit-actions">
            <button type="button" class="btn btn-primary btn-sm" id="btn-lb-submit-exam">${unanswered ? "先本地交卷，下一步填署名" : "本地交卷，下一步填署名"}</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-lb-keep-going">继续作答</button>
          </div>
        `;
      } else {
        guideBody = `
          <p class="lb-submit-note">${submittableLocal.length ? "" : `你还没做「${esc((tabPaper && tabPaper.title) || activePaperId)}」。`}启封这套卷、作答并交卷后，即可在这里提交上榜。</p>
          <div class="lb-submit-actions">
            <button type="button" class="btn ${submittableLocal.length ? "btn-secondary" : "btn-primary"} btn-sm" id="btn-lb-open-paper" data-paper-id="${esc(activePaperId)}">启封这套卷开考</button>
          </div>
        `;
      }
      // After a page reload the attempt only survives in localStorage: offer the best one.
      const bestLocal = submittableLocal.slice().sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0))[0];
      const bestLocalHtml = bestLocal
        ? `
          <div class="lb-target-note">
            <span>本机存有这套卷的闭卷记录，最高 <strong>${esc(bestLocal.totalScore)} / ${esc(bestLocal.totalMax || 100)}</strong>（${esc(formatShortTime(bestLocal.timestamp) || bestLocal.date || "")}）</span>
            <button type="button" class="btn btn-primary btn-sm" data-lb-pick="${esc(bestLocal.id)}" id="btn-lb-pick-best">提交这次</button>
          </div>
        `
        : "";
      submitHtml = `
        <section class="lb-section">
          <div class="lb-section-head">
            <h3 class="lb-section-title">提交成绩上榜</h3>
            <span class="lb-section-meta">先本地交卷，再确认上传</span>
          </div>
          <div class="${submitCardClass}">${bestLocalHtml}${guideBody}</div>
        </section>
      `;
    }

    const communityLoadingNoticeHtml =
      isPaperLoading && !hasOnlineCache && entries.length
        ? `<p class="lb-submit-note" id="lb-online-loading" role="status" aria-live="polite">正在加载在线金榜数据，以下先展示人工核验记录…</p>`
        : "";

    const communityTableHtml = entries.length
      ? `
        <div class="lb-table-wrap">
          <table class="lb-table">
            <colgroup>
              <col class="lb-col-rank" />
              <col class="lb-col-author" />
              <col class="lb-col-total" />
              <col class="lb-col-obj" />
              <col class="lb-col-part1" />
              <col class="lb-col-hash" />
              <col class="lb-col-date" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" class="lb-col-rank">名次</th>
                <th scope="col" class="lb-col-author">考生</th>
                <th scope="col" class="lb-col-total lb-num-col">总分</th>
                <th scope="col" class="lb-col-obj lb-num-col">客观</th>
                <th scope="col" class="lb-col-part1 lb-num-col">口音</th>
                <th scope="col" class="lb-col-hash">作答 SHA-256</th>
                <th scope="col" class="lb-col-date">日期</th>
              </tr>
            </thead>
            <tbody>
              ${entries.map((e, i) => {
                const shortHash = String(e.answerSha256 || "").slice(0, 12);
                const isOnline = e.source === "online";
                return `
                  <tr>
                    <td class="lb-rank-cell lb-col-rank" data-label="名次">#${i + 1}</td>
                    <td class="lb-col-author" data-label="考生">
                      <div class="lb-author-cell">
                        <strong class="lb-handle" title="${esc(e.handle)}">${esc(e.handle)}</strong>
                        <span class="lb-badge lb-verify-badge ${isOnline ? "win" : ""}" title="${isOnline ? "服务器按同一份试卷重新判分" : "维护者人工核验（仅有作答摘要）"}">${isOnline ? "服务器复核" : "人工核验"}</span>
                      </div>
                    </td>
                    <td class="lb-score-cell lb-col-total lb-num-col" data-label="总分">${esc(e.totalScore)}</td>
                    <td class="lb-score-cell lb-col-obj lb-num-col" data-label="客观">${esc(e.objScore)}</td>
                    <td class="lb-score-cell lb-col-part1 lb-num-col" data-label="口音">${esc(e.part1Score)}</td>
                    <td class="lb-col-hash" data-label="SHA-256"><span class="lb-hash" title="${esc(e.answerSha256 || "")}">${esc(shortHash || "—")}</span></td>
                    <td class="lb-col-date" data-label="日期">${esc(e.date || "—")}</td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `
      : isPaperLoading
        ? `<div class="lb-empty" id="lb-online-loading" role="status" aria-live="polite">正在加载在线金榜数据…</div>`
        : `<div class="lb-empty">榜首虚位以待：考完交卷即可带 SHA-256 申请登榜！</div>`;

    const communityMetaText = isPaperLoading
      ? hasOnlineCache
        ? `正在刷新在线金榜… · 当前 ${entries.length} 条记录`
        : "正在加载在线金榜…"
      : `${board.truncated ? `在线共 ${board.onlineTotal} 条，仅显示前 ${LB_ONLINE_LIMIT} 名` : `${entries.length} 条记录`} · 服务器复核 ${onlineCount} · 人工核验 ${manualCount}`;

    const communityHtml = `
      <section class="lb-section">
        <div class="lb-section-head">
          <h3 class="lb-section-title">社区金榜</h3>
          <span class="lb-section-meta">${communityMetaText}</span>
        </div>
        ${communityLoadingNoticeHtml}
        ${communityTableHtml}
      </section>
    `;

    const localListHtml = paperLocal.length
      ? `
        <div class="lb-local-list">
          ${paperLocal.map((r) => {
            const shortHash = String(r.answerSha256 || "").slice(0, 12);
            const isCurrent = liveAttempt && r.id === liveAttempt.id;
            const isTarget = submitTarget && r.id === submitTarget.id;
            const isPendingRow = Boolean(pendingAttemptId && r.id === pendingAttemptId);
            const canSubmit = isSubmittableRecord(r);
            const isLegacyNoAnswers = Boolean(r && !r.peekedAnswers && !canSubmit);
            const pickHtml = isPendingRow
              ? `<span class="lb-badge win">提交中</span>`
              : isTarget
                ? `<span class="lb-badge win">已选中</span>`
                : canSubmit
                  ? `<button type="button" class="btn btn-ghost btn-sm lb-local-pick" data-lb-pick="${esc(r.id)}"${state.lbSubmit.pending ? " disabled" : ""}>提交这次</button>`
                  : isLegacyNoAnswers
                    ? `<span class="lb-badge">不可在线补交</span>`
                    : "";
            const legacyReasonHtml = isLegacyNoAnswers
              ? `<p class="lb-submit-note" style="flex-basis:100%">旧版记录仅存作答摘要、缺少完整答题字符串，无法通过服务器复核，不能在线补交。</p>`
              : "";
            return `
              <div class="lb-local-item ${isTarget ? "is-target" : ""}">
                <div class="lb-local-main">
                  <span class="lb-local-score">${esc(r.totalScore)} / ${esc(r.totalMax || 100)}</span>
                  <span>客观 ${esc(r.objScore)} · 口音 ${esc(r.part1Score)} · 写作 ${esc(r.writingScore)}</span>
                  <span class="lb-badge">${esc(r.handle || "匿名考生")}</span>
                  ${r.peekedAnswers ? `<span class="lb-badge behind">开卷参考</span>` : ""}
                  ${isCurrent ? `<span class="lb-badge win">本次</span>` : ""}
                </div>
                <div class="lb-local-meta">
                  <span class="lb-hash" title="${esc(r.answerSha256 || "")}">${esc(shortHash)}</span>
                  <span>${esc(formatShortTime(r.timestamp) || r.date || "")}</span>
                  ${pickHtml}
                </div>
                ${legacyReasonHtml}
              </div>
            `;
          }).join("")}
        </div>
      `
      : `<div class="lb-empty">本卷暂无本地交卷记录。交卷后将自动保存至当前浏览器；只有你主动点「直接提交上榜」时才会上传。</div>`;

    const localHtml = `
      <section class="lb-section">
        <div class="lb-section-head">
          <h3 class="lb-section-title">我的本地战绩（localStorage）</h3>
          ${allLocal.length
            ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-clear-local-scores"${state.lbSubmit.pending ? " disabled" : ""}>清空本地记录</button>`
            : `<span class="lb-section-meta">仅本地可见</span>`}
        </div>
        ${localListHtml}
      </section>
    `;

    // Always keep the AI benchmark (Astra) anchored at the top across every entry point.
    els.lbBody.innerHTML = `${errorHtml}${benchHtml}${submitHtml}${communityHtml}${localHtml}`;

    const submitExamBtn = document.getElementById("btn-lb-submit-exam");
    if (submitExamBtn) {
      submitExamBtn.addEventListener("click", async () => {
        if (state.submitted) return;
        submitExamBtn.disabled = true;
        state.lbSubmitAttemptId = null;
        await submitCurrentExam();
        if (!els.lbOverlay.classList.contains("hidden")) {
          renderLeaderboardModal({ syncFallback: false });
          focusLeaderboardSubmit();
        }
      });
    }
    const keepGoingBtn = document.getElementById("btn-lb-keep-going");
    if (keepGoingBtn) keepGoingBtn.addEventListener("click", () => closeLeaderboard());
    els.lbBody.querySelectorAll("[data-lb-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.lbSubmit.pending) return;
        state.lbSubmitAttemptId = btn.dataset.lbPick;
        state.leaderboardFocusSubmit = true;
        state.lbSubmit = { pending: false, attemptId: null, record: null, message: "", fallbackOpen: false };
        renderLeaderboardModal({ syncFallback: false });
        focusLeaderboardSubmit({ preventScroll: false });
      });
    });
    const targetResetBtn = document.getElementById("btn-lb-target-reset");
    if (targetResetBtn) {
      targetResetBtn.addEventListener("click", () => {
        if (state.lbSubmit.pending) return;
        state.lbSubmitAttemptId = null;
        state.lbSubmit = { pending: false, attemptId: null, record: null, message: "", fallbackOpen: false };
        renderLeaderboardModal({ syncFallback: false });
        focusLeaderboardSubmit();
      });
    }
    const openPaperBtn = document.getElementById("btn-lb-open-paper");
    if (openPaperBtn) {
      openPaperBtn.addEventListener("click", () => {
        closeLeaderboard();
        openUnsealHall();
        selectedPackId = openPaperBtn.dataset.paperId;
        renderUnsealPacks();
      });
    }

    const handleInput = document.getElementById("lb-handle-input");
    const handlePreview = document.getElementById("lb-handle-preview");
    const jsonPreview = document.getElementById("lb-json-preview");
    const copyJsonBtn = document.getElementById("btn-lb-copy-json");
    const onlineBtn = document.getElementById("btn-lb-submit-online");
    const issueLink = document.getElementById("btn-lb-github-issue");
    const copyFb = document.getElementById("lb-copy-feedback");
    // Feedback lives in state so a re-render (e.g. a background refresh) never loses it.
    const setFeedback = (text) => {
      state.lbSubmit.message = text;
      if (copyFb) copyFb.textContent = text;
    };

    const fallbackDetails = document.getElementById("lb-fallback");
    if (fallbackDetails) {
      fallbackDetails.addEventListener("toggle", () => {
        if (document.getElementById("lb-fallback") === fallbackDetails) {
          state.lbSubmit.fallbackOpen = Boolean(fallbackDetails.open);
        }
      });
    }

    if (submitTarget && handleInput) {
      const syncSubmissionOutput = () => {
        const entryObj = buildLeaderboardEntryJson(submitTarget, handleInput.value);
        const text = JSON.stringify(entryObj, null, 2);
        if (jsonPreview) jsonPreview.textContent = text;
        if (handlePreview) handlePreview.textContent = entryObj.handle;
        if (issueLink) issueLink.href = buildGithubIssueUrl(submitTarget, entryObj);
        return text;
      };
      handleInput.addEventListener("input", () => {
        const clean = normalizeHandle(handleInput.value);
        submitTarget.handle = clean;
        updateStoredAttemptHandle(submitTarget.id, clean);
        // Only this session's attempt is tied to the 姓名/ID field on the sheet.
        if (isLiveTarget) {
          state.candidate.name = handleInput.value;
          const candNameEl = document.getElementById("cand-name");
          if (candNameEl) candNameEl.value = handleInput.value;
        }
        syncSubmissionOutput();
        if (!state.lbSubmit.pending) setFeedback("");
      });
      if (copyJsonBtn) {
        copyJsonBtn.addEventListener("click", async () => {
          const text = syncSubmissionOutput();
          try {
            await navigator.clipboard.writeText(text);
            setFeedback("已复制登榜 JSON！");
          } catch (_) {
            setFeedback("复制失败，请手动复制上方代码块");
          }
        });
      }
      if (onlineBtn && submitMode === "ready") {
        onlineBtn.addEventListener("click", async () => {
          if (state.lbSubmit.pending) return;
          const handle = window.ExamGrading.cleanHandle(handleInput.value);
          if (!handle || window.ExamGrading.isReservedHandle(handle)) {
            setFeedback(handle ? "该署名不可用，请换一个" : "请先填写上榜署名");
            handleInput.focus();
            return;
          }
          state.lbSubmit = { pending: true, attemptId: submitTarget.id, record: submitTarget, message: "服务器复核中…", fallbackOpen: false };
          renderLeaderboardModal({ syncFallback: false });
          let refocusHandle = false;
          try {
            const result = await submitToOnlineLeaderboard(submitTarget, handle);
            recordOnlineSubmission(result.entry, result.rank, result.created);
            state.leaderboardApiStatus = "ready";
            state.leaderboardApiError = "";
            const rankText = describeRank(result.entry, result.rank);
            state.lbSubmit = {
              pending: false,
              attemptId: null,
              record: null,
              fallbackOpen: false,
              message: result.improved
                ? `上榜成功！复核得分 ${result.entry.totalScore}，当前${rankText}`
                : `已有更好成绩 ${result.entry.totalScore} 分（${rankText}），保留个人最佳`,
            };
          } catch (err) {
            const serviceDown = !err || err.network || !err.code || (err.status && err.status >= 500);
            state.lbSubmit = {
              pending: false,
              attemptId: null,
              record: null,
              fallbackOpen: serviceDown,
              message: serviceDown
                ? `提交失败（${(err && err.message) || "网络错误"}），可用下方备用方式登榜`
                : `提交失败：${err.message}`,
            };
            refocusHandle = !serviceDown && ["handle_taken", "reserved_handle", "bad_handle"].includes(err.code);
          }
          if (!els.lbOverlay.classList.contains("hidden")) {
            renderLeaderboardModal({ syncFallback: false });
            const input = document.getElementById("lb-handle-input");
            if (refocusHandle && input) input.focus();
          }
        });
      }
    }

    const cleanRetryBtn = document.getElementById("btn-lb-clean-retry");
    if (cleanRetryBtn) {
      cleanRetryBtn.addEventListener("click", () => {
        closeLeaderboard();
        resetCurrentAttempt();
      });
    }

    const clearBtn = document.getElementById("btn-clear-local-scores");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (state.lbSubmit.pending) return;
        clearLocalScores();
        renderLeaderboardModal();
      });
    }

    restoreLeaderboardFocus(capturedFocus);
    els.lbBody.scrollTop = resetScroll ? 0 : prevScrollTop;
  }

  function isLeaderboardParamTruthy(val) {
    const v = String(val ?? "").trim().toLowerCase();
    return v === "" || v === "1" || v === "true" || v === "yes";
  }

  function isLeaderboardHash(hash) {
    return String(hash || "").replace(/^#\/?/, "").trim().toLowerCase() === "leaderboard";
  }

  function hasLeaderboardDeepLink() {
    const url = new URL(window.location.href);
    for (const [key, val] of url.searchParams.entries()) {
      if (key.toLowerCase() === "leaderboard" && isLeaderboardParamTruthy(val)) return true;
    }
    return isLeaderboardHash(url.hash);
  }

  function clearLeaderboardDeepLink() {
    const url = new URL(window.location.href);
    let changed = false;
    for (const [key, val] of Array.from(url.searchParams.entries())) {
      if (key.toLowerCase() === "leaderboard" && isLeaderboardParamTruthy(val)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (isLeaderboardHash(url.hash)) {
      url.hash = "";
      changed = true;
    }
    if (changed) window.history.replaceState({}, "", url);
  }

  async function openLeaderboard(paperId, options = {}) {
    if (!els.lbOverlay) return;
    state.leaderboardTabPaperId =
      paperId || state.currentPaperId || (state.manifest[0] && state.manifest[0].id) || "zebro";
    state.leaderboardFocusSubmit = Boolean(options.focusSubmit);
    if (!state.lbSubmit.pending) state.lbSubmitAttemptId = null;
    els.lbOverlay.classList.remove("hidden");
    if (els.unsealOverlay) els.unsealOverlay.inert = true;
    document.body.classList.add("lb-open");
    if (els.lbBody) els.lbBody.scrollTop = 0;
    if (!state.lbSubmit.pending) state.lbSubmit = { pending: false, attemptId: null, record: null, message: "", fallbackOpen: false };
    // Static board first (local file), then the online board with a timeout.
    if (!state.leaderboardLoaded) await loadStaticLeaderboard();
    if (els.lbOverlay.classList.contains("hidden")) return;
    const tabPaperId = state.leaderboardTabPaperId;
    const onlinePromise = loadOnlineLeaderboard(tabPaperId);
    renderLeaderboardModal({ syncFallback: false, resetScroll: true });
    if (state.leaderboardFocusSubmit) focusLeaderboardSubmit();
    else focusLeaderboardDefault();
    if (els.lbBody) els.lbBody.scrollTop = 0;
    await onlinePromise;
    if (!els.lbOverlay.classList.contains("hidden") && getActiveLeaderboardPaperId() === tabPaperId) {
      renderLeaderboardModal();
    }
  }

  function closeLeaderboard() {
    if (!els.lbOverlay) return;
    els.lbOverlay.classList.add("hidden");
    if (els.unsealOverlay) els.unsealOverlay.inert = false;
    document.body.classList.remove("lb-open");
    clearLeaderboardDeepLink();
  }

  function renderUnsealPacks() {
    if (!els.unsealPackList) return;
    els.unsealPackList.innerHTML =
      state.manifest
        .map((m) => {
          const active = m.id === selectedPackId ? "active" : "";
          return `
            <button type="button" class="pack-item ${active}" data-pack-id="${esc(m.id)}" role="radio" aria-checked="${m.id === selectedPackId}">
              <div>
                <div><strong>${esc(m.title)}</strong></div>
                <div class="pack-meta">命题：${esc(m.author)} · 满分 100 分</div>
              </div>
              <span class="pack-badge">${m.id === state.currentPaperId && state.submitted ? "已完成" : "待启封"}</span>
            </button>
          `;
        })
        .join("") +
      `<a class="pack-contrib" href="./CONTRIBUTING.md" target="_blank" rel="noopener">
        <span>+ 提交你的专属试卷袋（欢迎 PR 投稿其他卷）</span>
        <span>查看指南 →</span>
      </a>`;

    els.unsealPackList.querySelectorAll("[data-pack-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedPackId = btn.dataset.packId;
        renderUnsealPacks();
      });
    });
  }

  function openUnsealHall() {
    if (!els.unsealOverlay) return;
    selectedPackId = state.currentPaperId || (state.manifest[0] && state.manifest[0].id);
    els.unsealOverlay.classList.remove("hidden", "tearing", "opening");
    renderUnsealPacks();
  }

  async function triggerUnsealAndLoad() {
    if (!els.unsealOverlay) return;
    const targetId = selectedPackId || (state.manifest[0] && state.manifest[0].id);
    const url = new URL(window.location.href);
    url.searchParams.set("paper", targetId);
    window.history.replaceState({}, "", url);

    els.unsealOverlay.classList.add("tearing");
    const loadPromise = loadPaper(targetId);
    await new Promise((r) => setTimeout(r, 340));
    els.unsealOverlay.classList.add("opening");
    await Promise.all([loadPromise, new Promise((r) => setTimeout(r, 420))]);
    els.unsealOverlay.classList.add("hidden");
    els.unsealOverlay.classList.remove("tearing", "opening");
    els.sheet.classList.remove("just-unsealed");
    void els.sheet.offsetWidth;
    els.sheet.classList.add("just-unsealed");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function loadPaper(id) {
    const entry = state.manifest.find((m) => m.id === id) || state.manifest[0];
    if (!entry) return;
    state.currentPaperId = entry.id;
    state.answers = {};
    state.writingText = "";
    state.rubricChecked = {};
    state.submitted = false;
    state.currentAttemptId = null;
    state.lastSubmission = null;
    state.closedBookSnapshot = null;
    saveSeq += 1;
    state.activeCloze = null;
    state.clozeShowAll = false;
    state.peekedAnswers = false;
    state.rageQuit = false;
    state.printWithKey = false;
    if (els.togglePrintKey) els.togglePrintKey.checked = false;
    document.body.classList.remove("print-with-key");
    els.select.value = entry.id;
    els.subtitle.textContent = entry.title;

    const resp = await fetch(`./${entry.file}`, { cache: "no-store" });
    if (!resp.ok) throw new Error(`加载卷包失败：${entry.file} (${resp.status})`);
    const rawText = await resp.text();
    state.rawJsonText = rawText;
    state.paperSha256 = await sha256Hex(rawText);
    state.paper = JSON.parse(rawText);
    await render();
  }

  async function init() {
    try {
      const resp = await fetch("./exams/manifest.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.manifest = data.papers || [];
      els.select.innerHTML = state.manifest
        .map((m) => `<option value="${esc(m.id)}">${esc(m.shortTitle || m.title.replace(/（.*）/, "").trim())}</option>`)
        .join("");

      const params = new URLSearchParams(window.location.search);
      const requested = params.get("paper");
      const requestedEntry = state.manifest.find((m) => m.id === requested) || state.manifest[0];
      selectedPackId = requestedEntry ? requestedEntry.id : null;
      const lbPromise = loadStaticLeaderboard();
      if (params.get("skip") === "1") {
        if (els.unsealOverlay) els.unsealOverlay.classList.add("hidden");
        await loadPaper(selectedPackId);
      } else {
        renderUnsealPacks();
        await loadPaper(selectedPackId);
      }
      await lbPromise;
      if (hasLeaderboardDeepLink()) {
        openLeaderboard(state.currentPaperId || selectedPackId);
      }
    } catch (err) {
      els.sheet.innerHTML = `
        <div class="loading-box">
          <p><strong>卷包加载失败</strong>（若通过 <code>file://</code> 直接打开，请启动本地安全预览服务 <code>node skills/make-gpt-exam/scripts/preview-exam.mjs</code>，或通过 GitHub Pages 访问）。</p>
          <p style="font-size:12px">${esc(err.message)}</p>
        </div>
      `;
    }
  }

  els.select.addEventListener("change", (e) => {
    const url = new URL(window.location.href);
    url.searchParams.set("paper", e.target.value);
    window.history.replaceState({}, "", url);
    loadPaper(e.target.value);
  });

  if (els.btnHall) {
    els.btnHall.addEventListener("click", () => openUnsealHall());
  }

  if (els.btnLeaderboard) {
    els.btnLeaderboard.addEventListener("click", () => openLeaderboard(state.currentPaperId));
  }

  if (els.btnLbEnter) {
    els.btnLbEnter.addEventListener("click", () => openLeaderboard(state.currentPaperId, { focusSubmit: true }));
  }

  if (els.btnUnsealLeaderboard) {
    els.btnUnsealLeaderboard.addEventListener("click", () => openLeaderboard(selectedPackId || state.currentPaperId));
  }

  if (els.lbClose) {
    els.lbClose.addEventListener("click", () => closeLeaderboard());
  }

  if (els.lbOverlay) {
    els.lbOverlay.addEventListener("click", (e) => {
      if (e.target === els.lbOverlay) closeLeaderboard();
    });
  }

  function openCheatGuard() {
    if (els.cheatGuardOverlay) els.cheatGuardOverlay.classList.remove("hidden");
  }

  function closeCheatGuard() {
    if (els.cheatGuardOverlay) els.cheatGuardOverlay.classList.add("hidden");
  }

  function openRageQuitStamp() {
    if (!els.rageQuitOverlay) return;
    state.rageQuit = true;
    const qs = getAllObjectiveQuestions(state.paper);
    const answered = qs.filter((q) => Boolean(state.answers[q.number])).length;
    if (els.rageQuitCaption) {
      els.rageQuitCaption.textContent = answered > 0
        ? `你在做到第 ${answered} / ${qs.length} 题时果断触发紧急避险。当前作答进度仍保留在卷面，未发生任何真实扣费或退订。`
        : `你刚翻开试卷便预感血压将至、果断退场。未发生任何真实扣费或退订。`;
    }
    if (els.rageCopyFeedback) els.rageCopyFeedback.textContent = "";
    els.rageQuitOverlay.classList.remove("hidden");
    if (els.rageCrimsonSeal) {
      els.rageCrimsonSeal.classList.remove("slam");
      void els.rageCrimsonSeal.offsetWidth;
      els.rageCrimsonSeal.classList.add("slam");
    }
    els.sheet.classList.remove("stamp-shake");
    void els.sheet.offsetWidth;
    els.sheet.classList.add("stamp-shake");
    render();
  }

  function closeRageQuitStamp() {
    if (els.rageQuitOverlay) els.rageQuitOverlay.classList.add("hidden");
  }

  function resetCurrentAttempt() {
    state.answers = {};
    state.writingText = "";
    state.rubricChecked = {};
    state.submitted = false;
    state.currentAttemptId = null;
    state.lastSubmission = null;
    state.closedBookSnapshot = null;
    saveSeq += 1;
    state.activeCloze = null;
    state.clozeShowAll = false;
    state.peekedAnswers = false;
    state.rageQuit = false;
    state.printWithKey = false;
    if (els.togglePrintKey) els.togglePrintKey.checked = false;
    document.body.classList.remove("print-with-key");
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (els.cheatGuardOverlay && !els.cheatGuardOverlay.classList.contains("hidden")) {
      closeCheatGuard();
      return;
    }
    if (els.rageQuitOverlay && !els.rageQuitOverlay.classList.contains("hidden")) {
      closeRageQuitStamp();
      return;
    }
    if (els.lbOverlay && !els.lbOverlay.classList.contains("hidden")) {
      closeLeaderboard();
    }
  });

  if (els.btnUnseal) {
    els.btnUnseal.addEventListener("click", () => triggerUnsealAndLoad());
  }

  if (els.btnCheatCancel) {
    els.btnCheatCancel.addEventListener("click", () => closeCheatGuard());
  }

  if (els.cheatGuardOverlay) {
    els.cheatGuardOverlay.addEventListener("click", (e) => {
      if (e.target === els.cheatGuardOverlay) closeCheatGuard();
    });
  }

  if (els.btnCheatConfirm) {
    els.btnCheatConfirm.addEventListener("click", () => {
      if (isClosedBookFrozen()) {
        closeCheatGuard();
        return;
      }
      state.peekedAnswers = true;
      state.printWithKey = true;
      if (els.togglePrintKey) els.togglePrintKey.checked = true;
      document.body.classList.add("print-with-key");
      closeCheatGuard();
      render();
    });
  }

  if (els.btnRageQuit) {
    els.btnRageQuit.addEventListener("click", () => openRageQuitStamp());
  }

  if (els.btnRageResume) {
    els.btnRageResume.addEventListener("click", () => closeRageQuitStamp());
  }

  if (els.rageQuitOverlay) {
    els.rageQuitOverlay.addEventListener("click", (e) => {
      if (e.target === els.rageQuitOverlay) closeRageQuitStamp();
    });
  }

  if (els.btnRageSubmit) {
    els.btnRageSubmit.addEventListener("click", async () => {
      closeRageQuitStamp();
      if (isClosedBookFrozen()) return;
      const record = await submitCurrentExam();
      if (!record) return;
      const sc = document.getElementById("scorecard");
      if (sc) sc.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  if (els.btnRageCopy) {
    els.btnRageCopy.addEventListener("click", async () => {
      const qs = getAllObjectiveQuestions(state.paper);
      const answered = qs.filter((q) => Boolean(state.answers[q.number])).length;
      const paperLabel = (state.paper && state.paper.meta && state.paper.meta.paperLabel) || "Zebro 卷";
      const txt = `我在《2026 高级人工智能语言学统一考试 · 外语（GPT 语）· ${paperLabel}》做到第 ${answered}/${qs.length} 题时当场盖章【气血攻心，弃订阅而逃】！血压保护已生效：https://exam-for-gpt.monouma.com/`;
      try {
        await navigator.clipboard.writeText(txt);
        if (els.rageCopyFeedback) els.rageCopyFeedback.textContent = "已复制弃考声明！";
      } catch (_) {
        if (els.rageCopyFeedback) els.rageCopyFeedback.textContent = "复制失败，请手动截图晒血压";
      }
    });
  }

  els.btnMode.addEventListener("click", () => {
    state.printMode = !state.printMode;
    document.body.classList.toggle("print-mode", state.printMode);
    els.btnMode.setAttribute("aria-pressed", String(state.printMode));
    render();
  });

  els.togglePrintKey.addEventListener("change", (e) => {
    if (e.target.checked && !state.submitted && !state.peekedAnswers) {
      e.target.checked = false;
      openCheatGuard();
      return;
    }
    state.printWithKey = e.target.checked;
    document.body.classList.toggle("print-with-key", state.printWithKey);
    render();
  });

  els.btnPrint.addEventListener("click", () => {
    window.print();
  });

  els.btnReset.addEventListener("click", () => {
    resetCurrentAttempt();
  });

  els.btnSubmit.addEventListener("click", async () => {
    if (isClosedBookFrozen()) return;
    const record = await submitCurrentExam();
    if (!record) return;
    const sc = document.getElementById("scorecard");
    if (sc) sc.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  function reportPageview() {
    if (window.location.hostname !== "exam-for-gpt.monouma.com") return;
    const href = window.location.href.split("#")[0];
    const payload = {
      n: "pageview",
      u: href,
      d: window.location.hostname,
      r: document.referrer || null,
    };
    try {
      fetch("https://monouma.com/_p/e", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: "omit",
      }).catch(() => {});
    } catch (_) {}
  }

  reportPageview();
  init();
})();
