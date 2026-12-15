// Groq kept for old endpoints only (decision Q5): questionsController and reportController.
// Every /api/v1 and Phase 6 AI feature uses Gemini through the 5.25 provider stack; do not import this there.
import "./loadEnv.js";
import Groq from "groq-sdk";


let groqClientInstance = null;

export function readGroqApiKey() {
  return (process.env.GROQ_API_KEY || "").trim();
}

export function hasGroqApiKey() {
  const apiKey = readGroqApiKey();
  return apiKey.length > 0;
}

export function isGroqKeyFormatValid() {
  const apiKey = readGroqApiKey();
  if (!apiKey) return false;
  // Updated regex to be more permissive while still validating gsk_ prefix
  return /^gsk_[A-Za-z0-9]{32,}$/.test(apiKey);
}

export function createGroqClient() {
  const apiKey = readGroqApiKey();
  if (!apiKey) {
    console.warn("⚠️ GROQ_API_KEY is not set. AI features will use fallback.");
    return null;
  }

  // Return cached instance if available
  if (groqClientInstance) {
    return groqClientInstance;
  }

  try {
    groqClientInstance = new Groq({ apiKey });
    return groqClientInstance;
  } catch (error) {
    console.error("Failed to create Groq client:", error.message);
    return null;
  }
}

export function getGroqModel() {
  const fromEnv = (process.env.GROQ_MODEL || "").trim();
  // Default to a reliable model if none specified
  return fromEnv || "llama-3.3-70b-versatile";
}

export async function checkGroqConnectivity(timeoutMs = 7000) {
  const apiKey = readGroqApiKey();

  // Check if API key is present
  if (!apiKey) {
    console.warn("Groq connectivity check: No API key found");
    return {
      ok: false,
      configured: false,
      hasKey: false,
      formatValid: false,
      message: "GROQ_API_KEY is missing. Please add it to your .env file.",
    };
  }

  // Check if API key format is valid
  const formatValid = isGroqKeyFormatValid();
  if (!formatValid) {
    console.warn("Groq connectivity check: Invalid API key format");
    return {
      ok: false,
      configured: true,
      hasKey: true,
      formatValid: false,
      message: "GROQ_API_KEY format is invalid. It should start with 'gsk_'.",
    };
  }

  // Create Groq client
  const groq = createGroqClient();
  if (!groq) {
    return {
      ok: false,
      configured: true,
      hasKey: true,
      formatValid: true,
      message: "Groq client could not be created. Check your API key.",
    };
  }

  // Test connectivity with timeout
  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => {
      reject(
        new Error(
          "Groq connectivity check timed out after " + timeoutMs + "ms",
        ),
      );
    }, timeoutMs);
  });

  try {
    const model = getGroqModel();
    console.log(`Testing Groq connectivity with model: ${model}`);

    await Promise.race([
      groq.chat.completions.create({
        model: model,
        max_tokens: 5,
        temperature: 0,
        messages: [{ role: "user", content: "Reply with OK" }],
      }),
      timeoutPromise,
    ]);

    console.log("✅ Groq connectivity check successful");
    return {
      ok: true,
      configured: true,
      hasKey: true,
      formatValid: true,
      reachable: true,
      message: "Groq API is reachable and ready to use.",
    };
  } catch (err) {
    console.error("Groq connectivity check failed:", err.message);
    return {
      ok: false,
      configured: true,
      hasKey: true,
      formatValid: true,
      reachable: false,
      message:
        err?.message ||
        "Groq connectivity failed. Check your internet connection and API key.",
    };
  }
}

// Helper function to check if Groq is available for use
export function isGroqAvailable() {
  return (
    hasGroqApiKey() && isGroqKeyFormatValid() && createGroqClient() !== null
  );
}

// Helper function to get Groq status summary
export function getGroqStatus() {
  const hasKey = hasGroqApiKey();
  const formatValid = isGroqKeyFormatValid();
  const clientExists = createGroqClient() !== null;

  return {
    hasApiKey: hasKey,
    keyFormatValid: formatValid,
    clientInitialized: clientExists,
    model: getGroqModel(),
    isAvailable: hasKey && formatValid && clientExists,
  };
}

// Helper function to generate questions for IIT Foundation
export async function generateIITFoundationQuestions(params) {
  const { subject, classLevel, topics, count = 10 } = params;

  if (!isGroqAvailable()) {
    throw new Error("Groq API is not available");
  }

  const groq = createGroqClient();
  const model = getGroqModel();

  const prompt = `Generate ${count} foundation level ${subject} questions for Class ${classLevel} student.
Topics: ${topics.join(", ")}
Difficulty: Appropriate for foundation level (basic to intermediate)
Question format: Each question should have:
- Text
- 4 options (A, B, C, D)
- Correct answer index (0-3)
- Hint for learning
- Chapter name

Return as JSON array.`;

  try {
    const completion = await groq.chat.completions.create({
      model: model,
      messages: [
        {
          role: "system",
          content:
            "You are a expert IIT Foundation course teacher. Generate age-appropriate foundation level questions.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature: 0.7,
      max_tokens: 2000,
    });

    const response = completion.choices[0]?.message?.content;
    if (response) {
      try {
        // Try to parse JSON response
        const questions = JSON.parse(response);
        return questions;
      } catch (e) {
        console.error("Failed to parse Groq response as JSON:", e);
        return null;
      }
    }
    return null;
  } catch (error) {
    console.error("Error generating IIT Foundation questions:", error);
    throw error;
  }
}
