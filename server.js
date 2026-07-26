const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const dotenv = require("dotenv");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { v4: uuidv4 } = require("uuid");
const PDFDocument = require("pdfkit");
const { Document, Packer, Paragraph, TextRun } = require("docx");

dotenv.config();

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

const PORT = process.env.PORT || 5050;
const JWT_SECRET = process.env.JWT_SECRET || "change-this-secret-in-production";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GROQ_API_KEY = process.env.GROQ_API_KEY || "";
const WHISPER_MODEL = process.env.WHISPER_MODEL || "whisper-large-v3-turbo";

const dataDir = path.join(__dirname, "data");
const usersFile = path.join(dataDir, "users.json");
const notesFile = path.join(dataDir, "notes.json");
const inboxStateFile = path.join(dataDir, "inbox-state.json");

function ensureDataFiles() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(usersFile)) fs.writeFileSync(usersFile, "[]", "utf8");
  if (!fs.existsSync(notesFile)) fs.writeFileSync(notesFile, "[]", "utf8");
  if (!fs.existsSync(inboxStateFile)) fs.writeFileSync(inboxStateFile, "[]", "utf8");
}

function readJsonArray(filePath) {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function normalizeInboxState(payload) {
  return {
    activeView: String(payload?.activeView || "inbox"),
    activeThreadId: payload?.activeThreadId ? String(payload.activeThreadId) : null,
    threads: Array.isArray(payload?.threads) ? payload.threads : [],
    notes: Array.isArray(payload?.notes) ? payload.notes : [],
    vaultItems: Array.isArray(payload?.vaultItems) ? payload.vaultItems : [],
    snippets: Array.isArray(payload?.snippets) ? payload.snippets : []
  };
}

function defaultInboxState() {
  return {
    activeView: "inbox",
    activeThreadId: null,
    threads: [],
    notes: [],
    vaultItems: [],
    snippets: []
  };
}

function parseJsonFromText(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGroqChat(systemPrompt, userText, options = {}) {
  if (!GROQ_API_KEY) {
    throw new Error("Groq API key missing.");
  }

  const model = options.model || process.env.GROQ_TEXT_MODEL || "llama-3.3-70b-versatile";
  const temperature = typeof options.temperature === "number" ? options.temperature : 0.2;

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${GROQ_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      temperature,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userText }
      ]
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq chat failed: ${response.status} ${errText}`);
  }

  const payload = await response.json();
  return payload?.choices?.[0]?.message?.content || "";
}

async function callGemini(prompt, userText) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: `${prompt}\n\n${userText}` }]
        }
      ]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini request failed: ${response.status} ${errText}`);
  }
  const payload = await response.json();
  const text =
    payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
  return text;
}

