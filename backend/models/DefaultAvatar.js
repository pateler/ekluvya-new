import mongoose from "mongoose";

const defaultAvatarSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: [
        "BOY",
        "GIRL",
        "MAN",
        "WOMAN",
        "KID_BOY",
        "KID_GIRL",
        "ANIMAL",
        "CARTOON",
      ],
      required: true,
    },
    profile_picture: {
      type: String,
      required: true,
    },
    is_active: {
      type: Boolean,
      default: true,
    },
    is_archived: {
      type: Boolean,
      default: false,
    },
    display_order: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export default mongoose.model("DefaultAvatar", defaultAvatarSchema);
