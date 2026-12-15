import emailConfig from "../config/emailConfig.js";
import {
  getContactEmailTemplate,
  getAutoReplyTemplate,
} from "../utils/emailTemplates.js";

// Send contact form email
export const sendContactEmail = async (req, res) => {
  try {
    const { name, email, phone, subject, message, admissionNumber, password } =
      req.body;

    // Validate required fields
    if (!name || !email || !subject || !message) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: name, email, subject, message",
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Invalid email format",
      });
    }

    const emailData = {
      name,
      email,
      phone: phone || "Not provided",
      subject,
      message,
      admissionNumber: admissionNumber || "Not provided",
      password: password || "Not provided",
    };

    // Send email to support team
    const adminEmailOptions = {
      to: "support@ekluvya.guru",
      from: process.env.EMAIL_FROM || "support@ekluvya.guru",
      subject: `New Contact Form: ${subject}`,
      html: getContactEmailTemplate(emailData),
      text: `New message from ${name}\nEmail: ${email}\nPhone: ${phone}\nAdmission Number: ${admissionNumber || "Not provided"}\nPassword: ${password || "Not provided"}\nSubject: ${subject}\nMessage: ${message}`,
    };

    // Send auto-reply to user
    const userEmailOptions = {
      to: email,
      from: process.env.EMAIL_FROM || "support@ekluvya.guru",
      subject: "Thank you for contacting Ekluvya",
      html: getAutoReplyTemplate(emailData),
      text: `Dear ${name},\n\nThank you for contacting us. We have received your message and will get back to you soon.\n\nBest regards,\nEkluvya Support Team`,
    };

    // Send emails based on environment
    if (process.env.NODE_ENV === "production") {
      // Send both emails in production
      if (emailConfig.transporter.send) {
        // Using SendGrid
        await Promise.all([
          emailConfig.transporter.send(adminEmailOptions),
          emailConfig.transporter.send(userEmailOptions),
        ]);
      } else {
        // Using Nodemailer
        await Promise.all([
          emailConfig.transporter.sendMail(adminEmailOptions),
          emailConfig.transporter.sendMail(userEmailOptions),
        ]);
      }
    } else {
      // In development, log emails instead of sending (optional)
      console.log("=== DEVELOPMENT MODE ===");
      console.log("Admin Email would be sent to:", adminEmailOptions.to);
      console.log("Admin Email Subject:", adminEmailOptions.subject);
      console.log("Admin Email Content includes:", {
        name,
        email,
        phone,
        admissionNumber: admissionNumber || "Not provided",
        password: password || "Not provided",
        subject,
        message,
      });
      console.log("User Email would be sent to:", userEmailOptions.to);
      console.log("User Email Subject:", userEmailOptions.subject);

      // Uncomment to actually send emails in development
      if (emailConfig.transporter.sendMail) {
        await emailConfig.transporter.sendMail(adminEmailOptions);
        await emailConfig.transporter.sendMail(userEmailOptions);
      }
    }

    return res.status(200).json({
      success: true,
      message: "Email sent successfully",
    });
  } catch (error) {
    console.error("Error sending email:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to send email. Please try again later.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// Test email configuration
export const testEmailConfig = async (req, res) => {
  try {
    const testOptions = {
      to: process.env.EMAIL_USER,
      from: process.env.EMAIL_FROM || "support@ekluvya.guru",
      subject: "Test Email - Ekluvya Contact Form",
      html: "<h1>Test Email</h1><p>This is a test email to verify the email configuration.</p>",
      text: "Test email to verify configuration",
    };

    if (emailConfig.transporter.send) {
      await emailConfig.transporter.send(testOptions);
    } else {
      await emailConfig.transporter.sendMail(testOptions);
    }

    return res.status(200).json({
      success: true,
      message: "Test email sent successfully",
    });
  } catch (error) {
    console.error("Test email failed:", error);
    return res.status(500).json({
      success: false,
      message: "Test email failed",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export default {
  sendContactEmail,
  testEmailConfig,
};
