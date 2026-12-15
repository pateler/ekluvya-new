// Groq kept for old endpoints only (decision Q5): this prompt feeds the Groq report in reportController.
export function buildPrompt(assessment) {
  const {
    exam,
    userName,
    userClass,
    correct,
    wrong,
    skipped,
    avgTimeSec,
    level,
    answers,
  } = assessment;
  const total = (correct || 0) + (wrong || 0) + (skipped || 0);
  const scorePct = total > 0 ? Math.round((correct / total) * 100) : 0;

  // Build per-subject accuracy summary
  const subjectMap = {};
  (answers || []).forEach((a) => {
    if (!subjectMap[a.subject])
      subjectMap[a.subject] = { correct: 0, total: 0 };
    subjectMap[a.subject].total++;
    if (a.isCorrect) subjectMap[a.subject].correct++;
  });

  const subjectSummary = Object.entries(subjectMap)
    .map(([subj, stats]) => {
      const pct =
        stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
      return `${subj}: ${pct}% (${stats.correct}/${stats.total})`;
    })
    .join(", ");

  // Wrong items (not skipped, not correct)
  const wrongItems = (answers || [])
    .filter((a) => !a.isCorrect && !a.skipped)
    .map(
      (a) =>
        `• Q: ${a.question} | Chapter: ${a.chapter} | Subject: ${a.subject} | Difficulty: ${a.difficulty} | Time: ${a.timeSec}s`,
    )
    .join("\n");

  // Slow questions (>45s)
  const slowList = (answers || [])
    .filter((a) => a.timeSec > 45)
    .map((a) => `${a.chapter} (${a.timeSec}s)`)
    .join(", ");

  // Get exam display name
  const getExamDisplayName = (examCode) => {
    if (examCode === "IIT_NEET_FOUNDATION") return "IIT Foundation";
    return examCode;
  };

  // Adjust prompt based on exam type
  const isFoundation = exam === "IIT_NEET_FOUNDATION";
  const examDisplayName = getExamDisplayName(exam);

  // Foundation-specific guidance
  const foundationGuidance = isFoundation
    ? `This is a FOUNDATION LEVEL assessment for Class ${userClass}. Focus on building strong fundamentals and conceptual clarity. Use simpler language and emphasize basic concepts.`
    : `This is a ${examDisplayName} assessment. Focus on competitive exam preparation and advanced concepts.`;

  return `You are the AI tutor here at Ekluvya - India's leading K-12 learning platform. You speak like a sharp, encouraging Indian coach. Be specific to this student's actual performance - never give generic advice.

${foundationGuidance}

Student: ${userName}, Class: ${userClass}, Exam: ${examDisplayName}
Score: ${scorePct}% | Correct: ${correct} | Wrong: ${wrong} | Skipped: ${skipped}
Average time per question: ${avgTimeSec}s
Subject accuracy: ${subjectSummary || "N/A"}

Questions answered INCORRECTLY:
${wrongItems || "(All correct - excellent!)"}

Questions where student was slow (>45s):
${slowList || "None"}

Adaptive proficiency level reached: ${level}%

SECTION 1: DIAGNOSTIC INSIGHTS
Write exactly 5 bullet insights using • as bullet character. Each insight 2-3 sentences. Be highly specific - reference actual chapter names and question topics from the wrong answers above. Cover:
1. Main conceptual gap identified (which chapter/topic and why)
2. Careless mistakes vs genuine knowledge gaps (look at time taken as a signal)
3. What the student did well (be specific)
4. Time management pattern observed
5. One actionable micro-tip for the next 48 hours specific to their weak area

Then output this exact separator on its own line: ---PLAN---

SECTION 2: ${isFoundation ? "FOUNDATION BUILDING" : "4-WEEK STUDY PLAN"}
Generate a personalised ${
    isFoundation ? "foundation building" : "study"
  } plan based on their ACTUAL weak chapters. Format exactly like this:

${
  isFoundation
    ? `WEEK 1 | Concept Clarity
- [specific foundational task referencing their weak chapter]
- [specific task with examples]
- [specific practice task]

WEEK 2 | Practice & Application
- [specific task]
- [specific task]
- [specific task]

WEEK 3 | Problem Solving
- [specific task]
- [specific task]

WEEK 4 | Revision & Assessment
- [specific task]
- [specific task]`
    : `WEEK 1 | Foundation
- [specific task referencing their weak chapter]
- [specific task]
- [specific task]

WEEK 2 | Targeted Practice
- [specific task]
- [specific task]
- [specific task]

WEEK 3 | Mock Tests
- [specific task]
- [specific task]

WEEK 4 | Revision Sprint
- [specific task]
- [specific task]`
}`;
}
