import React, { useEffect, useState, useCallback } from "react";
import {
  FaUser, FaEnvelope, FaShieldAlt,
  FaTimes, FaKey, FaBell, FaCog,
  FaCheckCircle, FaCopy, FaLock,
  FaCoins, FaClock, FaSignOutAlt,
  FaIdBadge, FaTrash, FaSync, FaEye,
  FaEyeSlash, FaExclamationTriangle, FaSpinner,
} from "react-icons/fa";
import { accountAPI, usersAPI, apiKeysAPI, twoFactorAPI, notificationsAPI, othersAPI } from "./api";
import { useToast } from "./useToast";
import "./Creditbalancepage.css";

// ══════════════════════════════════════════════════
// TABS CONFIG
// ══════════════════════════════════════════════════
const TABS = [
  { id: "account",       label: "Account",      icon: <FaUser />  },
  { id: "apikeys",       label: "API Keys",      icon: <FaKey />   },
  { id: "twofactor",     label: "2FA Auth",      icon: <FaLock />  },
  { id: "notifications", label: "Notifications", icon: <FaBell />  },
  { id: "others",        label: "Others",        icon: <FaCog />   },
];

// ══════════════════════════════════════════════════
// SHARED UI COMPONENTS
// ══════════════════════════════════════════════════
function Avatar({ name = "?", size = 52, fontSize = 18 }) {
  const initials = name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="cb-avatar-circle" style={{ width: size, height: size, fontSize }}>
      {initials}
    </div>
  );
}

function Card({ children, className = "" }) {
  return <div className={`cb-card ${className}`}>{children}</div>;
}

function Toggle({ checked, onChange, disabled = false }) {
  return (
    <label className={`cb-toggle ${disabled ? "cb-toggle-disabled" : ""}`}>
      <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} />
      <span className="cb-toggle-track" />
    </label>
  );
}

function Spinner({ size = 16 }) {
  return <FaSpinner className="cb-spinner" style={{ fontSize: size }} />;
}

// ── Toast container ─────────────────────────────────
function ToastContainer({ toasts, onRemove }) {
  return (
    <div className="cb-toast-container">
      {toasts.map(t => (
        <div key={t.id} className={`cb-toast cb-toast-${t.type}`}>
          {t.type === "success" && <FaCheckCircle />}
          {t.type === "error"   && <FaExclamationTriangle />}
          <span>{t.message}</span>
          <button onClick={() => onRemove(t.id)} className="cb-toast-close"><FaTimes /></button>
        </div>
      ))}
    </div>
  );
}

