import axios from "axios";
import jwt from "jsonwebtoken";
import { PDFParse } from "pdf-parse";
import ExamResult from "../models/ExamResult.js";
import User from "../models/User.js";


// pdf-parse 2 replaced the pdf(buffer) function with the PDFParse class. A blank-line page
// joiner keeps the text layout parseExamPdf was written against (v1 put "\n\n" between pages, v2
// defaults to a "-- n of total --" marker).
async function pdfText(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText({ pageJoiner: "\n\n" });
    return result.text;
  } finally {
    await parser.destroy();
  }
}

const EXAM_SSO_URLS = {
  mains: "https://ekluvya.onesaz.com/mains",
  neet: "https://ekluvya.onesaz.com/neet",
};

const generateSSOToken = (userData, examType) => {
  const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";
  const studentId = userData._id || userData.id;
  const fullName =
    userData.fullName ||
    userData.first_name ||
    userData.firstName ||
    userData.name ||
    "Student";

  const payload = {
    studentId: studentId.toString(),
    fullName: fullName,
    examType: examType,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 900,
  };

  return jwt.sign(payload, JWT_SECRET);
};

export const getExamSSOUrl = async (req, res) => {
  try {
    let examType = req.params.examType;
    if (!examType) {
      const urlPath = req.originalUrl;
      if (urlPath.includes("/mains")) examType = "mains";
      else if (urlPath.includes("/neet")) examType = "neet";
    }

    const user = req.user;
    if (!user) {
      return res.status(401).json({
        statusCode: 401,
        message: "User not authenticated",
        status: "error",
        error: true,
      });
    }
    if (!examType || !EXAM_SSO_URLS[examType]) {
      return res.status(400).json({
        statusCode: 400,
        message: `Invalid exam type: ${examType}`,
        status: "error",
        error: true,
      });
    }

    const token = generateSSOToken(user, examType);
    const redirectUrl = `${EXAM_SSO_URLS[examType]}?token=${token}`;

    return res.status(200).json({
      statusCode: 200,
      message: "exam_sso_url",
      status: "success",
      response: { redirect_url: redirectUrl },
      error: false,
    });
  } catch (error) {
    return res.status(500).json({
      statusCode: 500,
      message: error.message,
      status: "error",
      error: true,
    });
  }
};

const EXAM_PDF_URLS = {
  "Class 1":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class1/class-1.pdf",
  "Class 2":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class2/class-2.pdf",
  "Class 3":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class3/class-3.pdf",
  "Class 4":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class4/class-4.pdf",
  "Class 5":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class5/class-5.pdf",
  "Class 6":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class6/class-6.pdf",
  "Class 7":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class7/class-7.pdf",
  "Class 8":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class8/class-8.pdf",
  "Class 9":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class9/class-9.pdf",
  "Class 10":
    "https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/examination-pdf/class10/class-10.pdf",
};

