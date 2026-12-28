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
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} = require("@whiskeysockets/baileys");

const PORT = Number(process.env.PORT || process.env.WHATSAPP_SERVICE_PORT || 3001);
const API_KEY = (process.env.WHATSAPP_SERVICE_API_KEY || "").trim();
const BACKEND_URL = (
  process.env.BACKEND_URL ||
  process.env.WHATSAPP_WEBHOOK_URL ||
  "http://127.0.0.1:8000"
)
  .trim()
  .replace(/\/+$/, "");
const AUTH_DIR = path.join(__dirname, "auth_info");
const MAX_CV_BYTES = 5 * 1024 * 1024; // 5 MB cap
const MAX_VOICE_BYTES = 10 * 1024 * 1024; // 10 MB cap for voice notes
const ALLOWED_CV_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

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

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendHumanReply(digits, replyText, fallbackJid = null) {
  const cleanText = String(replyText || "").trim();
  if (!cleanText || !isConnected || !sock) return;
  // Random 1-2s delay to reduce anti-spam/ban risk
  const delay = 1000 + Math.floor(Math.random() * 1000);
  await sleepMs(delay);
  try {
    let targetJid = fallbackJid;
    const resolved = await sock.onWhatsApp(digits);
    if (resolved && resolved[0] && resolved[0].exists && resolved[0].jid) {
      targetJid = resolved[0].jid;
    }
    if (targetJid) {
      await sock.sendMessage(targetJid, { text: cleanText });
    }
  } catch (err) {
    console.error(`[WHATSAPP] Failed sending reply to ${digits}:`, err?.message || err);
  }
}

function extractIncomingDocument(messageObj) {
  if (!messageObj) return null;
  const unwrapped =
    messageObj.ephemeralMessage?.message ||
    messageObj.viewOnceMessage?.message ||
    messageObj.viewOnceMessageV2?.message ||
    messageObj;
  if (unwrapped.documentMessage) {
    return {
      doc: unwrapped.documentMessage,
      caption: unwrapped.documentMessage.caption || "",
    };
  }
  if (unwrapped.documentWithCaptionMessage?.message?.documentMessage) {
    const doc = unwrapped.documentWithCaptionMessage.message.documentMessage;
    return { doc, caption: doc.caption || "" };
  }
  return null;
}

function extractIncomingAudio(messageObj) {
  if (!messageObj) return null;
  const unwrapped =
    messageObj.ephemeralMessage?.message ||
    messageObj.viewOnceMessage?.message ||
    messageObj.viewOnceMessageV2?.message ||
    messageObj;
  if (unwrapped.audioMessage) {
    return unwrapped.audioMessage;
  }
  return null;
}

function extractIncomingText(messageObj) {
  if (!messageObj) return "";
  const unwrapped =
    messageObj.ephemeralMessage?.message ||
    messageObj.viewOnceMessage?.message ||
    messageObj.viewOnceMessageV2?.message ||
    messageObj;
  return String(
    unwrapped.conversation ||
      unwrapped.extendedTextMessage?.text ||
      ""
  ).trim();
}

