import mongoose from "mongoose";

const { Schema } = mongoose;

// A teacher or parent who may see one student's progress. Many-to-many: a
// teacher or parent has many students, a student has many teachers and parents.
// Links are never deleted: removing one sets status "revoked", and linking the
// same pair again re-activates that document (one document per pair and type).
const studentLinkSchema = new Schema(
  {
    student_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // The teacher's or parent's user id.
    linked_user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    link_type: {
      type: String,
      enum: ["teacher", "parent"],
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "pending", "revoked"],
      default: "active",
    },

    // Teacher links: the class the student was assigned through.
    school_code: { type: String, default: null, trim: true },
    class: { type: String, default: null, trim: true },
    section: { type: String, default: null, trim: true },
    subject: { type: String, default: null, trim: true },

    // Parent links.
    relation: {
      type: String,
      enum: ["mother", "father", "guardian", "other", null],
      default: null,
    },

    source: {
      type: String,
      enum: ["school_admin", "admin", "link_code", "bulk_import"],
      required: true,
    },

    created_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    created_by_role: { type: String, default: null },
    revoked_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    revoked_at: { type: Date, default: null },
    revoke_reason: { type: String, default: null, trim: true },
  },
  {
    collection: "student_links",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

studentLinkSchema.index(
  { student_id: 1, linked_user_id: 1, link_type: 1 },
  { unique: true },
);
// "My students" / "my children".
studentLinkSchema.index({ linked_user_id: 1, link_type: 1, status: 1 });
// "Who can see this student".
studentLinkSchema.index({ student_id: 1, link_type: 1, status: 1 });
// Class-wise assignment within a school.
studentLinkSchema.index({ school_code: 1, class: 1, section: 1 });

const StudentLink = mongoose.model("StudentLink", studentLinkSchema);
export default StudentLink;
