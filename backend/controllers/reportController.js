import Assessment from "../models/Assessment.js";
import { buildPrompt } from "../lib/buildPrompt.js";
import { createGroqClient, getGroqModel } from "../lib/groqClient.js";

const groq = createGroqClient();
const groqModel = getGroqModel();

function buildFallbackReportText(assessment) {
  const answers = assessment.answers || [];
  const attempted = answers.filter((a) => !a.skipped);
  const subjectStats = {};
  const chapterStats = {};

  for (const a of answers) {
    if (!subjectStats[a.subject])
      subjectStats[a.subject] = { total: 0, correct: 0 };
    subjectStats[a.subject].total += 1;
    if (a.isCorrect) subjectStats[a.subject].correct += 1;

    const chapterKey = `${a.subject} / ${a.chapter}`;
    if (!chapterStats[chapterKey])
      chapterStats[chapterKey] = { total: 0, correct: 0 };
    chapterStats[chapterKey].total += 1;
    if (a.isCorrect) chapterStats[chapterKey].correct += 1;
  }

  const weakChapters = Object.entries(chapterStats)
    .map(([name, s]) => ({
      name,
      pct: Math.round((s.correct / Math.max(s.total, 1)) * 100),
    }))
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 4);

  const strongSubjects = Object.entries(subjectStats)
    .map(([name, s]) => ({
      name,
      pct: Math.round((s.correct / Math.max(s.total, 1)) * 100),
    }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 2);

  const avgAttemptTime =
    attempted.length > 0
      ? Math.round(
          attempted.reduce(
            (sum, a) => sum + (a.timeSec || a.timeSpentSec || 0),
            0,
          ) / attempted.length,
        )
      : 0;

  const insights = [
    `Overall score: ${assessment.scorePct}% with proficiency level ${assessment.level}%.`,
    `Attempted ${attempted.length} of ${answers.length} questions. Average attempt time: ${avgAttemptTime}s.`,
    `Strong areas: ${strongSubjects.length > 0 ? strongSubjects.map((s) => `${s.name} (${s.pct}%)`).join(", ") : "Not enough data yet."}.`,
    `Focus areas: ${weakChapters.length > 0 ? weakChapters.map((c) => `${c.name} (${c.pct}%)`).join(", ") : "Keep practicing mixed chapters."}.`,
  ].join("\n");

  const plan = [
    "Week 1: Revise weak chapters and solve 25 foundational questions daily.",
    "Week 2: Add timed mixed practice sets across all selected subjects.",
    "Week 3: Shift to medium/hard problems from past papers and mock tests.",
    "Week 4: Run full-length timed tests and review every incorrect question deeply.",
  ].join("\n");

  return { insights, plan };
}

