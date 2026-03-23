const dns = require("dns");
const net = require("net");
const tls = require("tls"); // ← needed for port 465 (SSL)

// ── Use fast DNS servers ──
dns.setServers(["1.1.1.1", "8.8.8.8"]);

// ── MX Cache — same domain never looked up twice ──
const mxCache = new Map();

// ── SMTP Cache — same email never checked twice ──
const smtpCache = new Map();

/* ----------------------------------------------------
   PORT CONFIGURATION
   Order matters — tries each port one by one
   If one fails/blocked, automatically moves to next
---------------------------------------------------- */
const SMTP_PORTS = process.env.SMTP_PORTS
  ? process.env.SMTP_PORTS.split(",").map(Number)
  : [25, 2525, 587, 465]; // default fallback order



// ── Prefetch all MX records in parallel before bulk validation ──
exports.prefetchMx = async (emails) => {
  const domains = [
    ...new Set(
      emails
        .filter((e) => e && e.includes("@") && e.split("@").length === 2)
        .map((e) => e.split("@")[1].toLowerCase())
    ),
  ];
  await Promise.all(domains.map(getMx));
};

// ── Cached MX lookup ──
function getMx(domain) {
  if (mxCache.has(domain)) return Promise.resolve(mxCache.get(domain));

  return new Promise((resolve) => {
    dns.resolveMx(domain, (err, addresses) => {
      if (err || !addresses || !addresses.length) {
        mxCache.set(domain, null);
        resolve(null);
      } else {
        const host = addresses.sort((a, b) => a.priority - b.priority)[0].exchange;
        mxCache.set(domain, host);
        resolve(host);
      }
    });
  });
}

// ── Bounce Code Classification (Supports Standard + Enhanced Codes) ──
const classifyBounce = (code) => {
  if (!code) return "Unknown";

  const codeStr   = code.toString().trim();
  const mainDigit = codeStr[0];

  const hardCodes = [
    "500","501","502","503","504",
    "510","511","512","513","523",
    "530","541","550","551","552",
    "553","554",
  ];
  const softCodes = [
    "420","421","422","431","432",
    "441","442","446","447","449",
    "450","451","452","471",
  ];

  if (hardCodes.includes(codeStr)) return "Hard";
  if (softCodes.includes(codeStr)) return "Soft";

  // Enhanced Bounce Codes e.g. 5.1.1
  if (codeStr.includes(".")) {
    if (codeStr.startsWith("4.")) return "Soft";
    if (codeStr.startsWith("5.")) return "Hard";
  }

  if (mainDigit === "5") return "Hard";
  if (mainDigit === "4") return "Soft";
  if (codeStr.startsWith("9")) return "Hard";

  return "Unknown";
};

/* ----------------------------------------------------
   SMTP CONVERSATION HANDLER
   Shared logic for both plain and SSL connections
---------------------------------------------------- */
function handleSmtpConversation(socket, email, port, resolve) {
  let step      = 0;
  let resolved  = false;
  let finalResult = {
    smtp:       false,
    code:       "Unknown",
    bounceType: "Unknown",
    reason:     "Unknown error",
    port,
  };

  const done = (result) => {
    if (!resolved) {
      resolved = true;
      socket.destroy();
      resolve(result);
    }
  };

  socket.on("data", (data) => {
    const msg       = data.toString();
    const codeMatch = msg.match(/^(\d{3})/);

    // Step 0 → Server greeting
    if (step === 0 && msg.startsWith("220")) {
      socket.write("HELO verify.local\r\n");
      step++;
      return;
    }

    // Step 1 → HELO accepted
    if (step === 1 && msg.startsWith("250")) {
      socket.write("MAIL FROM:<verify@verify.local>\r\n");
      step++;
      return;
    }

    // Step 2 → MAIL FROM accepted
    if (step === 2 && msg.startsWith("250")) {
      socket.write(`RCPT TO:<${email}>\r\n`);
      step++;
      return;
    }

    // Step 3 → RCPT TO response (this is the verification result)
    if (step === 3) {
      if (codeMatch) {
        const code       = codeMatch[1];
        const bounceType = classifyBounce(code);

        if (code.startsWith("250") || code.startsWith("251")) {
          finalResult = { smtp: true,  code, bounceType: "None", reason: "OK", port };
        } else {
          finalResult = { smtp: false, code, bounceType, reason: msg.trim(), port };
        }
      }
      socket.write("QUIT\r\n");
      socket.end();
    }
  });

  socket.on("close",   () => done(finalResult));
}

