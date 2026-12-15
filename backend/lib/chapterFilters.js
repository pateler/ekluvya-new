// Bidirectional aliases: maps UI chapter names ↔ AI/server chapter names
// so that isAllowedQuestion can match regardless of which variant is used.
export const CHAPTER_ALIASES = {
  // Physics
  "Work, Energy & Power": "Work & Energy",
  "Work & Energy": "Work & Energy",
  "Oscillations & Waves": "Waves",
  Oscillations: "Waves",
  "Magnetism & Magnetic Effects": "Magnetism",
  "Magnetism & Magnetic Effects of Current": "Magnetism",
  "Magnetic Effects of Current": "Magnetism",
  "Electromagnetic Induction & AC": "Electromagnetic Induction",
  "Electromagnetic Induction and AC": "Electromagnetic Induction",
  "EMI & AC": "Electromagnetic Induction",
  "Ray Optics": "Ray Optics",
  "Wave Optics": "Wave Optics",
  Optics: "Optics",
  "Geometrical Optics": "Ray Optics",
  "Properties of Matter": "Fluid Mechanics",
  "Thermal Physics": "Thermodynamics",
  "Heat & Thermodynamics": "Thermodynamics",
  "Semiconductor Devices": "Modern Physics",
  Semiconductors: "Modern Physics",

  // Chemistry
  "Periodic Table & Properties": "Periodic Table",
  "Chemical Equilibrium": "Equilibrium",
  "Ionic Equilibrium & Electrochemistry": "Electrochemistry",
  "Ionic Equilibrium": "Electrochemistry",
  "Chemical Kinetics": "Chemical Kinetics",
  "Organic Chemistry Basics": "Organic Chemistry",
  "Organic Mechanisms": "Organic Chemistry",
  "Organic Chemistry - Mechanisms": "Organic Chemistry",
  "Haloalkanes & Haloarenes": "Haloalkanes & Haloarenes",
  "Alcohols, Phenols & Ethers": "Alcohols & Ethers",
  "Alcohols Phenols & Ethers": "Alcohols & Ethers",
  "Carbonyl Compounds": "Carbonyl Compounds",
  "Aldehydes Ketones & Carboxylic Acids": "Carbonyl Compounds",
  "Coordination Compounds": "Coordination Compounds",
  "Surface Chemistry": "Surface Chemistry",
  "d & f-Block Elements": "d-Block Elements",
  "d and f Block Elements": "d-Block Elements",
  "Polymers & Chemistry in Everyday Life": "Polymers",

  // Mathematics
  "Matrices & Determinants": "Matrices & Determinants",
  Matrices: "Matrices & Determinants",
  Determinants: "Matrices & Determinants",
  "Parabola, Ellipse & Hyperbola": "Parabola & Conics",
  "Conic Sections": "Parabola & Conics",
  "Parabola & Conics": "Parabola & Conics",
  "Straight Lines & Circles": "Straight Lines & Circles",
  "Sequences & Series": "Sequences & Series",
  "Limits & Continuity": "Limits & Continuity",
  "Applications of Derivatives": "Differentiation",

  // Biology
  "Cell Structure & Organelles": "Cell Biology",
  "Cell Biology": "Cell Biology",
  "Genetics & Mendelian Inheritance": "Genetics & Inheritance",
  "Genetics & Inheritance": "Genetics & Inheritance",
  "Chromosomal Theory & Variations": "Genetics & Inheritance",
  "Molecular Basis of Inheritance": "Molecular Biology",
  "Molecular Biology": "Molecular Biology",
  "Body Fluids & Circulation": "Human Physiology - Circulation",
  "Human Physiology — Circulation": "Human Physiology - Circulation",
  "Digestion & Absorption": "Human Physiology - Digestion",
  "Human Physiology — Digestion": "Human Physiology - Digestion",
  "Breathing & Gas Exchange": "Human Physiology - Respiration",
  "Human Physiology — Respiration": "Human Physiology - Respiration",
  Excretion: "Human Physiology - Excretion",
  "Human Physiology — Excretion": "Human Physiology - Excretion",
  "Nervous System & Sense Organs": "Human Physiology - Nervous System",
  "Human Physiology — Nervous System": "Human Physiology - Nervous System",
  "Chemical Coordination (Hormones)": "Chemical Coordination",
  "Locomotion & Movement": "Locomotion & Movement",
  Ecosystem: "Ecology",
  "Biodiversity & Conservation": "Biodiversity & Conservation",
  "Environmental Issues": "Environmental Issues",
  "Biotechnology: Principles & Applications": "Biotechnology",
  Biotechnology: "Biotechnology",
  "Plant Kingdom": "Plant Kingdom",
  "Animal Kingdom": "Animal Kingdom",
  "Morphology of Flowering Plants": "Morphology of Flowering Plants",
  "Anatomy of Flowering Plants": "Anatomy of Flowering Plants",
  "Transport in Plants": "Transport in Plants",
  "Mineral Nutrition": "Mineral Nutrition",
  Photosynthesis: "Photosynthesis",
  "Respiration in Plants": "Respiration in Plants",
  "Plant Growth & Development": "Plant Growth & Development",
  "Reproduction in Organisms": "Reproduction",
  "Sexual Reproduction in Flowering Plants": "Reproduction",
  "Human Reproduction": "Reproduction",
  "Reproductive Health": "Reproduction",
  Evolution: "Evolution",

  // IIT Foundation - Science (Classes 6-8)
  "Components of Food": "Components of Food",
  "Separation of Substances": "Separation of Substances",
  "Motion and Measurement": "Motion and Measurement",
  "Electricity and Circuits": "Electricity and Circuits",
  "Nutrition in Plants": "Nutrition in Plants",
  "Nutrition in Animals": "Nutrition in Animals",
  "Acids, Bases and Salts": "Acids Bases and Salts",
  "Acids Bases and Salts": "Acids Bases and Salts",
  Heat: "Heat",
  Microorganisms: "Microorganisms",
  "Force and Pressure": "Force and Pressure",
  Sound: "Sound",
  Motion: "Motion",
  "Force and Laws of Motion": "Force and Laws of Motion",
  "Atoms and Molecules": "Atoms and Molecules",
  Tissues: "Tissues",
  "Light: Reflection and Refraction": "Light",
  Light: "Light",
  Electricity: "Electricity",
  "Chemical Reactions and Equations": "Chemical Reactions",
  "Chemical Reactions": "Chemical Reactions",
  "Life Processes": "Life Processes",

  // IIT Foundation - Mathematics (Classes 6-10)
  "Knowing Our Numbers": "Knowing Our Numbers",
  "Playing with Numbers": "Playing with Numbers",
  Fractions: "Fractions",
  Decimals: "Decimals",
  Algebra: "Algebra",
  Mensuration: "Mensuration",
  "Ratio and Proportion": "Ratio and Proportion",
  Integers: "Integers",
  "Simple Equations": "Simple Equations",
  "Lines and Angles": "Lines and Angles",
  "Perimeter and Area": "Perimeter and Area",
  "Exponents and Powers": "Exponents and Powers",
  "Linear Equations in One Variable": "Linear Equations",
  "Linear Equations": "Linear Equations",
  Quadrilaterals: "Quadrilaterals",
  "Data Handling": "Data Handling",
  "Number Systems": "Number Systems",
  Polynomials: "Polynomials",
  "Coordinate Geometry": "Coordinate Geometry",
  Triangles: "Triangles",
  "Quadratic Equations": "Quadratic Equations",
  Trigonometry: "Trigonometry",
  Circles: "Circles",
  Statistics: "Statistics",
  "Real Numbers": "Real Numbers",
  "Pair of Linear Equations in Two Variables":
    "Linear Equations in Two Variables",
  "Arithmetic Progressions": "Arithmetic Progressions",
  "Introduction to Trigonometry": "Trigonometry",
  "Some Applications of Trigonometry": "Trigonometry",
  "Areas Related to Circles": "Circles",
  "Surface Areas and Volumes": "Surface Areas and Volumes",
};

