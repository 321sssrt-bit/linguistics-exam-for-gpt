// Shared grading + handle rules for the browser (window.ExamGrading) and the
// leaderboard server (require). Single source of truth: the server regrades
// online submissions with exactly the same code the page uses.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ExamGrading = api;
})(typeof self !== "undefined" ? self : this, function () {
  const HANDLE_MAX = 24;
  const RESERVED_HANDLES = ["匿名考生", "anonymous", "admin", "gpt-6.2 astra"];

  const safeNum = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

  function getAllObjectiveQuestions(paper) {
    const out = [];
    for (const sec of paper.sections) {
      for (const sub of sec.subsections) {
        if (sub.type === "writing") continue;
        if (sub.questions) {
          for (const q of sub.questions) out.push({ ...q, sectionId: sec.id, subType: sub.type });
        }
        if (sub.passages) {
          for (const p of sub.passages) {
            for (const q of p.questions) out.push({ ...q, sectionId: sec.id, subType: sub.type });
          }
        }
      }
    }
    return out.sort((a, b) => a.number - b.number);
  }

  function getWritingSubsection(paper) {
    for (const sec of paper.sections) {
      for (const sub of sec.subsections) {
        if (sub.type === "writing") return { section: sec, sub };
      }
    }
    return null;
  }

  // answers: { [questionNumber]: "A" | "B" | ... }, rubricChecked: { [rubricId]: true }
  function gradePaper(paper, answers, rubricChecked) {
    const qs = getAllObjectiveQuestions(paper);
    let objScore = 0;
    let objMax = 0;
    const bySection = {};
    for (const sec of paper.sections) {
      bySection[sec.id] = { title: sec.shortTitle || sec.title, earned: 0, max: safeNum(sec.score) };
    }
    for (const q of qs) {
      const pts = safeNum(q.points);
      objMax += pts;
      if (answers[q.number] === q.answer) {
        objScore += pts;
        if (bySection[q.sectionId]) bySection[q.sectionId].earned += pts;
      }
    }
    let writingEarned = 0;
    let writingMax = 0;
    const wInfo = getWritingSubsection(paper);
    if (wInfo) {
      for (const item of wInfo.sub.rubric) {
        const pts = safeNum(item.points);
        writingMax += pts;
        if (rubricChecked[item.id]) {
          writingEarned += pts;
          if (bySection[wInfo.section.id]) bySection[wInfo.section.id].earned += pts;
        }
      }
    }
    const answerString = qs.map((q) => answers[q.number] || "-").join("");
    return {
      objScore,
      objMax,
      writingEarned,
      writingMax,
      total: objScore + writingEarned,
      totalMax: objMax + writingMax,
      bySection,
      answerString,
      totalCount: qs.length,
    };
  }

  // Leaderboard-facing summary (same field names the leaderboard uses).
  function summarize(g) {
    const part1 = g.bySection.part1 || { earned: 0, max: 20 };
    return {
      totalScore: g.total,
      totalMax: g.totalMax,
      objScore: g.objScore,
      objMax: g.objMax,
      part1Score: part1.earned,
      part1Max: part1.max,
      writingScore: g.writingEarned,
      writingMax: g.writingMax,
    };
  }

  // Inverse of answerString: rebuild the answers map from the answer-card string.
  function answersFromString(paper, answerString) {
    const answers = {};
    getAllObjectiveQuestions(paper).forEach((q, i) => {
      const ch = answerString[i];
      if (ch && ch !== "-") answers[q.number] = ch;
    });
    return answers;
  }

  // Exactly what the server stores as the public handle ("" = invalid).
  function cleanHandle(raw) {
    const s = String(raw || "")
      .replace(/\s+/g, " ")
      .replace(/[\u0000-\u001f\u007f<>]/g, "")
      .trim();
    return Array.from(s).slice(0, HANDLE_MAX).join("").trim();
  }

  function isReservedHandle(handle) {
    return RESERVED_HANDLES.includes(String(handle).toLowerCase());
  }

  return {
    HANDLE_MAX,
    getAllObjectiveQuestions,
    getWritingSubsection,
    gradePaper,
    summarize,
    answersFromString,
    cleanHandle,
    isReservedHandle,
  };
});