/* ----------------------------------------------------
   SINGLE PORT SMTP CHECK
   Handles plain (25, 587, 2525) and SSL (465) connections
---------------------------------------------------- */
function checkPort(email, mxHost, port) {
  return new Promise((resolve) => {
    let socket;

    // Port 465 uses implicit SSL — different connection method
    if (port === 465) {
      try {
        socket = tls.connect(
          { host: mxHost, port: 465, rejectUnauthorized: false },
          () => {} // connected callback — data events handle the rest
        );
      } catch {
        return resolve(null); // SSL connection failed → skip this port
      }
    } else {
      // Plain TCP connection for ports 25, 2525, 587
      socket = net.createConnection(port, mxHost);
    }

    socket.setTimeout(10000); // 10 second timeout per port

    // Pass socket to shared conversation handler
    handleSmtpConversation(socket, email, port, (result) => {
      resolve(result);
    });

    // ── If port is blocked/timeout → resolve null (triggers fallback) ──
    socket.on("timeout", () => {
      console.log(`[SMTP] Port ${port} → Timeout on ${mxHost}`);
      socket.destroy();
      resolve(null); // null = try next port
    });

    socket.on("error", (err) => {
      console.log(`[SMTP] Port ${port} → Error on ${mxHost}: ${err.message}`);
      socket.destroy();
      resolve(null); // null = try next port
    });
  });
}

/* ----------------------------------------------------
   MAIN SMTP CHECK WITH PORT FALLBACK
   Tries each port in order → stops at first success
---------------------------------------------------- */
async function smtpCheck(email, mxHost) {
  console.log(`[SMTP] Checking ${email} via ${mxHost}`);
  console.log(`[SMTP] Will try ports: ${SMTP_PORTS.join(", ")}`);

  for (const port of SMTP_PORTS) {
    console.log(`[SMTP] Trying port ${port}...`);

    const result = await checkPort(email, mxHost, port);

    if (result !== null) {
      // Got a real SMTP response (even a rejection) — stop trying
      console.log(`[SMTP] Port ${port} responded → smtp:${result.smtp}, code:${result.code}`);
      return result;
    }

    // result is null → port blocked/failed → try next port
    console.log(`[SMTP] Port ${port} blocked or unreachable → trying next port...`);
  }

  // All ports failed
  console.log(`[SMTP] All ports failed for ${mxHost}`);
  return {
    smtp:       false,
    code:       "All Ports Failed",
    bounceType: "Soft",
    reason:     `All ports blocked: ${SMTP_PORTS.join(", ")}`,
    port:       null,
  };
}

/* ----------------------------------------------------
   EXPORTED FUNCTION
---------------------------------------------------- */
exports.checkSMTP = async (email) => {
  // ── Guard: validate email format ──
  if (!email || !email.includes("@")) {
    return { smtp: false, code: "Invalid", bounceType: "Hard", reason: "Invalid email format", port: null };
  }

  const parts = email.split("@");
  if (parts.length !== 2 || !parts[1]) {
    return { smtp: false, code: "Invalid", bounceType: "Hard", reason: "Invalid email format", port: null };
  }

  const domain = parts[1].toLowerCase();

  // ── Cache hit — return instantly ──
  if (smtpCache.has(email)) {
    console.log(`[SMTP] Cache hit for ${email}`);
    return smtpCache.get(email);
  }

  // ── MX lookup ──
  const mxHost = await getMx(domain);

  if (!mxHost) {
    const result = { smtp: false, code: "No MX", bounceType: "Hard", reason: "No MX server found", port: null };
    smtpCache.set(email, result);
    return result;
  }

  // ── Run SMTP check with port fallback ──
  const result = await smtpCheck(email, mxHost);
  smtpCache.set(email, result);
  return result;
};