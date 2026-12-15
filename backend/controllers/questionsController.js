import { QUESTIONS } from "../data/questions.js";
import {
  createGroqClient,
  hasGroqApiKey,
  isGroqKeyFormatValid,
  checkGroqConnectivity,
  getGroqModel,
} from "../lib/groqClient.js";
import {
  buildAllowedChapterMap,
  describeAllowedChapters,
  hasChapterRestriction,
  isAllowedQuestion,
} from "../lib/chapterFilters.js";

const groq = createGroqClient();
const groqModel = getGroqModel();

// ─── Chapter catalogue (updated for IIT Foundation) ──────────────────────────
const CHAPTERS = {
  JEE: {
    Physics: [
      "Kinematics",
      "Laws of Motion",
      "Work & Energy",
      "Rotational Motion",
      "Gravitation",
      "Electrostatics",
      "Current Electricity",
      "Magnetism",
      "Electromagnetic Induction",
      "Optics",
      "Modern Physics",
      "Waves",
      "Thermodynamics",
      "Fluid Mechanics",
    ],
    Chemistry: [
      "Atomic Structure",
      "Chemical Bonding",
      "Thermodynamics",
      "Equilibrium",
      "Electrochemistry",
      "Organic Mechanisms",
      "Hydrocarbons",
      "Alcohols & Ethers",
      "Carbonyl Compounds",
      "p-Block Elements",
      "d-Block Elements",
      "Periodic Table",
      "Coordination Compounds",
      "Surface Chemistry",
    ],
    Mathematics: [
      "Limits & Continuity",
      "Differentiation",
      "Integration",
      "Differential Equations",
      "Complex Numbers",
      "Probability",
      "Matrices & Determinants",
      "Vectors",
      "3D Geometry",
      "Parabola & Conics",
      "Permutations & Combinations",
      "Binomial Theorem",
      "Sequences & Series",
      "Trigonometry",
    ],
  },
  NEET: {
    Physics: [
      "Kinematics",
      "Laws of Motion",
      "Work & Energy",
      "Rotational Motion",
      "Electrostatics",
      "Current Electricity",
      "Magnetism",
      "Waves",
      "Modern Physics",
      "Optics",
      "Thermodynamics",
    ],
    Chemistry: [
      "Atomic Structure",
      "Chemical Bonding",
      "Thermodynamics",
      "Equilibrium",
      "Electrochemistry",
      "Organic Chemistry",
      "Hydrocarbons",
      "Biomolecules",
      "p-Block Elements",
      "Periodic Table",
    ],
    Biology: [
      "Cell Biology",
      "Biomolecules",
      "Cell Division",
      "Genetics & Inheritance",
      "Molecular Biology",
      "Plant Physiology",
      "Human Physiology - Digestion",
      "Human Physiology - Circulation",
      "Human Physiology - Respiration",
      "Human Physiology - Excretion",
      "Human Physiology - Nervous System",
      "Reproduction",
      "Evolution",
      "Ecology",
      "Biotechnology",
    ],
  },
  IIT_NEET_FOUNDATION: {
    Mathematics: {
      6: [
        "Knowing Our Numbers",
        "Whole Numbers",
        "Playing with Numbers",
        "Basic Geometrical Ideas",
        "Understanding Elementary Shapes",
        "Integers",
        "Fractions",
        "Decimals",
        "Data Handling",
        "Mensuration",
        "Algebra",
        "Ratio and Proportion",
        "Symmetry",
        "Practical Geometry",
      ],
      7: [
        "Integers",
        "Fractions and Decimals",
        "Data Handling",
        "Simple Equations",
        "Lines and Angles",
        "The Triangle and Its Properties",
        "Congruence of Triangles",
        "Comparing Quantities",
        "Rational Numbers",
        "Practical Geometry",
        "Perimeter and Area",
        "Algebraic Expressions",
        "Exponents and Powers",
        "Symmetry",
        "Visualizing Solid Shapes",
      ],
      8: [
        "Rational Numbers",
        "Linear Equations in One Variable",
        "Understanding Quadrilaterals",
        "Practical Geometry",
        "Data Handling",
        "Squares and Square Roots",
        "Cubes and Cube Roots",
        "Comparing Quantities",
        "Algebraic Expressions and Identities",
        "Visualizing Solid Shapes",
        "Mensuration",
        "Exponents and Powers",
        "Direct and Inverse Proportions",
        "Factorization",
        "Introduction to Graphs",
        "Playing with Numbers",
      ],
      9: [
        "Number Systems",
        "Polynomials",
        "Coordinate Geometry",
        "Linear Equations in Two Variables",
        "Introduction to Euclid's Geometry",
        "Lines and Angles",
        "Triangles",
        "Quadrilaterals",
        "Circles",
        "Heron's Formula",
        "Surface Areas and Volumes",
        "Statistics",
        "Probability",
      ],
      10: [
        "Real Numbers",
        "Polynomials",
        "Pair of Linear Equations in Two Variables",
        "Quadratic Equations",
        "Arithmetic Progressions",
        "Triangles",
        "Coordinate Geometry",
        "Introduction to Trigonometry",
        "Some Applications of Trigonometry",
        "Circles",
        "Constructions",
        "Areas Related to Circles",
        "Surface Areas and Volumes",
        "Statistics",
        "Probability",
      ],
    },
    Science: {
      6: [
        "Food: Where Does It Come From?",
        "Components of Food",
        "Fibre to Fabric",
        "Sorting Materials into Groups",
        "Separation of Substances",
        "Changes Around Us",
        "Getting to Know Plants",
        "Body Movements",
        "The Living Organisms and Their Surroundings",
        "Motion and Measurement of Distances",
        "Light, Shadows and Reflections",
        "Electricity and Circuits",
        "Fun with Magnets",
        "Water",
        "Air Around Us",
        "Garbage In, Garbage Out",
      ],
      7: [
        "Nutrition in Plants",
        "Nutrition in Animals",
        "Fibre to Fabric",
        "Heat",
        "Acids, Bases and Salts",
        "Physical and Chemical Changes",
        "Weather, Climate and Adaptations",
        "Winds, Storms and Cyclones",
        "Soil",
        "Respiration in Organisms",
        "Transportation in Animals and Plants",
        "Reproduction in Plants",
        "Motion and Time",
        "Electric Current and Its Effects",
        "Light",
        "Water: A Precious Resource",
        "Forests: Our Lifeline",
        "Wastewater Story",
      ],
      8: [
        "Crop Production and Management",
        "Microorganisms: Friend and Foe",
        "Synthetic Fibres and Plastics",
        "Materials: Metals and Non-Metals",
        "Coal and Petroleum",
        "Combustion and Flame",
        "Conservation of Plants and Animals",
        "Cell: Structure and Functions",
        "Reproduction in Animals",
        "Reaching the Age of Adolescence",
        "Force and Pressure",
        "Friction",
        "Sound",
        "Chemical Effects of Electric Current",
        "Some Natural Phenomena",
        "Light",
        "Stars and the Solar System",
        "Pollution of Air and Water",
      ],
      9: {
        Physics: [
          "Motion",
          "Force and Laws of Motion",
          "Gravitation",
          "Work and Energy",
          "Sound",
        ],
        Chemistry: [
          "Matter in Our Surroundings",
          "Is Matter Around Us Pure?",
          "Atoms and Molecules",
          "Structure of the Atom",
        ],
        Biology: [
          "The Fundamental Unit of Life",
          "Tissues",
          "Diversity in Living Organisms",
          "Why Do We Fall Ill?",
          "Natural Resources",
          "Improvement in Food Resources",
        ],
      },
      10: {
        Physics: [
          "Light: Reflection and Refraction",
          "Human Eye and Colourful World",
          "Electricity",
          "Magnetic Effects of Electric Current",
          "Sources of Energy",
        ],
        Chemistry: [
          "Chemical Reactions and Equations",
          "Acids, Bases and Salts",
          "Metals and Non-Metals",
          "Carbon and Its Compounds",
          "Periodic Classification of Elements",
        ],
        Biology: [
          "Life Processes",
          "Control and Coordination",
          "How Do Organisms Reproduce?",
          "Heredity and Evolution",
          "Our Environment",
          "Management of Natural Resources",
        ],
      },
    },
  },
};