async function writeTextChunks(res, fullText) {
  // Send chunks in smaller, more frequent bursts for better streaming feel
  const chunks = fullText.match(/.{1,40}/g) || [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    res.write(`data: ${JSON.stringify({ text: chunk })}\n\n`);
    // Variable delay for more natural reading experience
    const delay = i < chunks.length - 1 ? 25 : 0;
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

const stream = async (req, res) => {
  try {
    console.log(`📡 SSE Stream request received for ID: ${req.params.id}`);

    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) {
      res.writeHead(404, { "Content-Type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ error: "Assessment not found" })}\n\n`,
      );
      res.end();
      return;
    }

    const prompt = buildPrompt(assessment);

    // SSE headers
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Same-origin requests carry no Origin header, and writeHead rejects an undefined value.
      ...(req.headers.origin || process.env.FRONTEND_URL || process.env.PRODUCTION_URL
        ? { "Access-Control-Allow-Origin": req.headers.origin || process.env.FRONTEND_URL || process.env.PRODUCTION_URL }
        : {}),
      "Access-Control-Allow-Credentials": "true",
      "X-Accel-Buffering": "no",
    });

    // Send initial connection message
    res.write(
      `data: ${JSON.stringify({ text: "📊 Analyzing your performance data" })}\n\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 100));

    res.write(
      `data: ${JSON.stringify({ text: "🔍 Calculating subject-wise strengths..." })}\n\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 100));

    res.write(
      `data: ${JSON.stringify({ text: "📈 Identifying improvement areas..." })}\n\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 100));

    let fullResponse = "";
    let hasStreamedContent = false;

    try {
      if (!groq) {
        throw new Error("Groq client unavailable");
      }

      console.log(`🤖 Calling Groq API with model: ${groqModel}`);

      const streamResponse = await groq.chat.completions.create({
        model: groqModel,
        max_tokens: 1500,
        temperature: 0.7,
        messages: [{ role: "user", content: prompt }],
        stream: true,
      });

      let chunkCount = 0;
      let isFirstChunk = true;

      for await (const chunk of streamResponse) {
        const text = chunk.choices[0]?.delta?.content || "";
        if (text) {
          if (isFirstChunk) {
            res.write(
              `data: ${JSON.stringify({ text: "\n✨ AI Analysis:\n\n" })}\n\n`,
            );
            isFirstChunk = false;
          }
          fullResponse += text;
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
          chunkCount++;
          hasStreamedContent = true;
        }
      }

      console.log(`✅ AI streaming completed: ${chunkCount} chunks sent`);

      if (!hasStreamedContent) {
        throw new Error("No content received from AI");
      }
    } catch (aiErr) {
      console.error(`⚠️ AI Error: ${aiErr.message}`);
      console.log(`📋 Using fallback response generation`);

      res.write(
        `data: ${JSON.stringify({ text: "\n⚠️ AI analysis unavailable. Generating report from assessment data...\n\n" })}\n\n`,
      );
      await new Promise((resolve) => setTimeout(resolve, 200));

      const fallback = buildFallbackReportText(assessment);
      const combined = `${fallback.insights}\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n📚 PERSONALIZED STUDY PLAN\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n${fallback.plan}`;
      await writeTextChunks(res, combined);
    }

    // Send completion signal
    res.write("data: [DONE]\n\n");
    res.end();

    console.log(`✅ SSE stream completed for ${assessment._id}`);
  } catch (err) {
    console.error("❌ Stream error:", err);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      res.end();
    } else {
      try {
        res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
        res.end();
      } catch (writeErr) {
        console.error("Error writing to response:", writeErr);
      }
    }
  }
};

// Non-streaming fallback endpoint
const get = async (req, res) => {
  try {
    console.log(`📋 Non-streaming report request for ID: ${req.params.id}`);

    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) {
      return res.status(404).json({
        success: false,
        message: "Assessment not found",
      });
    }

    const prompt = buildPrompt(assessment);

    try {
      if (!groq) throw new Error("Groq client unavailable");

      const response = await groq.chat.completions.create({
        model: groqModel,
        max_tokens: 1500,
        temperature: 0.7,
        messages: [{ role: "user", content: prompt }],
      });

      const fullText = response.choices[0]?.message?.content || "";

      // Split insights and plan with better regex
      let insights = "";
      let plan = "";

      const planMatch = fullText.match(
        /---PLAN---|SECTION 2: 4-WEEK STUDY PLAN|STUDY PLAN|Personalized Study Plan/i,
      );
      if (planMatch) {
        const splitIndex = fullText.indexOf(planMatch[0]);
        insights = fullText.substring(0, splitIndex).trim();
        plan = fullText.substring(splitIndex + planMatch[0].length).trim();
      } else {
        // If no clear separator, try to split by common patterns
        const lines = fullText.split("\n");
        let planStartIndex = lines.findIndex(
          (line) =>
            line.toLowerCase().includes("week") ||
            line.toLowerCase().includes("study plan") ||
            line.toLowerCase().includes("recommendation"),
        );

        if (planStartIndex !== -1) {
          insights = lines.slice(0, planStartIndex).join("\n").trim();
          plan = lines.slice(planStartIndex).join("\n").trim();
        } else {
          insights = fullText;
          plan =
            "Continue practicing regularly and focus on weak areas identified in your assessment.";
        }
      }

      return res.json({
        success: true,
        insights:
          insights ||
          "Analysis complete. Continue practicing to improve your scores.",
        plan:
          plan || "Focus on regular practice and review of incorrect answers.",
      });
    } catch (aiErr) {
      console.error(`⚠️ AI Error: ${aiErr.message}`);
      const fallback = buildFallbackReportText(assessment);
      return res.json({
        success: true,
        insights: fallback.insights,
        plan: fallback.plan,
      });
    }
  } catch (err) {
    console.error("❌ Get report error:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

export default { stream, get };
