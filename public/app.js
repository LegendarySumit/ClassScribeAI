const INBOX_CACHE_KEY = "classscribe_inboxfusion_cache_v2";

const els = {
  landingPage: document.getElementById("landingPage"),
  appShell: document.getElementById("appShell"),
  sidebar: document.getElementById("sidebar"),
  sidebarToggle: document.getElementById("sidebarToggle"),
  startBtn: document.getElementById("startBtn"),
  stopBtn: document.getElementById("stopBtn"),
  processBtn: document.getElementById("processBtn"),
  registerBtn: document.getElementById("registerBtn"),
  loginBtn: document.getElementById("loginBtn"),
  saveBtn: document.getElementById("saveBtn"),
  loadHistoryBtn: document.getElementById("loadHistoryBtn"),
  generateNotesBtn: document.getElementById("generateNotesBtn"),
  saveNotesBtn: document.getElementById("saveNotesBtn"),
  liveModeToggle: document.getElementById("liveModeToggle"),
  focusModeToggle: document.getElementById("focusModeToggle"),
  usernameInput: document.getElementById("usernameInput"),
  passwordInput: document.getElementById("passwordInput"),
  statusText: document.getElementById("statusText"),
  authText: document.getElementById("authText"),
  liveSpeechText: document.getElementById("liveSpeechText"),
  langText: document.getElementById("langText"),
  rawText: document.getElementById("rawText"),
  englishText: document.getElementById("englishText"),
  focusText: document.getElementById("focusText"),
  notesText: document.getElementById("notesText"),
  historyList: document.getElementById("historyList"),

  workspaceNav: document.getElementById("workspaceNav"),
  saveInboxBtn: document.getElementById("saveInboxBtn"),
  reloadInboxBtn: document.getElementById("reloadInboxBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importInput: document.getElementById("importInput"),

  threadSearch: document.getElementById("threadSearch"),
  newThreadBtn: document.getElementById("newThreadBtn"),
  threadList: document.getElementById("threadList"),
  chatHead: document.getElementById("chatHead"),
  messageList: document.getElementById("messageList"),
  msgInput: document.getElementById("msgInput"),
  msgType: document.getElementById("msgType"),
  sendBtn: document.getElementById("sendBtn"),

  noteTitle: document.getElementById("noteTitle"),
  noteBody: document.getElementById("noteBody"),
  noteSearch: document.getElementById("noteSearch"),
  saveNoteBtn: document.getElementById("saveNoteBtn"),
  noteList: document.getElementById("noteList"),
  notesEditor: document.querySelector(".notes-editor"),
  notesViewer: document.querySelector(".notes-viewer"),

  vaultTitle: document.getElementById("vaultTitle"),
  vaultInfo: document.getElementById("vaultInfo"),
  vaultPhoto: document.getElementById("vaultPhoto"),
  saveVaultBtn: document.getElementById("saveVaultBtn"),
  vaultList: document.getElementById("vaultList"),
  imageModal: document.getElementById("imageModal"),
  imageModalImg: document.getElementById("imageModalImg"),
  imageModalTitle: document.getElementById("imageModalTitle"),
  imageModalInfo: document.getElementById("imageModalInfo"),
  imageModalClose: document.getElementById("imageModalClose"),

  noteModal: document.getElementById("noteModal"),
  noteModalTitle: document.getElementById("noteModalTitle"),
  noteModalMeta: document.getElementById("noteModalMeta"),
  noteModalBody: document.getElementById("noteModalBody"),
  noteModalClose: document.getElementById("noteModalClose"),

  sessionModal: document.getElementById("sessionModal"),
  sessionModalTitle: document.getElementById("sessionModalTitle"),
  sessionModalMeta: document.getElementById("sessionModalMeta"),
  sessionModalNotes: document.getElementById("sessionModalNotes"),
  sessionModalRawTranscript: document.getElementById("sessionModalRawTranscript"),
  sessionModalFocusedTranscript: document.getElementById("sessionModalFocusedTranscript"),
  sessionModalLanguage: document.getElementById("sessionModalLanguage"),
  sessionModalClose: document.getElementById("sessionModalClose"),

  snippetTitle: document.getElementById("snippetTitle"),
  snippetLang: document.getElementById("snippetLang"),
  snippetCode: document.getElementById("snippetCode"),
  saveSnippetBtn: document.getElementById("saveSnippetBtn"),
  snippetList: document.getElementById("snippetList")
};

const inboxState = {
  activeView: "home",
  activeThreadId: null,
  threads: [],
  notes: [],
  vaultItems: [],
  snippets: []
};

let mediaRecorder = null;
let recordedChunks = [];
let audioBlob = null;
let liveChunks = [];
let lastLiveTranscodeTime = 0;
let liveTranscribeInFlight = false;
let speechRecognition = null;
let speechRecognitionActive = false;
let liveTextTranslateInFlight = false;
let recognizedFinalBuffer = "";
let currentInterimBuffer = "";
let pendingTranslationText = "";
let translateQueueTimer = null;
let inboxSyncTimer = null;
let pendingPastedImageDataUrl = "";
let pendingPastedImageName = "";

let token = localStorage.getItem("classscribe_token") || "";
let username = localStorage.getItem("classscribe_username") || "";

function setStatus(value) {
  els.statusText.textContent = `Status: ${value}`;
}

function setAuthText(value) {
  els.authText.textContent = value;
}

function uid(prefix = "id") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function fmt(dateLike) {
  return new Date(dateLike).toLocaleString();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderNoteMarkdown(value) {
  const escaped = escapeHtml(value || "");
  const blocks = [];
  const withCodeBlocks = escaped.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const index = blocks.length;
    blocks.push(`<pre class="note-code-block"><code>${code.trim()}</code></pre>`);
    return `\n@@NOTE_CODE_BLOCK_${index}@@\n`;
  });

  let html = withCodeBlocks
    .replace(/`([^`]+)`/g, '<code class="note-inline-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .split(/\n{2,}/)
    .map((paragraph) => {
      const trimmed = paragraph.trim();
      if (!trimmed) return "";
      if (/^@@NOTE_CODE_BLOCK_\d+@@$/.test(trimmed)) return trimmed;
      return `<p>${trimmed.replace(/\n/g, "<br>")}</p>`;
    })
    .join("");

  blocks.forEach((block, index) => {
    html = html.replace(`@@NOTE_CODE_BLOCK_${index}@@`, block);
  });

  return html;
}

function resetTranscriptViews() {
  if (els.rawText) els.rawText.textContent = "";
  if (els.englishText) els.englishText.textContent = "";
  if (els.focusText) els.focusText.textContent = "";
  if (els.langText) els.langText.textContent = "-";
  if (els.liveSpeechText) els.liveSpeechText.textContent = "Live speech will appear here...";
}

function renderLiveSpeechBox() {
  if (!els.liveSpeechText) return; // Exit if element doesn't exist yet

  const finalPart = recognizedFinalBuffer.trim();
  const interimPart = currentInterimBuffer.trim();
  let text = finalPart;

  if (interimPart) {
    text = text ? `${text}\n${interimPart}` : interimPart;
  }

  els.liveSpeechText.textContent = text || "Listening...";
  els.liveSpeechText.scrollTop = els.liveSpeechText.scrollHeight;
}

function queueLiveTranslation(text) {
  const clean = String(text || "").trim();
  if (!clean) return;

  pendingTranslationText = pendingTranslationText
    ? `${pendingTranslationText} ${clean}`
    : clean;

  if (translateQueueTimer) clearTimeout(translateQueueTimer);
  translateQueueTimer = setTimeout(() => {
    const payload = pendingTranslationText.trim();
    pendingTranslationText = "";
    if (payload) {
      translateLiveText(payload);
    }
  }, 650);
}

function persistInboxCache() {
  localStorage.setItem(INBOX_CACHE_KEY, JSON.stringify(inboxState));
}

function loadInboxCache() {
  const raw = localStorage.getItem(INBOX_CACHE_KEY);
  if (!raw) return;

  try {
    const parsed = JSON.parse(raw);
    inboxState.activeView = parsed.activeView || "home";
    inboxState.activeThreadId = parsed.activeThreadId || null;
    inboxState.threads = Array.isArray(parsed.threads) ? parsed.threads : [];
    inboxState.notes = Array.isArray(parsed.notes) ? parsed.notes : [];
    inboxState.vaultItems = Array.isArray(parsed.vaultItems) ? parsed.vaultItems : [];
    inboxState.snippets = Array.isArray(parsed.snippets) ? parsed.snippets : [];
  } catch {
    // ignore corrupted local state
  }
}

function applyInboxState(next) {
  inboxState.activeView = next?.activeView || "home";
  inboxState.activeThreadId = next?.activeThreadId || null;
  inboxState.threads = Array.isArray(next?.threads) ? next.threads : [];
  inboxState.notes = Array.isArray(next?.notes) ? next.notes : [];
  inboxState.vaultItems = Array.isArray(next?.vaultItems) ? next.vaultItems : [];
  inboxState.snippets = Array.isArray(next?.snippets) ? next.snippets : [];

  if (!inboxState.activeThreadId && inboxState.threads.length) {
    inboxState.activeThreadId = inboxState.threads[0].id;
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function fetchAuthed(url, options = {}) {
  if (!token) throw new Error("Login required");

  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`
  };

  return fetchJson(url, { ...options, headers });
}

