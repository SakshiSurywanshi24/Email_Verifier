const express  = require("express");
const router   = express.Router();
const crypto   = require("crypto");
const speakeasy = require("speakeasy");   // npm install speakeasy
const User     = require("../models/User");
const authMiddleware = require("../middleware/auth");  // your existing JWT middleware

// Apply auth to all routes in this file
router.use(authMiddleware);

/* ═══════════════════════════════════════════════════
   ACCOUNT ROUTES
   GET  /api/settings/account        → get profile
   PUT  /api/settings/account        → update name/email
═══════════════════════════════════════════════════ */

// GET profile
router.get("/account", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(
      "name email role timezone credits createdAt"
    );
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT update name/email
router.put("/account", async (req, res) => {
  try {
    const { name, email } = req.body;

    if (!name?.trim())  return res.status(400).json({ success: false, message: "Name is required" });
    if (!email?.trim()) return res.status(400).json({ success: false, message: "Email is required" });

    // Check email not taken by another user
    const existing = await User.findOne({ email: email.toLowerCase(), _id: { $ne: req.user.id } });
    if (existing) return res.status(400).json({ success: false, message: "Email already in use" });

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { name: name.trim(), email: email.toLowerCase().trim() },
      { new: true, select: "name email role timezone" }
    );

    res.json({ success: true, message: "Account updated successfully", data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ═══════════════════════════════════════════════════
   API KEYS ROUTES
   GET    /api/settings/apikeys          → get all keys
   POST   /api/settings/apikeys/generate → generate new key
   DELETE /api/settings/apikeys/:keyId   → delete a key
   GET    /api/settings/apikeys/:keyId/reveal → reveal full key
═══════════════════════════════════════════════════ */

// GET all API keys (masked)
router.get("/apikeys", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("apiKeys");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Return masked keys only (never send full key)
    const keys = user.apiKeys.map((k) => ({
      _id:       k._id,
      type:      k.type,
      maskedKey: k.maskedKey,
      createdAt: k.createdAt,
      lastUsed:  k.lastUsed,
    }));

    res.json({ success: true, data: keys });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST generate new API key
router.post("/apikeys/generate", async (req, res) => {
  try {
    const { type } = req.body;  // "live" or "test"

    if (!["live", "test"].includes(type)) {
      return res.status(400).json({ success: false, message: "Type must be 'live' or 'test'" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Remove existing key of same type
    user.apiKeys = user.apiKeys.filter((k) => k.type !== type);

    // Generate new key
    const { key, maskedKey } = user.generateApiKey(type);
    user.apiKeys.push({ type, key, maskedKey });
    await user.save();

    // Return FULL key only once at generation time
    res.json({
      success: true,
      message: "API key generated successfully",
      data: { type, key, maskedKey },  // full key shown ONCE
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET reveal full key (one-time copy)
router.get("/apikeys/:keyId/reveal", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("apiKeys");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    const apiKey = user.apiKeys.id(req.params.keyId);
    if (!apiKey) return res.status(404).json({ success: false, message: "Key not found" });

    // Update lastUsed
    apiKey.lastUsed = new Date();
    await user.save();

    res.json({ success: true, data: { key: apiKey.key } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE api key
router.delete("/apikeys/:keyId", async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    user.apiKeys = user.apiKeys.filter(
      (k) => k._id.toString() !== req.params.keyId
    );
    await user.save();

    res.json({ success: true, message: "API key deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ═══════════════════════════════════════════════════
   2FA ROUTES
   GET  /api/settings/2fa/setup    → generate secret + QR
   POST /api/settings/2fa/verify   → verify OTP + enable
   POST /api/settings/2fa/disable  → disable 2FA
   GET  /api/settings/2fa/status   → get current status
═══════════════════════════════════════════════════ */

// GET setup — generate secret and QR URL
router.get("/2fa/setup", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("email twoFactor name");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Generate new TOTP secret
    const secret = speakeasy.generateSecret({
      name:   `E-fy:${user.email}`,
      issuer: "E-fy",
      length: 20,
    });

    // Save secret (not yet verified/enabled)
    user.twoFactor.secret   = secret.base32;
    user.twoFactor.verified = false;
    await user.save();

    // Build QR URL using free qrserver API
    const otpUri = secret.otpauth_url;
    const qrUrl  = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=8&data=${encodeURIComponent(otpUri)}`;

    res.json({
      success: true,
      data: {
        secret:  secret.base32,  // for manual entry
        qrUrl,                   // for QR scan
        email:   user.email,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST verify OTP and enable 2FA
router.post("/2fa/verify", async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ success: false, message: "OTP token required" });

    const user = await User.findById(req.user.id).select("twoFactor");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactor.secret) {
      return res.status(400).json({ success: false, message: "Run 2FA setup first" });
    }

    // Verify token
    const valid = speakeasy.totp.verify({
      secret:   user.twoFactor.secret,
      encoding: "base32",
      token:    token.toString().replace(/\s/g, ""),
      window:   1,  // allow ±30 seconds
    });

    if (!valid) return res.status(400).json({ success: false, message: "Invalid OTP code" });

    // Enable 2FA
    user.twoFactor.enabled  = true;
    user.twoFactor.verified = true;
    await user.save();

    res.json({ success: true, message: "2FA enabled successfully" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST disable 2FA
router.post("/2fa/disable", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("twoFactor");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    user.twoFactor.enabled  = false;
    user.twoFactor.verified = false;
    user.twoFactor.secret   = "";
    await user.save();

    res.json({ success: true, message: "2FA disabled successfully" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET 2FA status
router.get("/2fa/status", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("twoFactor");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    res.json({
      success: true,
      data: {
        enabled:  user.twoFactor.enabled,
        verified: user.twoFactor.verified,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ═══════════════════════════════════════════════════
   NOTIFICATIONS ROUTES
   GET /api/settings/notifications       → get preferences
   PUT /api/settings/notifications       → save preferences
═══════════════════════════════════════════════════ */

// GET notification preferences
router.get("/notifications", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("notifications");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    res.json({ success: true, data: user.notifications });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT save notification preferences
router.put("/notifications", async (req, res) => {
  try {
    const {
      webhookUrl,
      noCreditWebhook,
      lowCreditWebhook,
      fileReadyWebhook,
      fileDeleteWebhook,
      lowCreditThreshold,
    } = req.body;

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Update only provided fields
    if (webhookUrl        !== undefined) user.notifications.webhookUrl         = webhookUrl;
    if (noCreditWebhook   !== undefined) user.notifications.noCreditWebhook    = noCreditWebhook;
    if (lowCreditWebhook  !== undefined) user.notifications.lowCreditWebhook   = lowCreditWebhook;
    if (fileReadyWebhook  !== undefined) user.notifications.fileReadyWebhook   = fileReadyWebhook;
    if (fileDeleteWebhook !== undefined) user.notifications.fileDeleteWebhook  = fileDeleteWebhook;
    if (lowCreditThreshold !== undefined) user.notifications.lowCreditThreshold = Number(lowCreditThreshold);

    await user.save();

    res.json({ success: true, message: "Notification settings saved", data: user.notifications });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ═══════════════════════════════════════════════════
   SUB-USERS ROUTES
   GET    /api/settings/subusers          → list all
   POST   /api/settings/subusers          → add new
   PUT    /api/settings/subusers/:id      → edit
   DELETE /api/settings/subusers/:id      → remove
═══════════════════════════════════════════════════ */

// GET all sub-users
router.get("/subusers", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("subUsers name email role");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Include admin as first user in list
    const allUsers = [
      { _id: user._id, name: user.name, email: user.email, role: user.role },
      ...user.subUsers,
    ];

    res.json({ success: true, data: allUsers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST add sub-user
router.post("/subusers", async (req, res) => {
  try {
    const { name, email, role } = req.body;

    if (!name?.trim())  return res.status(400).json({ success: false, message: "Name is required" });
    if (!email?.trim()) return res.status(400).json({ success: false, message: "Email is required" });

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Check duplicate email in subusers
    const duplicate = user.subUsers.find(
      (u) => u.email === email.toLowerCase().trim()
    );
    if (duplicate) {
      return res.status(400).json({ success: false, message: "Sub-user with this email already exists" });
    }

    const newSubUser = {
      name:  name.trim(),
      email: email.toLowerCase().trim(),
      role:  role || "Shared",
    };

    user.subUsers.push(newSubUser);
    await user.save();

    const added = user.subUsers[user.subUsers.length - 1];
    res.status(201).json({ success: true, message: "Sub-user added", data: added });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT edit sub-user
router.put("/subusers/:id", async (req, res) => {
  try {
    const { name, email, role } = req.body;

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    const subUser = user.subUsers.id(req.params.id);
    if (!subUser) return res.status(404).json({ success: false, message: "Sub-user not found" });

    if (name)  subUser.name  = name.trim();
    if (email) subUser.email = email.toLowerCase().trim();
    if (role)  subUser.role  = role;

    await user.save();

    res.json({ success: true, message: "Sub-user updated", data: subUser });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE sub-user
router.delete("/subusers/:id", async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    user.subUsers = user.subUsers.filter(
      (u) => u._id.toString() !== req.params.id
    );
    await user.save();

    res.json({ success: true, message: "Sub-user removed" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ═══════════════════════════════════════════════════
   TIMEZONE ROUTE
   GET /api/settings/timezone       → get timezone
   PUT /api/settings/timezone       → save timezone
═══════════════════════════════════════════════════ */

// GET timezone
router.get("/timezone", async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("timezone");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    res.json({ success: true, data: { timezone: user.timezone } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT save timezone
router.put("/timezone", async (req, res) => {
  try {
    const { timezone } = req.body;
    if (!timezone) return res.status(400).json({ success: false, message: "Timezone is required" });

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { timezone },
      { new: true, select: "timezone" }
    );

    res.json({ success: true, message: "Timezone saved", data: { timezone: user.timezone } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;