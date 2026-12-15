export const getContactEmailTemplate = (data) => {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>New Contact Form Submission</title>
      <style>
        body {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          line-height: 1.6;
          color: #333;
          margin: 0;
          padding: 0;
        }
        .container {
          max-width: 600px;
          margin: 0 auto;
          padding: 20px;
          background-color: #f9f9f9;
        }
        .header {
          background: linear-gradient(135deg, #E86F2C 0%, #D45A1A 100%);
          color: white;
          padding: 30px;
          text-align: center;
          border-radius: 10px 10px 0 0;
        }
        .header h1 {
          margin: 0;
          font-size: 24px;
        }
        .content {
          background-color: white;
          padding: 30px;
          border-radius: 0 0 10px 10px;
          box-shadow: 0 2px 5px rgba(0,0,0,0.1);
        }
        .info-table {
          width: 100%;
          border-collapse: collapse;
          margin: 20px 0;
        }
        .info-table td {
          padding: 12px;
          border-bottom: 1px solid #eee;
        }
        .info-table td:first-child {
          font-weight: bold;
          width: 30%;
          background-color: #f5f5f5;
        }
        .info-table tr:last-child td {
          border-bottom: none;
        }
        .message-box {
          background-color: #f9f9f9;
          padding: 20px;
          border-radius: 8px;
          margin-top: 20px;
          border-left: 4px solid #E86F2C;
        }
        .footer {
          text-align: center;
          padding: 20px;
          font-size: 12px;
          color: #666;
        }
        .badge {
          display: inline-block;
          padding: 4px 12px;
          background-color: #E86F2C;
          color: white;
          border-radius: 4px;
          font-size: 12px;
          font-weight: bold;
        }
        .security-badge {
          display: inline-block;
          padding: 4px 12px;
          background-color: #2c7be8;
          color: white;
          border-radius: 4px;
          font-size: 12px;
          font-weight: bold;
        }
        .not-provided {
          color: #999;
          font-style: italic;
        }
        .highlight-box {
          background-color: #fff8f0;
          border: 1px solid #E86F2C;
          border-radius: 8px;
          padding: 12px 16px;
          margin: 8px 0;
        }
        @media only screen and (max-width: 600px) {
          .container {
            width: 100% !important;
          }
          .info-table td {
            display: block;
            width: 100%;
          }
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>📬 New Contact Form Submission</h1>
        </div>
        <div class="content">
          <p>Dear Team,</p>
          <p>You have received a new message from your website's contact form. Here are the details:</p>
          
          <table class="info-table">
            <tr>
              <td>Name:</td>
              <td><strong>${escapeHtml(data.name)}</strong></td>
            </tr>
            <tr>
              <td>Email:</td>
              <td><strong><a href="mailto:${escapeHtml(data.email)}">${escapeHtml(data.email)}</a></strong></td>
            </tr>
            <tr>
              <td>Phone:</td>
              <td><strong>${escapeHtml(data.phone) || "Not provided"}</strong></td>
            </tr>
            <tr>
              <td>Subject:</td>
              <td><span class="badge">${escapeHtml(data.subject)}</span></td>
            </tr>
            <tr>
              <td>Admission Number:</td>
              <td>
                <strong>
                  ${
                    data.admissionNumber &&
                    data.admissionNumber !== "Not provided"
                      ? `<span style="color: #E86F2C;">${escapeHtml(data.admissionNumber)}</span>`
                      : `<span class="not-provided">Not provided</span>`
                  }
                </strong>
                ${
                  data.admissionNumber &&
                  data.admissionNumber !== "Not provided"
                    ? `<span style="margin-left: 8px; font-size: 12px; color: #666;">(B2B User)</span>`
                    : ""
                }
              </td>
            </tr>
            <tr>
              <td>Password:</td>
              <td>
                <strong>
                  ${
                    data.password && data.password !== "Not provided"
                      ? `<span style="color: #E86F2C; font-family: monospace;">${escapeHtml(data.password)}</span>`
                      : `<span class="not-provided">Not provided</span>`
                  }
                </strong>
                ${
                  data.password && data.password !== "Not provided"
                    ? `<span style="margin-left: 8px; font-size: 12px; color: #666;">(B2B User)</span>`
                    : ""
                }
              </td>
            </tr>
          </table>

          ${
            data.admissionNumber && data.admissionNumber !== "Not provided"
              ? `
            <div class="highlight-box">
              <strong>🔐 B2B User Information:</strong>
              <p style="margin: 8px 0 0 0; font-size: 14px;">
                This user has provided B2B credentials. Please verify their admission number and password before providing access.
              </p>
            </div>
          `
              : ""
          }
          
          <div class="message-box">
            <strong>💬 Message:</strong>
            <p style="margin-top: 10px; white-space: pre-wrap;">${escapeHtml(data.message)}</p>
          </div>
          
          <p style="margin-top: 30px; color: #666; font-size: 14px;">
            This message was sent from the Ekluvya contact form. Please respond to the sender directly at 
            <a href="mailto:${escapeHtml(data.email)}">${escapeHtml(data.email)}</a>
          </p>
          
          ${
            data.admissionNumber && data.admissionNumber !== "Not provided"
              ? `
            <div style="margin-top: 20px; padding: 15px; background-color: #fff3e0; border-radius: 8px; border-left: 4px solid #E86F2C;">
              <p style="margin: 0; font-size: 13px; color: #666;">
                <strong>📋 Note:</strong> This is a B2B user. Please ensure proper verification before responding.
              </p>
            </div>
          `
              : ""
          }
        </div>
        <div class="footer">
          <p>&copy; ${new Date().getFullYear()} Ekluvya. All rights reserved.</p>
          <p>This is an automated message, please do not reply to this email.</p>
          <p style="font-size: 11px; color: #999;">Message ID: ${Date.now()}</p>
        </div>
      </div>
    </body>
    </html>
  `;
};

// Auto-reply template for the user (unchanged, but keep the escapeHtml helper)
export const getAutoReplyTemplate = (data) => {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Thank You for Contacting Us</title>
      <style>
        body {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          line-height: 1.6;
          color: #333;
          margin: 0;
          padding: 0;
        }
        .container {
          max-width: 600px;
          margin: 0 auto;
          padding: 20px;
          background-color: #f9f9f9;
        }
        .header {
          background: linear-gradient(135deg, #E86F2C 0%, #D45A1A 100%);
          color: white;
          padding: 30px;
          text-align: center;
          border-radius: 10px 10px 0 0;
        }
        .header h1 {
          margin: 0;
          font-size: 24px;
        }
        .content {
          background-color: white;
          padding: 30px;
          border-radius: 0 0 10px 10px;
          box-shadow: 0 2px 5px rgba(0,0,0,0.1);
        }
        .button {
          display: inline-block;
          padding: 12px 24px;
          background-color: #E86F2C;
          color: white;
          text-decoration: none;
          border-radius: 6px;
          margin-top: 20px;
        }
        .footer {
          text-align: center;
          padding: 20px;
          font-size: 12px;
          color: #666;
        }
        .contact-info {
          background-color: #f5f5f5;
          padding: 15px;
          border-radius: 8px;
          margin-top: 20px;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Thank You for Contacting Us! 🙏</h1>
        </div>
        <div class="content">
          <p>Dear ${escapeHtml(data.name)},</p>
          
          <p>Thank you for reaching out to Ekluvya. We have received your message and will get back to you within 24-48 hours.</p>
          
          <div class="contact-info">
            <p><strong>📋 Your Query Summary:</strong></p>
            <p><strong>Subject:</strong> ${escapeHtml(data.subject)}</p>
            <p><strong>Message:</strong> ${escapeHtml(data.message.substring(0, 200))}${data.message.length > 200 ? "..." : ""}</p>
          </div>
          
          <p>In the meantime, you can:</p>
          <ul>
            <li>📚 Check our <a href="https://ekluvya.guru/faq">FAQ section</a> for quick answers</li>
            <li>📞 Call us at <strong>+91 7815997070</strong> for immediate assistance</li>
            <li>💬 Chat with our support team during business hours (Mon-Sat, 9AM-7PM)</li>
          </ul>
          
          <center>
            <a href="https://ekluvya.guru" class="button">Visit Our Website</a>
          </center>
          
          <p style="margin-top: 30px;">Best regards,<br>
          <strong>Ekluvya Support Team</strong></p>
        </div>
        <div class="footer">
          <p>📍 Hyderabad, India | 📧 support@ekluvya.guru | 📞 +91 7815997070</p>
          <p>&copy; ${new Date().getFullYear()} Ekluvya. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;
};

// Helper to escape HTML
function escapeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default {
  getContactEmailTemplate,
  getAutoReplyTemplate,
};