// ─── Helper to get subjects for IIT Foundation based on class ────────────────
function getIITFoundationSubjects(userClass) {
  const classNum = parseInt(userClass);
  if (classNum >= 9) {
    return ["Mathematics", "Physics", "Chemistry", "Biology"];
  }
  return ["Mathematics", "Science"];
}

// ─── Helper to get chapters for IIT Foundation ───────────────────────────────
function getIITFoundationChapters(subject, userClass) {
  const classNum = parseInt(userClass);

  if (subject === "Mathematics") {
    return CHAPTERS.IIT_NEET_FOUNDATION.Mathematics[userClass] || [];
  }

  if (subject === "Science" && classNum <= 8) {
    return CHAPTERS.IIT_NEET_FOUNDATION.Science[userClass] || [];
  }

  if (
    classNum >= 9 &&
    (subject === "Physics" || subject === "Chemistry" || subject === "Biology")
  ) {
    return CHAPTERS.IIT_NEET_FOUNDATION.Science[userClass]?.[subject] || [];
  }

  return [];
}

// ─── Proficiency → difficulty mapping (adjusted for foundation) ──────────────
function levelToDifficulty(level, exam) {
  if (exam === "IIT_NEET_FOUNDATION") {
    // Gentler difficulty curve for foundation
    if (level >= 80) return "hard";
    if (level >= 50) return "medium";
    return "easy";
  }
  if (level >= 72) return "hard";
  if (level >= 38) return "medium";
  return "easy";
}