async function handleIncomingUpsertMessage(socket, msg) {
  try {
    if (!msg || !msg.key || !msg.message) return;
    if (msg.key.fromMe) return;

    const remoteJid = String(msg.key.remoteJid || "");
    if (!remoteJid || remoteJid === "status@broadcast" || remoteJid.endsWith("@g.us")) {
      return;
    }

    // Prefer remoteJidAlt when Baileys delivers a @lid JID
    const rawSender =
      remoteJid.endsWith("@lid") && msg.key.remoteJidAlt
        ? String(msg.key.remoteJidAlt)
        : remoteJid;
    const digits = normalizeDigits(rawSender.split("@")[0]);
    if (!digits || digits.length < 10 || digits.length > 15) return;

    if (!API_KEY || !BACKEND_URL) {
      console.warn("[WHATSAPP] Skipping incoming message: API_KEY or BACKEND_URL missing.");
      return;
    }

    // 1. Check for Document / CV Upload (PDF / DOCX)
    const docInfo = extractIncomingDocument(msg.message);
    if (docInfo && docInfo.doc) {
      const { doc, caption } = docInfo;
      const fileName = String(doc.fileName || "resume.pdf").trim();
      const lowerName = fileName.toLowerCase();
      const mime = String(doc.mimetype || "").toLowerCase();
      const isAllowedExt = lowerName.endsWith(".pdf") || lowerName.endsWith(".docx");
      const isAllowedMime = ALLOWED_CV_MIMES.has(mime);

      if (!isAllowedExt && !isAllowedMime) {
        await sendHumanReply(
          digits,
          "❌ Only PDF and DOCX CV files are supported. Please send a .pdf or .docx resume.",
          remoteJid
        );
        return;
      }

      const fileLen = Number(doc.fileLength || 0);
      if (fileLen > MAX_CV_BYTES) {
        await sendHumanReply(
          digits,
          "❌ File is too large. Please upload a PDF or DOCX CV under 5 MB.",
          remoteJid
        );
        return;
      }

      const buffer = await downloadMediaMessage(
        msg,
        "buffer",
        {},
        {
          logger: pino({ level: "silent" }),
          reuploadRequest: socket.updateMediaMessage,
        }
      );

      if (!buffer || buffer.length === 0 || buffer.length > MAX_CV_BYTES) {
        await sendHumanReply(
          digits,
          "❌ Could not process file (must be non-empty and under 5 MB).",
          remoteJid
        );
        return;
      }

      const form = new FormData();
      form.append("phone_number", digits);
      form.append("caption", String(caption || ""));
      const resolvedMime =
        mime ||
        (lowerName.endsWith(".docx")
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/pdf");
      form.append("file", new Blob([buffer], { type: resolvedMime }), fileName);

      const resp = await fetch(`${BACKEND_URL}/api/whatsapp/cv-upload`, {
        method: "POST",
        headers: { "x-api-key": API_KEY },
        body: form,
      });

      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        if (!data.ignored && data.reply_text) {
          await sendHumanReply(digits, data.reply_text, remoteJid);
        }
      } else {
        console.warn(`[WHATSAPP] Backend /api/whatsapp/cv-upload returned HTTP ${resp.status}`);
      }
      return;
    }

    // 1B. Check for Voice Note / Audio Message (PTT / audioMessage)
    const audioMsg = extractIncomingAudio(msg.message);
    if (audioMsg) {
      const audioLen = Number(audioMsg.fileLength || 0);
      if (audioLen > MAX_VOICE_BYTES) {
        await sendHumanReply(
          digits,
          "❌ Voice message is too large (max 10 MB). Please send a shorter voice note or text message.",
          remoteJid
        );
        return;
      }

      const audioBuffer = await downloadMediaMessage(
        msg,
        "buffer",
        {},
        {
          logger: pino({ level: "silent" }),
          reuploadRequest: socket.updateMediaMessage,
        }
      );

      if (!audioBuffer || audioBuffer.length === 0 || audioBuffer.length > MAX_VOICE_BYTES) {
        await sendHumanReply(
          digits,
          "❌ Could not process voice message. Please try again or send a text message.",
          remoteJid
        );
        return;
      }

      const mime = String(audioMsg.mimetype || "audio/ogg; codecs=opus").split(";")[0].trim() || "audio/ogg";
      const ext = mime.includes("mp4") || mime.includes("m4a")
        ? "m4a"
        : mime.includes("mpeg") || mime.includes("mp3")
        ? "mp3"
        : mime.includes("wav")
        ? "wav"
        : "ogg";

      const form = new FormData();
      form.append("phone_number", digits);
      form.append("mimetype", mime);
      form.append("file", new Blob([audioBuffer], { type: mime }), `voice.${ext}`);

      const resp = await fetch(`${BACKEND_URL}/api/whatsapp/voice`, {
        method: "POST",
        headers: { "x-api-key": API_KEY },
        body: form,
      });

      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        if (!data.ignored) {
          if (data.ack_text) {
            await sendHumanReply(digits, data.ack_text, remoteJid);
          }
          if (data.reply_text) {
            await sendHumanReply(digits, data.reply_text, remoteJid);
          }
        }
      } else {
        console.warn(`[WHATSAPP] Backend /api/whatsapp/voice returned HTTP ${resp.status}`);
      }
      return;
    }

    // 2. Check for Text Message
    const messageText = extractIncomingText(msg.message);
    if (!messageText) return;

    const resp = await fetch(`${BACKEND_URL}/api/whatsapp/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
      },
      body: JSON.stringify({
        phone_number: digits,
        message_text: messageText,
      }),
    });

    if (resp.ok) {
      const data = await resp.json().catch(() => ({}));
      if (!data.ignored && data.reply_text) {
        await sendHumanReply(digits, data.reply_text, remoteJid);
      }
    } else {
      console.warn(`[WHATSAPP] Backend /api/whatsapp/webhook returned HTTP ${resp.status}`);
    }
  } catch (err) {
    console.error("[WHATSAPP] Incoming message handler error:", err?.message || err);
  }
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

    socket.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify" || !Array.isArray(messages)) return;
      for (const msg of messages) {
        await handleIncomingUpsertMessage(socket, msg);
      }
    });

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
