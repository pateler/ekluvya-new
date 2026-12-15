import mongoose from "mongoose";

const { Schema } = mongoose;

// One-time code a student generates so a parent can link to them.
// Only the SHA-256 hash of the code is stored; the code itself is shown to the
// student once. MongoDB deletes each document once expires_at has passed.
const studentLinkCodeSchema = new Schema(
  {
    code_hash: {
      type: String,
      required: true,
    },
    student_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expires_at: {
      type: Date,
      required: true,
    },
    // Set once, atomically, when a parent redeems the code.
    used_at: { type: Date, default: null },
    used_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    collection: "student_link_codes",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

studentLinkCodeSchema.index({ code_hash: 1 }, { unique: true });
// Finding and replacing a student's current code.
studentLinkCodeSchema.index({ student_id: 1 });
// TTL: removed by MongoDB's background task shortly after expiry.
studentLinkCodeSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

const StudentLinkCode = mongoose.model("StudentLinkCode", studentLinkCodeSchema);
export default StudentLinkCode;