function stepDownDifficulty(difficulty) {
  if (difficulty === "hard") return "medium";
  if (difficulty === "medium") return "easy";
  return "easy";
}

// ─── Static fallback helpers with chapter filtering (updated for IIT) ────────
function getFallbackBatch(
  exam,
  subjects,
  count,
  selectedChapters = [],
  usedIds = [],
  userClass = "12",
) {
  const result = [];
  const used = new Set(usedIds);
  const allowedChapters = buildAllowedChapterMap(selectedChapters);
  const perSubject = Math.ceil(count / subjects.length);

  for (const subject of subjects) {
    let pool;

    if (exam === "IIT_NEET_FOUNDATION") {
      // For IIT Foundation, use the embedded questions
      const questionBank = QUESTIONS[exam]?.[subject] || [];
      pool = questionBank
        .map((q) => ({ ...q, subject }))
        .filter(
          (q) => !used.has(q.id) && isAllowedQuestion(q, allowedChapters),
        );
    } else {
      pool = (QUESTIONS[exam]?.[subject] || [])
        .map((q) => ({ ...q, subject }))
        .filter(
          (q) => !used.has(q.id) && isAllowedQuestion(q, allowedChapters),
        );
    }

    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    for (const q of shuffled.slice(0, perSubject)) {
      if (!used.has(q.id)) {
        result.push(q);
        used.add(q.id);
      }
    }
  }
  return result.slice(0, count);
}

function getFallbackNext(
  exam,
  subjects,
  difficulty,
  usedIds,
  selectedChapters = [],
  userClass = "12",
) {
  const used = new Set(usedIds);
  const pool = [];
  const allowedChapters = buildAllowedChapterMap(selectedChapters);

  for (const subject of subjects) {
    let questions;

    if (exam === "IIT_NEET_FOUNDATION") {
      questions = QUESTIONS[exam]?.[subject] || [];
    } else {
      questions = QUESTIONS[exam]?.[subject] || [];
    }

    for (const q of questions) {
      const candidate = { ...q, subject };
      if (!used.has(q.id) && isAllowedQuestion(candidate, allowedChapters)) {
        pool.push(candidate);
      }
    }
  }

  // Try exact difficulty match first, fall back to any remaining
  const byDiff = pool.filter((q) => q.difficulty === difficulty);
  const source = byDiff.length > 0 ? byDiff : pool;
  if (source.length === 0) return null;

  return source[Math.floor(Math.random() * source.length)];
}