function scheduleInboxSync() {
  if (!token) return;
  if (inboxSyncTimer) clearTimeout(inboxSyncTimer);
  inboxSyncTimer = setTimeout(() => {
    saveInboxStateToServer().catch((error) => {
      setStatus(`workspace sync error: ${error.message}`);
    });
  }, 700);
}

async function saveInboxStateToServer() {
  await fetchAuthed("/api/inbox/state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: inboxState })
  });
  persistInboxCache();
}

async function loadInboxStateFromServer() {
  const data = await fetchAuthed("/api/inbox/state");
  applyInboxState(data.state || {});
  persistInboxCache();
  renderInboxWorkspace();
}

function setSession(tokenValue, usernameValue) {
  token = tokenValue;
  username = usernameValue;
  localStorage.setItem("classscribe_token", tokenValue);
  localStorage.setItem("classscribe_username", usernameValue);
  setAuthText(`Logged in as ${usernameValue}`);
  showApp();
}

function showApp() {
  els.landingPage.style.display = "none";
  els.appShell.style.display = "block";
}

function showLanding() {
  els.landingPage.style.display = "flex";
  els.appShell.style.display = "none";
}

function switchWorkspaceView(view) {
  inboxState.activeView = view;
  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("active", section.id === `view-${view}`);
  });
  document.querySelectorAll(".sidebar-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  persistInboxCache();
}

function getActiveThread() {
  return inboxState.threads.find((thread) => thread.id === inboxState.activeThreadId) || null;
}

function renderThreads() {
  const search = (els.threadSearch.value || "").trim().toLowerCase();
  const filtered = inboxState.threads.filter((t) => t.title.toLowerCase().includes(search));

  if (!filtered.length) {
    els.threadList.innerHTML = "<li class='thread-item'>No threads yet.</li>";
    return;
  }

  els.threadList.innerHTML = filtered
    .map((thread) => {
      const last = thread.messages?.at(-1);
      return `
        <li class="thread-item ${thread.id === inboxState.activeThreadId ? "active" : ""}" data-thread-id="${thread.id}">
          <strong>${escapeHtml(thread.title)}</strong>
          <div class="meta">${last ? escapeHtml(last.text.slice(0, 72)) : "No messages"}</div>
        </li>
      `;
    })
    .join("");
}

function renderMessages() {
  const thread = getActiveThread();
  if (!thread) {
    els.chatHead.textContent = "Select or create a thread";
    els.messageList.innerHTML = "";
    return;
  }

  els.chatHead.textContent = `${thread.title} (${thread.messages.length} messages)`;
  els.messageList.innerHTML = thread.messages
    .map((m) => {
      const cls = m.type === "code" ? "msg code" : m.type === "info" ? "msg info" : "msg self";
      if (m.type === "code") {
        return `
          <div class="${cls}">
            <div class="code-shell">
              <div class="code-head">
                <span>CODE BLOCK</span>
                <button class="code-copy" data-copy-msg="${m.id}">Copy</button>
              </div>
              <pre class="code-body">${escapeHtml(m.text)}</pre>
            </div>
            <div class="meta">${m.type.toUpperCase()} • ${fmt(m.createdAt)}</div>
          </div>
        `;
      }

      return `
        <div class="${cls}">
          ${escapeHtml(m.text)}
          <div class="meta">${m.type.toUpperCase()} • ${fmt(m.createdAt)}</div>
        </div>
      `;
    })
    .join("");

  els.messageList.scrollTop = els.messageList.scrollHeight;
}

