import "../lib/loadEnv.js";
import nodemailer from "nodemailer";


// Create transporter based on environment
const createTransporter = () => {
  // For production with SendGrid (Recommended)
  // if (process.env.NODE_ENV === "production" && process.env.SENDGRID_API_KEY) {
  //   sgMail.setApiKey(process.env.SENDGRID_API_KEY);
  //   return {
  //     send: async (options) => {
  //       return await sgMail.send({
  //         to: options.to,
  //         from: options.from,
  //         subject: options.subject,
  //         html: options.html,
  //         text: options.text,
  //       });
  //     },
  //   };
  // }

  // For development or production with SMTP
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || "smtp.gmail.com",
    port: parseInt(process.env.EMAIL_PORT) || 587,
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
    tls: {
      rejectUnauthorized: false, // Only for development
    },
  });
};

const emailConfig = {
  from: process.env.EMAIL_FROM || "ottadmin@ekluvya.guru",
  transporter: createTransporter(),
};

export default emailConfig;