// ─── Parse & sanitise AI JSON response ───────────────────────────────────────
function parseQuestions(raw, subjects, selectedChapters = []) {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  // Find the first [ or { to avoid leading prose
  const arrStart = cleaned.indexOf("[");
  const objStart = cleaned.indexOf("{");
  let jsonStr = cleaned;

  if (arrStart !== -1 && (objStart === -1 || arrStart < objStart)) {
    jsonStr = cleaned.slice(arrStart);
  } else if (objStart !== -1) {
    jsonStr = cleaned.slice(objStart);
  }

  try {
    const parsed = JSON.parse(jsonStr);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const allowedChapters = buildAllowedChapterMap(selectedChapters);
    const seenText = new Set();

    return arr
      .map((q, i) => {
        if (
          !q ||
          !q.text ||
          !Array.isArray(q.options) ||
          q.options.length !== 4
        )
          return null;

        const subject = String(q.subject || "").trim();
        const chapter = String(q.chapter || "").trim();
        const difficulty = String(q.difficulty || "")
          .trim()
          .toLowerCase();
        const text = String(q.text).trim();
        const options = q.options.map((o) => String(o).trim());
        const correct = Number(q.correct);
        const optionKeys = options.map((o) =>
          o.toLowerCase().replace(/\s+/g, " ").trim(),
        );
        const textKey = text.toLowerCase().replace(/\s+/g, " ").trim();

        if (!subject || !subjects.includes(subject)) return null;
        if (!chapter) return null;
        if (!["easy", "medium", "hard"].includes(difficulty)) return null;
        if (!Number.isInteger(correct) || correct < 0 || correct > 3)
          return null;
        if (options.some((o) => !o)) return null;
        if (new Set(optionKeys).size !== 4) return null;
        if (seenText.has(textKey)) return null;

        const question = {
          id: q.id || `ai_${Date.now()}_${i}`,
          subject,
          chapter,
          difficulty,
          text,
          options,
          correct,
          hint:
            q.hint ||
            "Think carefully about the core concept behind this question.",
          answerExplanation: q.answerExplanation || q.explanation || "",
        };

        if (!isAllowedQuestion(question, allowedChapters)) return null;

        seenText.add(textKey);
        return question;
      })
      .filter(Boolean);
  } catch (e) {
    console.error("JSON parse error:", e.message);
    return [];
  }
}

// ─── Prompt builders with chapter filtering (updated for IIT Foundation) ─────
function buildBatchPrompt({
  exam,
  subjects,
  count,
  userClass,
  selectedChapters = [],
}) {
  const isFoundation = exam === "IIT_NEET_FOUNDATION";
  const examDisplay = isFoundation ? "IIT Foundation" : exam;

  // Filter subjects to only those that have selected chapters
  const allowedMap = buildAllowedChapterMap(selectedChapters);
  const activeSubjects = hasChapterRestriction(allowedMap)
    ? subjects.filter((s) => allowedMap.has(s))
    : subjects;
  const effectiveSubjects =
    activeSubjects.length > 0 ? activeSubjects : subjects;

  // If the user specified chapters, use those; otherwise fall back to default catalogue
  let subjectChapters;
  if (isFoundation) {
    subjectChapters = effectiveSubjects
      .map((subject) => {
        const chapters = getIITFoundationChapters(subject, userClass);
        return `  ${subject}: ${chapters.slice(0, 8).join(", ")}`;
      })
      .join("\n");
  } else {
    const fallbackChapters = Object.fromEntries(
      effectiveSubjects.map((s) => [
        s,
        (CHAPTERS[exam]?.[s] || []).slice(0, 8),
      ]),
    );
    subjectChapters = describeAllowedChapters(
      effectiveSubjects,
      selectedChapters,
      fallbackChapters,
    );
  }

  const perSubject = Math.ceil(count / effectiveSubjects.length);

  // Build explicit chapter list for strict enforcement
  const chapterList =
    selectedChapters.length > 0
      ? `\nALLOWED CHAPTERS (use ONLY these exact subject-chapter pairs):\n${selectedChapters.map((c) => `  - ${c}`).join("\n")}\n`
      : "";

  const difficultyDistribution = isFoundation
    ? "50% easy, 35% medium, 15% hard"
    : "40% easy, 45% medium, 15% hard";

  const questionStyle = isFoundation
    ? "Focus on building strong fundamentals. Use simple language and relatable examples."
    : "Match real competitive exam difficulty with actual physics/chemistry/math/biology content.";

  return `You are an expert question setter for ${examDisplay} (Class ${userClass}).

Generate EXACTLY ${count} multiple-choice questions distributed across these subjects and chapters:
${subjectChapters}
${chapterList}
Target: ~${perSubject} questions per subject.
Difficulty distribution: ${difficultyDistribution}.

OUTPUT FORMAT — a JSON array, nothing else:
[
  {
    "id": "q1",
    "subject": "${effectiveSubjects[0]}",
    "chapter": "example chapter",
    "difficulty": "medium",
    "text": "Full question text with numerical values and units where applicable",
    "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
    "correct": 1,
    "hint": "Brief hint pointing to the key concept or formula",
    "answerExplanation": "Brief explanation proving why the correct option is right"
  }
]

STRICT RULES:
- CRITICAL: Use ONLY the listed selected subject/chapter pairs above. Do NOT generate questions from any other subject or chapter.
- The "subject" field MUST be one of: ${effectiveSubjects.join(", ")}
- The "chapter" field MUST exactly match one of the chapters listed above for that subject
- "correct" MUST be a 0-indexed integer (0=A, 1=B, 2=C, 3=D)
- Exactly one option must be correct and the answer key must point to it
- All 4 options must be PLAUSIBLE — no obviously wrong distractors
- All 4 options must be unique
- Each option on a single line, plain text only
- ${questionStyle}
- No repeated questions; vary chapters across subjects

Return ONLY the JSON array. No markdown fences, no explanation text.`;
}