const parseExamPdf = (text) => {
  // Normalize whitespace but preserve line breaks for answer key parsing
  const normalizedText = text.replace(/\s+/g, " ").trim();

  // FIXED REGEX: Matches "Section B: Answers", "Section B - Answer Key", etc.
  const keyHeadingMatch = normalizedText.match(
    /Section\s+B\s*[:-]?\s*Answer(s)?(\s+Key)?/i,
  );

  if (!keyHeadingMatch) {
    throw new Error("The exam PDF is missing its answer key section.");
  }

  const questionText = normalizedText.substring(0, keyHeadingMatch.index);
  const keyText = normalizedText
    .substring(keyHeadingMatch.index + keyHeadingMatch[0].length)
    .split(/\bSection\s+[C-Z]\b/i)[0];

  // Parse answers - handles both "1. A" and "1. A 2. D" formats
  const answers = {};
  const answerRegex = /\bQ?(\d{1,3})\s*[.)]\s*\(?([a-dA-D])\)?/gi;

  let match;
  while ((match = answerRegex.exec(keyText)) !== null) {
    const qNum = parseInt(match[1], 10);
    const ansIndex = match[2].toLowerCase().charCodeAt(0) - 97;
    if (ansIndex >= 0 && ansIndex <= 3) {
      answers[qNum] = ansIndex;
    }
  }

  const questions = [];
  const questionStartRegex = /\bQ?\s*(\d{1,3})\s*\.\s*/g;
  const starts = [];

  while ((match = questionStartRegex.exec(questionText)) !== null) {
    const qNum = parseInt(match[1], 10);
    // Only accept sequential question numbers starting from 1
    if (starts.length === 0 || qNum === starts[starts.length - 1].number + 1) {
      starts.push({
        number: qNum,
        index: match.index,
        end: questionStartRegex.lastIndex,
      });
    }
  }

  for (let i = 0; i < starts.length; i++) {
    const current = starts[i];
    const nextIndex =
      i + 1 < starts.length ? starts[i + 1].index : questionText.length;
    let body = questionText.substring(current.end, nextIndex).trim();

    // Find option markers a), b), c), d) or A), B), C), D)
    const markers = [];
    let offset = 0;

    for (const label of ["a", "b", "c", "d"]) {
      const regex = new RegExp(`(?:^|\\s)\\(?(${label})\\)[\\s\\.]+`, "i");
      const matchOpt = regex.exec(body.substring(offset));
      if (!matchOpt) break;
      markers.push({
        label: matchOpt[1].toLowerCase(),
        index: matchOpt.index + offset,
        end: matchOpt.index + offset + matchOpt[0].length,
      });
      offset = matchOpt.index + offset + matchOpt[0].length;
    }

    if (markers.length === 4) {
      const questionStr = body.substring(0, markers[0].index).trim();
      const options = [];

      for (let j = 0; j < 4; j++) {
        const optStart = markers[j].end;
        const optEnd = j < 3 ? markers[j + 1].index : body.length;
        let optText = body.substring(optStart, optEnd).trim();
        // Clean up trailing text that might belong to next question
        optText = optText.replace(/\s+\d+\.\s.*$/, "").trim();
        options.push(optText);
      }

      if (answers[current.number] !== undefined) {
        questions.push({
          id: `q_${current.number}`,
          question: questionStr,
          options: options,
          correctIndex: answers[current.number],
          explanation: "",
        });
      }
    }
  }

  if (questions.length === 0) {
    throw new Error("No valid questions found in the PDF.");
  }

  console.log(`Parsed ${questions.length} questions successfully.`);
  return questions;
};

export const getExamQuestions = async (req, res) => {
  try {
    const { className } = req.params;
    const pdfUrl = EXAM_PDF_URLS[className];

    if (!pdfUrl) {
      return res.status(400).json({
        success: false,
        message: `Exam data for ${className} is not configured.`,
      });
    }

    const response = await axios.get(pdfUrl, {
      responseType: "arraybuffer",
    });

    const questions = parseExamPdf(await pdfText(Buffer.from(response.data)));

    res.status(200).json({
      success: true,
      data: questions,
    });
  } catch (error) {
    console.error(
      `Error fetching/parsing exam PDF for ${req.params.className}:`,
      error.message,
    );

    let errorMessage = "Could not load exam questions.";
    if (error.response) {
      if (error.response.status === 403) {
        errorMessage =
          "Access denied to the exam file. Please check if the S3 bucket allows public access.";
      } else {
        errorMessage = `Failed to fetch exam file: ${error.response.statusText}`;
      }
    } else if (error.message) {
      errorMessage = error.message;
    }

    res.status(500).json({
      success: false,
      message: errorMessage,
    });
  }
};

export const saveExamResult = async (req, res) => {
  try {
    const {
      examClass,
      totalQuestions,
      attempted,
      unattempted,
      correct,
      wrong,
      percentage,
      score,
    } = req.body;

    // Get the user ID from the JWT payload
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User not authenticated. Cannot save result.",
      });
    }

    const user = await User.findById(userId).lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found in database.",
      });
    }

    // Format student name safely
    const studentName =
      `${user.first_name || ""} ${user.last_name || ""}`.trim() ||
      user.name ||
      user.username ||
      "Unknown User";

    const newResult = new ExamResult({
      // User References & Details
      userId: user._id,
      username: user.username || "",
      studentName,
      studentEmail: user.email || "",
      studentPhone: user.phone || "",

      // School Details (mapped from full User document)
      schoolCode: user.school_code || "",
      schoolName: user.school_name || "",
      schoolAddress: user.school_address || "",
      branch: user.branch || "",

      // Class Details
      studentClass: user.class || "",
      section: user.section || "",
      examClass: examClass,

      // Exam Stats
      totalQuestions,
      attempted,
      unattempted,
      correct,
      wrong,
      percentage,
      score,
    });

    await newResult.save();

    res.status(201).json({
      success: true,
      message: "Exam result saved successfully.",
      data: newResult,
    });
  } catch (error) {
    console.error("Error saving exam result:", error);
    res.status(500).json({
      success: false,
      message: "Failed to save exam result. Please try again.",
    });
  }
};
