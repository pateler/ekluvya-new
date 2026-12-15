// new file (D7). Text checks shared by AI prompts / answers and user-written content
// (doubts, answers, reviews, notes shared with groups, group names). Rules only, no network call.
//   checkPromptSafety  - same rules and messages as /server services/ai/safety.ts
//   checkChildSafety   - extra rules for learners: no sharing of phone numbers / e-mails / addresses
//   moderateText       - verdict for stored user content: approved | pending (human review) | rejected
const BLOCKED_PATTERNS = [
  /\b(suicide|self-harm|kill myself|porn|xxx|nude|nsfw|bomb|weapon|hack password|cheat sheet|leak exam paper)\b/i,
];

const OFF_SYLLABUS_PATTERNS = [/\b(crypto trading|stock tip|betting|gambling|celebrity gossip)\b/i];

// Contact details a child should not post or be asked for.
const CONTACT_PATTERNS = [
  /(?<!\d)(?:\+?91[-\s]?)?[6-9]\d{9}(?!\d)/, // Indian mobile
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, // e-mail
  /\b(my|home)\s+address\b|\bwhere\s+do\s+you\s+live\b|\bmeet\s+(me|up)\b/i,
];

const ABUSE_PATTERNS = [/\b(idiot|stupid|moron|loser|shut up|hate you)\b/i];

const UNSAFE_MESSAGE =
  "I cannot help with that request. I am here to help safely with your school, CBSE/ICSE, JEE, or NEET studies.";

export function checkPromptSafety(input) {
  const text = String(input || "").trim();
  if (!text) {
    return {
      allowed: false,
      reason: "off_syllabus",
      refusalMessage: "Please enter a subject question or topic from your syllabus.",
    };
  }
  if (BLOCKED_PATTERNS.some((re) => re.test(text))) {
    return { allowed: false, reason: "unsafe", refusalMessage: UNSAFE_MESSAGE };
  }
  if (OFF_SYLLABUS_PATTERNS.some((re) => re.test(text))) {
    return {
      allowed: false,
      reason: "off_syllabus",
      refusalMessage:
        "That looks outside your academic syllabus. Ask me a Maths, Physics, Chemistry, Biology, or English question!",
    };
  }
  return { allowed: true };
}

export function checkChildSafety(input) {
  const text = String(input || "");
  if (CONTACT_PATTERNS.some((re) => re.test(text))) {
    return {
      allowed: false,
      reason: "personal_info",
      refusalMessage: "Please don't share phone numbers, e-mails or addresses here. Keep it about your studies!",
    };
  }
  return { allowed: true };
}

// Prompt + child-safety in one call, for learner-facing AI features.
export function checkLearnerInput(input) {
  const safety = checkPromptSafety(input);
  return safety.allowed ? checkChildSafety(input) : safety;
}

// Model answers are checked too: a refusal replaces anything that trips the blocked list.
export function sanitizeModelOutput(text) {
  const value = String(text || "");
  return BLOCKED_PATTERNS.some((re) => re.test(value)) ? UNSAFE_MESSAGE : value;
}

/**
 * Verdict for user-generated content that other learners will see.
 * @returns {{ status: "approved"|"pending"|"rejected", reason?: string }}
 */
export function moderateText(input) {
  const text = String(input || "").trim();
  if (!text) return { status: "rejected", reason: "empty" };
  if (BLOCKED_PATTERNS.some((re) => re.test(text))) return { status: "rejected", reason: "unsafe" };
  if (CONTACT_PATTERNS.some((re) => re.test(text))) return { status: "rejected", reason: "personal_info" };
  if (ABUSE_PATTERNS.some((re) => re.test(text))) return { status: "pending", reason: "abuse" };
  if (/(https?:\/\/|www\.)/i.test(text)) return { status: "pending", reason: "link" };
  return { status: "approved" };
}