function buildNextPrompt({
  exam,
  subjects,
  userClass,
  level,
  difficulty,
  weakTopics,
  strongTopics,
  selectedChapters = [],
}) {
  const isFoundation = exam === "IIT_NEET_FOUNDATION";
  const examDisplay = isFoundation ? "IIT Foundation" : exam;

  const levelLabel = isFoundation
    ? level < 50
      ? "beginner"
      : level < 80
        ? "intermediate"
        : "advanced"
    : level < 38
      ? "beginner"
      : level < 72
        ? "intermediate"
        : "advanced";

  const difficultyGuidance = {
    easy: isFoundation
      ? "Test basic recall, simple definitions, and direct application of fundamental concepts."
      : "Test fundamental definitions, basic formula recall, and direct concept application.",
    medium: isFoundation
      ? "Require 1–2 step reasoning with simple calculations or concept application."
      : "Require 1–2 step formula application with given numerical values.",
    hard: isFoundation
      ? "Demand multi-step reasoning with deeper conceptual understanding."
      : "Demand multi-step reasoning, derivation, or deep conceptual understanding.",
  }[difficulty];

  // Filter subjects to only those with selected chapters
  const allowedMap = buildAllowedChapterMap(selectedChapters);
  const activeSubjects = hasChapterRestriction(allowedMap)
    ? subjects.filter((s) => allowedMap.has(s))
    : subjects;
  const effectiveSubjects =
    activeSubjects.length > 0 ? activeSubjects : subjects;

  let chapterList;
  if (isFoundation) {
    const chapterEntries =
      selectedChapters.length > 0
        ? selectedChapters
        : effectiveSubjects.flatMap((subject) =>
            getIITFoundationChapters(subject, userClass).map(
              (ch) => `${subject}: ${ch}`,
            ),
          );
    chapterList = `ALLOWED CHAPTERS (pick ONLY from these exact subject-chapter pairs):\n${chapterEntries
      .slice(0, 20)
      .map((c) => `  - ${c}`)
      .join("\n")}`;
  } else {
    chapterList =
      selectedChapters.length > 0
        ? `ALLOWED CHAPTERS (pick ONLY from these exact subject-chapter pairs):\n${selectedChapters.map((c) => `  - ${c}`).join("\n")}`
        : "";
  }

  const topicGuidance = [
    chapterList,
    weakTopics.length > 0 &&
      `PRIORITISE these topics (student is weak here): ${weakTopics.join(", ")}.`,
    strongTopics.length > 0 &&
      `AVOID trivial questions on these (student is strong): ${strongTopics.join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n");

  return `You are an adaptive question engine for ${examDisplay} (Class ${userClass}).

Student profile:
  Proficiency: ${level}/100 (${levelLabel})
  Required difficulty: ${difficulty}
  Subjects available: ${effectiveSubjects.join(", ")}

${topicGuidance}

Difficulty guidance: ${difficultyGuidance}

Generate ONE question that best challenges this student at their current level.

OUTPUT FORMAT — a single JSON object, nothing else:
{
  "id": "ai_next_${Date.now()}",
  "subject": "${effectiveSubjects[0]}",
  "chapter": "example chapter",
  "difficulty": "${difficulty}",
  "text": "Full question text here",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correct": 2,
  "hint": "The key is...",
  "answerExplanation": "Brief explanation proving why the correct option is right"
}

RULES:
- CRITICAL: The "subject" MUST be one of: ${effectiveSubjects.join(", ")}
- CRITICAL: The "chapter" MUST exactly match one of the allowed chapters listed above. Do NOT use any other chapter.
- Strictly match the "${difficulty}" difficulty level
- "correct" is 0-indexed (0=A, 1=B, 2=C, 3=D)
- Exactly one option must be correct and all options must be unique
- All 4 options must be numerically or conceptually plausible
- ${isFoundation ? "Foundation-level appropriate content only" : `Real ${examDisplay}-standard content only`}

Return ONLY the JSON object. No markdown, no prose.`;
}

// ─── POST /api/questions/generate ────────────────────────────────────────────
const generate = async (req, res, next) => {
  try {
    const {
      exam,
      subjects,
      count = 5,
      userClass = "12",
      selectedChapters = [],
    } = req.body;

    if (!exam || !Array.isArray(subjects) || subjects.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "exam and subjects are required" });
    }

    // Validate exam type
    if (!["JEE", "NEET", "IIT_NEET_FOUNDATION"].includes(exam)) {
      return res.status(400).json({
        success: false,
        message: "exam must be JEE, NEET, or IIT_NEET_FOUNDATION",
      });
    }

    const safeCount = Math.min(Math.max(Number(count) || 5, 3), 20);
    const allowedChapters = buildAllowedChapterMap(selectedChapters);

    // For IIT Foundation, validate that selected chapters exist for the class
    if (exam === "IIT_NEET_FOUNDATION") {
      const validSubjects = getIITFoundationSubjects(userClass);
      const invalidSubjects = subjects.filter(
        (s) => !validSubjects.includes(s),
      );
      if (invalidSubjects.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid subjects for Class ${userClass}: ${invalidSubjects.join(", ")}. Valid subjects: ${validSubjects.join(", ")}`,
        });
      }
    }

    try {
      if (!groq) throw new Error("Groq client unavailable");

      // For IIT Foundation, use a lower temperature for more consistent foundation-level questions
      const temperature = exam === "IIT_NEET_FOUNDATION" ? 0.3 : 0.35;

      const response = await groq.chat.completions.create({
        model: groqModel,
        max_tokens: 4096,
        temperature: temperature,
        messages: [
          {
            role: "system",
            content:
              exam === "IIT_NEET_FOUNDATION"
                ? "You are a friendly IIT Foundation course teacher. Generate age-appropriate, foundational questions that build strong conceptual understanding. Use simple language and relatable examples."
                : "You are a precise JSON generator. Output ONLY valid JSON — no markdown, no code fences, no commentary before or after.",
          },
          {
            role: "user",
            content: buildBatchPrompt({
              exam,
              subjects,
              count: safeCount,
              userClass,
              selectedChapters,
            }),
          },
        ],
      });

      const raw = response.choices[0]?.message?.content?.trim() || "";
      let questions = parseQuestions(raw, subjects, selectedChapters);

      // If AI returned too few valid questions, top up from fallback
      if (questions.length < safeCount) {
        const topUp = getFallbackBatch(
          exam,
          subjects,
          safeCount - questions.length,
          selectedChapters,
          questions.map((q) => q.id),
          userClass,
        );
        questions.push(...topUp);
      }

      if (questions.length < 2) {
        throw new Error(
          `Only ${questions.length} valid questions in AI response`,
        );
      }

      console.log(
        `✅ AI generated ${questions.length} batch questions for ${exam}`,
      );
      return res.json({
        success: true,
        questions,
        source: "ai",
        count: questions.length,
      });
    } catch (aiErr) {
      console.warn(
        `⚠️ AI batch failed (${aiErr.message}), serving static fallback`,
      );
      const questions = getFallbackBatch(
        exam,
        subjects,
        safeCount,
        selectedChapters,
        [],
        userClass,
      );

      if (hasChapterRestriction(allowedChapters) && questions.length === 0) {
        return res.status(404).json({
          success: false,
          message: "No questions available for the selected topics.",
        });
      }

      return res.json({
        success: true,
        questions,
        source: "fallback",
        count: questions.length,
      });
    }
  } catch (err) {
    next(err);
  }
};

