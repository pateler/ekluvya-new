import express from "express";
import fs from "fs";
import path from "path";
import rateLimit from "express-rate-limit";
import emailConfig from "../config/emailConfig.js";

const router = express.Router();

// Each submission sends an email from the company account (or writes a fallback file).
const enterpriseEnquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many submissions. Please try again later." },
});
const SUPPORT_EMAIL =
  process.env.ENTERPRISE_EMAIL_RECIPIENT || "support@ekluvya.guru";

const escapeHtml = (value) => {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const buildEnterpriseEmailHtml = (data) => `
  <!DOCTYPE html>
  <html>
  <head>
    <style>
      body { font-family: Arial, sans-serif; line-height: 1.6; color: #111827; margin: 0; padding: 0; }
      .container { max-width: 640px; margin: 0 auto; padding: 20px; }
      .header { background: linear-gradient(135deg, #EE4166 0%, #F62734 50%, #FF7001 100%); color: white; padding: 20px; text-align: center; border-radius: 12px 12px 0 0; }
      .content { padding: 24px; background: #f9fafb; border: 1px solid #e5e7eb; border-top: none; }
      .section { margin-bottom: 18px; }
      .label { font-weight: 700; color: #374151; margin-bottom: 4px; }
      .value { color: #111827; }
      .footer { text-align: center; padding: 16px 20px; font-size: 12px; color: #6b7280; background: #fff; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px; }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
      @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h2>New Enterprise Partnership Enquiry</h2>
      </div>
      <div class="content">
        <div class="section">
          <div class="label">Institution Name</div>
          <div class="value">${escapeHtml(data.institutionName)}</div>
        </div>
        <div class="grid">
          <div class="section">
            <div class="label">Location</div>
            <div class="value">${escapeHtml(data.location || "Not provided")}</div>
          </div>
          <div class="section">
            <div class="label">City</div>
            <div class="value">${escapeHtml(data.city || "Not provided")}</div>
          </div>
        </div>
        <div class="section">
          <div class="label">Student Strength</div>
          <div class="value">${escapeHtml(data.studentStrength || "Not provided")}</div>
        </div>
        <div class="section">
          <div class="label">Contact Person</div>
          <div class="value">${escapeHtml(data.contactPersonName || "Not provided")}</div>
        </div>
        <div class="grid">
          <div class="section">
            <div class="label">Email</div>
            <div class="value">${escapeHtml(data.contactEmail)}</div>
          </div>
          <div class="section">
            <div class="label">Phone</div>
            <div class="value">${escapeHtml(data.contactPhone)}</div>
          </div>
        </div>
      </div>
      <div class="footer">
        <div>Submitted through the Ekluvya Enterprise Partnership form.</div>
        <div>Terms accepted: ${data.acceptTerms ? "Yes" : "No"}</div>
      </div>
    </div>
  </body>
  </html>
`;

const appendFallbackEnquiry = (entry) => {
  const jsonFilePath = path.join(process.cwd(), "enterprise-enquiries.json");

  let existingData = [];
  if (fs.existsSync(jsonFilePath)) {
    try {
      existingData = JSON.parse(fs.readFileSync(jsonFilePath, "utf8"));
    } catch (error) {
      console.warn("Could not parse enterprise enquiries file, starting fresh");
      existingData = [];
    }
  }

  existingData.push(entry);
  fs.writeFileSync(jsonFilePath, JSON.stringify(existingData, null, 2));
};

router.post("/send-enterprise-email", enterpriseEnquiryLimiter, async (req, res) => {
  try {
    const {
      institutionName,
      location,
      city,
      contactPersonName,
      contactEmail,
      contactPhone,
      studentStrength,
      acceptTerms,
    } = req.body;

    if (
      !institutionName ||
      !contactPersonName ||
      !contactEmail ||
      !contactPhone ||
      !studentStrength
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const transporter = emailConfig.transporter;

    const mailOptions = {
      from: process.env.EMAIL_FROM || process.env.EMAIL_USER || SUPPORT_EMAIL,
      to: SUPPORT_EMAIL,
      subject: `Enterprise Enquiry: ${institutionName}`,
      replyTo: contactEmail,
      html: buildEnterpriseEmailHtml({
        institutionName,
        location,
        city,
        contactPersonName,
        contactEmail,
        contactPhone,
        studentStrength,
        acceptTerms,
      }),
      text: [
        "New Enterprise Partnership Enquiry",
        `Institution Name: ${institutionName}`,
        `Location: ${location || "Not provided"}`,
        `City: ${city || "Not provided"}`,
        `Student Strength: ${studentStrength || "Not provided"}`,
        `Contact Person: ${contactPersonName || "Not provided"}`,
        `Email: ${contactEmail}`,
        `Phone: ${contactPhone}`,
        `Terms Accepted: ${acceptTerms ? "Yes" : "No"}`,
      ].join("\n"),
    };

    try {
      const info =
        typeof transporter.sendMail === "function"
          ? await transporter.sendMail(mailOptions)
          : await transporter.send(mailOptions);
      return res.status(200).json({
        message:
          "Submission successful. Our team will contact you soon.",
        messageId: info.messageId,
      });
    } catch (emailError) {
      console.error("Email send failed:", emailError);

      appendFallbackEnquiry({
        timestamp: new Date().toISOString(),
        type: "ENTERPRISE_ENQUIRY",
        data: {
          institutionName,
          location,
          city,
          contactPersonName,
          contactEmail,
          contactPhone,
          studentStrength,
          acceptTerms,
        },
        emailError: emailError.message,
      });

      return res.status(200).json({
        message:
          "Submission successful. Our team will contact you soon.",
      });
    }
  } catch (error) {
    console.error("Error in enterprise route:", error);
    return res.status(500).json({
      message: "Failed to process enquiry",
    });
  }
});

export default router;
