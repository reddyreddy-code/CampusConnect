# CampusConnect — Smart College Event Management and Campus Engagement Platform

CampusConnect is a full-stack college event platform for students, organizers, faculty coordinators and administrators: event discovery, individual/team registration with QR tickets, QR attendance, calendar, notifications, certificates, analytics, an AI assistant with voice messages, leaderboard/badges, team finder, venue booking, live-stream links/gallery, demo UPI payments with receipts, club hub, budget/sponsors, polls and lost & found — with a unique animated, responsive UI in English, Telugu, Hindi and Kannada.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React + Vite, Tailwind CSS, React Router, Axios, Recharts, Lucide React, html5-qrcode, canvas-confetti, Socket.IO client |
| Backend | Node.js + Express, JWT, bcryptjs, Socket.IO, Multer, QRCode, PDFKit, ExcelJS |
| Database | MongoDB + Mongoose (Atlas or local) |
| Uploads | Local disk by default; Cloudinary when env vars are set |
| AI | DB-grounded fallback built in; optional OpenAI-compatible API via env |

## Folder structure

```text
campusconnect/
├── client/                  # React + Vite frontend
│   ├── src/App.jsx          # shell, routing, mobile More sheet (Admin reachable)
│   ├── src/pages.jsx        # landing, auth, dashboard, discover, event detail, calendar…
│   ├── src/features.jsx     # assistant + voice, leaderboard, teams, venues, clubs, polls…
│   ├── src/manage.jsx       # organizer / faculty / admin control centres
│   ├── src/voice.js         # transcript reducer, locale + voice picking, waveform helpers
│   ├── src/i18n.js          # EN / TE / HI / KN strings
│   └── tests/voice.test.mjs
├── server/                  # Node + Express backend
│   ├── src/index.js         # HTTP + Socket.IO entry
│   ├── src/app.js           # Express app factory
│   ├── src/models/          # Mongoose schemas (User, Event, Registration, VoiceMessage…)
│   ├── src/routes/          # auth, admin, events, registrations, engagement,
│   │                        # community, operations, voice
│   ├── src/middleware/      # JWT session auth + role guards
│   ├── src/utils/           # sanitizers, uploads, AI fallback, serializers
│   ├── src/seed.js          # sample data + demo accounts
│   └── tests/api.test.js    # node:test + supertest + mongodb-memory-server
├── docker-compose.yml       # optional local MongoDB
└── package.json             # convenience scripts
```

## Prerequisites

- Node.js 18+ and npm
- MongoDB: local install, Docker (`docker compose up -d`), or a free MongoDB Atlas cluster

## Installation

```bash
# from the project root
npm run install:all        # installs server + client dependencies
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Edit `server/.env`:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/campusconnect
JWT_SECRET=change-this-to-a-long-random-secret
CLIENT_URL=http://localhost:5173
DEMO_MODE=true
```

For **MongoDB Atlas**: create a cluster, add a database user, allow your IP in Network Access, then set
`MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/campusconnect?retryWrites=true&w=majority`.

## Run

```bash
npm run seed          # sample departments, clubs, venues, 11 events, demo users
npm run dev:server    # backend  → http://localhost:5000  (GET /api/health)
npm run dev:client    # frontend → http://localhost:5173
```

Open http://localhost:5173 and use a one-tap demo login, or:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@campusconnect.edu` | `Admin@123` |
| Organizer | `organizer@campusconnect.edu` | `Organizer@123` |
| Faculty | `faculty@campusconnect.edu` | `Faculty@123` |
| Student | `student@campusconnect.edu` | `Student@123` |

Extra seeded students: `student2@campusconnect.edu` … `student7@campusconnect.edu` / `Student@123`.
Sample data is clearly demo data. **Disable/remove demo accounts and set a real `JWT_SECRET` before any real deployment.**

Production build: `npm run build` (client → `client/dist`), then serve `client/dist` from any static host and run `npm start` for the API; set `CLIENT_URL` and `VITE_API_URL` accordingly.

## Voice messages (how it works)

The Assistant (**Chiku**) supports proper voice messages, not speech-recognition-only capture:

1. Tap the mic → the browser asks for microphone permission → recording starts with
   `getUserMedia` + `MediaRecorder` (echo/noise suppression). The actual audio is recorded.
2. Speech recognition runs alongside only to produce a **live transcript** (interim + final).
   Short pauses do not cut the recording; recognition restarts on silence.
3. **Stop** shows a playable voice-note bubble with waveform + duration and an editable transcript.
   **Send** reads the latest transcript at send time; **Cancel** discards.
4. Send uploads audio + transcript + language to `POST /api/voice/messages`. The server stores the
   audio (`server/uploads/voice/`, or Cloudinary), saves the transcript, and returns a DB-grounded
   reply **in the same language**. The reply is shown as text and can be played with text-to-speech.
5. If the mic is blocked or the browser has no recognition, you get a clear localized message and an
   **audio-file upload fallback** (plus typing). If the backend is unreachable, the recording and
   transcript are kept locally with a Retry button — nothing is silently lost.

Language alignment: recognition locale, reply text and TTS locale all follow the selected language —
English `en-IN`, Telugu `te-IN`, Hindi `hi-IN`, Kannada `kn-IN`. Voice choice (from voices installed
on the device), speed, pitch, clarity and auto-speak are adjustable in Voice settings and persisted.

