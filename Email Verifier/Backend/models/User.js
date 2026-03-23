const mongoose = require("mongoose");
const bcrypt   = require("bcryptjs");
const crypto   = require("crypto");

/* ─────────────────────────────────────────────────
   SUB-USER SCHEMA
───────────────────────────────────────────────── */
const SubUserSchema = new mongoose.Schema({
  name:      { type: String, required: true, trim: true },
  email:     { type: String, required: true, trim: true, lowercase: true },
  role:      { type: String, enum: ["Shared", "Isolated"], default: "Shared" },
  createdAt: { type: Date, default: Date.now },
});

/* ─────────────────────────────────────────────────
   API KEY SCHEMA
───────────────────────────────────────────────── */
const ApiKeySchema = new mongoose.Schema({
  type:      { type: String, enum: ["live", "test"], required: true },
  key:       { type: String, required: true },
  maskedKey: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
  lastUsed:  { type: Date, default: null },
});

/* ─────────────────────────────────────────────────
   NOTIFICATION PREFERENCES SCHEMA
───────────────────────────────────────────────── */
const NotificationSchema = new mongoose.Schema(
  {
    webhookUrl:         { type: String,  default: "" },
    noCreditWebhook:    { type: Boolean, default: true },
    lowCreditWebhook:   { type: Boolean, default: true },
    fileReadyWebhook:   { type: Boolean, default: true },
    fileDeleteWebhook:  { type: Boolean, default: true },
    lowCreditThreshold: { type: Number,  default: 10 },
  },
  { _id: false }
);

/* ─────────────────────────────────────────────────
   2FA SCHEMA
───────────────────────────────────────────────── */
const TwoFactorSchema = new mongoose.Schema(
  {
    enabled:  { type: Boolean, default: false },
    secret:   { type: String,  default: "" },
    verified: { type: Boolean, default: false },
  },
  { _id: false }
);

/* ─────────────────────────────────────────────────
   MAIN USER SCHEMA
───────────────────────────────────────────────── */
const UserSchema = new mongoose.Schema(
  {
    /* ════════════════════════════════════════
       YOUR EXISTING FIELDS — NOT CHANGED
    ════════════════════════════════════════ */
    name: {
      type:     String,
      required: [true, "Name is required"],
      trim:     true,
    },

    email: {
      type:      String,
      required:  [true, "Email is required"],
      unique:    true,
      lowercase: true,
      trim:      true,
      match:     [/^\S+@\S+\.\S+$/, "Please provide a valid email"],
    },

    password: {
      type:      String,
      required:  [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select:    false,
    },

    credits: {
      type:    Number,
      default: 100,
      min:     [0, "Credits cannot be negative"],
    },

    isVerified: {
      type:    Boolean,
      default: false,
    },

    /* ════════════════════════════════════════
       NEW FIELDS ADDED FOR SETTINGS PAGE
    ════════════════════════════════════════ */
    timezone: {
      type:    String,
      default: "Asia/Kolkata",
    },

    subUsers: [SubUserSchema],

    apiKeys: [ApiKeySchema],

    notifications: {
      type:    NotificationSchema,
      default: () => ({}),
    },

    twoFactor: {
      type:    TwoFactorSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

/* ─────────────────────────────────────────────────
   YOUR EXISTING HOOKS — NOT CHANGED
───────────────────────────────────────────────── */
UserSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 12);
});

UserSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

/* ─────────────────────────────────────────────────
   NEW HELPER METHODS FOR API KEYS
───────────────────────────────────────────────── */
UserSchema.methods.generateApiKey = function (type) {
  const raw       = crypto.randomBytes(24).toString("base64url");
  const fullKey   = `efy_${type}_${raw}`;
  const maskedKey = `efy_${type}_${"•".repeat(24)}`;
  return { key: fullKey, maskedKey };
};

UserSchema.methods.initApiKeys = function () {
  ["live", "test"].forEach((type) => {
    if (!this.apiKeys.find((k) => k.type === type)) {
      const { key, maskedKey } = this.generateApiKey(type);
      this.apiKeys.push({ type, key, maskedKey });
    }
  });
};

/* ─────────────────────────────────────────────────
   EXPORT
───────────────────────────────────────────────── */
module.exports = mongoose.models.User || mongoose.model("User", UserSchema);