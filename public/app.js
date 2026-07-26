const INBOX_CACHE_KEY = "classscribe_inboxfusion_cache_v2";

const els = {
  landingPage: document.getElementById("landingPage"),
  appShell: document.getElementById("appShell"),
  sidebar: document.getElementById("sidebar"),
  sidebarToggle: document.getElementById("sidebarToggle"),
  mobileTopbar: document.getElementById("mobileTopbar"),
  mobileMenuToggle: document.getElementById("mobileMenuToggle"),
  mobileSidebarBackdrop: document.getElementById("mobileSidebarBackdrop"),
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
  accountName: document.getElementById("accountName"),
  logoutBtn: document.getElementById("logoutBtn"),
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
  threadTitleInput: document.getElementById("threadTitleInput"),
  newThreadBtn: document.getElementById("newThreadBtn"),
  threadList: document.getElementById("threadList"),
  chatHead: document.getElementById("chatHead"),
  messageList: document.getElementById("messageList"),
  msgInput: document.getElementById("msgInput"),
  msgType: document.getElementById("msgType"),
  msgFile: document.getElementById("msgFile"),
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
  imageModalDelete: document.getElementById("imageModalDelete"),

  noteModal: document.getElementById("noteModal"),
  noteModalTitle: document.getElementById("noteModalTitle"),
  noteModalMeta: document.getElementById("noteModalMeta"),
  noteModalBody: document.getElementById("noteModalBody"),
  noteModalClose: document.getElementById("noteModalClose"),

  sessionModal: document.getElementById("sessionModal"),
  sessionModalTitle: document.getElementById("sessionModalTitle"),
  sessionModalMeta: document.getElementById("sessionModalMeta"),
  sessionModalNotes: document.getElementById("sessionModalNotes"),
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
let activeVaultImageId = null;

let token = localStorage.getItem("classscribe_token") || "";
let username = localStorage.getItem("classscribe_username") || "";
const MOBILE_SIDEBAR_BREAKPOINT = 700;

function setStatus(value) {
  els.statusText.textContent = `Status: ${value}`;
}

function setAuthText(value) {
  els.authText.textContent = value;
}

function renderAccountName() {
  if (!els.accountName) return;
  els.accountName.textContent = username || "Guest";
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

function formatThreadPreview(value) {
  const text = String(value || "").trim();
  if (!text) return "";

  try {
    const leading = text.match(/^[\s\p{Extended_Pictographic}\u2190-\u21FF]+/u)?.[0] || "";
    const icons = [...leading.matchAll(/[\p{Extended_Pictographic}\u2190-\u21FF]/gu)]
      .map((m) => m[0])
      .slice(0, 6);
    const rest = text.slice(leading.length).trim();

    if (icons.length >= 2) {
      const iconHtml = icons
        .map((icon) => `<span class="thread-preview-icon">${escapeHtml(icon)}</span>`)
        .join("");
      const textHtml = rest ? `<span class="thread-preview-text">${escapeHtml(rest)}</span>` : "";
      return `<span class="thread-preview-icons" aria-hidden="true">${iconHtml}</span>${textHtml}`;
    }
  } catch {
    return escapeHtml(text);
  }

  return escapeHtml(text);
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
  if (!els.liveSpeechText) return;

  const finalPart = recognizedFinalBuffer.replace(/\s*\n+\s*/g, " ").trim();
  const interimPart = currentInterimBuffer.trim();
  let text = finalPart;

  if (interimPart) {
    text = text ? `${text} ${interimPart}` : interimPart;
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
  }, 220);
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
  }
}

function applyInboxState(next) {
  inboxState.activeView = next?.activeView || "home";
  inboxState.activeThreadId = next?.activeThreadId || null;
  inboxState.threads = Array.isArray(next?.threads) ? next.threads : [];
  inboxState.notes = Array.isArray(next?.notes) ? next.notes : [];
  inboxState.vaultItems = Array.isArray(next?.vaultItems) ? next.vaultItems : [];
  inboxState.snippets = Array.isArray(next?.snippets) ? next.snippets : [];

  if (!inboxState.threads.length) {
    createStarterThreadIfNeeded();
  }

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
  renderAccountName();
  showApp();
}