function renderNotes() {
  const search = (els.noteSearch.value || "").trim().toLowerCase();
  const list = inboxState.notes.filter(
    (n) => n.title.toLowerCase().includes(search) || n.body.toLowerCase().includes(search)
  );

  // Update note count display
  const notesCount = document.getElementById("notesCount");
  if (notesCount) {
    notesCount.textContent = `(${inboxState.notes.length})`;
  }

  const emptyState = document.getElementById("notesEmptyState");

  if (!list.length) {
    els.noteList.innerHTML = "";
    if (emptyState) emptyState.style.display = "flex";
    return;
  }

  if (emptyState) emptyState.style.display = "none";

  els.noteList.innerHTML = list
    .map(
      (n) => `
      <li class="note-item">
        <strong>${escapeHtml(n.title)}</strong>
        <div class="meta">${fmt(n.createdAt)}</div>
        <p>${escapeHtml(n.body.slice(0, 140))}${n.body.length > 140 ? "..." : ""}</p>
        <div class="row">
          <button class="btn btn-ghost" data-view-note="${n.id}">View</button>
          <button class="btn btn-ghost" data-delete-note="${n.id}">Delete</button>
        </div>
      </li>
    `
    )
    .join("");
}

function syncNotesViewerHeight() {
  if (!els.notesEditor || !els.notesViewer) return;

  if (window.innerWidth <= 960) {
    els.notesViewer.style.height = "auto";
    return;
  }

  // Use requestAnimationFrame to ensure layout is calculated
  requestAnimationFrame(() => {
    const editorHeight = els.notesEditor.offsetHeight;
    if (editorHeight > 0) {
      els.notesViewer.style.height = `${editorHeight}px`;
      // Force a second measurement to ensure accuracy
      requestAnimationFrame(() => {
        const actualHeight = els.notesEditor.offsetHeight;
        if (actualHeight > 0) {
          els.notesViewer.style.height = `${actualHeight}px`;
        }
      });
    }
  });
}

function openNoteModal(note) {
  els.noteModalTitle.textContent = note.title || "Untitled";
  els.noteModalMeta.textContent = fmt(note.createdAt);
  els.noteModalBody.innerHTML = renderNoteMarkdown(note.body || "");
  els.noteModal.classList.add("open");
  els.noteModal.setAttribute("aria-hidden", "false");
}

function closeNoteModal() {
  els.noteModal.classList.remove("open");
  els.noteModal.setAttribute("aria-hidden", "true");
  els.noteModalTitle.textContent = "Note";
  els.noteModalMeta.textContent = "";
  els.noteModalBody.innerHTML = "";
}

function openSessionModal(session) {
  if (!session) return;
  els.sessionModalTitle.textContent = session.title || "Untitled";
  els.sessionModalMeta.textContent = fmt(session.createdAt);
  els.sessionModalNotes.textContent = session.notes || "";
  els.sessionModalRawTranscript.textContent = session.rawTranscript || "";
  els.sessionModalFocusedTranscript.textContent = session.focusedTranscript || "";
  els.sessionModalLanguage.textContent = session.language || "unknown";
  els.sessionModal.classList.add("open");
  els.sessionModal.setAttribute("aria-hidden", "false");
}

function closeSessionModal() {
  els.sessionModal.classList.remove("open");
  els.sessionModal.setAttribute("aria-hidden", "true");
  els.sessionModalTitle.textContent = "";
  els.sessionModalMeta.textContent = "";
  els.sessionModalNotes.textContent = "";
  els.sessionModalRawTranscript.textContent = "";
  els.sessionModalFocusedTranscript.textContent = "";
  els.sessionModalLanguage.textContent = "";
}

function renderVault() {
  const emptyState = document.getElementById('vaultEmptyState');

  if (!inboxState.vaultItems.length) {
    els.vaultList.innerHTML = "";
    if (emptyState) emptyState.classList.add('active');
    return;
  }

  if (emptyState) emptyState.classList.remove('active');

  els.vaultList.innerHTML = inboxState.vaultItems
    .map(
      (item) => `
        <article class="vault-card">
          <img src="${item.imageDataUrl}" alt="${escapeHtml(item.title)}" data-open-vault="${item.id}" />
          <div class="meta">
            <strong>${escapeHtml(item.title)}</strong><br/>
            ${fmt(item.createdAt)}
          </div>
          <p>${escapeHtml(item.info || "No info")}</p>
          <div class="row">
            <button class="btn btn-ghost" data-open-vault="${item.id}">View</button>
            <button class="btn btn-ghost" data-delete-vault="${item.id}">Delete</button>
          </div>
        </article>
      `
    )
    .join("");
}

function renderSnippets() {
  const emptyState = document.getElementById('snippetEmptyState');
  
  if (!inboxState.snippets.length) {
    els.snippetList.innerHTML = "";
    if (emptyState) emptyState.classList.add('active');
    return;
  }
  
  if (emptyState) emptyState.classList.remove('active');

  els.snippetList.innerHTML = inboxState.snippets
    .map(
      (s) => `
      <li class="snip-item">
        <strong>${escapeHtml(s.title)}</strong>
        <div class="meta">${escapeHtml(s.language)} • ${fmt(s.createdAt)}</div>
        <div class="code-shell">
          <div class="code-head">
            <span>${escapeHtml(s.language)}</span>
            <button class="code-copy" data-copy-snip="${s.id}">Copy</button>
          </div>
          <pre class="code-body">${escapeHtml(s.code)}</pre>
        </div>
        <div class="row">
          <button class="btn btn-ghost" data-delete-snip="${s.id}">Delete</button>
        </div>
      </li>
    `
    )
    .join("");
}

function renderInboxWorkspace() {
  switchWorkspaceView(inboxState.activeView || "home");
  renderThreads();
  renderMessages();
  renderNotes();
  renderVault();
  renderSnippets();
  syncNotesViewerHeight();
}

function commitInboxChange(statusMessage) {
  persistInboxCache();
  scheduleInboxSync();
  renderInboxWorkspace();
  if (statusMessage) setStatus(statusMessage);
}

function createStarterThreadIfNeeded() {
  if (inboxState.threads.length) return;

  const id = uid("thread");
  inboxState.threads = [
    {
      id,
      title: "My Personal Inbox",
      messages: [
        {
          id: uid("msg"),
          type: "info",
          text: "Welcome. Save ideas, reminders, code, and media here.",
          createdAt: new Date().toISOString()
        }
      ]
    }
  ];
  inboxState.activeThreadId = id;
}

