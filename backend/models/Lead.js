import mongoose from "mongoose";

const leadSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  phone: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
  },

  // Form Fields
  role: {
    type: String,
    enum: [
      "I’m a Parent / Guardian",
      "I’m a Student",
      "I’m a Teacher / Tutor",
      "I represent a School / Coaching / Institution",
    ],
  },
  stage: {
    type: String,
    enum: [
      "Pre‑primary (Nursery / KG)",
      "Primary school (Class 1–5)",
      "Secondary school (Class 6–10)",
      "College / Higher education",
      "Competitive exams (IIT, NEET, etc.)",
      "Professional skill development",
    ],
  },
  challenge: {
    type: String,
    enum: [
      "Online classes are mostly lectures, with little visual explanation",
      "Concepts feel confusing or rushed in offline school / tuition classes",
      "Not able to watch or re‑watch concepts at my own pace",
      "Too much time lost in travelling to coaching / tuition",
      "Difficult to balance school, coaching and personal time",
      "Not getting enough practice or doubt‑clearing support",
      "Other",
    ],
  },
  preferredTime: {
    type: String,
    enum: [
      "Morning (9:00 am – 12:00 pm)",
      "Afternoon (12:00 pm – 4:00 pm)",
      "Evening (4:00 pm – 8:00 pm)",
      "Anytime – please just call and confirm",
      "I prefer WhatsApp only (no calls)",
    ],
  },
  whatsapp: {
    type: String,
    trim: true,
  },

  contactSource: {
    type: String,
    default: "META FORM LEAD",
  },
  metaEventId: {
    type: String,
    sparse: true,
  },
  metaResponse: {
    type: Object,
  },
  leadSquaredId: {
    type: String,
    sparse: true,
  },
  leadSquaredResponse: {
    type: Object,
  },

  whatsappSent: {
    type: Boolean,
    default: false,
  },
  whatsappResponse: {
    type: Object,
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.model("Lead", leadSchema);