function clearSession() {
  token = "";
  username = "";
  localStorage.removeItem("classscribe_token");
  localStorage.removeItem("classscribe_username");
  renderAccountName();
}

function showApp() {
  els.landingPage.style.display = "none";
  els.appShell.style.display = "block";
}

function syncResponsiveSidebarState() {
  if (!els.sidebar || !els.appShell) return;

  const isMobile = window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT;
  const storedCollapsed = localStorage.getItem("sidebar_collapsed") === "true";
  const shouldCollapse = !isMobile && storedCollapsed;

  if (isMobile) {
    els.sidebar.classList.remove("collapsed");
    els.appShell.classList.remove("sidebar-collapsed");
  }

  els.sidebar.classList.toggle("collapsed", shouldCollapse);
  els.appShell.classList.toggle("sidebar-collapsed", shouldCollapse);

  if (!isMobile) {
    closeMobileSidebar();
  }
}

function showLanding() {
  els.landingPage.style.display = "flex";
  els.appShell.style.display = "none";
}

function isMobileLayout() {
  return window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT;
}

function closeMobileSidebar() {
  if (!els.sidebar) return;
  els.sidebar.classList.remove("mobile-open");
  if (els.mobileSidebarBackdrop) els.mobileSidebarBackdrop.classList.remove("open");
  if (els.mobileMenuToggle) els.mobileMenuToggle.setAttribute("aria-expanded", "false");
  document.body.classList.remove("mobile-sidebar-open");
}