**Requirements & honest limits**

- Microphone access requires **HTTPS or `http://localhost`**. On a phone, open the deployed HTTPS
  site (or same-network HTTPS); plain-HTTP LAN addresses will block the mic in most browsers.
- Speech recognition quality/support depends on the browser: Chrome/Android is strongest; iOS Safari
  recognition is limited — recording, upload and typing still work, but the transcript may be empty.
- Text-to-speech voices are the ones installed on the device; a Telugu/Hindi/Kannada voice may need
  to be downloaded in device settings. The UI falls back and says so.
- Transcription happens on the device (Web Speech API) and the transcript is sent with the audio.
  The server does not run speech-to-text unless you wire an external STT/AI service.

## API overview (base `/api`, errors are `{ message }`)

- **Auth** `POST /auth/register|login|logout|forgot-password|reset-password|heartbeat`,
  `GET /auth/me`, `PATCH /auth/profile`, `POST /auth/profile-photo`
- **Events** `GET /events` (search/category/date/sort), `GET /events/:id`,
  `GET /events/recommendations/me`, `POST/PATCH/DELETE /events[/:id]`,
  `POST /events/:id/approve|poster|favorite`, `GET /me/favorites`
- **Registrations** `POST /events/:id/register`, `GET /me/registrations`,
  `DELETE /registrations/:id`, `GET /events/:id/registrations`,
  `PATCH /registrations/:id/status`, `GET /events/:id/participants.csv|.xlsx`,
  `POST /attendance/scan`, `GET /events/:id/attendance(.csv)`
- **Admin** `GET /admin/overview|users|live-users|login-history`,
  `PATCH/DELETE /admin/users/:id`, `GET /admin/events/:id/participants`,
  CRUD `/admin/departments|clubs|categories`, `GET /admin/payments`,
  `GET /admin/reports/:type.csv`
- **Engagement** `GET/PATCH /notifications…`, `GET /calendar`,
  `POST /ai/search|describe|categorize|chat`, `GET /ai/recommendations`,
  `POST /events/:id/certificates`, `GET /me/certificates`, `GET /certificates/:id/pdf`,
  `GET /analytics/overview`, `GET /leaderboard`
- **Community** `GET/POST /events/:id/posts`, `PATCH/DELETE /posts/:id`,
  `GET /clubs`, `POST /clubs/:id/join|leave`, `GET/POST /clubs/:id/posts`,
  `GET /clubs/:id/members`, `GET/POST /team-posts`, `POST /team-posts/:id/request`,
  `PATCH /team-requests/:id`
- **Operations** `GET/POST /venues`, `GET/POST /venue-bookings`,
  `PATCH /venue-bookings/:id/status`, `GET/POST /events/:id/media`,
  `POST /registrations/:id/payments/demo`, `GET /me/payments`,
  `GET /payments/:id/receipt.pdf`, `POST /payments/:id/refund`,
  `GET/POST /events/:id/budget`, `PATCH/DELETE /budget/:id`,
  `GET/POST /polls`, `POST /polls/:id/vote`, `GET/POST/PATCH /lost-found[/:id]`
- **Voice** `POST /voice/messages` (multipart `audio` + `transcript` + `language`, or JSON
  transcript-only), `GET /voice/messages` (own only; admin `?all=true`),
  `DELETE /voice/messages/:id`

Role checks are enforced on the server. Signed-out and student responses never include other
users' email/phone/USN, login activity, payments or private messages.

Socket.IO events: `notification:new`, `event:counts`, `presence:update`
(client joins its user room with the JWT handshake).

## Optional integrations (`.env`)

- **Cloudinary** (`CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET`): poster/profile/media/voice uploads
  go to Cloudinary; without it they are stored under `server/uploads/`.
- **AI** (`AI_API_URL`, `AI_API_KEY`, `AI_MODEL`): OpenAI-compatible chat-completions endpoint for
  assistant/describe; without it, a DB-grounded fallback answers from real events/clubs/venues.
- **Payments / live stream**: UPI payment is a clearly labelled **demo flow** (no real money moves)
  with PDF receipts; live stream is an external link (YouTube/Meet) stored on the event.
  Wire Razorpay/Stripe and a streaming provider for production.

## Testing

```bash
npm test                    # backend: node:test + supertest + mongodb-memory-server
npm test --prefix client    # voice transcript/locale logic tests
npm run build               # frontend production build
```

Backend tests cover: seed logins for all roles, wrong password, session refresh/heartbeat,
register rules, privacy + role-blocked 403s, faculty approval, registration
duplicate/capacity/waitlist/cancel-promotion, QR attendance success/duplicate/wrong-event,
admin live users/login history/participants/reports, venue conflict, poll/club/lost & found,
demo payment + receipt PDF + refund, AI chat/calendar/exports, voice upload + same-language
reply + transcript-only fallback + privacy + invalid file, logout/reset session invalidation.
Tests use an in-memory MongoDB, so no local database is needed to run them.

Manual demo checklist: student login → Discover search → register → QR ticket → demo payment;
organizer login → Manage → participants → QR scan attendance; faculty approvals;
admin login (mobile: **More → Admin**) → live users, login history, event participants;
Assistant → mic voice message in Telugu → playable bubble + voice reply.