function addThread() {
  const title = prompt("Thread name", "New Thread");
  if (!title || !title.trim()) return;

  const thread = {
    id: uid("thread"),
    title: title.trim(),
    messages: []
  };

  inboxState.threads.unshift(thread);
  inboxState.activeThreadId = thread.id;
  commitInboxChange("thread created");
}

function sendMessage() {
  const thread = getActiveThread();
  if (!thread) {
    setStatus("create or select a thread first");
    return;
  }

  const text = els.msgInput.value.trim();
  if (!text) return;

  thread.messages.push({
    id: uid("msg"),
    type: els.msgType.value,
    text,
    createdAt: new Date().toISOString()
  });

  els.msgInput.value = "";
  commitInboxChange("message saved");
}

function saveNote() {
  const title = els.noteTitle.value.trim();
  const body = els.noteBody.value.trim();
  if (!title || !body) {
    setStatus("note title and body are required");
    return;
  }

  inboxState.notes.unshift({
    id: uid("note"),
    title,
    body,
    createdAt: new Date().toISOString()
  });

  els.noteTitle.value = "";
  els.noteBody.value = "";
  
  // Reset character counter
  const titleCount = document.getElementById("titleCount");
  if (titleCount) titleCount.textContent = "0";
  
  commitInboxChange("note saved");
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("failed to read image"));
    reader.readAsDataURL(file);
  });
}

async function saveVaultItem() {
  const title = els.vaultTitle.value.trim();
  const info = els.vaultInfo.value.trim();
  const file = els.vaultPhoto.files?.[0];

  if (!file && !pendingPastedImageDataUrl) {
    setStatus("choose a photo or paste image with Ctrl+V");
    return;
  }

  const imageDataUrl = file ? await fileToDataUrl(file) : pendingPastedImageDataUrl;
  inboxState.vaultItems.unshift({
    id: uid("vault"),
    title: title || pendingPastedImageName || `Photo ${new Date().toLocaleString()}`,
    info,
    imageDataUrl,
    createdAt: new Date().toISOString()
  });

  els.vaultTitle.value = "";
  els.vaultInfo.value = "";
  els.vaultPhoto.value = "";
  pendingPastedImageDataUrl = "";
  pendingPastedImageName = "";

  commitInboxChange("photo saved");
}

