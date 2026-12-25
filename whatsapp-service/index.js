require("dotenv").config();

const crypto = require("crypto");
const path = require("path");
const express = require("express");
const pino = require("pino");
const qrcode = require("qrcode-terminal");
const QRCode = require("qrcode");
const {
  default: makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} = require("@whiskeysockets/baileys");

const PORT = Number(process.env.PORT || process.env.WHATSAPP_SERVICE_PORT || 3001);
const API_KEY = (process.env.WHATSAPP_SERVICE_API_KEY || "").trim();
const AUTH_DIR = path.join(__dirname, "auth_info");

if (!API_KEY) {
  console.warn(
    "[WHATSAPP] WARNING: WHATSAPP_SERVICE_API_KEY is not set. Set it in whatsapp-service/.env to authorize requests."
  );
}

let sock = null;
let isConnected = false;
let latestQr = null;
let reconnectTimer = null;

function normalizeDigits(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("03")) {
    digits = "92" + digits.slice(1);
  }
  return digits;
}

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireApiKey(req, res, next) {
  if (!API_KEY) {
    return res.status(503).json({
      error: "WHATSAPP_SERVICE_API_KEY is not configured on the gateway.",
    });
  }
  const provided = req.header("x-api-key") || "";
  if (!provided || !timingSafeEquals(provided, API_KEY)) {
    return res.status(401).json({ error: "Unauthorized: invalid x-api-key." });
  }
  return next();
}

async function startWhatsAppSocket() {
  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      version = undefined;
    }

    const socket = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      browser: ["JobHunter AI", "Desktop", "1.0.0"],
    });

    sock = socket;
    socket.ev.on("creds.update", saveCreds);

    socket.ev.on("connection.update", (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        latestQr = qr;
        console.log("\n[WHATSAPP] QR updated. Scan in logs or open /qr?key=...\n");
        qrcode.generate(qr, { small: true });
      }

      if (connection === "open") {
        isConnected = true;
        latestQr = null;
        console.log("[WHATSAPP] Connected and ready to send job digests.");
      } else if (connection === "close") {
        isConnected = false;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        if (loggedOut) {
          latestQr = null;
          console.warn(
            "[WHATSAPP] Device logged out. Delete whatsapp-service/auth_info and restart to scan a new QR code."
          );
        } else {
          console.warn(
            `[WHATSAPP] Connection closed (code=${statusCode || "unknown"}). Reconnecting in 3s...`
          );
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => {
            startWhatsAppSocket();
          }, 3000);
        }
      }
    });
  } catch (err) {
    isConnected = false;
    console.error("[WHATSAPP] Socket initialization failed:", err?.message || err);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      startWhatsAppSocket();
    }, 5000);
  }
}

const app = express();
app.use(express.json({ limit: "256kb" }));

// Public health check for UptimeRobot (keeps Render free tier awake)
app.get("/health", (req, res) => {
  return res.status(200).json({ ok: true, connected: Boolean(isConnected) });
});

// Protected QR image endpoint for browser scanning on Render
app.get("/qr", async (req, res) => {
  const provided = req.header("x-api-key") || String(req.query.key || "");
  if (!API_KEY || !provided || !timingSafeEquals(provided, API_KEY)) {
    return res.status(401).send("Unauthorized");
  }
  if (isConnected) {
    return res.send("<h3>WhatsApp already connected.</h3>");
  }
  if (!latestQr) {
    return res
      .status(404)
      .send("<h3>No QR available yet. Wait a few seconds and refresh.</h3>");
  }
  try {
    const pngBuffer = await QRCode.toBuffer(latestQr, { width: 320, margin: 2 });
    res.setHeader("Cache-Control", "no-store");
    return res.type("png").send(pngBuffer);
  } catch (err) {
    return res.status(500).send("Failed to render QR image.");
  }
});

app.get("/status", requireApiKey, (req, res) => {
  return res.json({ connected: Boolean(isConnected) });
});

app.post("/send", requireApiKey, async (req, res) => {
  const { to, message } = req.body || {};
  const digits = normalizeDigits(to);
  const text = message !== undefined && message !== null ? String(message).trim() : "";

  if (!digits || digits.length < 10 || digits.length > 15) {
    return res.status(400).json({
      ok: false,
      sent: false,
      error: "Invalid recipient phone number. Provide digits with country code (e.g. 923001234567).",
    });
  }
  if (!text) {
    return res.status(400).json({ ok: false, sent: false, error: "Message text is required." });
  }
  if (!isConnected || !sock) {
    return res.status(503).json({
      ok: false,
      sent: false,
      error: "WhatsApp client is not connected yet. Scan the QR code in the terminal or /qr.",
    });
  }

  try {
    console.log(`[WHATSAPP] POST /send resolving digits=${digits}`);
    const results = await sock.onWhatsApp(digits);
    console.log(`[WHATSAPP] onWhatsApp results for ${digits}:`, JSON.stringify(results));

    if (!results || !results[0] || !results[0].exists || !results[0].jid) {
      return res.status(400).json({
        sent: false,
        error: "Number is not registered on WhatsApp",
      });
    }

    const recipientJid = results[0].jid;
    await sock.sendMessage(recipientJid, { text: String(text) });
    return res.json({ ok: true, sent: true, to: digits, jid: recipientJid });
  } catch (err) {
    console.error(`[WHATSAPP] Failed to send message to ${digits}:`, {
      message: err?.message || String(err),
      data: err?.data,
      statusCode: err?.output?.statusCode,
      payload: err?.output?.payload,
      stack: err?.stack,
    });
    return res.status(502).json({
      ok: false,
      sent: false,
      error: err?.message || "Failed to deliver WhatsApp message.",
      details: err?.data || err?.output?.payload || null,
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[WHATSAPP] Gateway listening on port ${PORT}`);
  startWhatsAppSocket();
});
