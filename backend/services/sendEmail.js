import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: process.env.EMAIL_PORT,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

const sendEmail = async (options) => {
  try {
    const mailOptions = {
      from: `"Ekluvya" <${process.env.EMAIL_USER}>`,
      to: options.email,
      subject: options.subject,
      html: options.html,
    };

    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error("Email sending error:", error);
    return false;
  }
};

const sendPasswordResetEmail = async (email, resetToken, admissionNumber) => {
  const auth_URL =
    process.env.NODE_ENV === "development"
      ? process.env.FRONTEND_URL || "http://localhost:3000"
      : process.env.PRODUCTION_URL || "https://ekluvya.guru";

  const resetUrl = `${auth_URL}/reset-password?token=${resetToken}&admission=${admissionNumber}`;

  const html = `
    <div style="font-family: "Plus Jakarta Sans", Nunito, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #FF6B35;">Password Reset Request</h2>
      <p>You requested to reset your password for your Ekluvya account.</p>
      <p>Your admission number: <strong>${admissionNumber}</strong></p>
      <p>Your password reset token is: <strong style="font-size: 18px; color: #FF6B35;">${resetToken}</strong></p>
      <p>This token will expire in 10 minutes.</p>
      <p>Click the button below to reset your password:</p>
      <a href="${resetUrl}" style="display: inline-block; padding: 10px 20px; background-color: #FF6B35; color: white; text-decoration: none; border-radius: 5px; margin: 10px 0;">Reset Password</a>
      <p>Or copy and paste this link: ${resetUrl}</p>
      <p>If you didn't request this, please ignore this email.</p>
      <hr />
      <p style="color: #666; font-size: 12px;">Ekluvya - Your AI-Powered Learning Companion</p>
    </div>
  `;

  return await sendEmail({
    email,
    subject: "Password Reset Request - Ekluvya",
    html,
  });
};

const sendWelcomeEmail = async (
  email,
  firstName,
  admissionNumber,
  tempPassword,
) => {
  const auth_URL =
    process.env.NODE_ENV === "development"
      ? process.env.FRONTEND_URL || "http://localhost:3000"
      : process.env.PRODUCTION_URL || "https://ekluvya.guru";

  const html = `
    <div style="font-family: "Plus Jakarta Sans", Nunito, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #FF6B35;">Welcome to Ekluvya, ${firstName}! 🎉</h2>
      <p>We're thrilled to have you on board. Get ready to transform your learning experience with AI-powered personalized learning paths.</p>
      
      <div style="background-color: #f5f5f5; padding: 15px; border-radius: 8px; margin: 20px 0;">
        <h3 style="margin-top: 0;">Your Account Details:</h3>
        <p><strong>Admission Number:</strong> ${admissionNumber}</p>
        <p><strong>Temporary Password:</strong> ${tempPassword}</p>
        <p style="color: #666; font-size: 12px;">Please change your password after first login.</p>
      </div>
      
      <h3>What you can do next:</h3>
      <ul>
        <li>Complete your profile</li>
        <li>Take a diagnostic test</li>
        <li>Explore personalized video recommendations</li>
        <li>Join study groups</li>
      </ul>
      
      <a href="${auth_URL}/login" style="display: inline-block; padding: 12px 24px; background-color: #FF6B35; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0;">Login to Your Account</a>
      
      <p>Start your learning journey today!</p>
      <hr />
      <p style="color: #666; font-size: 12px;">Ekluvya - Your AI-Powered Learning Companion</p>
    </div>
  `;

  return await sendEmail({
    email,
    subject: "Welcome to Ekluvya! 🎓",
    html,
  });
};

// ─── NEW: Send suggestion email to support ──────────────────────────────
const sendSuggestionEmail = async (
  title,
  description,
  attachmentBuffer = null,
  attachmentFilename = null,
  user = null,
) => {
  const supportEmail = process.env.EMAIL_RECIPIENT || "support@ekluvya.guru";
  const safeTitle = title?.trim() || "No title provided";
  const safeDescription = description?.trim() || "No description provided";

  // ── Safely retrieve mobile from multiple possible field names ──
  const mobile =
    user?.phone ||
    user?.mobile ||
    user?.phone_number ||
    user?.mobile_number ||
    "Not provided";

  // ── Also get name and email safely ──
  const name =
    user?.name ||
    user?.first_name ||
    user?.full_name ||
    user?.email ||
    "Unknown user";
  const email = user?.email || "Not provided";

  let htmlContent = `
    <h2>New Suggestion from Ekluvya Platform</h2>
    <p><strong>Title:</strong> ${safeTitle}</p>
    <p><strong>Description:</strong></p>
    <p>${safeDescription.replace(/\n/g, "<br>")}</p>
  `;

  if (user) {
    htmlContent += `
      <hr>
      <p><strong>Submitted by:</strong> ${name}</p>
      <p><strong>Email:</strong> ${email}</p>
      <p><strong>Mobile:</strong> ${mobile}</p>
    `;
  }

  const mailOptions = {
    from: `"Ekluvya Suggestion" <${process.env.EMAIL_USER}>`,
    to: supportEmail,
    subject: `Suggestion: ${safeTitle}`,
    html: htmlContent,
    attachments: [],
  };

  if (attachmentBuffer && attachmentFilename) {
    mailOptions.attachments.push({
      filename: attachmentFilename,
      content: attachmentBuffer,
    });
  }

  try {
    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error("Suggestion email error:", error);
    return false;
  }
};

export {
  sendEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendSuggestionEmail,
};