function saveSnippet() {
  const title = els.snippetTitle.value.trim();
  const language = els.snippetLang.value.trim() || "plain";
  const code = els.snippetCode.value.trim();

  if (!title || !code) {
    setStatus("snippet title and code are required");
    return;
  }

  inboxState.snippets.unshift({
    id: uid("snip"),
    title,
    language,
    code,
    createdAt: new Date().toISOString()
  });

  els.snippetTitle.value = "";
  els.snippetLang.value = "";
  els.snippetCode.value = "";
  commitInboxChange("snippet saved");
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(inboxState, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `classscribe-inboxfusion-backup-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  setStatus("backup exported");
}

async function importBackup(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    applyInboxState(parsed);
    createStarterThreadIfNeeded();
    commitInboxChange("backup imported");
  } catch (error) {
    setStatus(`import failed: ${error.message}`);
  }
}

function openImageModal(src, altText = "Full preview", info = "") {
  els.imageModalImg.src = src;
  els.imageModalImg.alt = altText;
  els.imageModalTitle.textContent = altText;
  els.imageModalInfo.textContent = info || "No additional context";
  els.imageModal.classList.add("open");
  els.imageModal.setAttribute("aria-hidden", "false");
}

function closeImageModal() {
  els.imageModal.classList.remove("open");
  els.imageModal.setAttribute("aria-hidden", "true");
  els.imageModalImg.src = "";
  els.imageModalTitle.textContent = "";
  els.imageModalInfo.textContent = "";
}

async function handleGlobalPaste(e) {
  const items = e.clipboardData?.items;
  if (!items?.length) return;

  for (const item of items) {
    if (!item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (!file) continue;
    pendingPastedImageDataUrl = await fileToDataUrl(file);
    pendingPastedImageName = "Pasted screenshot";
    switchWorkspaceView("vault");
    setStatus("image pasted. click save to vault");
    return;
  }
}

async function transcribeChunk(blob) {
  const formData = new FormData();
  formData.append("audio", blob, "chunk.webm");
  formData.append("focusMode", String(els.focusModeToggle.checked));
  return fetchJson("/api/transcribe-chunk", { method: "POST", body: formData });
}

async function processLiveBuffer() {
  if (liveChunks.length === 0 || liveTranscribeInFlight) return;
  liveTranscribeInFlight = true;

  try {
    const chunkBlob = new Blob(liveChunks, { type: "audio/webm" });
    liveChunks = [];
    const result = await transcribeChunk(chunkBlob);

    if (result.rawTranscript?.trim()) {
      els.rawText.textContent += (els.rawText.textContent ? "\n" : "") + result.rawTranscript;
      els.rawText.scrollTop = els.rawText.scrollHeight;
    }

    if (result.englishTranscript?.trim()) {
      els.englishText.textContent +=
        (els.englishText.textContent ? " " : "") + result.englishTranscript;
      els.englishText.scrollTop = els.englishText.scrollHeight;
    }

    if (result.focusedEnglish?.trim()) {
      els.focusText.textContent += (els.focusText.textContent ? " " : "") + result.focusedEnglish;
      els.focusText.scrollTop = els.focusText.scrollHeight;
    }

    if (result.detectedLanguage && result.detectedLanguage !== "unknown") {
      els.langText.textContent = result.detectedLanguage;
    }
  } catch (error) {
    console.warn("live transcribe skipped:", error.message);
  } finally {
    liveTranscribeInFlight = false;
  }
}

function setupSpeechRecognition() {
  if (speechRecognition) return speechRecognition;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    setStatus("ERROR: Speech Recognition not supported in this browser");
    return null;
  }

  speechRecognition = new SpeechRecognition();
  speechRecognition.continuous = true;
  speechRecognition.interimResults = true;
  speechRecognition.lang = "en-US";

  speechRecognition.onstart = () => {
    speechRecognitionActive = true;
    setStatus("🎤 Microphone listening...");
  };

  speechRecognition.onresult = (event) => {
    let finalText = "";
    let interimText = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0]?.transcript || "";
      if (event.results[i].isFinal) {
        finalText += `${text} `;
      } else {
        interimText += text;
      }
    }

    if (finalText.trim()) {
      const cleanFinal = finalText.trim();
      recognizedFinalBuffer = recognizedFinalBuffer
        ? `${recognizedFinalBuffer}\n${cleanFinal}`
        : cleanFinal;

      if (els.rawText) {
        els.rawText.textContent += (els.rawText.textContent ? "\n" : "") + cleanFinal;
        els.rawText.scrollTop = els.rawText.scrollHeight;
      }

      queueLiveTranslation(cleanFinal);
    }

    currentInterimBuffer = interimText;
    renderLiveSpeechBox();
    setStatus("🎤 listening");
  };

  speechRecognition.onerror = (event) => {
    console.error("Speech Recognition Error:", event.error);
    if (event.error === "no-speech") {
      setStatus("⚠️ No speech detected. Try speaking louder.");
    } else if (event.error === "network") {
      setStatus("⚠️ Network error. Check internet connection.");
    } else if (event.error === "not-allowed") {
      setStatus("❌ Microphone permission denied. Allow access in browser settings.");
    } else {
      setStatus(`❌ Speech recognition error: ${event.error}`);
    }
  };

  speechRecognition.onend = () => {
    if (speechRecognitionActive) {
      setStatus("⚠️ Microphone stopped. Restarting...");
      try {
        setTimeout(() => {
          if (speechRecognitionActive) {
            speechRecognition.start();
          }
        }, 500);
      } catch (error) {
        console.error("Error restarting speech recognition:", error);
        speechRecognitionActive = false;
      }
    }
  };

  return speechRecognition;
}

function startSpeechRecognition() {
  const recognizer = setupSpeechRecognition();
  if (!recognizer) {
    setStatus("❌ Speech recognition not available - using audio recording only");
    return false;
  }

  try {
    speechRecognitionActive = true;
    recognizedFinalBuffer = "";
    currentInterimBuffer = "";
    pendingTranslationText = "";
    if (translateQueueTimer) {
      clearTimeout(translateQueueTimer);
      translateQueueTimer = null;
    }
    renderLiveSpeechBox();
    setStatus("⏳ Starting microphone...");
    recognizer.start();
    return true;
  } catch (error) {
    console.error("Error starting speech recognition:", error);
    speechRecognitionActive = false;
    setStatus(`❌ Failed to start microphone: ${error.message}`);
    return false;
  }
}

function stopSpeechRecognition() {
  speechRecognitionActive = false;
  if (translateQueueTimer) {
    clearTimeout(translateQueueTimer);
    translateQueueTimer = null;
  }

  const payload = pendingTranslationText.trim();
  pendingTranslationText = "";
  if (payload) translateLiveText(payload);

  if (!speechRecognition) return;
  try {
    speechRecognition.stop();
  } catch {
    // no-op
  }
}

async function translateLiveText(text) {
  if (!text.trim()) return;
  if (liveTextTranslateInFlight) {
    queueLiveTranslation(text);
    return;
  }

  liveTextTranslateInFlight = true;
  try {
    const data = await fetchJson("/api/translate-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, focusMode: Boolean(els.focusModeToggle.checked) })
    });

    if (data.detectedLanguage && data.detectedLanguage !== "unknown") {
      els.langText.textContent = data.detectedLanguage;
    }

    if (data.englishTranscript?.trim()) {
      els.englishText.textContent += (els.englishText.textContent ? " " : "") + data.englishTranscript;
      els.englishText.scrollTop = els.englishText.scrollHeight;
    }

    if (data.focusedEnglish?.trim()) {
      els.focusText.textContent += (els.focusText.textContent ? " " : "") + data.focusedEnglish;
      els.focusText.scrollTop = els.focusText.scrollHeight;
    }
  } catch (error) {
    console.warn("live translate failed:", error.message);
  } finally {
    liveTextTranslateInFlight = false;
  }
}

function getMediaRecorderOptions() {
  const preferredMimeTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  for (const mimeType of preferredMimeTypes) {
    if (window.MediaRecorder?.isTypeSupported?.(mimeType)) {
      return { mimeType };
    }
  }
  return undefined;
}

async function authRequest(endpoint) {
  const payload = {
    username: els.usernameInput.value.trim(),
    password: els.passwordInput.value
  };

  return fetchJson(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

async function loadHistory() {
  els.historyList.innerHTML = "";
  if (!token) return;

  const data = await fetchAuthed("/api/history");
  if (!data.items.length) {
    els.historyList.innerHTML = "<li>No saved notes yet.</li>";
    return;
  }

  data.items.forEach((item) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <strong>${escapeHtml(item.title)}</strong><br/>
      ${fmt(item.createdAt)}
      <div class="history-actions">
        <button class="btn btn-ghost" data-open="${item.id}">Open</button>
        <button class="btn btn-ghost" data-pdf="${item.id}">PDF</button>
        <button class="btn btn-ghost" data-docx="${item.id}">DOCX</button>
      </div>
    `;
    els.historyList.appendChild(li);
  });
}

