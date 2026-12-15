import { sendSuggestionEmail } from "../services/sendEmail.js";
import fs from "fs";

export const submitSuggestion = async (req, res) => {
  try {
    const { title, description } = req.body;

    // Validate
    if (!title || !title.trim()) {
      return res.status(400).json({ message: "Title is required" });
    }
    if (!description || !description.trim()) {
      return res.status(400).json({ message: "Description is required" });
    }

    const imageFile = req.file || null;
    const user = req.user; // ✅ Pass the full user object

    await sendSuggestionEmail(
      title.trim(),
      description.trim(),
      imageFile ? fs.readFileSync(imageFile.path) : null,
      imageFile ? imageFile.originalname : null,
      user, // ✅ now includes phone
    );

    // Clean up temp file after sending
    if (imageFile && fs.existsSync(imageFile.path)) {
      fs.unlinkSync(imageFile.path);
    }

    res.status(200).json({
      statusCode: 200,
      message: "Suggestion sent successfully",
    });
  } catch (error) {
    console.error("Suggestion submission error:", error);
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({
      statusCode: 500,
      message: error.message || "Failed to send suggestion",
    });
  }
};