function toggleMobileSidebar() {
  if (!els.sidebar) return;
  const willOpen = !els.sidebar.classList.contains("mobile-open");
  if (willOpen) {
    els.sidebar.classList.remove("collapsed");
    els.appShell.classList.remove("sidebar-collapsed");
  }
  els.sidebar.classList.toggle("mobile-open", willOpen);
  if (els.mobileSidebarBackdrop) els.mobileSidebarBackdrop.classList.toggle("open", willOpen);
  if (els.mobileMenuToggle) els.mobileMenuToggle.setAttribute("aria-expanded", String(willOpen));
  document.body.classList.toggle("mobile-sidebar-open", willOpen);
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
      const messageCount = Array.isArray(thread.messages) ? thread.messages.length : 0;
      const previewHtml = `(${messageCount} messages)`;
      return `
        <li class="thread-item ${thread.id === inboxState.activeThreadId ? "active" : ""}" data-thread-id="${thread.id}">
          <div class="thread-item-head">
            <strong>${escapeHtml(thread.title)}</strong>
            <div class="thread-actions">
              <button class="thread-action-btn" type="button" data-rename-thread="${thread.id}" title="Rename thread">
                <i class="fas fa-pen"></i>
              </button>
              <button class="thread-action-btn" type="button" data-pin-thread="${thread.id}" title="Move thread to top">
                <i class="fas fa-arrow-up"></i>
              </button>
              <button class="thread-action-btn danger" type="button" data-delete-thread="${thread.id}" title="Delete thread">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </div>
          <div class="meta thread-meta-rich">${previewHtml}</div>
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

  const avatarLabel = escapeHtml((username || "U").trim().charAt(0).toUpperCase() || "U");
  const messageCount = Array.isArray(thread.messages) ? thread.messages.length : 0;
  els.chatHead.textContent = `${thread.title} (${messageCount} messages)`;

  if (!messageCount) {
    els.messageList.innerHTML = `
      <div class="msg-row system-row">
        <div class="msg msg info">
          Welcome. Save ideas, reminders, code, and media here.
          <div class="meta">INFO • ${fmt(new Date().toISOString())}</div>
        </div>
      </div>
    `;
    els.messageList.scrollTop = els.messageList.scrollHeight;
    return;
  }

  els.messageList.innerHTML = thread.messages
    .map((m) => {
      if (m.type === "code") {
        return `
          <div class="msg-row system-row">
            <div class="msg msg code">
              <div class="code-shell">
                <div class="code-head">
                  <span>CODE BLOCK</span>
                  <button class="code-copy" data-copy-msg="${m.id}">Copy</button>
                </div>
                <pre class="code-body">${escapeHtml(m.text)}</pre>
              </div>
              <div class="meta">${m.type.toUpperCase()} • ${fmt(m.createdAt)}</div>
            </div>
          </div>
        `;
      }

      if (m.type === "file" || m.type === "image") {
        const isImage = m.type === "image" || m.file?.type?.startsWith("image/");
        const fileName = m.file?.name || (isImage ? "Image" : "Attached file");
        const fileSize = m.file?.size ? `${(m.file.size / 1024).toFixed(1)} KB` : "";
        const preview = isImage && m.file?.dataUrl
          ? `<img class="msg-file-preview" src="${m.file.dataUrl}" alt="${escapeHtml(fileName)}" />`
          : "";
        return `
          <div class="msg-row outgoing-row">
            <div class="msg-avatar">${avatarLabel}</div>
            <div class="msg msg file ${isImage ? "image-msg" : ""}">
              ${m.text ? `<p>${escapeHtml(m.text)}</p>` : ""}
              ${preview}
              <div class="msg-file-title">📎 ${escapeHtml(fileName)}</div>
              <div class="msg-file-actions">
                ${isImage ? `<button class="btn btn-ghost" data-view-msg="${m.id}">View</button>` : ""}
                <a class="btn btn-ghost" href="${m.file?.dataUrl || "#"}" download="${escapeHtml(fileName)}">Download</a>
              </div>
              <div class="meta">${isImage ? "IMAGE" : "FILE"}${fileSize ? ` • ${fileSize}` : ""} • ${fmt(m.createdAt)}</div>
            </div>
          </div>
        `;
      }

      if (m.type === "info") {
        return `
          <div class="msg-row system-row">
            <div class="msg msg info">
              ${escapeHtml(m.text)}
              <div class="meta">${m.type.toUpperCase()} • ${fmt(m.createdAt)}</div>
            </div>
          </div>
        `;
      }

      return `
        <div class="msg-row outgoing-row">
          <div class="msg-avatar">${avatarLabel}</div>
          <div class="msg msg self">
            ${escapeHtml(m.text)}
            <div class="msg-meta-row">
              <div class="meta">TEXT • ${fmt(m.createdAt)}</div>
              <button class="btn btn-ghost msg-edit-btn" data-edit-msg="${m.id}">Edit</button>
            </div>
          </div>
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

  requestAnimationFrame(() => {
    const editorHeight = els.notesEditor.offsetHeight;
    if (editorHeight > 0) {
      els.notesViewer.style.height = `${editorHeight}px`;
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
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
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
  els.sessionModalNotes.innerHTML = renderNoteMarkdown(session.notes || "");
  els.sessionModal.classList.add("open");
  els.sessionModal.setAttribute("aria-hidden", "false");
}

function closeSessionModal() {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  els.sessionModal.classList.remove("open");
  els.sessionModal.setAttribute("aria-hidden", "true");
  els.sessionModalTitle.textContent = "";
  els.sessionModalMeta.textContent = "";
  els.sessionModalNotes.innerHTML = "";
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
          <div class="meta vault-meta">
            <strong class="vault-title">${escapeHtml(item.title)}</strong>
            <span class="vault-date">${fmt(item.createdAt)}</span>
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
  const title = els.threadTitleInput.value.trim() || `Thread ${inboxState.threads.length + 1}`;

  const thread = {
    id: uid("thread"),
    title,
    messages: []
  };

  inboxState.threads.unshift(thread);
  inboxState.activeThreadId = thread.id;
  els.threadTitleInput.value = "";
  commitInboxChange("thread created");
}

async function sendMessage() {
  let thread = getActiveThread();
  if (!thread) {
    createStarterThreadIfNeeded();
    thread = getActiveThread();
    if (!thread) {
      setStatus("create or select a thread first");
      return;
    }
  }

  const text = els.msgInput.value.trim();
  const type = els.msgType.value;

  if (type === "image" || type === "file") {
    const file = els.msgFile.files?.[0];
    if (!file) {
      setStatus(`choose a ${type} to send`);
      return;
    }

    if (type === "image" && !file.type.startsWith("image/")) {
      setStatus("please choose an image file");
      return;
    }

    if (type === "file" && file.type.startsWith("image/")) {
      setStatus("use Images mode to send images");
      return;
    }

    const dataUrl = file.type.startsWith("image/")
      ? await optimizeImageFileToDataUrl(file)
      : await fileToDataUrl(file);

    thread.messages.push({
      id: uid("msg"),
      type,
      text,
      file: {
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        dataUrl
      },
      createdAt: new Date().toISOString()
    });

    els.msgInput.value = "";
    els.msgFile.value = "";
    commitInboxChange(`${type} saved to thread`);
    return;
  }

  if (!text) return;

  thread.messages.push({
    id: uid("msg"),
    type: "text",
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

async function optimizeImageFileToDataUrl(file) {
  if (!file?.type?.startsWith("image/")) {
    return fileToDataUrl(file);
  }

  const rawDataUrl = await fileToDataUrl(file);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        const optimized = canvas.toDataURL("image/jpeg", 0.78);
        resolve(optimized || rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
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

  const imageDataUrl = file
    ? await optimizeImageFileToDataUrl(file)
    : pendingPastedImageDataUrl;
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

function openImageModal(src, altText = "Full preview", info = "", options = {}) {
  activeVaultImageId = options.vaultId ? String(options.vaultId) : null;
  els.imageModalImg.src = src;
  els.imageModalImg.alt = altText;
  els.imageModalTitle.textContent = altText;
  els.imageModalInfo.textContent = info || "No additional context";

  if (els.imageModalDelete) {
    els.imageModalDelete.style.display = activeVaultImageId ? "inline-flex" : "none";
  }

  els.imageModal.classList.add("open");
  els.imageModal.setAttribute("aria-hidden", "false");
}

function closeImageModal() {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  activeVaultImageId = null;
  if (els.imageModalDelete) els.imageModalDelete.style.display = "none";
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
    pendingPastedImageDataUrl = await optimizeImageFileToDataUrl(file);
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

    if (result.englishTranscript?.trim() && els.englishText) {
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

    if (data.englishTranscript?.trim() && els.englishText) {
      els.englishText.textContent += (els.englishText.textContent ? " " : "") + data.englishTranscript;
      els.englishText.scrollTop = els.englishText.scrollHeight;
    }

    const focusChunk = (data.focusedEnglish?.trim() || data.englishTranscript?.trim() || text.trim());
    if (focusChunk) {
      els.focusText.textContent += (els.focusText.textContent ? " " : "") + focusChunk;
      els.focusText.scrollTop = els.focusText.scrollHeight;
    }
  } catch (error) {
    console.warn("live translate failed:", error.message);
    const fallback = String(text || "").trim();
    if (fallback) {
      if (els.focusText) {
        els.focusText.textContent += (els.focusText.textContent ? " " : "") + fallback;
        els.focusText.scrollTop = els.focusText.scrollHeight;
      }
      if (els.englishText && !els.englishText.textContent.trim()) {
        els.englishText.textContent = fallback;
      }
    }
    setStatus(`live translate issue: ${error.message}`);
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
    li.className = "history-item";
    li.innerHTML = `
      <div class="history-item-head">
        <div class="history-item-meta">
          <strong>${escapeHtml(item.title)}</strong>
          <div class="meta">${fmt(item.createdAt)}</div>
        </div>
        <div class="history-icon-actions" role="group" aria-label="Session actions">
          <button class="history-action-btn" type="button" title="Rename" aria-label="Rename" data-rename-history="${item.id}"><i class="fas fa-pen"></i></button>
          <button class="history-action-btn" type="button" title="Move to top" aria-label="Move to top" data-pin-history="${item.id}"><i class="fas fa-arrow-up"></i></button>
          <button class="history-action-btn danger" type="button" title="Delete" aria-label="Delete" data-delete-history="${item.id}"><i class="fas fa-trash"></i></button>
        </div>
      </div>
      <div class="history-actions">
        <button class="btn btn-ghost" data-open="${item.id}">View</button>
        <button class="btn btn-ghost" data-pdf="${item.id}">PDF</button>
        <button class="btn btn-ghost" data-docx="${item.id}">DOCX</button>
      </div>
    `;
    els.historyList.appendChild(li);
  });
}

async function openProtectedExport(pathname, filename) {
  const response = await fetch(pathname, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) {
    const maybeJson = await response.text();
    throw new Error(maybeJson || `export failed (${response.status})`);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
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
      switchWorkspaceView("home");
      setStatus("workspace synced from server");
    } catch (error) {
      setAuthText(`login error: ${error.message}`);
    }
  });

  if (els.logoutBtn) {
    els.logoutBtn.addEventListener("click", () => {
      clearSession();
      closeMobileSidebar();
      setAuthText("logged out successfully");
      setStatus("ready - login to sync workspace");
      showLanding();
    });
  }

  els.workspaceNav.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-view]");
    if (!btn) return;
    switchWorkspaceView(btn.dataset.view);
    setStatus(`switched to ${btn.dataset.view}`);
    if (isMobileLayout()) closeMobileSidebar();
  });

  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchWorkspaceView(btn.dataset.nav);
      setStatus(`switched to ${btn.dataset.nav}`);
    });
  });

  if (els.sidebarToggle && els.sidebar) {
    els.sidebarToggle.addEventListener("click", () => {
      if (isMobileLayout()) {
        closeMobileSidebar();
        return;
      }

      els.sidebar.classList.toggle("collapsed");
      els.appShell.classList.toggle("sidebar-collapsed");
      localStorage.setItem("sidebar_collapsed", els.sidebar.classList.contains("collapsed"));
    });
  }

  if (els.mobileMenuToggle) {
    els.mobileMenuToggle.addEventListener("click", () => {
      toggleMobileSidebar();
    });
  }

  if (els.mobileSidebarBackdrop) {
    els.mobileSidebarBackdrop.addEventListener("click", () => {
      closeMobileSidebar();
    });
  }

  syncResponsiveSidebarState();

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
          if (now - lastLiveTranscodeTime > 1200 && liveChunks.length > 0) {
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

      mediaRecorder.start(els.liveModeToggle.checked ? 1200 : undefined);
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
            String(els.focusText?.textContent || "").trim() ||
            String(els.englishText?.textContent || "").trim() ||
            String(els.rawText?.textContent || "").trim() ||
            ""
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
    const target = event.target.closest("button");
    if (!(target instanceof HTMLButtonElement)) return;
    if (!token) return;

    const openId = target.dataset.open;
    const pdfId = target.dataset.pdf;
    const docxId = target.dataset.docx;
    const renameId = target.dataset.renameHistory;
    const pinId = target.dataset.pinHistory;
    const deleteId = target.dataset.deleteHistory;

    if (openId) {
      try {
        const item = await fetchAuthed(`/api/history/${openId}`);
        openSessionModal({
          title: item.title,
          createdAt: item.createdAt,
          notes: item.notes
        });
        setStatus("saved notes opened");
      } catch (error) {
        setStatus(`unable to open session: ${error.message}`);
      }
      return;
    }

    if (pdfId) {
      try {
        await openProtectedExport(`/api/export/pdf/${pdfId}`, `lecture-${pdfId}.pdf`);
        setStatus("PDF exported");
      } catch (error) {
        setStatus(`pdf export failed: ${error.message}`);
      }
      return;
    }

    if (docxId) {
      try {
        await openProtectedExport(`/api/export/docx/${docxId}`, `lecture-${docxId}.docx`);
        setStatus("DOCX exported");
      } catch (error) {
        setStatus(`docx export failed: ${error.message}`);
      }
      return;
    }

    if (renameId) {
      try {
        const item = await fetchAuthed(`/api/history/${renameId}`);
        const nextTitle = prompt("Rename session", item.title || "Lecture Notes");
        if (!nextTitle || !nextTitle.trim()) return;
        await fetchAuthed(`/api/history/${renameId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: nextTitle.trim() })
        });
        await loadHistory();
        setStatus("session renamed");
      } catch (error) {
        setStatus(`rename failed: ${error.message}`);
      }
      return;
    }

    if (pinId) {
      try {
        await fetchAuthed(`/api/history/${pinId}/move-top`, { method: "POST" });
        await loadHistory();
        setStatus("session moved to top");
      } catch (error) {
        setStatus(`reorder failed: ${error.message}`);
      }
      return;
    }

    if (deleteId) {
      if (!confirm("Delete this saved session?")) return;
      try {
        await fetchAuthed(`/api/history/${deleteId}`, { method: "DELETE" });
        await loadHistory();
        setStatus("session deleted");
      } catch (error) {
        setStatus(`delete failed: ${error.message}`);
      }
    }
  });

  async function saveLectureHistoryEntry(defaultTitle = "Lecture Notes") {
    if (!token) {
      setStatus("login to save lecture history");
      return;
    }

    const notes = String(els.notesText?.textContent || "").trim();
    if (!notes || /^click\s+"?generate"?/i.test(notes) || /^no notes generated\.?$/i.test(notes)) {
      setStatus("Generate notes first before saving");
      return;
    }

    const title = prompt("Session Title", defaultTitle) || defaultTitle;
    if (!title.trim()) return;

    await fetchAuthed("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        detectedLanguage: els.langText?.textContent || "unknown",
        rawTranscript: els.rawText?.textContent || "",
        englishTranscript: els.englishText?.textContent || "",
        focusedTranscript: els.focusText?.textContent || "",
        notes
      })
    });

    await loadHistory();
    setStatus("notes saved to sessions");
  }

  els.saveBtn.addEventListener("click", async () => {
    try {
      await saveLectureHistoryEntry("Class lecture");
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
    const focusTranscript = String(els.focusText?.textContent || "").trim();
    const rawTranscript = String(els.rawText?.textContent || "").trim();
    const englishTranscript = String(els.englishText?.textContent || "").trim();
    const sourceTranscript = focusTranscript || englishTranscript || rawTranscript;

    if (!sourceTranscript || sourceTranscript === "No transcript yet.") {
      setStatus("No transcript available. Process audio first.");
      return;
    }

    try {
      setStatus("generating AI notes...");
      els.generateNotesBtn.disabled = true;

      const response = await fetchJson("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: sourceTranscript,
          focusedTranscript: focusTranscript
        })
      });

      const notes = String(response.notes || "").trim();
      if (!notes) {
        throw new Error("Empty notes response");
      }

      els.notesText.textContent = notes;
      setStatus("notes generated");
    } catch (error) {
      const fallback = sourceTranscript
        .split(/(?<=[.!?])\s+/)
        .filter(Boolean)
        .slice(0, 8)
        .map((line) => `- ${line}`)
        .join("\n");
      els.notesText.textContent = `Title: Lecture Notes\nWriting Notes:\n${fallback || "- Unable to extract key points."}`;
      setStatus(`note generation fallback: ${error.message}`);
    } finally {
      els.generateNotesBtn.disabled = false;
    }
  });

  els.saveNotesBtn.addEventListener("click", async () => {
    try {
      await saveLectureHistoryEntry("Lecture Notes");
    } catch (error) {
      setStatus(`error saving notes: ${error.message}`);
    }
  });

  els.newThreadBtn.addEventListener("click", addThread);
  els.threadTitleInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addThread();
  });
  els.threadSearch.addEventListener("input", renderThreads);
  els.msgType.addEventListener("change", () => {
    const mode = els.msgType.value;
    const needsFile = mode === "file" || mode === "image";
    els.msgFile.classList.toggle("active", needsFile);
    els.msgFile.accept = mode === "image" ? "image/*" : "";
    els.msgInput.placeholder = needsFile ? `Optional ${mode} note` : "Write message";
    if (!needsFile) els.msgFile.value = "";
  });
  els.msgType.dispatchEvent(new Event("change"));
  els.sendBtn.addEventListener("click", () => {
    sendMessage().catch((error) => setStatus(`message failed: ${error.message}`));
  });
  els.msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && els.msgType.value === "text") {
      sendMessage().catch((error) => setStatus(`message failed: ${error.message}`));
    }
  });

  els.threadList.addEventListener("click", (e) => {
    const renameId = e.target.closest("[data-rename-thread]")?.dataset.renameThread;
    if (renameId) {
      const thread = inboxState.threads.find((t) => t.id === renameId);
      if (!thread) return;
      const nextTitle = prompt("Rename thread", thread.title);
      if (!nextTitle || !nextTitle.trim()) return;
      thread.title = nextTitle.trim();
      commitInboxChange("thread renamed");
      return;
    }

    const pinId = e.target.closest("[data-pin-thread]")?.dataset.pinThread;
    if (pinId) {
      const index = inboxState.threads.findIndex((t) => t.id === pinId);
      if (index <= 0) return;
      const [thread] = inboxState.threads.splice(index, 1);
      inboxState.threads.unshift(thread);
      inboxState.activeThreadId = thread.id;
      commitInboxChange("thread moved to top");
      return;
    }

    const deleteId = e.target.closest("[data-delete-thread]")?.dataset.deleteThread;
    if (deleteId) {
      const thread = inboxState.threads.find((t) => t.id === deleteId);
      if (!thread) return;
      if (!confirm(`Delete thread \"${thread.title}\"?`)) return;
      inboxState.threads = inboxState.threads.filter((t) => t.id !== deleteId);
      if (!inboxState.threads.length) {
        createStarterThreadIfNeeded();
      }
      if (!inboxState.threads.some((t) => t.id === inboxState.activeThreadId)) {
        inboxState.activeThreadId = inboxState.threads[0]?.id || null;
      }
      commitInboxChange("thread deleted");
      return;
    }

    const item = e.target.closest("[data-thread-id]");
    if (!item) return;
    inboxState.activeThreadId = item.dataset.threadId;
    commitInboxChange();
  });

  els.messageList.addEventListener("click", async (e) => {
    const copyId = e.target.dataset.copyMsg;
    const viewId = e.target.dataset.viewMsg;
    const editId = e.target.dataset.editMsg;
    const thread = getActiveThread();

    if (copyId) {
      const msg = thread?.messages?.find((m) => m.id === copyId);
      if (!msg) return;
      await navigator.clipboard.writeText(msg.text);
      setStatus("code copied");
      return;
    }

    if (viewId) {
      const msg = thread?.messages?.find((m) => m.id === viewId);
      if (!msg?.file?.dataUrl) return;
      if (msg.type === "image" || msg.file.type?.startsWith("image/")) {
        openImageModal(msg.file.dataUrl, msg.file.name || "Image", msg.text || "");
      }
      return;
    }

    if (editId) {
      const msg = thread?.messages?.find((m) => m.id === editId);
      if (!msg) return;
      if (msg.type !== "text") {
        setStatus("only text messages can be edited");
        return;
      }

      const nextText = prompt("Edit message", msg.text || "");
      if (nextText == null) return;
      const trimmed = nextText.trim();
      if (!trimmed) {
        setStatus("message cannot be empty");
        return;
      }

      msg.text = trimmed;
      commitInboxChange("message updated");
    }
  });

  els.saveNoteBtn.addEventListener("click", saveNote);
  els.noteSearch.addEventListener("input", renderNotes);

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
      if (item) {
        openImageModal(item.imageDataUrl, item.title || "Full image", item.info, { vaultId: item.id });
      }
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

  if (els.imageModalDelete) {
    els.imageModalDelete.addEventListener("click", () => {
      if (!activeVaultImageId) return;
      inboxState.vaultItems = inboxState.vaultItems.filter((v) => v.id !== activeVaultImageId);
      closeImageModal();
      commitInboxChange("vault item deleted");
    });
  }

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
      closeMobileSidebar();
    }
  });

  window.addEventListener("resize", syncNotesViewerHeight);
  window.addEventListener("resize", syncResponsiveSidebarState);
}