function attachEvents() {
  els.registerBtn.addEventListener("click", async () => {
    try {
      await authRequest("/api/auth/register");
      setAuthText("registered successfully. now login.");
    } catch (error) {
      setAuthText(`register error: ${error.message}`);
    }
  });

  els.loginBtn.addEventListener("click", async () => {
    try {
      const data = await authRequest("/api/auth/login");
      setSession(data.token, data.username);
      await Promise.all([loadHistory(), loadInboxStateFromServer()]);
      setStatus("workspace synced from server");
    } catch (error) {
      setAuthText(`login error: ${error.message}`);
    }
  });

  els.workspaceNav.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-view]");
    if (!btn) return;
    switchWorkspaceView(btn.dataset.view);
    setStatus(`switched to ${btn.dataset.view}`);
  });

  // Home view navigation buttons
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchWorkspaceView(btn.dataset.nav);
      setStatus(`switched to ${btn.dataset.nav}`);
    });
  });

  // Sidebar toggle
  if (els.sidebarToggle && els.sidebar) {
    els.sidebarToggle.addEventListener("click", () => {
      els.sidebar.classList.toggle("collapsed");
      els.appShell.classList.toggle("sidebar-collapsed");
      localStorage.setItem("sidebar_collapsed", els.sidebar.classList.contains("collapsed"));
    });

    // Restore sidebar state from localStorage
    if (localStorage.getItem("sidebar_collapsed") === "true") {
      els.sidebar.classList.add("collapsed");
      els.appShell.classList.add("sidebar-collapsed");
    }
  }

  els.saveInboxBtn.addEventListener("click", async () => {
    if (!token) {
      persistInboxCache();
      setStatus("workspace saved locally. login to sync server");
      return;
    }
    try {
      await saveInboxStateToServer();
      setStatus("workspace saved to server");
    } catch (error) {
      setStatus(`save failed: ${error.message}`);
    }
  });

  els.reloadInboxBtn.addEventListener("click", async () => {
    if (!token) {
      loadInboxCache();
      createStarterThreadIfNeeded();
      renderInboxWorkspace();
      setStatus("workspace loaded from local cache");
      return;
    }
    try {
      await loadInboxStateFromServer();
      setStatus("workspace reloaded from server");
    } catch (error) {
      setStatus(`reload failed: ${error.message}`);
    }
  });

  els.startBtn.addEventListener("click", async () => {
    try {
      if (!window.MediaRecorder) {
        setStatus("❌ Browser does not support audio recording");
        return;
      }

      setStatus("⏳ Requesting microphone access...");

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (permissionError) {
        if (permissionError.name === "NotAllowedError") {
          setStatus("❌ Microphone permission denied. Please allow access in browser settings.");
        } else if (permissionError.name === "NotFoundError") {
          setStatus("❌ No microphone found. Check your audio device.");
        } else {
          setStatus(`❌ Microphone error: ${permissionError.message}`);
        }
        return;
      }

      recordedChunks = [];
      liveChunks = [];
      lastLiveTranscodeTime = 0;
      liveTranscribeInFlight = false;
      recognizedFinalBuffer = "";
      currentInterimBuffer = "";
      pendingTranslationText = "";
      if (translateQueueTimer) {
        clearTimeout(translateQueueTimer);
        translateQueueTimer = null;
      }
      resetTranscriptViews();

      let recordingStream = stream;
      if (els.focusModeToggle.checked) {
        const audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const hp = audioCtx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 120;
        const lp = audioCtx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 3600;
        const compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -32;
        compressor.knee.value = 20;
        compressor.ratio.value = 8;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.25;

        const destination = audioCtx.createMediaStreamDestination();
        source.connect(hp);
        hp.connect(lp);
        lp.connect(compressor);
        compressor.connect(destination);
        recordingStream = destination.stream;
      }

      const recorderOptions = getMediaRecorderOptions();
      mediaRecorder = recorderOptions
        ? new MediaRecorder(recordingStream, recorderOptions)
        : new MediaRecorder(recordingStream);

      const browserLiveTyping = els.liveModeToggle.checked && startSpeechRecognition();

      setStatus("🎙️ Recording started...");

      if (els.startBtn) els.startBtn.disabled = true;
      if (els.stopBtn) els.stopBtn.disabled = false;

      mediaRecorder.ondataavailable = (event) => {
        if (!event.data || event.data.size === 0) return;
        recordedChunks.push(event.data);

        if (els.liveModeToggle.checked && mediaRecorder.state === "recording" && !browserLiveTyping) {
          liveChunks.push(event.data);
          const now = Date.now();
          if (now - lastLiveTranscodeTime > 3500 && liveChunks.length > 0) {
            lastLiveTranscodeTime = now;
            processLiveBuffer();
          }
        }
      };

      mediaRecorder.onstop = async () => {
        if (els.liveModeToggle.checked && liveChunks.length > 0) {
          await processLiveBuffer();
        }

        stopSpeechRecognition();
        currentInterimBuffer = "";
        renderLiveSpeechBox();

        audioBlob = new Blob(recordedChunks, { type: "audio/webm" });
        els.processBtn.disabled = false;
        stream.getTracks().forEach((track) => track.stop());
        setStatus("recording captured - ready to transcribe");
        liveChunks = [];
        lastLiveTranscodeTime = 0;
        liveTranscribeInFlight = false;
      };

      mediaRecorder.start(els.liveModeToggle.checked ? 4000 : undefined);
      setStatus("recording");
      if (els.startBtn) els.startBtn.disabled = true;
      if (els.stopBtn) els.stopBtn.disabled = false;
      if (els.processBtn) els.processBtn.disabled = true;
    } catch (error) {
      setStatus(`microphone error: ${error.message}`);
    }
  });

  els.stopBtn.addEventListener("click", () => {
    stopSpeechRecognition();
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
    }
    if (els.startBtn) els.startBtn.disabled = false;
    if (els.stopBtn) els.stopBtn.disabled = true;
  });

  els.processBtn.addEventListener("click", async () => {
    if (!audioBlob) {
      setStatus("no recording available");
      return;
    }

    try {
      setStatus("uploading and transcribing...");
      if (els.processBtn) els.processBtn.disabled = true;

      const formData = new FormData();
      formData.append("audio", audioBlob, "lecture.webm");
      formData.append("focusMode", String(els.focusModeToggle.checked));

      const transcribeData = await fetchJson("/api/transcribe", {
        method: "POST",
        body: formData
      });

      if (els.langText) els.langText.textContent = transcribeData.detectedLanguage || "unknown";
      if (els.rawText) els.rawText.textContent = transcribeData.rawTranscript || "No transcript.";
      if (els.englishText) els.englishText.textContent = transcribeData.englishTranscript || "No translation.";
      if (els.focusText) els.focusText.textContent =
        transcribeData.focusedEnglish || transcribeData.englishTranscript || "";

      setStatus("generating notes...");

      const notesData = await fetchJson("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript:
            (els.focusText?.textContent) || (els.englishText?.textContent) || (els.rawText?.textContent) || ""
        })
      });

      if (els.notesText) els.notesText.textContent = notesData.notes || "No notes generated.";
      setStatus("done");
    } catch (error) {
      setStatus(`error: ${error.message}`);
    } finally {
      if (els.processBtn) els.processBtn.disabled = false;
    }
  });

  els.historyList.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    if (!token) return;

    const openId = target.dataset.open;
    const pdfId = target.dataset.pdf;
    const docxId = target.dataset.docx;

    if (openId) {
      try {
        const item = await fetchAuthed(`/api/history/${openId}`);
        els.langText.textContent = item.detectedLanguage || "unknown";
        els.rawText.textContent = item.rawTranscript || "";
        els.englishText.textContent = item.englishTranscript || "";
        els.focusText.textContent = item.focusedTranscript || "";
        els.notesText.textContent = item.notes || "";
        switchWorkspaceView("lecture");
        setStatus("history item loaded");
      } catch (error) {
        setStatus(`unable to open note: ${error.message}`);
      }
      return;
    }

    if (pdfId) {
      window.open(`/api/export/pdf/${pdfId}`, "_blank");
      return;
    }

    if (docxId) {
      window.open(`/api/export/docx/${docxId}`, "_blank");
    }
  });

  els.saveBtn.addEventListener("click", async () => {
    if (!token) {
      setStatus("login to save lecture history");
      return;
    }

    try {
      const title = prompt("Lecture title", "Class lecture") || "Class lecture";
      await fetchAuthed("/api/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          detectedLanguage: els.langText.textContent || "unknown",
          rawTranscript: els.rawText.textContent || "",
          englishTranscript: els.englishText.textContent || "",
          focusedTranscript: els.focusText.textContent || "",
          notes: els.notesText.textContent || ""
        })
      });

      setStatus("saved to history");
      await loadHistory();
    } catch (error) {
      setStatus(`save error: ${error.message}`);
    }
  });

  els.loadHistoryBtn.addEventListener("click", async () => {
    try {
      await loadHistory();
      setStatus("history refreshed");
    } catch (error) {
      setStatus(`history error: ${error.message}`);
    }
  });

  els.generateNotesBtn.addEventListener("click", async () => {
    const rawTranscript = els.rawText.textContent;
    if (!rawTranscript || rawTranscript === "No transcript yet.") {
      setStatus("no transcript available to generate notes");
      return;
    }

    try {
      setStatus("generating AI notes...");
      els.generateNotesBtn.disabled = true;

      const response = await fetchJson("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: rawTranscript,
          focusedTranscript: els.focusText.textContent || ""
        })
      });

      els.notesText.textContent = response.notes || "Unable to generate notes.";
      setStatus("notes generated");
    } catch (error) {
      setStatus(`note generation error: ${error.message}`);
      els.notesText.textContent = `Error: ${error.message}`;
    } finally {
      els.generateNotesBtn.disabled = false;
    }
  });

  els.saveNotesBtn.addEventListener("click", () => {
    const notesContent = els.notesText?.textContent;
    if (!notesContent || notesContent.includes("Click") || notesContent.includes("Error")) {
      setStatus("⚠️ Generate notes first before saving");
      return;
    }

    try {
      const title = prompt("Session Title", "Lecture Notes") || "Lecture Notes";
      if (!title) return;

      const sessionData = {
        id: Date.now(),
        title,
        notes: notesContent,
        rawTranscript: els.rawText?.textContent || "",
        focusedTranscript: els.focusText?.textContent || "",
        language: els.langText?.textContent || "unknown",
        createdAt: new Date().toISOString()
      };

      // Add to history list (store in memory for this session)
      if (!window.sessionHistory) window.sessionHistory = [];
      window.sessionHistory.unshift(sessionData);
      saveSessionHistory();

      // Render in Saved Sessions
      renderSessionHistory();
      setStatus("✅ Notes saved to Saved Sessions!");
    } catch (error) {
      setStatus(`error saving notes: ${error.message}`);
    }
  });

  function renderSessionHistory() {
    if (!els.historyList) return;
    const sessions = window.sessionHistory || [];

    if (!sessions.length) {
      els.historyList.innerHTML = "<li style='padding: 1rem; text-align: center; color: #a8a29e;'>No saved sessions yet</li>";
      return;
    }

    els.historyList.innerHTML = sessions
      .map(
        (session) => `
        <li class="history-item" style="border: 1px solid #d6d3d1; border-radius: 10px; padding: 0.8rem; margin-bottom: 0.5rem; background: #fffdfa;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <strong style="color: var(--ink);">${session.title}</strong>
              <div style="font-size: 0.75rem; color: #a8a29e; margin-top: 0.3rem;">${new Date(session.createdAt).toLocaleString()}</div>
            </div>
            <div style="display: flex; gap: 0.5rem;">
              <button class="btn btn-ghost" data-view-session="${session.id}" style="padding: 0.3rem 0.6rem; font-size: 0.8rem;">View</button>
              <button class="btn btn-ghost" data-delete-session="${session.id}" style="padding: 0.3rem 0.6rem; font-size: 0.8rem;">Delete</button>
            </div>
          </div>
        </li>
      `
      )
      .join("");
  }

  // Handle view/delete session
  if (els.historyList) {
    els.historyList.addEventListener("click", (e) => {
      const viewBtn = e.target.dataset.viewSession;
      const deleteBtn = e.target.dataset.deleteSession;

      if (viewBtn) {
        const session = (window.sessionHistory || []).find((s) => s.id == viewBtn);
        if (session) {
          openSessionModal(session);
        }
      }

      if (deleteBtn) {
        if (confirm("Delete this session?")) {
          window.sessionHistory = (window.sessionHistory || []).filter((s) => s.id != deleteBtn);
          saveSessionHistory();
          renderSessionHistory();
          setStatus("🗑️ Session deleted");
        }
      }
    });
  }

  els.newThreadBtn.addEventListener("click", addThread);
  els.threadSearch.addEventListener("input", renderThreads);
  els.sendBtn.addEventListener("click", sendMessage);
  els.msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendMessage();
  });

  els.threadList.addEventListener("click", (e) => {
    const item = e.target.closest("[data-thread-id]");
    if (!item) return;
    inboxState.activeThreadId = item.dataset.threadId;
    commitInboxChange();
  });

  els.messageList.addEventListener("click", async (e) => {
    const copyId = e.target.dataset.copyMsg;
    if (!copyId) return;
    const thread = getActiveThread();
    const msg = thread?.messages?.find((m) => m.id === copyId);
    if (!msg) return;
    await navigator.clipboard.writeText(msg.text);
    setStatus("code copied");
  });

  els.saveNoteBtn.addEventListener("click", saveNote);
  els.noteSearch.addEventListener("input", renderNotes);
  
  // Character counter for note title
  els.noteTitle.addEventListener("input", (e) => {
    const count = e.target.value.length;
    const counter = document.getElementById("titleCount");
    if (counter) counter.textContent = count;
  });

  els.noteList.addEventListener("click", (e) => {
    const viewId = e.target.dataset.viewNote;
    if (viewId) {
      const note = inboxState.notes.find((n) => n.id === viewId);
      if (note) openNoteModal(note);
      return;
    }

    const id = e.target.dataset.deleteNote;
    if (!id) return;
    inboxState.notes = inboxState.notes.filter((n) => n.id !== id);
    commitInboxChange("note deleted");
  });

  els.saveVaultBtn.addEventListener("click", () => {
    saveVaultItem().catch((error) => setStatus(`vault save failed: ${error.message}`));
  });
  els.vaultList.addEventListener("click", (e) => {
    const openId = e.target.dataset.openVault;
    if (openId) {
      const item = inboxState.vaultItems.find((v) => v.id === openId);
      if (item) openImageModal(item.imageDataUrl, item.title || "Full image", item.info);
      return;
    }

    const deleteId = e.target.dataset.deleteVault;
    if (!deleteId) return;
    inboxState.vaultItems = inboxState.vaultItems.filter((v) => v.id !== deleteId);
    commitInboxChange("vault item deleted");
  });

  els.saveSnippetBtn.addEventListener("click", saveSnippet);
  els.snippetList.addEventListener("click", async (e) => {
    const copyId = e.target.dataset.copySnip;
    if (copyId) {
      const snip = inboxState.snippets.find((s) => s.id === copyId);
      if (snip) {
        await navigator.clipboard.writeText(snip.code);
        setStatus("snippet copied");
      }
      return;
    }

    const deleteId = e.target.dataset.deleteSnip;
    if (!deleteId) return;
    inboxState.snippets = inboxState.snippets.filter((s) => s.id !== deleteId);
    commitInboxChange("snippet deleted");
  });

  els.exportBtn.addEventListener("click", exportBackup);
  els.importInput.addEventListener("change", (e) => importBackup(e.target.files?.[0]));

  document.addEventListener("paste", (e) => {
    handleGlobalPaste(e).catch(() => setStatus("image paste failed"));
  });

  els.imageModalClose.addEventListener("click", closeImageModal);
  els.imageModal.addEventListener("click", (e) => {
    if (e.target.dataset.closeModal === "true") closeImageModal();
  });

  els.noteModalClose.addEventListener("click", closeNoteModal);
  els.noteModal.addEventListener("click", (e) => {
    if (e.target.dataset.closeNoteModal === "true") closeNoteModal();
  });

  els.sessionModalClose.addEventListener("click", closeSessionModal);
  els.sessionModal.addEventListener("click", (e) => {
    if (e.target.dataset.closeSessionModal === "true") closeSessionModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeImageModal();
      closeNoteModal();
      closeSessionModal();
    }
  });

  window.addEventListener("resize", syncNotesViewerHeight);
}

