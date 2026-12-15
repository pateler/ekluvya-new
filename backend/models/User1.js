import mongoose from "mongoose";

const { Schema } = mongoose;

// three models map the shared "users" collection (User, User1 "users", SiteUser). Their
// field-level index options disagree (e.g. username sparse vs plain), so building indexes from all
// three fails with IndexKeySpecsConflict. Only models/SiteUser.js declares the collection's indexes;
// this schema has autoIndex off and its index options are documentation only.
const Users = new Schema(
  {
    username: {
      type: String,
      index: true,
    },
    user_type: {
      type: String,
      enum: ["b2c", "b2b"],
      default: "b2c",
      index: true,
    },
    // Account role (see lib/roles.js). Must match models/User.js: both models
    // write the users collection. Optional on purpose: a user without it is a
    // student. Indexes for it are created by the role migration script.
    role: {
      type: String,
      enum: ["student", "teacher", "parent", "school_admin", "admin"],
    },
    first_name: {
      type: String,
      default: null,
    },
    last_name: {
      type: String,
      default: null,
    },
    email: {
      type: String,
      default: null,
    },
    school_code: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    branch: {
      type: String,
      default: null,
      trim: true,
    },
    school_name: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    school_address: {
      type: String,
      default: null,
      trim: true,
    },
    school_type: {
      type: String,
      enum: ["SR", "SR1", null],
      default: null,
      trim: true,
      index: true,
    },
    receipt_no: {
      type: String,
      default: null,
      trim: true,
    },
    executive_name: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    executive_phone: {
      type: String,
      default: null,
      trim: true,
    },
    registration_source: {
      type: String,
      enum: ["offline_receipt", null],
      default: null,
      index: true,
    },
    class: {
      type: String,
      default: null,
      trim: true,
    },
    section: {
      type: String,
      default: null,
      trim: true,
    },
    preparing_for: {
      type: String,
      enum: ["IIT", "NEET", "CBSE", "PRIMARY", "PREPRIMARY", null],
      default: null,
      trim: true,
    },
    password: {
      type: String,
      default: null,
    },
    must_change_password: {
      type: Number,
      default: 0,
    },
    country_code: {
      type: Number,
      index: true,
      default: null,
    },
    country_iso_code: {
      type: String,
      default: null,
    },
    phone: {
      type: String,
      index: true,
      default: null,
    },
    dob: {
      type: Date,
      default: null,
    },
    profile_picture: {
      type: String,
      default: "",
    },
    gender: {
      type: String,
      default: null,
    },
    notification_status: {
      type: Number,
      default: 1,
    },
    is_email_verified: {
      type: Number,
      default: 0,
    },
    is_phone_verified: {
      type: Number,
      default: 0,
    },
    is_active: {
      type: Number,
      default: 1,
    },
    is_archived: {
      type: Number,
      default: 0,
      index: true,
    },
    coins: {
      type: Number,
      default: 0,
    },
    device_limit: {
      type: Number,
      default: 0,
    },
    last_login: {
      type: Date,
      default: null,
      index: true,
    },
    lastLogin: {
      type: Date,
      default: null,
      index: true,
    },
    loginCount: {
      type: Number,
      default: 0,
    },
    walkthrough_shown: {
      type: Boolean,
      default: false,
    },
    walkthrough_shown_at: {
      type: Date,
      default: null,
    },
    admissionNumber: {
      type: String,
      sparse: true,
      default: null,
    },
    otpCreatedAt: {
      type: Date,
      default: null,
    },
    auth_methods: {
      type: [
        {
          type: String,
          enum: ["otp", "google", "password"],
        },
      ],
      default: [],
    },
    studio_user: [
      {
        studio_id: {
          type: Schema.Types.ObjectId,
          ref: "Studio", // was the collection name "studios"
          index: true,
        },
        is_active: {
          type: Boolean,
          default: true,
        },
      },
    ],
    roles_user: [
      {
        role_id: {
          type: Schema.Types.ObjectId,
          ref: "roles",
          index: true,
        },
      },
    ],
  },
  {
    autoIndex: false,
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

Users.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      email: { $type: "string" },
    },
  },
);

Users.index(
  { receipt_no: 1 },
  {
    unique: true,
    partialFilterExpression: {
      receipt_no: { $type: "string" },
    },
  },
);

export default mongoose.model("users", Users, "users");
