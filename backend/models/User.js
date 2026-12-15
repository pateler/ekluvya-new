import mongoose from "mongoose";
import bcrypt from "bcryptjs";

// three models map the shared "users" collection (User, User1 "users", SiteUser). Their
// field-level index options disagree (e.g. username sparse vs plain), so building indexes from all
// three fails with IndexKeySpecsConflict. Only models/SiteUser.js declares the collection's indexes;
// this schema has autoIndex off and its index options are documentation only.
const userSchema = new mongoose.Schema({
  email: {
    type: String,
    lowercase: true,
    trim: true,
    sparse: true,
  },
  // Not unique on its own: a parent may share a phone with their child. Uniqueness
  // is per role via the {phone, role} index created by scripts/migrateUserRoles.js.
  phone: {
    type: String,
    index: true,
  },

  user_type: {
    type: String,
    enum: ["b2b", "b2c", ""],
    default: "",
    set: function (value) {
      if (value === "b2b") return "b2b";
      if (value === "b2c") return "b2c";
      return value || "";
    },
  },

  // Account role (see lib/roles.js). Optional on purpose: a user without it is a
  // student, so existing documents are not rewritten when they are saved.
  // Indexes for it are created by the role migration script, not at startup.
  role: {
    type: String,
    enum: ["student", "teacher", "parent", "school_admin", "admin"],
  },

  // B2B Specific Fields
  // MIGRATION-NOTE (audit phase 4): teacher and parent staff logins reuse this field, lower-case
  // [a-z0-9._]{4,32}; uniqueness is checked in code (case-insensitively, across every account) and by the
  // partial unique index in scripts/indexes.js (plan only).
  username: {
    type: String,
    sparse: true,
  },
  // MIGRATION-NOTE (audit phase 4): staff (teacher/parent) username + password login, additive fields.
  // passwordHash is bcryptjs cost 12 and never leaves the server (select: false). The old `password` and
  // `must_change_password` fields belong to the B2B admission login and are not used by it.
  passwordHash: { type: String, select: false },
  mustChangePassword: { type: Boolean },
  passwordChangedAt: { type: Date },
  failedLoginCount: { type: Number },
  lockedUntil: { type: Date },
  isSample: { type: Boolean },
  school_code: {
    type: String,
    sparse: true,
  },
  branch: String,
  class: String,
  section: String,
  must_change_password: {
    type: Number,
    default: 1,
  },

  first_name: {
    type: String,
    default: "",
  },
  last_name: {
    type: String,
    default: "",
  },

  dob: Date,
  gender: {
    type: String,
    enum: ["male", "female", "other", "1", "2", "3", ""],
    default: "",
    set: function (value) {
      if (value === "1") return "male";
      if (value === "2") return "female";
      if (value === "3") return "other";
      return value;
    },
  },
  preparingFor: {
    type: String,
    enum: [
      "jee-main",
      "jee-advanced",
      "neet",
      "cbse-board",
      "class-10",
      "class-11",
      "class-12",
      "",
    ],
    default: "",
  },

  // Authentication
  password: {
    type: String,
  },
  authProvider: {
    type: String,
    enum: ["local", "google", "b2b", "mobile", "email", "phone"],
    default: "local",
  },

  // OAuth Fields
  googleId: String,
  google_auth_id: String,
  google_user_id: String,
  profile_picture: String,

  is_active: {
    type: Number,
    default: 1,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  is_email_verified: {
    type: Number,
    default: 0,
  },
  is_phone_verified: {
    type: Number,
    default: 0,
  },
  isFirstLogin: {
    type: Boolean,
    default: false,
  },
  walkthrough_shown: {
    type: Boolean,
    default: false,
  },
  walkthrough_shown_at: {
    type: Date,
    default: null,
  },
  is_profile_complete: {
    type: Number,
    default: 0,
  },

  // Add this to your userSchema
  mobile_edit_allowed: {
    type: Boolean,
    default: true, // Allow editing on first time
  },
  mobile_edited_at: {
    type: Date,
    default: null,
  },

  // Login Tracking
  last_login: Date,
  lastLogin: Date,
  loginCount: {
    type: Number,
    default: 0,
  },

  // Password Management
  passwordResetToken: String,
  passwordResetExpires: Date,
  passwordLastChanged: Date,

  created_at: {
    type: Date,
    default: Date.now,
  },
  updated_at: {
    type: Date,
    default: Date.now,
  },

  // Additional Fields from existing data
  country_code: Number,
  country_iso_code: String,
  notification_status: Number,
  notify_videos: Number,
  notify_newsletter: Number,
  notify_email: Number,
  is_archived: Number,
  coins: Number,
  is_coins_credited: Number,
  device_limit: Number,
  auth_methods: [String],
  admissionNumber: {
    type: String,
    sparse: true,
    default: null,
  },
  preparing_for: String,
  user_id: String,
}, { autoIndex: false });

userSchema.pre("save", async function () {
  try {
    const user = this;

    // Ensure user_type is set based on authProvider or other criteria
    if (user.isNew) {
      // For new users
      if (
        user.authProvider === "b2b" ||
        user.username ||
        user.admissionNumber
      ) {
        user.user_type = "b2b";
      } else if (
        user.authProvider === "email" ||
        user.authProvider === "mobile" ||
        user.authProvider === "phone"
      ) {
        user.user_type = "b2c";
      } else if (user.authProvider === "google") {
        user.user_type = "b2c"; // Google users are b2c
      } else if (!user.user_type || user.user_type === "") {
        user.user_type = "b2c";
      }
    }

    // Sync field names for compatibility
    if (user.first_name && !user.firstName) {
      user.firstName = user.first_name;
    }
    if (user.last_name && !user.lastName) {
      user.lastName = user.last_name;
    }
    if (user.dob && !user.dateOfBirth) {
      user.dateOfBirth = user.dob;
    }

    // Sync user_type to userType
    if (user.user_type && !user.userType) {
      user.userType = user.user_type;
    }
    if (user.userType && !user.user_type) {
      user.user_type = user.userType;
    }

    // Sync is_active to isActive
    if (user.is_active !== undefined && user.isActive === undefined) {
      user.isActive = user.is_active;
    }
    if (user.isActive !== undefined && user.is_active === undefined) {
      user.is_active = user.isActive;
    }

    if (user.lastLogin && !user.last_login) {
      user.last_login = user.lastLogin;
    }
    if (user.last_login && !user.lastLogin) {
      user.lastLogin = user.last_login;
    }

    // Always update the updated_at timestamp
    user.updated_at = new Date();
  } catch (error) {
    console.error("Error in pre-save middleware:", error);
    throw error;
  }
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  try {
    if (!this.password) return false;
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    console.error("Password comparison error:", error);
    return false;
  }
};

// Method to check if user is B2B
userSchema.methods.isB2BUser = function () {
  return this.userType === "b2b" || !!this.username;
};

// Method to get admission number (for B2B users)
userSchema.methods.getAdmissionNumber = function () {
  return this.username || this.admissionNumber;
};

const User = mongoose.model("User", userSchema);
export default User;