function loadSessionHistory() {
  try {
    const stored = localStorage.getItem("classscribe_session_history");
    if (stored) {
      window.sessionHistory = JSON.parse(stored);
    } else {
      window.sessionHistory = [];
    }
  } catch (error) {
    console.warn("Failed to load session history:", error);
    window.sessionHistory = [];
  }
}

function saveSessionHistory() {
  try {
    localStorage.setItem("classscribe_session_history", JSON.stringify(window.sessionHistory || []));
  } catch (error) {
    console.warn("Failed to save session history:", error);
  }
}

async function bootstrap() {
  loadInboxCache();
  loadSessionHistory();
  createStarterThreadIfNeeded();
  renderInboxWorkspace();
  attachEvents();

  // Ensure height sync happens after DOM is fully rendered
  setTimeout(syncNotesViewerHeight, 100);

  if (token && username) {
    setAuthText(`Logged in as ${username}`);
    showApp();
    try {
      await Promise.all([loadHistory(), loadInboxStateFromServer()]);
      setStatus("ready");
    } catch (error) {
      // Stay logged in even if server sync fails - show app with cached data
      setStatus(`ready (offline mode: ${error.message})`);
      console.warn("Server sync failed, using local cache:", error);
    }
  } else {
    showLanding();
    setStatus("ready - login to sync workspace");
  }
}

