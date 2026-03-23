// ══════════════════════════════════════════════════
// Frontend/efy-ui/src/api.js
// Central API service — matches your exact User.js schema
// ══════════════════════════════════════════════════

const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000/api";

// ── Shared fetch helper ────────────────────────────
async function request(method, path, body = null) {
  // Matches Login.jsx exactly:
  //   keepLoggedIn=true  → localStorage.setItem("efy_token", ...)
  //   keepLoggedIn=false → sessionStorage.setItem("efy_token", ...)
  const token = localStorage.getItem("efy_token")
             || sessionStorage.getItem("efy_token");
  const opts = {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
  const res  = await fetch(`${BASE_URL}${path}`, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "Request failed");
  return data;
}

const get   = (path)       => request("GET",    path);
const post  = (path, body) => request("POST",   path, body);
const put   = (path, body) => request("PUT",    path, body);
const del   = (path)       => request("DELETE", path);

// ══════════════════════════════════════════════════
// ACCOUNT
// ══════════════════════════════════════════════════
export const accountAPI = {
  /** GET /api/account */
  getProfile: () => get("/account"),

  /** PUT /api/account  — body: { name, email } */
  updateProfile: ({ name, email }) => put("/account", { name, email }),
};

// ══════════════════════════════════════════════════
// SUB-USERS  (stored as embedded array in your User doc)
// ══════════════════════════════════════════════════
export const usersAPI = {
  /** GET /api/account/users → { users: [...] } */
  list: () => get("/account/users"),

  /** POST /api/account/users
   *  body: { firstName, lastName, email, accountType }
   *  → { user: { _id, name, email, role, createdAt } }
   */
  add: (user) => post("/account/users", user),

  /** DELETE /api/account/users/:id */
  remove: (id) => del(`/account/users/${id}`),
};

// ══════════════════════════════════════════════════
// API KEYS  (stored as embedded array in your User doc)
// Your ApiKeySchema fields: type, key, maskedKey, createdAt, lastUsed
// ══════════════════════════════════════════════════
export const apiKeysAPI = {
  /** GET /api/account/apikeys
   *  → { keys: [{ _id, type, maskedKey, createdAt, lastUsed }] }
   */
  list: () => get("/account/apikeys"),

  /** POST /api/account/apikeys
   *  body: { type: "live" | "test" }
   *  → { key: { _id, type, maskedKey, value, createdAt } }
   *  NOTE: `value` (raw key) is only returned here, at generation time
   */
  generate: (type) => post("/account/apikeys", { type }),

  /** GET /api/account/apikeys/:id/reveal
   *  → { value: "efy_live_..." }
   */
  reveal: (id) => get(`/account/apikeys/${id}/reveal`),

  /** DELETE /api/account/apikeys/:id */
  revoke: (id) => del(`/account/apikeys/${id}`),
};

// ══════════════════════════════════════════════════
// TWO-FACTOR AUTH
// Your TwoFactorSchema fields: enabled, secret, verified
// ══════════════════════════════════════════════════
export const twoFactorAPI = {
  /** GET /api/account/2fa
   *  → { enabled, verified, email, qrUrl, secret }
   */
  getStatus: () => get("/account/2fa"),

  /** POST /api/account/2fa/enable
   *  → { enabled, verified, email, secret, qrUrl }
   */
  enable: () => post("/account/2fa/enable"),

  /** POST /api/account/2fa/disable
   *  body: { token }  — TOTP code for confirmation
   */
  disable: (token) => post("/account/2fa/disable", { token }),

  /** POST /api/account/2fa/verify
   *  body: { token }
   *  → { valid: true }
   */
  verify: (token) => post("/account/2fa/verify", { token }),
};

// ══════════════════════════════════════════════════
// NOTIFICATIONS
// Your NotificationSchema fields:
//   webhookUrl, noCreditWebhook, lowCreditWebhook,
//   fileReadyWebhook, fileDeleteWebhook, lowCreditThreshold
// ══════════════════════════════════════════════════
export const notificationsAPI = {
  /** GET /api/account/notifications
   *  → { webhookUrl, lowCreditAmount, prefs: { noCreditWebhook, ... } }
   */
  getPrefs: () => get("/account/notifications"),

  /** PUT /api/account/notifications
   *  body: { webhookUrl, lowCreditAmount, prefs: { ... } }
   */
  savePrefs: (payload) => put("/account/notifications", payload),
};

// ══════════════════════════════════════════════════
// SETTINGS / TIMEZONE
// timezone is a root-level field in your User.js
// ══════════════════════════════════════════════════
export const othersAPI = {
  /** GET /api/account/settings → { timezone } */
  getSettings: () => get("/account/settings"),

  /** PUT /api/account/settings  body: { timezone } */
  saveSettings: (timezone) => put("/account/settings", { timezone }),
};