// ─── POST /api/questions/next ─────────────────────────────────────────────────
const next = async (req, res, next) => {
  try {
    const {
      exam,
      subjects,
      userClass = "12",
      level = 50,
      usedIds = [],
      selectedChapters = [],
      lastAnswerCorrect,
      lastQuestionDifficulty,
      weakTopics = [],
      strongTopics = [],
    } = req.body;

    if (!exam || !Array.isArray(subjects) || subjects.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "exam and subjects are required" });
    }

    // Validate exam type
    if (!["JEE", "NEET", "IIT_NEET_FOUNDATION"].includes(exam)) {
      return res.status(400).json({
        success: false,
        message: "exam must be JEE, NEET, or IIT_NEET_FOUNDATION",
      });
    }

    const difficulty =
      lastAnswerCorrect === false
        ? stepDownDifficulty(lastQuestionDifficulty)
        : levelToDifficulty(Number(level), exam);

    try {
      if (!groq) throw new Error("Groq client unavailable");

      const temperature = exam === "IIT_NEET_FOUNDATION" ? 0.4 : 0.45;

      const response = await groq.chat.completions.create({
        model: groqModel,
        max_tokens: 700,
        temperature: temperature,
        messages: [
          {
            role: "system",
            content:
              exam === "IIT_NEET_FOUNDATION"
                ? "You are a friendly IIT Foundation course teacher. Generate ONE age-appropriate foundational question. Output ONLY valid JSON."
                : "You are a precise JSON generator. Output ONLY a single valid JSON object — no markdown, no code fences, no text outside the JSON.",
          },
          {
            role: "user",
            content: buildNextPrompt({
              exam,
              subjects,
              userClass,
              level: Number(level),
              difficulty,
              weakTopics,
              strongTopics,
              selectedChapters,
            }),
          },
        ],
      });

      const raw = response.choices[0]?.message?.content?.trim() || "";
      const parsed = parseQuestions(raw, subjects, selectedChapters);

      if (parsed.length === 0) {
        throw new Error("No valid question in AI response");
      }

      // Deduplicate: regenerate if AI returned a question with a known ID (rare but possible)
      const unique = parsed.find((q) => !usedIds.includes(q.id));
      if (!unique) throw new Error("AI returned only used questions");

      console.log(
        `✅ AI adaptive question — exam:${exam} level:${level} → difficulty:${difficulty} (${unique.subject}/${unique.chapter})`,
      );
      return res.json({
        success: true,
        question: unique,
        difficulty,
        source: "ai",
      });
    } catch (aiErr) {
      console.warn(
        `⚠️ AI next-question failed (${aiErr.message}), serving static fallback`,
      );
      const q = getFallbackNext(
        exam,
        subjects,
        difficulty,
        usedIds,
        selectedChapters,
        userClass,
      );

      if (!q) {
        return res.status(404).json({
          success: false,
          message: "No more questions available for the selected topics.",
        });
      }

      return res.json({
        success: true,
        question: q,
        difficulty,
        source: "fallback",
      });
    }
  } catch (err) {
    next(err);
  }
};