async function bootstrap() {
  loadInboxCache();
  inboxState.activeView = "home";
  renderAccountName();
  createStarterThreadIfNeeded();
  renderInboxWorkspace();
  switchWorkspaceView("home");
  attachEvents();

  setTimeout(syncNotesViewerHeight, 100);

  if (token && username) {
    setAuthText(`Logged in as ${username}`);
    showApp();
    try {
      await Promise.all([loadHistory(), loadInboxStateFromServer()]);
      switchWorkspaceView("home");
      setStatus("ready");
    } catch (error) {
      switchWorkspaceView("home");
      setStatus(`ready (offline mode: ${error.message})`);
      console.warn("Server sync failed, using local cache:", error);
    }
  } else {
    showLanding();
    setStatus("ready - login to sync workspace");
  }
}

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
      typewriterText.textContent = currentPhrase.substring(0, charIndex + 1);
      charIndex++;
      setTimeout(type, 50);
    } else if (!isDeleting && charIndex === currentPhrase.length) {
      if (!isPaused) {
        isPaused = true;
        setTimeout(() => {
          isPaused = false;
          isDeleting = true;
          type();
        }, 2000);
      }
    } else if (isDeleting && charIndex > 0) {
      typewriterText.textContent = currentPhrase.substring(0, charIndex - 1);
      charIndex--;
      setTimeout(type, 30);
    } else if (isDeleting && charIndex === 0) {
      isDeleting = false;
      phraseIndex = (phraseIndex + 1) % phrases.length;
      setTimeout(type, 500);
    }
  }

  setTimeout(type, 1000);
}

if (document.querySelector('.typewriter-text')) {
  initTypewriter();
}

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
      showcaseText.textContent = currentText.substring(0, charIndex + 1);
      charIndex++;
      setTimeout(typeShowcase, 40);
    } else if (!isDeleting && charIndex === currentText.length) {
      setTimeout(() => {
        isDeleting = true;
        typeShowcase();
      }, 2000);
    } else if (isDeleting && charIndex > 0) {
      showcaseText.textContent = currentText.substring(0, charIndex - 1);
      charIndex--;
      setTimeout(typeShowcase, 25);
    } else if (isDeleting && charIndex === 0) {
      isDeleting = false;
      textIndex = (textIndex + 1) % texts.length;
      setTimeout(typeShowcase, 500);
    }
  }

  setTimeout(typeShowcase, 800);
}

if (document.getElementById('showcaseTypewriter')) {
  initShowcaseTypewriter();
}

bootstrap();