/**
 * Normalizes a chapter name by applying alias mapping
 * @param {string} chapter - The chapter name to normalize
 * @returns {string} Normalized chapter name
 */
export function normalizeChapterName(chapter) {
  const name = String(chapter || "").trim();
  return CHAPTER_ALIASES[name] || name;
}

/**
 * Creates a normalized key for a chapter for comparison
 * @param {string} chapter - The chapter name to create a key for
 * @returns {string} Normalized key
 */
export function chapterKey(chapter) {
  return normalizeChapterName(chapter)
    .toLowerCase()
    .replace(/[\u2012\u2013\u2014\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses a selected chapter entry in format "subject: chapter"
 * @param {string} entry - The entry string to parse
 * @returns {object|null} Parsed object with subject and chapter, or null if invalid
 */
export function parseSelectedChapterEntry(entry) {
  const value = String(entry || "").trim();
  const separator = value.indexOf(":");
  if (separator === -1) return null;

  const subject = value.slice(0, separator).trim();
  const chapter = value.slice(separator + 1).trim();
  if (!subject || !chapter) return null;

  return { subject, chapter };
}

/**
 * Builds a map of allowed chapters from selected chapters array
 * @param {string[]} selectedChapters - Array of "subject: chapter" strings
 * @returns {Map} Map of subject -> Set of allowed chapter keys
 */
export function buildAllowedChapterMap(selectedChapters = []) {
  const allowed = new Map();

  for (const entry of selectedChapters || []) {
    const parsed = parseSelectedChapterEntry(entry);
    if (!parsed) continue;

    if (!allowed.has(parsed.subject)) allowed.set(parsed.subject, new Set());
    allowed.get(parsed.subject).add(chapterKey(parsed.chapter));
  }

  return allowed;
}

/**
 * Checks if there are any chapter restrictions
 * @param {Map} allowedMap - The allowed chapters map
 * @returns {boolean} True if there are restrictions
 */
export function hasChapterRestriction(allowedMap) {
  return allowedMap instanceof Map && allowedMap.size > 0;
}

/**
 * Checks if a question is allowed based on selected chapters
 * @param {object} q - The question object with subject and chapter
 * @param {Map} allowedMap - The allowed chapters map
 * @returns {boolean} True if the question is allowed
 */
export function isAllowedQuestion(q, allowedMap) {
  if (!hasChapterRestriction(allowedMap)) return true;
  if (!q || !q.subject || !q.chapter) return false;

  const allowedForSubject = allowedMap.get(q.subject);
  if (!allowedForSubject || allowedForSubject.size === 0) return false;

  const key = chapterKey(q.chapter);

  // Exact match (after alias normalization)
  if (allowedForSubject.has(key)) return true;

  // Fuzzy fallback: check if any allowed chapter contains or is contained by this chapter name
  for (const allowed of allowedForSubject) {
    if (key.includes(allowed) || allowed.includes(key)) return true;
  }

  return false;
}

/**
 * Describes allowed chapters for display in prompts
 * @param {string[]} subjects - List of subjects
 * @param {string[]} selectedChapters - Array of selected chapters
 * @param {object} fallbackChapters - Fallback chapters object
 * @returns {string} Formatted string of allowed chapters
 */
export function describeAllowedChapters(
  subjects,
  selectedChapters = [],
  fallbackChapters = {},
) {
  const allowed = buildAllowedChapterMap(selectedChapters);

  return subjects
    .map((subject) => {
      const selectedForSubject = (selectedChapters || [])
        .map(parseSelectedChapterEntry)
        .filter((item) => item && item.subject === subject)
        .map((item) => item.chapter);

      const chapters =
        selectedForSubject.length > 0
          ? selectedForSubject
          : fallbackChapters[subject] || [];

      const exactOnly = hasChapterRestriction(allowed)
        ? " (only these selected chapters)"
        : "";

      return `  ${subject}: ${chapters.join(", ")}${exactOnly}`;
    })
    .join("\n");
}

// Default export for backward compatibility
export default {
  CHAPTER_ALIASES,
  buildAllowedChapterMap,
  chapterKey,
  describeAllowedChapters,
  hasChapterRestriction,
  isAllowedQuestion,
  normalizeChapterName,
  parseSelectedChapterEntry,
};