// GET /api/questions/status - checks Groq/API key status for UI diagnostics
const status = async (req, res, next) => {
  try {
    const connectivity = await checkGroqConnectivity();
    return res.json({
      success: true,
      groq: {
        configured: hasGroqApiKey(),
        keyFormatValid: isGroqKeyFormatValid(),
        reachable: connectivity.ok,
        message: connectivity.message,
      },
    });
  } catch (err) {
    next(err);
  }
};

const generateFoundation = async (req, res, next) => {
  try {
    const {
      subjects,
      count = 10,
      userClass = "6",
      selectedChapters = [],
      difficulty = "mixed", // easy, medium, hard, mixed
    } = req.body;

    if (!Array.isArray(subjects) || subjects.length === 0) {
      return res.status(400).json({
        success: false,
        message: "subjects array is required",
      });
    }

    // Validate class is within foundation range
    const validClasses = ["6", "7", "8", "9", "10"];
    if (!validClasses.includes(userClass)) {
      return res.status(400).json({
        success: false,
        message: "userClass must be one of: 6, 7, 8, 9, 10",
      });
    }

    // Validate subjects based on class
    const validSubjects = userClass >= "9" 
      ? ["Mathematics", "Physics", "Chemistry", "Biology"]
      : ["Mathematics", "Science"];
    
    const invalidSubjects = subjects.filter(s => !validSubjects.includes(s));
    if (invalidSubjects.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid subjects for Class ${userClass}. Valid subjects: ${validSubjects.join(", ")}`,
      });
    }

    const safeCount = Math.min(Math.max(count, 3), 30);

    // Use fallback questions from the static bank
    const questions = getFallbackBatch(
      "IIT_NEET_FOUNDATION",
      subjects,
      safeCount,
      selectedChapters,
      [],
      userClass,
    );

    if (questions.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No questions available for the selected criteria.",
      });
    }

    // If AI is available, try to enhance with AI-generated questions
    if (groq && hasGroqApiKey()) {
      try {
        const response = await groq.chat.completions.create({
          model: groqModel,
          max_tokens: 4000,
          temperature: 0.3,
          messages: [
            {
              role: "system",
              content: "You are an expert IIT Foundation course teacher. Generate age-appropriate, foundational questions.",
            },
            {
              role: "user",
              content: buildFoundationPrompt({
                subjects,
                count: Math.min(safeCount, 10),
                userClass,
                selectedChapters,
                difficulty,
              }),
            },
          ],
        });

        const raw = response.choices[0]?.message?.content?.trim() || "";
        const aiQuestions = parseQuestions(raw, subjects, selectedChapters);
        
        if (aiQuestions.length > 0) {
          // Merge AI questions with fallback, prioritizing AI
          const merged = [...aiQuestions, ...questions].slice(0, safeCount);
          return res.json({
            success: true,
            questions: merged,
            source: "mixed",
            aiGenerated: aiQuestions.length,
            fallbackUsed: questions.length,
          });
        }
      } catch (aiErr) {
        console.warn("AI foundation generation failed, using fallback only:", aiErr.message);
      }
    }

    return res.json({
      success: true,
      questions,
      source: "fallback",
      count: questions.length,
    });
  } catch (err) {
    next(err);
  }
};

// Helper function for foundation-specific prompt
function buildFoundationPrompt({
  subjects,
  count,
  userClass,
  selectedChapters,
  difficulty,
}) {
  const difficultyGuidance = difficulty === "mixed"
    ? "Mix of 50% easy, 35% medium, 15% hard questions"
    : `All questions should be ${difficulty} difficulty`;
  
  const chapterList = selectedChapters.length > 0
    ? `\nSpecific chapters to focus on:\n${selectedChapters.map(c => `  - ${c}`).join("\n")}\n`
    : "";

  return `You are an expert IIT Foundation course teacher for Class ${userClass}.

Generate ${count} foundation-level multiple-choice questions for:
Subjects: ${subjects.join(", ")}
${chapterList}
${difficultyGuidance}

Requirements:
- Use simple, clear language appropriate for Class ${userClass} students
- Focus on building conceptual understanding
- Include real-life examples where possible
- Each question should have 4 options with exactly one correct answer
- Provide a helpful hint for each question
- Include a brief explanation for the correct answer

Output format (JSON array):
[
  {
    "id": "foundation_1",
    "subject": "subject name",
    "chapter": "chapter name",
    "difficulty": "easy/medium/hard",
    "text": "question text",
    "options": ["option A", "option B", "option C", "option D"],
    "correct": 0,
    "hint": "helpful hint",
    "answerExplanation": "explanation of correct answer"
  }
]

Return ONLY the JSON array, no other text.`;
}

export { generate, next, status, generateFoundation };