function wordCount(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function transcriptFallbackNotes(transcript) {
  const lines = String(transcript)
    .split(/(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10);

  return [
    "Title: Lecture Notes",
    "Writing Notes:",
    ...lines.map((line) => `- ${line}`)
  ].join("\n");
}

function looksGenericNotes(notes) {
  const t = String(notes || "").toLowerCase();
  const genericPhrases = [
    "productive learning environment",
    "encourage active participation",
    "prepare necessary materials",
    "potential questions and challenges",
    "step-by-step plan"
  ];
  return genericPhrases.some((p) => t.includes(p));
}

function isTooShortComparedToSource(candidate, source, ratio = 0.5) {
  const c = wordCount(candidate);
  const s = wordCount(source);
  if (!s) return false;
  return c < Math.max(8, Math.floor(s * ratio));
}

function uniqueTokenSet(text) {
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
  );
}

function deterministicFocusCleanup(text) {
  const fillerPatterns = [
    /\b(?:uh+|um+|hmm+|huh+|ah+|er+|mm+)\b/gi,
    /\b(?:okay+|ok+|alright+|right+)\b(?=[,\s]|$)/gi,
    /\b(?:you know|i mean|like)\b/gi,
    /\b(?:blah\s*blah+)\b/gi
  ];

  let cleaned = String(text || "");

  for (const pattern of fillerPatterns) {
    cleaned = cleaned.replace(pattern, " ");
  }

  cleaned = cleaned
    .replace(/\b(\w+)(\s+\1\b){1,}/gi, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/([,.!?;:]){2,}/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return cleaned || String(text || "").trim();
}

function hasNonLatinScript(text) {
  return /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/.test(String(text || ""));
}

async function forceEnglishOnly(text) {
  const source = String(text || "").trim();
  if (!source) return "";

  const prompt = [
    "Convert the input to clear English only.",
    "Translate any non-English words/phrases fully to English.",
    "Keep the same meaning and sequence.",
    "Do not summarize. Do not add extra information.",
    "Return plain text only."
  ].join("\n");

  try {
    const out = (await callGroqChat(prompt, source, { temperature: 0.0 }))?.trim() || "";
    if (out) return out;
  } catch {
  }

  if (!GEMINI_API_KEY) return "";
  try {
    const out = (await callGemini(prompt, source))?.trim() || "";
    return out;
  } catch {
    return "";
  }
}

async function translateToEnglish(rawTranscript) {
  const source = String(rawTranscript || "").trim();
  if (!source) {
    return { detectedLanguage: "unknown", englishTranscript: "" };
  }

  const prompt = [
    "Detect input language and translate transcript into natural, grammatically-correct English.",
    "If input is already English, improve clarity but keep original meaning and full details.",
    "DO NOT summarize, DO NOT shorten, DO NOT omit teaching content.",
    "Never return Hindi/Odia/other language in output transcript.",
    "Return strict JSON only:",
    '{"detectedLanguage":"English|Hindi|Odia|Other","englishTranscript":"..."}',
    "Do not include markdown fences."
  ].join("\n");

  try {
    const text = await callGroqChat(prompt, source, { temperature: 0.05 });
    const parsed = parseJsonFromText(text) || {};

    const detectedLanguage = String(parsed.detectedLanguage || "Other");
    let englishTranscript = String(parsed.englishTranscript || "").trim();

    if (!englishTranscript) {
      englishTranscript = detectedLanguage.toLowerCase() === "english" ? source : "";
    }

    if (detectedLanguage.toLowerCase() !== "english" || hasNonLatinScript(englishTranscript)) {
      const strictPass = await forceEnglishOnly(englishTranscript || source);
      if (strictPass) englishTranscript = strictPass;
    }

    if (isTooShortComparedToSource(englishTranscript, source, 0.55)) {
      const retry = await forceEnglishOnly(source);
      if (retry) englishTranscript = retry;
    }

    if (!englishTranscript) {
      englishTranscript = "Translation unavailable right now. Please retry.";
    }

    if (hasNonLatinScript(englishTranscript)) {
      englishTranscript = "Translation unavailable right now. Please retry.";
    }

    return { detectedLanguage, englishTranscript };
  } catch (error) {
    console.warn("Groq translate fallback:", error.message);
    const retry = await forceEnglishOnly(source);
    return {
      detectedLanguage: "Other",
      englishTranscript: retry && !hasNonLatinScript(retry)
        ? retry
        : "Translation unavailable right now. Please retry."
    };
  }
}

async function generateNotes(transcript) {
  const prompt = [
    "You are an expert classroom note maker.",
    "Generate notes strictly grounded in the provided transcript.",
    "Do NOT output generic teaching templates.",
    "Do NOT invent extra recommendations not present in transcript.",
    "Capture key concepts, definitions, examples, steps, and conclusions mentioned by speaker.",
    "Output plain text only in exactly this structure:",
    "Title: <short and specific>",
    "Writing Notes:",
    "- bullet 1",
    "- bullet 2",
    "- bullet 3",
    "Use 6-10 bullets with concrete content from transcript."
  ].join("\n");

  try {
    const notes = await callGroqChat(prompt, transcript, { temperature: 0.15 });
    if (!notes?.trim() || looksGenericNotes(notes)) {
      return transcriptFallbackNotes(transcript);
    }
    return notes;
  } catch (error) {
    console.warn("Groq notes fallback:", error.message);
    return transcriptFallbackNotes(transcript);
  }
}

async function teacherFocusFilter(englishTranscript) {
  const source = String(englishTranscript || "").trim();
  if (!source) return "";

  return deterministicFocusCleanup(source);
}

async function transcribeAudioBuffer(fileBuffer, fileName) {
  if (!GROQ_API_KEY) {
    return "[Demo mode] Groq API key missing. Audio was received successfully.";
  }

  try {
    const form = new FormData();
    const safeFileName = fileName || "audio.webm";
    const ext = path.extname(safeFileName).toLowerCase();
    const mimeByExt = {
      ".webm": "audio/webm",
      ".ogg": "audio/ogg",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".m4a": "audio/mp4",
      ".mp4": "audio/mp4"
    };
    const audioBlob = new Blob([fileBuffer], { type: mimeByExt[ext] || "audio/webm" });
    form.append("file", audioBlob, safeFileName);
    form.append("model", WHISPER_MODEL || "whisper-large-v3-turbo");
    form.append("response_format", "json");

    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${GROQ_API_KEY}`
      },
      body: form
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Groq response:", response.status, errorText);
      throw new Error(`Groq API ${response.status}: ${errorText}`);
    }

    const result = await response.json();
    return result.text || "";
  } catch (error) {
    console.error("Transcription error:", error.message);
    throw error;
  }
}

function authRequired(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.sub, username: payload.username };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

ensureDataFiles();

app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    hasGroqKey: Boolean(GROQ_API_KEY),
    hasGeminiKey: Boolean(GEMINI_API_KEY),
    whisperModel: WHISPER_MODEL
  });
});

app.post("/api/auth/register", async (req, res) => {
  const username = (req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (username.length < 3 || password.length < 6) {
    return res.status(400).json({ error: "Username or password too short." });
  }

  const users = readJsonArray(usersFile);
  if (users.some((u) => u.username === username)) {
    return res.status(409).json({ error: "Username already exists." });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    id: uuidv4(),
    username,
    passwordHash,
    createdAt: new Date().toISOString()
  };
  users.push(user);
  writeJsonArray(usersFile, users);

  return res.status(201).json({ ok: true });
});

app.post("/api/auth/login", async (req, res) => {
  const username = (req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  const users = readJsonArray(usersFile);
  const user = users.find((u) => u.username === username);
  if (!user) return res.status(401).json({ error: "Invalid credentials." });

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) return res.status(401).json({ error: "Invalid credentials." });

  const token = jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, {
    expiresIn: "14d"
  });

  return res.json({ token, username: user.username });
});

app.post("/api/transcribe-chunk", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Missing audio file." });

    try {
      const rawTranscript = await transcribeAudioBuffer(req.file.buffer, req.file.originalname);
      const translated = await translateToEnglish(rawTranscript);

      let focusedEnglish = translated.englishTranscript;
      if (translated.englishTranscript.trim()) {
        focusedEnglish = await teacherFocusFilter(translated.englishTranscript);
      }

      return res.json({
        detectedLanguage: translated.detectedLanguage,
        rawTranscript: rawTranscript || "",
        englishTranscript: translated.englishTranscript || "",
        focusedEnglish: focusedEnglish || ""
      });
    } catch (transcribeError) {
      console.warn("Chunk transcription skipped:", transcribeError.message);
      return res.json({
        detectedLanguage: "pending",
        rawTranscript: "",
        englishTranscript: "",
        focusedEnglish: ""
      });
    }
  } catch (error) {
    console.error("/api/transcribe-chunk error", error);
    return res.status(500).json({ error: "Chunk transcription failed.", detail: error.message });
  }
});

app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Missing audio file." });

    const rawTranscript = await transcribeAudioBuffer(req.file.buffer, req.file.originalname);
    const translated = await translateToEnglish(rawTranscript);

    let focusedEnglish = translated.englishTranscript;
    if (translated.englishTranscript.trim()) {
      focusedEnglish = await teacherFocusFilter(translated.englishTranscript);
    }

    return res.json({
      detectedLanguage: translated.detectedLanguage,
      rawTranscript,
      englishTranscript: translated.englishTranscript,
      focusedEnglish
    });
  } catch (error) {
    console.error("/api/transcribe error", error);
    if (String(error.message || "").includes("Groq API 400")) {
      return res.status(400).json({
        error: "Invalid or unsupported audio file.",
        detail: error.message
      });
    }
    return res.status(500).json({ error: "Transcription failed.", detail: error.message });
  }
});

app.post("/api/notes", async (req, res) => {
  try {
    const transcript = String(req.body?.transcript || "").trim();
    if (!transcript) return res.status(400).json({ error: "Missing transcript." });

    const notes = await generateNotes(transcript);
    return res.json({ notes: notes || "No notes generated." });
  } catch (error) {
    console.error("/api/notes error", error);
    return res.status(500).json({ error: "Notes generation failed.", detail: error.message });
  }
});

app.post("/api/translate-text", async (req, res) => {
  try {
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ error: "Missing text." });

    const translated = await translateToEnglish(text);
    let focusedEnglish = translated.englishTranscript;

    if (translated.englishTranscript.trim()) {
      focusedEnglish = await teacherFocusFilter(translated.englishTranscript);
    }

    return res.json({
      detectedLanguage: translated.detectedLanguage,
      englishTranscript: translated.englishTranscript || "",
      focusedEnglish: focusedEnglish || ""
    });
  } catch (error) {
    console.error("/api/translate-text error", error);
    return res.status(500).json({ error: "Live text translation failed.", detail: error.message });
  }
});

app.post("/api/history", authRequired, async (req, res) => {
  const now = Date.now();
  const item = {
    id: uuidv4(),
    userId: req.user.id,
    title: String(req.body?.title || "Untitled lecture"),
    detectedLanguage: String(req.body?.detectedLanguage || "unknown"),
    rawTranscript: String(req.body?.rawTranscript || ""),
    englishTranscript: String(req.body?.englishTranscript || ""),
    focusedTranscript: String(req.body?.focusedTranscript || ""),
    notes: String(req.body?.notes || ""),
    order: Number(req.body?.order || now),
    createdAt: new Date().toISOString()
  };

  const notes = readJsonArray(notesFile);
  notes.push(item);
  writeJsonArray(notesFile, notes);

  return res.status(201).json({ ok: true, id: item.id });
});

app.get("/api/history", authRequired, (req, res) => {
  const notes = readJsonArray(notesFile)
    .filter((n) => n.userId === req.user.id)
    .sort((a, b) => {
      const ao = Number(a.order || new Date(a.createdAt).getTime());
      const bo = Number(b.order || new Date(b.createdAt).getTime());
      return bo - ao;
    });
  return res.json({ items: notes });
});

app.get("/api/history/:id", authRequired, (req, res) => {
  const notes = readJsonArray(notesFile);
  const item = notes.find((n) => n.id === req.params.id && n.userId === req.user.id);
  if (!item) return res.status(404).json({ error: "Not found" });
  return res.json(item);
});

app.put("/api/history/:id", authRequired, (req, res) => {
  const notes = readJsonArray(notesFile);
  const idx = notes.findIndex((n) => n.id === req.params.id && n.userId === req.user.id);
  if (idx < 0) return res.status(404).json({ error: "Not found" });

  const nextTitle = String(req.body?.title || "").trim();
  if (!nextTitle) return res.status(400).json({ error: "Title is required." });

  notes[idx].title = nextTitle;
  writeJsonArray(notesFile, notes);
  return res.json({ ok: true, item: notes[idx] });
});

app.post("/api/history/:id/move-top", authRequired, (req, res) => {
  const notes = readJsonArray(notesFile);
  const idx = notes.findIndex((n) => n.id === req.params.id && n.userId === req.user.id);
  if (idx < 0) return res.status(404).json({ error: "Not found" });

  notes[idx].order = Date.now();
  writeJsonArray(notesFile, notes);
  return res.json({ ok: true });
});

app.delete("/api/history/:id", authRequired, (req, res) => {
  const notes = readJsonArray(notesFile);
  const exists = notes.some((n) => n.id === req.params.id && n.userId === req.user.id);
  if (!exists) return res.status(404).json({ error: "Not found" });

  const next = notes.filter((n) => !(n.id === req.params.id && n.userId === req.user.id));
  writeJsonArray(notesFile, next);
  return res.json({ ok: true });
});

app.get("/api/inbox/state", authRequired, (req, res) => {
  const states = readJsonArray(inboxStateFile);
  const userState = states.find((entry) => entry.userId === req.user.id);

  if (!userState) {
    return res.json({ state: defaultInboxState() });
  }

  return res.json({ state: normalizeInboxState(userState.state) });
});

app.put("/api/inbox/state", authRequired, (req, res) => {
  const states = readJsonArray(inboxStateFile);
  const nextState = normalizeInboxState(req.body?.state || req.body || {});

  const existingIdx = states.findIndex((entry) => entry.userId === req.user.id);
  const record = {
    userId: req.user.id,
    updatedAt: new Date().toISOString(),
    state: nextState
  };

  if (existingIdx >= 0) {
    states[existingIdx] = record;
  } else {
    states.push(record);
  }

  writeJsonArray(inboxStateFile, states);
  return res.json({ ok: true, state: nextState });
});

app.get("/api/export/pdf/:id", authRequired, (req, res) => {
  const notes = readJsonArray(notesFile);
  const item = notes.find((n) => n.id === req.params.id && n.userId === req.user.id);
  if (!item) return res.status(404).json({ error: "Not found" });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=lecture-${item.id}.pdf`);

  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(res);
  doc.fontSize(18).text(item.title || "Lecture Notes");
  doc.moveDown();
  doc.fontSize(12).text(`Created: ${item.createdAt}`);
  doc.text(`Detected Language: ${item.detectedLanguage}`);
  doc.moveDown();
  doc.fontSize(14).text("Notes");
  doc.fontSize(11).text(item.notes || "No notes available.");
  doc.end();
});

app.get("/api/export/docx/:id", authRequired, async (req, res) => {
  const notes = readJsonArray(notesFile);
  const item = notes.find((n) => n.id === req.params.id && n.userId === req.user.id);
  if (!item) return res.status(404).json({ error: "Not found" });

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text: item.title || "Lecture Notes", bold: true, size: 32 })]
          }),
          new Paragraph(`Created: ${item.createdAt}`),
          new Paragraph(`Detected Language: ${item.detectedLanguage}`),
          new Paragraph(" "),
          new Paragraph({ children: [new TextRun({ text: "Notes", bold: true })] }),
          ...String(item.notes || "No notes available.")
            .split("\n")
            .map((line) => new Paragraph(line))
        ]
      }
    ]
  });

  const buffer = await Packer.toBuffer(doc);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename=lecture-${item.id}.docx`
  );
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
  res.send(buffer);
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`ClassScribeAI running on http://localhost:${PORT}`);
});