// ══════════════════════════════════════════════════
// LOGGED-IN BANNER
// ══════════════════════════════════════════════════
function LoggedInBanner({ name, email }) {
  return (
    <div className="cb-login-banner">
      <div className="cb-login-left">
        <div className="cb-login-avatar-wrap">
          <Avatar name={name || "?"} size={60} fontSize={22} />
          <span className="cb-online-dot" />
        </div>
        <div className="cb-login-info">
          <div className="cb-login-name">{name}</div>
          <div className="cb-login-email">{email}</div>
          <div className="cb-login-status">
            <span className="cb-status-dot" />
            Logged in
          </div>
        </div>
      </div>
      <div className="cb-login-right">
        <span className="cb-admin-chip"><FaIdBadge /> Admin</span>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════
// ACCOUNT TAB
// ══════════════════════════════════════════════════
function AccountTab({ profile, users, loading, onEdit, onAddUserClick, onDeleteUser }) {
  const displayUsers = users.length
    ? users
    : profile ? [{ _id: "main", name: profile.name, email: profile.email, role: "Admin" }] : [];

  return (
    <div className="cb-tab-panel">
      <div className="cb-panel-header">
        <div>
          <h2 className="cb-panel-title">Account</h2>
          <p className="cb-panel-sub">Manage your account details and sub-users</p>
        </div>
        <button className="cb-action-btn cb-action-primary" onClick={onAddUserClick}>
          + Add New User
        </button>
      </div>

      {loading ? (
        <div className="cb-loading-row"><Spinner size={24} /> Loading users…</div>
      ) : (
        <div className="cb-user-list">
          {displayUsers.map((u, idx) => (
            <Card key={u._id ?? idx} className="cb-user-card">
              <div className="cb-user-card-left">
                <Avatar name={u.name} size={52} fontSize={18} />
                <div className="cb-user-text">
                  <div className="cb-user-name">{u.name}</div>
                  <div className="cb-user-email">{u.email}</div>
                  {u.role && <span className="cb-role-badge">{u.role}</span>}
                </div>
              </div>
              <div className="cb-user-actions">
                {u.role !== "Admin" && (
                  <button className="cb-action-btn cb-action-danger" onClick={() => onDeleteUser(u._id)}>
                    <FaTrash /> Remove
                  </button>
                )}
                <button className="cb-link-btn" onClick={onEdit}>Edit Account</button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════
// API KEYS TAB
// ══════════════════════════════════════════════════
function ApiKeysTab({ toast }) {
  const [keys,        setKeys]        = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [generating,  setGenerating]  = useState(false);
  const [revealedKey, setRevealedKey] = useState({});   // { id: plaintext }
  const [copied,      setCopied]      = useState("");

  const loadKeys = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiKeysAPI.list();
      setKeys(data.keys || []);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { loadKeys(); }, [loadKeys]);

  const handleGenerate = async (type) => {
    try {
      setGenerating(true);
      const data = await apiKeysAPI.generate(type);
      toast(`New ${type} API key generated!`, "success");
      // Show the full key immediately after creation
      setRevealedKey(prev => ({ ...prev, [data.key._id]: data.key.value }));
      await loadKeys();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  const handleReveal = async (id) => {
    if (revealedKey[id]) {
      setRevealedKey(prev => { const c = { ...prev }; delete c[id]; return c; });
      return;
    }
    try {
      const data = await apiKeysAPI.reveal(id);
      setRevealedKey(prev => ({ ...prev, [id]: data.value }));
    } catch (e) {
      toast(e.message, "error");
    }
  };

  const handleCopy = (id, value) => {
    navigator.clipboard.writeText(value).catch(() => {});
    setCopied(id);
    setTimeout(() => setCopied(""), 2000);
  };

  const handleRevoke = async (id) => {
    if (!window.confirm("Revoke this API key? This cannot be undone.")) return;
    try {
      await apiKeysAPI.revoke(id);
      toast("API key revoked", "success");
      setRevealedKey(prev => { const c = { ...prev }; delete c[id]; return c; });
      await loadKeys();
    } catch (e) {
      toast(e.message, "error");
    }
  };

  return (
    <div className="cb-tab-panel">
      <div className="cb-panel-header">
        <div>
          <h2 className="cb-panel-title">API Keys</h2>
          <p className="cb-panel-sub">Use these keys to authenticate API requests</p>
        </div>
        <div className="cb-btn-group">
          <button className="cb-action-btn cb-action-primary" onClick={() => handleGenerate("live")} disabled={generating}>
            {generating ? <Spinner /> : "+ Live Key"}
          </button>
          <button className="cb-action-btn cb-action-ghost" onClick={() => handleGenerate("test")} disabled={generating}>
            {generating ? <Spinner /> : "+ Test Key"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="cb-loading-row"><Spinner size={24} /> Loading keys…</div>
      ) : keys.length === 0 ? (
        <Card className="cb-empty-state">
          <FaKey className="cb-empty-icon" />
          <p>No API keys yet. Generate your first key above.</p>
        </Card>
      ) : (
        <div className="cb-api-keys-stack">
          {keys.map(k => (
            <Card key={k._id} className="cb-api-key-card">
              <div className="cb-api-key-meta">
                <div className="cb-api-key-header">
                  <span className="cb-api-key-label">{k.type === "live" ? "Live" : "Test"} API Key</span>
                  <span className={`cb-key-status-badge ${k.type}`}>{k.type}</span>
                </div>
                <span className="cb-api-key-masked">
                  {revealedKey[k._id]
                    ? revealedKey[k._id]
                    : (k.maskedKey || "efy_•••••••••••••••••••••••••••••")}
                </span>
                <span className="cb-api-key-created">Created: {new Date(k.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="cb-api-key-actions">
                <button className="cb-icon-btn" title={revealedKey[k._id] ? "Hide key" : "Reveal key"} onClick={() => handleReveal(k._id)}>
                  {revealedKey[k._id] ? <FaEyeSlash /> : <FaEye />}
                </button>
                <button
                  className={`cb-copy-btn ${copied === k._id ? "cb-copied" : ""}`}
                  onClick={() => handleCopy(k._id, revealedKey[k._id] || k.maskedKey)}
                  disabled={!revealedKey[k._id]}
                  title={revealedKey[k._id] ? "Copy key" : "Reveal key first"}
                >
                  {copied === k._id ? <><FaCheckCircle /> Copied</> : <><FaCopy /> Copy</>}
                </button>
                <button className="cb-icon-btn cb-icon-danger" title="Revoke key" onClick={() => handleRevoke(k._id)}>
                  <FaTrash />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="cb-info-banner">
        <FaShieldAlt className="cb-info-banner-icon" />
        <div>
          <strong>Keep your API keys secure</strong>
          <p>Never share your keys or expose them in client-side code. Keys are shown only once after generation.</p>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════
// STORE ICONS
// ══════════════════════════════════════════════════
function MicrosoftIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 21 21">
      <rect x="1"  y="1"  width="9" height="9" fill="#F25022"/>
      <rect x="11" y="1"  width="9" height="9" fill="#7FBA00"/>
      <rect x="1"  y="11" width="9" height="9" fill="#00A4EF"/>
      <rect x="11" y="11" width="9" height="9" fill="#FFB900"/>
    </svg>
  );
}
function GooglePlayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24">
      <path d="M3.18 23.76c.37.21.8.23 1.2.07l11.4-6.58-2.57-2.57L3.18 23.76z" fill="#EA4335"/>
      <path d="M21.54 10.31 18.3 8.46l-2.88 2.88 2.88 2.88 3.27-1.88c.93-.54.93-1.49-.03-2.03z" fill="#FBBC04"/>
      <path d="M3.18.24C2.74.47 2.44.93 2.44 1.55v20.9c0 .62.3 1.08.74 1.31l11.06-11.06L3.18.24z" fill="#4285F4"/>
      <path d="M4.38.31l11.04 6.37-2.57 2.57L1.42.17C1.82.02 2.24.04 2.61.25z" fill="#34A853"/>
    </svg>
  );
}
function AppStoreIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24">
      <defs>
        <linearGradient id="as-g" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1AC9FF"/><stop offset="1" stopColor="#0070C9"/>
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="5.5" fill="url(#as-g)"/>
      <path d="M12 5.5l-1.7 3h1.1l1.1-1.9 1.1 1.9h1.1L13 5.5h-1zm-5.2 2l1.7 3h-1.1l-1.6-2.2L4.2 12.5H3.1l2.2-4-.5-.1V7h1.8v.5h-.8zm10.4 0h1.8v.5h-.8l2.2 4h-1.1l-1.6-2.2-1.6 2.2h-1.1l2.2-4zM6.8 13l1.7 3h-1.1l-1.6-2.2L4.2 16H3.1l1.7-3h-.9v-1.5h3.8V13H6.8zm10.4 0h-1.5l1.7 3H16.3l-1.7-3h-.9v-1.5h3.8V13h-.3z" fill="white"/>
    </svg>
  );
}

// ══════════════════════════════════════════════════
// 2FA TAB
// ══════════════════════════════════════════════════
function TwoFactorTab({ toast }) {
  const [status,    setStatus]    = useState(null);  // { enabled, secret, qrUrl }
  const [loading,   setLoading]   = useState(true);
  const [saving,    setSaving]    = useState(false);
  const [showCode,  setShowCode]  = useState(false);
  const [verifyTok, setVerifyTok] = useState("");
  const [showVerify, setShowVerify] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await twoFactorAPI.getStatus();
        setStatus(data);
      } catch (e) {
        toast(e.message, "error");
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  const handleToggle = async () => {
    if (!status) return;
    if (!status.enabled) {
      // Enable 2FA
      try {
        setSaving(true);
        const data = await twoFactorAPI.enable();
        setStatus(data);
        toast("2FA enabled! Scan the QR code with your app.", "success");
      } catch (e) {
        toast(e.message, "error");
      } finally {
        setSaving(false);
      }
    } else {
      // Show verify step before disabling
      setShowVerify(true);
    }
  };

  const handleDisable = async () => {
    if (!verifyTok.trim()) { toast("Enter your TOTP code to confirm", "error"); return; }
    try {
      setSaving(true);
      await twoFactorAPI.disable(verifyTok);
      setStatus(prev => ({ ...prev, enabled: false, secret: null, qrUrl: null }));
      setShowVerify(false);
      setVerifyTok("");
      toast("2FA disabled successfully", "success");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const secret = status?.secret || "—";
  const qrUrl  = status?.qrUrl  || null;

  const stores = [
    { label: "Microsoft Store", icon: <MicrosoftIcon /> },
    { label: "Google Play",     icon: <GooglePlayIcon /> },
    { label: "App Store",       icon: <AppStoreIcon /> },
  ];

  if (loading) return <div className="cb-loading-row"><Spinner size={24} /> Loading 2FA status…</div>;

  return (
    <div className="cb-tab-panel">
      <div className="cb-panel-header">
        <div className="cb-2fa-head-left">
          <div className="cb-google-badge">G</div>
          <div>
            <h2 className="cb-panel-title">Two-Factor Authentication</h2>
            <p className="cb-panel-sub">Secure your account with Google Authenticator</p>
          </div>
        </div>
        <div className="cb-2fa-toggle-wrap">
          <span className="cb-2fa-toggle-label">{status?.enabled ? "Enabled" : "Disabled"}</span>
          <Toggle checked={!!status?.enabled} onChange={handleToggle} disabled={saving} />
        </div>
      </div>

      {/* Verify modal before disabling */}
      {showVerify && (
        <Card className="cb-verify-card">
          <h4>Confirm Disable 2FA</h4>
          <p>Enter the 6-digit code from your authenticator app to confirm.</p>
          <div className="cb-otp-row">
            <input
              className="cb-input cb-otp-input"
              type="text"
              maxLength={6}
              placeholder="000000"
              value={verifyTok}
              onChange={e => setVerifyTok(e.target.value.replace(/\D/g, ""))}
            />
            <button className="cb-action-btn cb-action-danger" onClick={handleDisable} disabled={saving}>
              {saving ? <Spinner /> : "Confirm Disable"}
            </button>
            <button className="cb-action-btn cb-action-ghost" onClick={() => { setShowVerify(false); setVerifyTok(""); }}>
              Cancel
            </button>
          </div>
        </Card>
      )}

      <div className="cb-2fa-steps">

        {/* Step 1 */}
        <Card className="cb-2fa-step-card">
          <div className="cb-step-num">1</div>
          <div className="cb-step-body">
            <h4>Install Authenticator App</h4>
            <p>Download Google Authenticator from your device's store.</p>
            <div className="cb-store-links">
              {stores.map(s => (
                <button key={s.label} className="cb-store-btn">{s.icon}<span>{s.label}</span></button>
              ))}
            </div>
          </div>
        </Card>

        {/* Step 2 */}
        <Card className="cb-2fa-step-card">
          <div className="cb-step-num">2</div>
          <div className="cb-step-body">
            <h4>Scan the QR Code</h4>
            <p>Open the app, tap <strong>+</strong>, then scan the code below.</p>
            {!status?.enabled ? (
              <div className="cb-qr-disabled">
                <FaLock />
                <span>Enable 2FA to see QR code</span>
              </div>
            ) : (
              <>
                <div className="cb-qr-box">
                  {qrUrl ? (
                    <img src={qrUrl} alt="OTP QR Code" className="cb-qr-img"
                      onError={e => { e.target.style.display = "none"; e.target.nextSibling.style.display = "flex"; }} />
                  ) : null}
                  <div className="cb-qr-fallback" style={{ display: qrUrl ? "none" : "flex" }}>
                    📷 Scan manually using code below
                  </div>
                </div>
                <p className="cb-qr-hint">Account: <strong>{status?.email || "your account"}</strong></p>
              </>
            )}
          </div>
        </Card>

        {/* Step 3 */}
        <Card className="cb-2fa-step-card">
          <div className="cb-step-num">3</div>
          <div className="cb-step-body">
            <h4>Or Enter Code Manually</h4>
            <p>Can't scan? Paste this secret key into your authenticator app.</p>
            {!status?.enabled ? (
              <div className="cb-qr-disabled">
                <FaLock />
                <span>Enable 2FA first</span>
              </div>
            ) : (
              <>
                <div className="cb-secret-box">
                  <span className="cb-secret-code">
                    {showCode ? secret : "•".repeat(Math.max(secret.length, 16))}
                  </span>
                </div>
                <div className="cb-secret-actions">
                  <button className="cb-action-btn cb-action-ghost" onClick={() => setShowCode(s => !s)}>
                    {showCode ? <><FaEyeSlash /> Hide</> : <><FaEye /> Show</>}
                  </button>
                  <button className="cb-action-btn cb-action-ghost" onClick={() => { navigator.clipboard.writeText(secret); toast("Secret copied!", "success"); }}>
                    <FaCopy /> Copy
                  </button>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════
// NOTIFICATIONS TAB
// ══════════════════════════════════════════════════
function NotificationsTab({ toast }) {
  const [prefs, setPrefs] = useState({
    noCreditWebhook: false, lowCreditWebhook: false,
    fileReadyWebhook: false, fileDeleteWebhook: false,
  });
  const [webhookUrl,      setWebhookUrl]      = useState("");
  const [lowCreditAmount, setLowCreditAmount] = useState("");
  const [loading,         setLoading]         = useState(true);
  const [saving,          setSaving]          = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await notificationsAPI.getPrefs();
        setWebhookUrl(data.webhookUrl || "");
        setLowCreditAmount(data.lowCreditAmount || "");
        setPrefs(data.prefs || prefs);
      } catch (e) {
        toast(e.message, "error");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async () => {
    if (prefs.lowCreditWebhook && !lowCreditAmount) {
      toast("Please enter a low credit threshold amount", "error");
      return;
    }
    try {
      setSaving(true);
      await notificationsAPI.savePrefs({ webhookUrl, lowCreditAmount: Number(lowCreditAmount), prefs });
      toast("Notification settings saved!", "success");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const toggle = key => setPrefs(p => ({ ...p, [key]: !p[key] }));

  const rows = [
    { key: "noCreditWebhook",   label: "No Credit Notification",   desc: "Alert when credits reach zero" },
    { key: "lowCreditWebhook",  label: "Low Credit Notification",  desc: "Alert when balance is running low" },
    { key: "fileReadyWebhook",  label: "File Ready Notification",  desc: "Alert when file validation completes" },
    { key: "fileDeleteWebhook", label: "File Delete Notification", desc: "Alert when a file is deleted" },
  ];

  if (loading) return <div className="cb-loading-row"><Spinner size={24} /> Loading settings…</div>;

  return (
    <div className="cb-tab-panel">
      <div className="cb-panel-header">
        <div>
          <h2 className="cb-panel-title">Notifications</h2>
          <p className="cb-panel-sub">Configure webhook alerts for your account events</p>
        </div>
      </div>
      <Card className="cb-notif-card">
        <div className="cb-field-group">
          <label className="cb-field-label">Webhook URL</label>
          <input
            className="cb-input"
            type="url"
            placeholder="https://mydomain.com/webhook"
            value={webhookUrl}
            onChange={e => setWebhookUrl(e.target.value)}
          />
        </div>
        <div className="cb-notif-rows">
          {rows.map(row => (
            <div key={row.key} className="cb-notif-row">
              <div className="cb-notif-info">
                <span className="cb-notif-label">{row.label}</span>
                <span className="cb-notif-desc">{row.desc}</span>
              </div>
              <Toggle checked={prefs[row.key]} onChange={() => toggle(row.key)} />
            </div>
          ))}
        </div>
        {prefs.lowCreditWebhook && (
          <div className="cb-field-group" style={{ marginTop: 12 }}>
            <label className="cb-field-label">Low credit threshold amount</label>
            <input
              className="cb-input cb-input-sm"
              type="number"
              min={1}
              placeholder="e.g. 10"
              value={lowCreditAmount}
              onChange={e => setLowCreditAmount(e.target.value)}
            />
          </div>
        )}
        <div className="cb-card-footer">
          <button className="cb-action-btn cb-action-primary" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Saving…</> : "Save Settings"}
          </button>
        </div>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════
// OTHERS (TIMEZONE) TAB
// ══════════════════════════════════════════════════
function OthersTab({ toast }) {
  const [timezone, setTimezone] = useState("");
  const [utcNow,   setUtcNow]   = useState(() => new Date());
  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(false);

  useEffect(() => {
    const t = setInterval(() => setUtcNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await othersAPI.getSettings();
        setTimezone(data.timezone || "");
      } catch (e) {
        toast(e.message, "error");
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  const handleSave = async () => {
    if (!timezone) { toast("Please select a timezone", "error"); return; }
    try {
      setSaving(true);
      await othersAPI.saveSettings(timezone);
      toast("Timezone saved!", "success");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const pad = n => String(n).padStart(2, "0");
  const dateTime = `${utcNow.getUTCFullYear()}-${pad(utcNow.getUTCMonth()+1)}-${pad(utcNow.getUTCDate())} `
    + `${pad(utcNow.getUTCHours())}:${pad(utcNow.getUTCMinutes())}:${pad(utcNow.getUTCSeconds())} UTC`;

  const timezones = [
    { value: "Asia/Kolkata",        label: "India Standard Time (IST)"     },
    { value: "America/New_York",    label: "Eastern Time (ET)"             },
    { value: "America/Chicago",     label: "Central Time (CT)"             },
    { value: "America/Los_Angeles", label: "Pacific Time (PT)"             },
    { value: "Europe/London",       label: "Greenwich Mean Time (GMT)"     },
    { value: "Europe/Paris",        label: "Central European Time (CET)"   },
    { value: "Asia/Dubai",          label: "Gulf Standard Time (GST)"      },
    { value: "Asia/Singapore",      label: "Singapore Time (SGT)"          },
    { value: "Australia/Sydney",    label: "Australian Eastern Time (AET)" },
  ];

  if (loading) return <div className="cb-loading-row"><Spinner size={24} /> Loading settings…</div>;

  return (
    <div className="cb-tab-panel">
      <div className="cb-panel-header">
        <div>
          <h2 className="cb-panel-title">Time Zone Settings</h2>
          <p className="cb-panel-sub">Configure your local timezone preference</p>
        </div>
      </div>
      <Card className="cb-tz-card">
        <div className="cb-tz-clock-row">
          <div className="cb-tz-clock-icon"><FaClock /></div>
          <div>
            <div className="cb-tz-time">{dateTime}</div>
            <div className="cb-tz-sublabel">Current UTC time</div>
          </div>
        </div>
        <div className="cb-field-group">
          <label className="cb-field-label">Your Timezone</label>
          <select className="cb-select" value={timezone} onChange={e => setTimezone(e.target.value)}>
            <option value="" disabled>Select timezone…</option>
            {timezones.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
          </select>
        </div>
        <div className="cb-card-footer">
          <button className="cb-action-btn cb-action-primary" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Saving…</> : "Save Changes"}
          </button>
        </div>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════
// EDIT ACCOUNT MODAL
// ══════════════════════════════════════════════════
function EditModal({ name, email, onSave, onClose, saving }) {
  const [n, setN] = useState(name);
  const [e, setE] = useState(email);
  return (
    <div className="cb-overlay" onClick={onClose}>
      <div className="cb-modal" onClick={ev => ev.stopPropagation()}>
        <button className="cb-modal-close" onClick={onClose}><FaTimes /></button>
        <div className="cb-modal-avatar-wrap">
          <Avatar name={n || "?"} size={64} fontSize={22} />
        </div>
        <h2 className="cb-modal-title">Edit Account</h2>
        <div className="cb-field-group">
          <label className="cb-field-label">Full Name</label>
          <div className="cb-input-icon-wrap">
            <FaUser className="cb-input-icon" />
            <input className="cb-input cb-input-icon-pad" value={n}
              onChange={ev => setN(ev.target.value)} placeholder="Full name" />
          </div>
        </div>
        <div className="cb-field-group">
          <label className="cb-field-label">Email Address</label>
          <div className="cb-input-icon-wrap">
            <FaEnvelope className="cb-input-icon" />
            <input className="cb-input cb-input-icon-pad" value={e} type="email"
              onChange={ev => setE(ev.target.value)} placeholder="Email address" />
          </div>
        </div>
        <button
          className="cb-action-btn cb-action-primary cb-action-full"
          onClick={() => onSave(n, e)}
          disabled={saving}
        >
          {saving ? <><Spinner /> Saving…</> : "Save Changes"}
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════
// ADD USER MODAL
// ══════════════════════════════════════════════════
function AddUserModal({ onSave, onClose, saving }) {
  const [firstName,   setFirstName]   = useState("");
  const [lastName,    setLastName]    = useState("");
  const [email,       setEmail]       = useState("");
  const [accountType, setAccountType] = useState("shared");

  const handleAdd = () => {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) return;
    onSave({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), accountType });
  };

  return (
    <div className="cb-overlay" onClick={onClose}>
      <div className="cb-modal" onClick={ev => ev.stopPropagation()}>
        <button className="cb-modal-close" onClick={onClose}><FaTimes /></button>
        <h2 className="cb-modal-title">Add Subuser</h2>
        {[
          { label: "First Name", val: firstName, set: setFirstName, ph: "First name",        type: "text"  },
          { label: "Last Name",  val: lastName,  set: setLastName,  ph: "Last name",         type: "text"  },
          { label: "Email",      val: email,     set: setEmail,     ph: "name@example.com",  type: "email" },
        ].map(f => (
          <div key={f.label} className="cb-field-group">
            <label className="cb-field-label">{f.label}</label>
            <input className="cb-input" value={f.val} onChange={ev => f.set(ev.target.value)}
              placeholder={f.ph} type={f.type} />
          </div>
        ))}
        <div className="cb-field-group">
          <label className="cb-field-label">Account Type</label>
          <div className="cb-radio-group">
            {["isolated", "shared"].map(t => (
              <label key={t} className="cb-radio-label">
                <input type="radio" name="accountType" value={t}
                  checked={accountType === t} onChange={ev => setAccountType(ev.target.value)} />
                <span>{t.charAt(0).toUpperCase() + t.slice(1)}</span>
              </label>
            ))}
          </div>
        </div>
        <button
          className="cb-action-btn cb-action-primary cb-action-full"
          onClick={handleAdd}
          disabled={saving}
        >
          {saving ? <><Spinner /> Adding…</> : "Add New User"}
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════
// MAIN EXPORT
// ══════════════════════════════════════════════════
export default function CreditBalancePage({
  onTabChange,
  userName  = "",
  userEmail = "",
  credits,
  onBuyCredits,
}) {
  const { toasts, addToast, removeToast } = useToast();
  const toast = addToast;

  const [activeTab,   setActiveTab]   = useState("account");
  const [showEdit,    setShowEdit]    = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  // Use efy_user from localStorage as instant fallback (saved by Login.jsx)
  const cachedUser = (() => {
    try { return JSON.parse(localStorage.getItem("efy_user") || "null"); }
    catch { return null; }
  })();

  const [profile,     setProfile]     = useState(
    cachedUser
      ? { name: cachedUser.name, email: cachedUser.email }
      : userName ? { name: userName, email: userEmail } : null
  );
  const [users,       setUsers]       = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [savingEdit,  setSavingEdit]  = useState(false);
  const [savingUser,  setSavingUser]  = useState(false);

  // ── Fetch profile + users on mount ─────────────
  useEffect(() => {
    // Matches Login.jsx: efy_token in localStorage (keepLoggedIn) or sessionStorage
    const token = localStorage.getItem("efy_token")
               || sessionStorage.getItem("efy_token");

    if (!token) {
      // No token — use cached user from Login or props from Dashboard
      if (cachedUser) setProfile({ name: cachedUser.name, email: cachedUser.email });
      else if (userName) setProfile({ name: userName, email: userEmail });
      setLoadingData(false);
      return;
    }

    (async () => {
      try {
        setLoadingData(true);
        const [profileData, usersData] = await Promise.all([
          accountAPI.getProfile(),
          usersAPI.list(),
        ]);
        setProfile(profileData);
        setUsers(usersData.users || []);
      } catch (e) {
        // API failed — fall back to props gracefully, never crash
        if (userName) setProfile({ name: userName, email: userEmail });
        toast("Could not load account data — showing cached info", "error");
      } finally {
        setLoadingData(false);
      }
    })();
  }, []);

  // ── Edit account ───────────────────────────────
  const handleSaveProfile = async (name, email) => {
    try {
      setSavingEdit(true);
      const updated = await accountAPI.updateProfile({ name, email });
      setProfile(updated);
      setUsers(prev => prev.map(u => u.role === "Admin" ? { ...u, name, email } : u));
      setShowEdit(false);
      toast("Account updated successfully!", "success");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSavingEdit(false);
    }
  };

  // ── Add sub-user ───────────────────────────────
  const handleAddUser = async (userData) => {
    try {
      setSavingUser(true);
      const data = await usersAPI.add(userData);
      setUsers(prev => [...prev, data.user]);
      setShowAddUser(false);
      toast(`${data.user.name} added successfully!`, "success");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSavingUser(false);
    }
  };

  // ── Delete sub-user ────────────────────────────
  const handleDeleteUser = async (id) => {
    if (!window.confirm("Remove this sub-user? This cannot be undone.")) return;
    try {
      await usersAPI.remove(id);
      setUsers(prev => prev.filter(u => u._id !== id));
      toast("Sub-user removed", "success");
    } catch (e) {
      toast(e.message, "error");
    }
  };

  useEffect(() => { if (onTabChange) onTabChange(activeTab); }, [activeTab, onTabChange]);

  return (
    <div className="cb-root">
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {/* Banner */}
      <LoggedInBanner
        name={profile?.name  || "Loading…"}
        email={profile?.email || ""}
      />

      {/* Tab bar */}
      <div className="cb-tabbar">
        {TABS.map(t => (
          <button
            key={t.id}
            className={`cb-tab-btn ${activeTab === t.id ? "active" : ""}`}
            onClick={() => setActiveTab(t.id)}
          >
            <span className="cb-tab-icon">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="cb-content">
        {activeTab === "account" && (
          <AccountTab
            profile={profile}
            users={users}
            loading={loadingData}
            onEdit={() => setShowEdit(true)}
            onAddUserClick={() => setShowAddUser(true)}
            onDeleteUser={handleDeleteUser}
          />
        )}
        {activeTab === "apikeys"       && <ApiKeysTab toast={toast} />}
        {activeTab === "twofactor"     && <TwoFactorTab toast={toast} />}
        {activeTab === "notifications" && <NotificationsTab toast={toast} />}
        {activeTab === "others"        && <OthersTab toast={toast} />}
      </div>

      {/* Modals */}
      {showEdit && (
        <EditModal
          name={profile?.name  || ""}
          email={profile?.email || ""}
          onSave={handleSaveProfile}
          onClose={() => setShowEdit(false)}
          saving={savingEdit}
        />
      )}
      {showAddUser && (
        <AddUserModal
          onSave={handleAddUser}
          onClose={() => setShowAddUser(false)}
          saving={savingUser}
        />
      )}
    </div>
  );
}