// Typewriter effect for hero section
function initTypewriter() {
  const typewriterText = document.querySelector('.typewriter-text');
  if (!typewriterText) return;

  const phrases = [
    "Transcribing quantum mechanics lecture...",
    "Detecting language: English",
    "Processing audio stream at 99% accuracy",
    "Generating smart notes from transcript",
    "Identifying key concepts and definitions",
    "Auto-translating to 50+ languages",
    "Extracting action items and summaries",
    "Synchronizing with cloud storage"
  ];

  let phraseIndex = 0;
  let charIndex = 0;
  let isDeleting = false;
  let isPaused = false;

  function type() {
    const currentPhrase = phrases[phraseIndex];

    if (!isDeleting && charIndex < currentPhrase.length) {
      // Typing
      typewriterText.textContent = currentPhrase.substring(0, charIndex + 1);
      charIndex++;
      setTimeout(type, 50);
    } else if (!isDeleting && charIndex === currentPhrase.length) {
      // Pause at end
      if (!isPaused) {
        isPaused = true;
        setTimeout(() => {
          isPaused = false;
          isDeleting = true;
          type();
        }, 2000);
      }
    } else if (isDeleting && charIndex > 0) {
      // Deleting
      typewriterText.textContent = currentPhrase.substring(0, charIndex - 1);
      charIndex--;
      setTimeout(type, 30);
    } else if (isDeleting && charIndex === 0) {
      // Move to next phrase
      isDeleting = false;
      phraseIndex = (phraseIndex + 1) % phrases.length;
      setTimeout(type, 500);
    }
  }

  // Start typing after a short delay
  setTimeout(type, 1000);
}

// Initialize typewriter when on landing page or home view
if (document.querySelector('.typewriter-text')) {
  initTypewriter();
}

// Typewriter effect for showcase transcription mock
function initShowcaseTypewriter() {
  const showcaseText = document.getElementById('showcaseTypewriter');
  if (!showcaseText) return;

  const texts = [
    "Transform your classroom experience...",
    "Live transcription captures every word",
    "AI processes content in real-time",
    "Smart summarization extracts key points",
    "Focus on learning, not writing"
  ];

  let textIndex = 0;
  let charIndex = 0;
  let isDeleting = false;

  function typeShowcase() {
    const currentText = texts[textIndex];

    if (!isDeleting && charIndex < currentText.length) {
      // Typing
      showcaseText.textContent = currentText.substring(0, charIndex + 1);
      charIndex++;
      setTimeout(typeShowcase, 40);
    } else if (!isDeleting && charIndex === currentText.length) {
      // Pause and start deleting
      setTimeout(() => {
        isDeleting = true;
        typeShowcase();
      }, 2000);
    } else if (isDeleting && charIndex > 0) {
      // Deleting
      showcaseText.textContent = currentText.substring(0, charIndex - 1);
      charIndex--;
      setTimeout(typeShowcase, 25);
    } else if (isDeleting && charIndex === 0) {
      // Move to next text
      isDeleting = false;
      textIndex = (textIndex + 1) % texts.length;
      setTimeout(typeShowcase, 500);
    }
  }

  // Start typing after a short delay
  setTimeout(typeShowcase, 800);
}

// Initialize showcase typewriter
if (document.getElementById('showcaseTypewriter')) {
  initShowcaseTypewriter();
}

bootstrap();
