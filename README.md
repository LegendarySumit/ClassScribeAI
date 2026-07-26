# ClassScribe AI + InboxFusion

ClassScribe AI is now a unified full-stack app that combines classroom intelligence with a personal inbox workspace. It records lectures, streams live transcript chunks, translates to English, focuses teacher-like content, generates notes, and also includes threaded inbox messaging, private notes, photo vault, and code snippets synced to the backend.

## Features

- Live chunk transcription while recording (`/api/transcribe-chunk`)
- Full recording transcription (`/api/transcribe`)
- Auto translation to English
- Teacher-focus mode:
  - Browser audio filtering (high-pass + low-pass + compressor)
  - AI transcript cleanup that removes likely side chatter
- AI note generation (`/api/notes`)
- Login/register with JWT
- Per-user note history (`/api/history`)
- Export saved notes:
  - PDF (`/api/export/pdf/:id`)
  - DOCX (`/api/export/docx/:id`)
- InboxFusion workspace (full-stack):
  - Thread-based personal inbox
  - Quick notes board
  - Photo + info vault
  - Snippet board with copy support
  - Export/import workspace backup JSON
  - Authenticated server sync (`/api/inbox/state`)

## Tech Stack

- Frontend: HTML, CSS, Vanilla JS
- Backend: Node.js + Express
- AI processing:
  - Groq Whisper (speech-to-text)
  - Groq LLM (translation, teacher focus filter, notes)
- Storage: local JSON files (`data/users.json`, `data/notes.json`, `data/inbox-state.json`)

## Setup

1. Install dependencies:

```bash
npm install
```

2. Configure env:

```bash
copy .env.example .env
```

3. Fill keys in `.env`:

- `GROQ_API_KEY` for transcription + translation + notes
- `GEMINI_API_KEY` optional (kept for compatibility)
- `JWT_SECRET` for login tokens

4. Run:

```bash
npm run dev
```

5. Open:

http://localhost:5050

## Notes

- If `GROQ_API_KEY` is missing, audio transcription falls back to demo text.
- If AI key is missing, translation/notes/focus run in fallback mode.
- Inbox workspace is cached locally and syncs to backend after login.
