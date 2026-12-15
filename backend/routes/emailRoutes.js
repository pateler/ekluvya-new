import express from "express";
import nodemailer from "nodemailer";
import "../lib/loadEnv.js";
import { sendContactEmail, testEmailConfig } from '../controllers/emailController.js';
import rateLimit from 'express-rate-limit';
import { protect, authorize } from "../middleware/authMiddleware.js";


const router = express.Router();

// Submitted values go into an HTML email sent from our account, so they are escaped.
const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Each request sends an email from the company account.
const assessmentEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, error: "Too many requests. Please try again later." },
});

// Configure transporter
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// Verify transporter configuration on startup
transporter.verify((error, success) => {
  if (error) {
    console.error("❌ Email transporter configuration error:", error);
  } else {
    console.log("✅ Email transporter is ready to send emails");
  }
});

// Endpoint to send assessment details
router.post("/send-assessment-details", assessmentEmailLimiter, async (req, res) => {
  const {
    name,
    phone,
    email,
    userClass,
    exam,
    selectedSubjects,
    duration,
    totalTopics,
    selectedTopics,
  } = req.body;

  // Validate required fields
  if (!name || !phone || !email || !userClass || !exam) {
    console.log("❌ Missing required fields");
    return res.status(400).json({ 
      success: false, 
      error: "Missing required fields" 
    });
  }

  const subject = `New Assessment Started - ${name} (${exam})`;

  // Get topics by subject for display
  const topicsBySubject = selectedTopics || {};
  
  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: "Plus Jakarta Sans", Nunito, sans-serif; line-height: 1.6; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #e8531a; color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
        .section { background: #f9f9f9; padding: 20px; margin: 20px 0; border-radius: 10px; border-left: 4px solid #e8531a; }
        .section h3 { margin-top: 0; color: #e8531a; }
        .label { font-weight: bold; color: #333; }
        .value { color: #666; }
        .footer { text-align: center; padding: 20px; color: #999; font-size: 12px; border-top: 1px solid #eee; margin-top: 20px; }
        ul { margin: 10px 0; padding-left: 20px; }
        li { margin: 5px 0; color: #666; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h2 style="margin: 0;">🎯 New Assessment Started</h2>
        </div>
        
        <div class="section">
          <h3>📋 Student Details</h3>
          <p><span class="label">Name:</span> <span class="value">${esc(name)}</span></p>
          <p><span class="label">Phone:</span> <span class="value">${esc(phone)}</span></p>
          <p><span class="label">Email:</span> <span class="value">${esc(email)}</span></p>
          <p><span class="label">Class:</span> <span class="value">${esc(userClass === "dropper" ? "Dropper" : `Class ${userClass}`)}</span></p>
          <p><span class="label">Exam:</span> <span class="value">${esc(exam)}</span></p>
        </div>

        <div class="section">
          <h3>📚 Assessment Configuration</h3>
          <p><span class="label">Subjects:</span> <span class="value">${esc(selectedSubjects?.join(", ") || "N/A")}</span></p>
          <p><span class="label">Duration:</span> <span class="value">${esc(duration)} minutes</span></p>
          <p><span class="label">Total Topics Selected:</span> <span class="value">${esc(totalTopics || 0)}</span></p>
        </div>

        <div class="section">
          <h3>📖 Topics by Subject</h3>
          ${Object.entries(topicsBySubject)
            .map(([subject, topics]) => `
              <div style="margin-bottom: 15px;">
                <p><strong style="color: #e8531a;">${esc(subject)}:</strong> ${Array.isArray(topics) ? topics.length : 0} topics</p>
                ${Array.isArray(topics) && topics.length > 0 ? `
                  <ul>
                    ${topics.slice(0, 15).map(topic => `<li>${esc(topic)}</li>`).join("")}
                    ${topics.length > 15 ? `<li><em>... and ${topics.length - 15} more topics</em></li>` : ""}
                  </ul>
                ` : "<p>No topics selected</p>"}
              </div>
            `)
            .join("")}
        </div>

        <div class="footer">
          <p>This email was automatically generated from the Ekluvya assessment platform.</p>
          <p>⏰ Sent at: ${new Date().toLocaleString()}</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const textContent = `
    New Assessment Started - ${name} (${exam})
    
    Student Details:
    Name: ${name}
    Phone: ${phone}
    Email: ${email}
    Class: ${userClass === "dropper" ? "Dropper" : `Class ${userClass}`}
    Exam: ${exam}
    
    Assessment Configuration:
    Subjects: ${selectedSubjects?.join(", ") || "N/A"}
    Duration: ${duration} minutes
    Total Topics Selected: ${totalTopics || 0}
    
    Topics by Subject:
    ${Object.entries(topicsBySubject)
      .map(([subject, topics]) => `${subject}: ${Array.isArray(topics) ? topics.length : 0} topics`)
      .join("\n")}
    
    This email was automatically generated from the Ekluvya assessment platform.
  `;

  try {
    const info = await transporter.sendMail({
      from: `"Ekluvya Platform" <${process.env.EMAIL_USER}>`,
      to: process.env.EMAIL_RECIPIENT || "support@ekluvya.guru",
      subject: subject,
      html: htmlContent,
      text: textContent,
      replyTo: email,
    });
    
    console.log("✅ Email sent successfully:", info.messageId);
    res.status(200).json({ 
      success: true, 
      message: "Email sent successfully",
      messageId: info.messageId
    });
  } catch (error) {
    console.error("❌ Email sending failed:", error);
    // Still return success to the frontend so the assessment isn't blocked
    res.status(200).json({ 
      success: true, 
      message: "Assessment started (email notification failed)",
    });
  }
});

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 requests per windowMs
  message: 'Too many contact form submissions. Please try again later.'
});

// Route to send contact form email
router.post('/send-email', contactLimiter, sendContactEmail);

// Route to test email configuration (development only)
if (process.env.NODE_ENV !== 'production') {
  router.get(
    '/test-email',
    protect,
    authorize("admin", "super_admin"),
    testEmailConfig,
  );
}

export default router;