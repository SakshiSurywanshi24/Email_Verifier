// ══════════════════════════════════════════════════
// Backend/routes/account.js
// Works with your EXACT User.js schema
// Mount in server.js: app.use("/api", require("./routes/account"))
// ══════════════════════════════════════════════════

const express   = require("express");
const router    = express.Router();
const crypto    = require("crypto");
const speakeasy = require("speakeasy");
const QRCode    = require("qrcode");
const nodemailer = require("nodemailer");
const User      = require("../models/User");   // ← your existing User.js
const jwt       = require("jsonwebtoken");

// ══════════════════════════════════════════════════
// EMAIL TRANSPORTER  (EMAIL_USER + EMAIL_PASS)
// ══════════════════════════════════════════════════
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

async function sendInviteEmail(toEmail, name, tempPassword) {
  try {
    await transporter.sendMail({
      from:    `"E-fy Platform" <${process.env.EMAIL_USER}>`,
      to:      toEmail,
      subject: "You have been added as a sub-user on E-fy",
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px">
          <h2 style="color:#0b5563">Welcome to E-fy, ${name}!</h2>
          <p>You have been added as a sub-user. Use these credentials to log in:</p>
          <table style="background:#f8fafc;padding:16px;border-radius:8px;width:100%">
            <tr><td><strong>Email:</strong></td><td>${toEmail}</td></tr>
            <tr><td><strong>Temp Password:</strong></td><td><code style="background:#e2e8f0;padding:2px 6px;border-radius:4px">${tempPassword}</code></td></tr>
          </table>
          <p style="margin-top:16px;color:#64748b">Please change your password after first login.</p>
          <hr/><small style="color:#94a3b8">E-fy Platform — do not reply to this email.</small>
        </div>
      `,
    });
  } catch (err) {
    console.warn("[account] Invite email failed:", err.message);
  }
}

// ══════════════════════════════════════════════════
// AUTH MIDDLEWARE  (JWT_SECRET from .env)
// ══════════════════════════════════════════════════
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token  = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Unauthorized — no token provided" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
  }
}

// ══════════════════════════════════════════════════
// ACCOUNT — GET profile
// GET /api/account
// ══════════════════════════════════════════════════
router.get("/account", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({
      _id:     user._id,
      name:    user.name,
      email:   user.email,
      credits: user.credits,
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// ACCOUNT — UPDATE name & email
// PUT /api/account
// ══════════════════════════════════════════════════
router.put("/account", auth, async (req, res) => {
  try {
    const { name, email } = req.body;
    if (!name?.trim() || !email?.trim())
      return res.status(400).json({ message: "Name and email are required" });

    // Check email not taken by another user
    const conflict = await User.findOne({
      email: email.toLowerCase(),
      _id:   { $ne: req.user.id },
    });
    if (conflict)
      return res.status(409).json({ message: "Email already in use by another account" });

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { name: name.trim(), email: email.toLowerCase().trim() },
      { new: true, runValidators: true }
    ).select("-password");

    res.json({ _id: user._id, name: user.name, email: user.email });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// SUB-USERS — List
// GET /api/account/users
// ══════════════════════════════════════════════════
router.get("/account/users", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("subUsers");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ users: user.subUsers });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// SUB-USERS — Add
// POST /api/account/users
// body: { firstName, lastName, email, accountType }
// ══════════════════════════════════════════════════
router.post("/account/users", auth, async (req, res) => {
  try {
    const { firstName, lastName, email, accountType } = req.body;

    if (!firstName?.trim() || !lastName?.trim() || !email?.trim())
      return res.status(400).json({ message: "First name, last name, and email are required" });

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Check for duplicate email in subUsers array
    const duplicate = user.subUsers.find(
      (u) => u.email === email.toLowerCase().trim()
    );
    if (duplicate)
      return res.status(409).json({ message: "This email is already a sub-user" });

    const fullName = `${firstName.trim()} ${lastName.trim()}`;
    const role     = accountType === "isolated" ? "Isolated" : "Shared";

    // Push into embedded subUsers array
    user.subUsers.push({
      name:  fullName,
      email: email.toLowerCase().trim(),
      role,
    });

    await user.save();

    // Get the newly added sub-user (last item)
    const newSubUser = user.subUsers[user.subUsers.length - 1];

    // Send invite email (non-blocking, no temp password needed for embedded users)
    try {
      await transporter.sendMail({
        from:    `"E-fy Platform" <${process.env.EMAIL_USER}>`,
        to:      newSubUser.email,
        subject: "You have been added as a sub-user on E-fy",
        html: `
          <div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px">
            <h2 style="color:#0b5563">Welcome to E-fy, ${newSubUser.name}!</h2>
            <p>You have been added as a <strong>${role}</strong> sub-user by the account admin.</p>
            <p>Please contact your admin for login credentials.</p>
            <hr/><small style="color:#94a3b8">E-fy Platform</small>
          </div>
        `,
      });
    } catch (mailErr) {
      console.warn("[account] Sub-user invite email failed:", mailErr.message);
    }

    res.status(201).json({ user: newSubUser });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// SUB-USERS — Delete
// DELETE /api/account/users/:id
// ══════════════════════════════════════════════════
router.delete("/account/users/:id", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const before = user.subUsers.length;
    user.subUsers = user.subUsers.filter(
      (u) => u._id.toString() !== req.params.id
    );

    if (user.subUsers.length === before)
      return res.status(404).json({ message: "Sub-user not found" });

    await user.save();
    res.json({ message: "Sub-user removed successfully" });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// API KEYS — List  (masked, never expose raw key)
// GET /api/account/apikeys
// ══════════════════════════════════════════════════
router.get("/account/apikeys", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("apiKeys");
    if (!user) return res.status(404).json({ message: "User not found" });

    // Return safe version — no raw key
    const keys = user.apiKeys.map((k) => ({
      _id:       k._id,
      type:      k.type,
      maskedKey: k.maskedKey,
      createdAt: k.createdAt,
      lastUsed:  k.lastUsed,
    }));

    res.json({ keys });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// API KEYS — Generate new key
// POST /api/account/apikeys
// body: { type: "live" | "test" }
// ══════════════════════════════════════════════════
router.post("/account/apikeys", auth, async (req, res) => {
  try {
    const { type } = req.body;
    if (!["live", "test"].includes(type))
      return res.status(400).json({ message: "type must be 'live' or 'test'" });

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Use the generateApiKey helper already in your User model
    const { key, maskedKey } = user.generateApiKey(type);

    user.apiKeys.push({ type, key, maskedKey });
    await user.save();

    const newKey = user.apiKeys[user.apiKeys.length - 1];

    res.status(201).json({
      key: {
        _id:       newKey._id,
        type:      newKey.type,
        maskedKey: newKey.maskedKey,
        value:     key,          // ← raw key returned ONCE at generation
        createdAt: newKey.createdAt,
      },
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// API KEYS — Reveal raw key
// GET /api/account/apikeys/:id/reveal
// ══════════════════════════════════════════════════
router.get("/account/apikeys/:id/reveal", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("+apiKeys.key");
    if (!user) return res.status(404).json({ message: "User not found" });

    const apiKey = user.apiKeys.id(req.params.id);
    if (!apiKey) return res.status(404).json({ message: "API key not found" });
    if (!apiKey.key)
      return res.status(403).json({ message: "Key value no longer available — copy it right after generation." });

    res.json({ value: apiKey.key });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// API KEYS — Delete (revoke)
// DELETE /api/account/apikeys/:id
// ══════════════════════════════════════════════════
router.delete("/account/apikeys/:id", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const before = user.apiKeys.length;
    user.apiKeys = user.apiKeys.filter(
      (k) => k._id.toString() !== req.params.id
    );

    if (user.apiKeys.length === before)
      return res.status(404).json({ message: "API key not found" });

    await user.save();
    res.json({ message: "API key revoked" });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// 2FA — Get status
// GET /api/account/2fa
// ══════════════════════════════════════════════════
router.get("/account/2fa", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("twoFactor email");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({
      enabled:  user.twoFactor?.enabled  || false,
      verified: user.twoFactor?.verified || false,
      email:    user.email,
      qrUrl:    null,
      secret:   null,
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// 2FA — Enable (generate secret + QR)
// POST /api/account/2fa/enable
// ══════════════════════════════════════════════════
router.post("/account/2fa/enable", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("email twoFactor");
    if (!user) return res.status(404).json({ message: "User not found" });

    // Generate TOTP secret
    const secret = speakeasy.generateSecret({
      name:   `E-fy:${user.email}`,
      issuer: "E-fy",
      length: 20,
    });

    // Build QR code as base64 PNG (no external URL needed)
    const qrUrl = await QRCode.toDataURL(secret.otpauth_url);

    // Save secret to twoFactor embedded doc
    await User.findByIdAndUpdate(req.user.id, {
      "twoFactor.secret":   secret.base32,
      "twoFactor.enabled":  true,
      "twoFactor.verified": false,   // verified after first successful TOTP check
    });

    res.json({
      enabled:  true,
      verified: false,
      email:    user.email,
      secret:   secret.base32,
      qrUrl,                          // data:image/png;base64,...
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// 2FA — Disable (confirm with TOTP code first)
// POST /api/account/2fa/disable
// body: { token }
// ══════════════════════════════════════════════════
router.post("/account/2fa/disable", auth, async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ message: "TOTP token is required" });

    const user = await User.findById(req.user.id).select("twoFactor");
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.twoFactor?.enabled)
      return res.status(400).json({ message: "2FA is not currently enabled" });

    const valid = speakeasy.totp.verify({
      secret:   user.twoFactor.secret,
      encoding: "base32",
      token,
      window:   1,
    });

    if (!valid)
      return res.status(400).json({ message: "Invalid TOTP code — try again" });

    await User.findByIdAndUpdate(req.user.id, {
      "twoFactor.enabled":  false,
      "twoFactor.secret":   "",
      "twoFactor.verified": false,
    });

    res.json({ message: "2FA disabled successfully" });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// 2FA — Verify a TOTP code
// POST /api/account/2fa/verify
// body: { token }
// ══════════════════════════════════════════════════
router.post("/account/2fa/verify", auth, async (req, res) => {
  try {
    const { token } = req.body;
    const user = await User.findById(req.user.id).select("twoFactor");
    if (!user) return res.status(404).json({ message: "User not found" });

    const valid = speakeasy.totp.verify({
      secret:   user.twoFactor.secret,
      encoding: "base32",
      token,
      window:   1,
    });

    if (!valid)
      return res.status(400).json({ message: "Invalid TOTP code" });

    // Mark as verified on first successful check
    if (!user.twoFactor.verified) {
      await User.findByIdAndUpdate(req.user.id, {
        "twoFactor.verified": true,
      });
    }

    res.json({ valid: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// NOTIFICATIONS — Get prefs
// GET /api/account/notifications
// ══════════════════════════════════════════════════
router.get("/account/notifications", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("notifications");
    if (!user) return res.status(404).json({ message: "User not found" });

    // Return in the shape the frontend expects
    res.json({
      webhookUrl:      user.notifications?.webhookUrl      ?? "",
      lowCreditAmount: user.notifications?.lowCreditThreshold ?? 10,
      prefs: {
        noCreditWebhook:   user.notifications?.noCreditWebhook   ?? false,
        lowCreditWebhook:  user.notifications?.lowCreditWebhook  ?? false,
        fileReadyWebhook:  user.notifications?.fileReadyWebhook  ?? false,
        fileDeleteWebhook: user.notifications?.fileDeleteWebhook ?? false,
      },
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// NOTIFICATIONS — Save prefs
// PUT /api/account/notifications
// body: { webhookUrl, lowCreditAmount, prefs: { ... } }
// ══════════════════════════════════════════════════
router.put("/account/notifications", auth, async (req, res) => {
  try {
    const { webhookUrl, lowCreditAmount, prefs } = req.body;

    await User.findByIdAndUpdate(req.user.id, {
      "notifications.webhookUrl":         webhookUrl ?? "",
      "notifications.lowCreditThreshold": Number(lowCreditAmount) || 10,
      // prefs keys match your NotificationSchema field names exactly
      "notifications.noCreditWebhook":    prefs?.noCreditWebhook   ?? false,
      "notifications.lowCreditWebhook":   prefs?.lowCreditWebhook  ?? false,
      "notifications.fileReadyWebhook":   prefs?.fileReadyWebhook  ?? false,
      "notifications.fileDeleteWebhook":  prefs?.fileDeleteWebhook ?? false,
    });

    res.json({ message: "Notification preferences saved" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// SETTINGS — Get timezone
// GET /api/account/settings
// ══════════════════════════════════════════════════
router.get("/account/settings", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("timezone");
    if (!user) return res.status(404).json({ message: "User not found" });
    // Your User.js stores timezone directly on root, not nested
    res.json({ timezone: user.timezone || "" });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════
// SETTINGS — Save timezone
// PUT /api/account/settings
// body: { timezone }
// ══════════════════════════════════════════════════
router.put("/account/settings", auth, async (req, res) => {
  try {
    const { timezone } = req.body;
    if (!timezone)
      return res.status(400).json({ message: "Timezone is required" });

    // timezone is a root-level field in your User.js
    await User.findByIdAndUpdate(req.user.id, { timezone });
    res.json({ message: "Timezone saved" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

module.exports = router;