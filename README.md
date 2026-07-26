<div align="center">

# 🎯 ClassScribe AI

**A classroom intelligence workspace for live transcription, smart notes, and personal productivity.**

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-111827?style=for-the-badge)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=000)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)

*Live lecture transcription • AI note generation • Inbox workspace • Photo vault • Code snippets*

[Features](#-features) • [Quick Start](#-quick-start) • [Tech Stack](#-tech-stack) • [API](#-api-endpoints)

</div>

---

## 📖 About

ClassScribe AI is a full-stack classroom assistant that captures lectures, turns speech into text, translates content into English, and converts transcripts into structured notes. It also includes a personal inbox workspace so the same app can handle classroom capture and everyday organization in one place.

The backend stores user accounts, note history, and workspace state in local JSON files, while the frontend provides a responsive single-page experience for recording, reviewing, exporting, and organizing content. The app is designed to keep the workflow simple: record, process, review, save.

---

## ✨ Features

- ✅ Live chunk transcription during recording
- ✅ Full audio transcription after capture
- ✅ English translation with fallback handling
- ✅ Teacher-focus cleanup for less noisy transcripts
- ✅ AI-generated notes grounded in the transcript
- ✅ Login and registration with JWT sessions
- ✅ Saved note history per user
- ✅ PDF and DOCX export for notes
- ✅ Threaded inbox workspace with local and server sync
- ✅ Quick notes, photo vault, and code snippet boards
- ✅ Import/export of workspace backup JSON
- ✅ Local caching for offline-friendly use

---

## 🛠️ Tech Stack

### Frontend

| Technology | Purpose |
| --- | --- |
| HTML5 | App structure |
| CSS3 | Responsive UI styling |
| Vanilla JavaScript | Client-side interaction and workspace logic |

### Backend

| Technology | Purpose |
| --- | --- |
| Node.js | Runtime |
| Express | HTTP server and API routes |
| Multer | Audio upload handling |
| JWT | Authentication |
| bcryptjs | Password hashing |

### AI and Export

| Technology | Purpose |
| --- | --- |
| Groq Whisper | Speech-to-text transcription |
| Groq LLM | Translation, cleanup, and note generation |
| PDFKit | PDF exports |
| docx | DOCX exports |

### Storage

| Storage | Purpose |
| --- | --- |
| `data/users.json` | Registered users |
| `data/notes.json` | Saved lecture notes |
| `data/inbox-state.json` | Workspace state |

---

## 📁 Project Structure

```text
ClassScribeAI/
├─ server.js
├─ package.json
├─ .env.example
├─ .gitignore
├─ LICENSE
├─ README.md
├─ data/
│  ├─ users.json
│  ├─ notes.json
│  └─ inbox-state.json
└─ public/
   ├─ index.html
   ├─ app.js
   ├─ styles.css
   └─ favicon.svg
```

---

## 🚀 Quick Start

### 1) Install dependencies

```bash
npm install
```

### 2) Create your environment file

```bash
copy .env.example .env
```

### 3) Add your secrets to `.env`

```env
PORT=5050
JWT_SECRET=your-strong-secret
GROQ_API_KEY=your-groq-api-key
GEMINI_API_KEY=
WHISPER_MODEL=whisper-large-v3-turbo
```

### 4) Start the app

```bash
npm run dev
```

### 5) Open the app

```text
http://localhost:5050
```

---

## ⚙️ Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Server port, defaults to `5050` |
| `JWT_SECRET` | Yes | Signs login tokens |
| `GROQ_API_KEY` | Yes for AI features | Used for transcription, translation, and notes |
| `GEMINI_API_KEY` | No | Optional compatibility fallback |
| `WHISPER_MODEL` | No | Groq transcription model name |

Keep your `.env` file local. The repository ignore rules already block `.env` and related secret files, while preserving `.env.example` as the shareable template.

---

## 📚 Usage

1. Create an account or sign in.
2. Use Lecture Studio to record audio and generate transcript chunks.
3. Review the raw transcript, English translation, and focus-cleaned output.
4. Generate notes from the transcript and save them to history.
5. Use Inbox Threads, Quick Notes, Photo Vault, and Snippet Board for personal workspace management.
6. Export or import your workspace backup when needed.

---

## 🔌 API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/register` | Create a user account |
| `POST` | `/api/login` | Authenticate and receive a JWT |
| `POST` | `/api/transcribe` | Transcribe a full audio file |
| `POST` | `/api/transcribe-chunk` | Transcribe a live audio chunk |
| `POST` | `/api/translate-text` | Translate text and apply focus cleanup |
| `POST` | `/api/notes` | Generate AI notes |
| `GET` | `/api/history` | Load saved note history |
| `GET` | `/api/history/:id` | Load a specific saved note |
| `GET` | `/api/inbox/state` | Load workspace state |
| `PUT` | `/api/inbox/state` | Save workspace state |
| `POST` | `/api/export/pdf/:id` | Export note as PDF |
| `POST` | `/api/export/docx/:id` | Export note as DOCX |

### Example

```bash
curl -X POST http://localhost:5050/api/notes \
  -H "Content-Type: application/json" \
  -d "{\"transcript\":\"Photosynthesis converts light into chemical energy.\"}"
```

---

## 🐛 Troubleshooting

| Issue | Fix |
| --- | --- |
| Transcription returns demo text | Add a valid `GROQ_API_KEY` |
| Login fails | Check `JWT_SECRET` and restart the server |
| Audio recording unavailable | Allow microphone access in the browser |
| Workspace does not sync | Sign in first, then save/reload the inbox state |

---

## 🔮 Future Enhancements

- [ ] Cloud database persistence
- [ ] Rich markdown editor for notes
- [ ] Search across transcripts and notes
- [ ] Better mobile recording controls
- [ ] Background sync indicators

---

## 📄 License

This project is licensed under the MIT License. See [LICENSE](LICENSE).

---

## 👨‍💻 Author

**LegendarySumit**

- GitHub: [@LegendarySumit](https://github.com/LegendarySumit)
- Project: [ClassScribeAI](https://github.com/LegendarySumit/ClassScribeAI)

---

<div align="center">

**📚 Capture lectures. Clean the transcript. Keep the notes.**

*ClassScribe AI v0.1.0*

**⭐ Star this repo if you find it helpful!**

</div>
