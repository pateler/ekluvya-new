// AI conversations (doubt solver, support bot, tutor). Collection "aiconversations" (new-feature data).
import mongoose from "mongoose";

const { Schema } = mongoose;

const AIConversationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    anonSessionId: { type: String, index: true },
    feature: {
      type: String,
      enum: ["course_finder", "doubt_solver", "tutor", "support"],
      required: true,
    },
    lessonId: { type: Schema.Types.ObjectId },
    chapterSlug: { type: String },
    messages: [
      {
        role: { type: String, enum: ["user", "assistant"] },
        content: String,
        createdAt: { type: Date, default: Date.now },
      },
    ],
    tokensUsed: { type: Number, default: 0 },
    shareSlug: { type: String, unique: true, sparse: true },
    // Extension (D4): old-site profile scope for F12 conversations.
    profileId: { type: Schema.Types.ObjectId, ref: "profiles" },
  },
  { collection: "aiconversations", timestamps: true },
);

export const AIConversation = mongoose.models.AIConversation || mongoose.model("AIConversation", AIConversationSchema);
export default AIConversation;
