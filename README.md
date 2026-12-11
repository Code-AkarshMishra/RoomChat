![Animated RoomChat banner](docs/roomchat-banner.svg)

<div align="center">

# RoomChat

### A private, real-time space for two people

Responsive chat · Media · Voice/video calls · FocusFlow tasks and notes

</div>

> **Want to try it?** Start the backend and frontend below, configure two partner accounts in `backend/.env`, then open the frontend in two browsers/devices and sign in as each partner. Keep the private entry method and account credentials between the two intended users; they are deliberately not published here.

RoomChat is a personal two-person messaging app, not a public chat service: it has no group rooms, contact discovery, or public registration.

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/UI-React%2019-61DAFB?style=for-the-badge&logo=react&logoColor=black">
  <img alt="Node.js" src="https://img.shields.io/badge/API-Node.js%20%2B%20Express-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="Socket.IO" src="https://img.shields.io/badge/Realtime-Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white">
  <img alt="WebRTC" src="https://img.shields.io/badge/Calls-WebRTC-7C3AED?style=for-the-badge">
</p>

## Get started

**Requirements:** Node.js `20.19+` or `22.12+`, npm, and (for persistent data) MongoDB.

```powershell
# Terminal 1 — backend
cd backend
npm install
Copy-Item .env.example .env
# Set the two partner accounts in backend/.env
npm run dev
```

```powershell
# Terminal 2 — frontend
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). The backend listens on port `5000` by default. Local development can run without MongoDB using temporary in-memory data; it is lost when the backend restarts. On macOS/Linux, use `cp .env.example .env`.

## What users can do

| Area | Features |
| --- | --- |
| **FocusFlow cover** | Create, edit, complete, search, filter and delete tasks; categories; local notes with autosave; light/dark theme; responsive layout. Suggestions avoid exposing the private entry phrase. |
| **Private access** | Two-step sign-in: account ID/password followed by a PIN. Only the two configured partner accounts are intended to use the app. |
| **Chat** | Real-time text; typing status; online/last-seen; sent, delivered and read indicators; paged history; search; replies; reactions; edit, delete, copy, star and pin; message details. |
| **Images and media** | Images, videos, camera capture, voice messages, pasted clipboard images, animated GIFs, emoji stickers, and an image lightbox with crop/save controls. |
| **Private media options** | Optional view-once image/GIF and burn-after-reading notes. View-once is best-effort: it cannot prevent screenshots, screen recording, or a recipient photographing the screen. |
| **Calls** | WebRTC audio/video calls, mute/video controls, call minimization, recent call history with direction/status/time/duration, and missed-call push alerts when supported and configured. |
| **Notifications** | Foreground alerts and optional service-worker background Web Push; message-preview and caller-name privacy settings. |
| **Personalization** | Profile name/avatar, conversation wallpapers, sound/theme settings, and an emergency exit back to the cover. |
| **External links** | Links in messages can be opened in a new tab. A website cannot force a browser to launch Incognito/Private mode; RoomChat offers instructions and copies the link instead. |
| **Google Meet** | A shortcut opens Google Meet separately. RoomChat does not embed Meet, create meetings through Google APIs, or control Google account/plan limits. Share a meeting link in chat yourself. |

### What RoomChat does not promise

- **No end-to-end encryption:** production traffic should use HTTPS/WSS, but stored messages are not E2E encrypted by this app.
- **Push is not a call connection:** an offline/missed-call alert can notify a device; it cannot wake the app to answer, connect WebRTC, or guarantee delivery.
- **Calls need an online partner:** push alerts do not replace a live signaling connection. STUN may be enough; restrictive networks may need a TURN service.
- **View-once is not screenshot-proof:** the server releases media once and removes the message's stored media URL, but the client must display the image to the recipient.
- **Free hosting may sleep or impose limits:** a keep-alive ping cannot guarantee uptime, free media storage, free TURN relay, or free Google Meet use.

## System at a glance

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#ede9fe","primaryTextColor":"#20113b","primaryBorderColor":"#8b5cf6","lineColor":"#7c3aed","secondaryColor":"#dcfce7","tertiaryColor":"#dbeafe","fontFamily":"ui-sans-serif,system-ui"}}}%%
flowchart LR
  personA["Partner A<br/>mobile / desktop"]:::client
  personB["Partner B<br/>mobile / desktop"]:::client
  subgraph browserA["Browser / mobile-first interface"]
    coverA["FocusFlow cover"]:::ui
    appA["React chat UI"]:::ui
    swA["Service worker<br/>push notifications"]:::notify
    rtcA["WebRTC media"]:::media
  end
  subgraph server["RoomChat backend"]
    http["Express REST API"]:::api
    ws["Socket.IO<br/>presence + signaling"]:::api
    auth["Auth middleware<br/>JWT verification"]:::security
    memory["In-memory fallback"]:::data
  end
  db[("MongoDB<br/>Mongoose models")]:::data
  cloud["Cloudinary<br/>optional media storage"]:::external
  push["Web Push / VAPID"]:::external
  meet["Google Meet<br/>external shortcut"]:::external

  personA --> coverA --> appA
  personB --> appA
  appA <-->|HTTPS REST| http
  appA <-->|Socket.IO events| ws
  http --> auth
  ws --> auth
  http <--> db
  ws <--> db
  http -. local / fallback .-> memory
  ws -. local / fallback .-> memory
  http --> cloud
  http --> push
  push --> swA
  appA --> rtcA
  rtcA <-->|WebRTC media path| personB
  appA -. opens separately .-> meet

  classDef client fill:#dbeafe,stroke:#2563eb,color:#172554,stroke-width:2px
  classDef ui fill:#ede9fe,stroke:#7c3aed,color:#2e1065,stroke-width:2px
  classDef api fill:#dcfce7,stroke:#16a34a,color:#052e16,stroke-width:2px
  classDef data fill:#fef3c7,stroke:#d97706,color:#451a03,stroke-width:2px
  classDef external fill:#ffe4e6,stroke:#e11d48,color:#4c0519,stroke-width:2px
  classDef media fill:#cffafe,stroke:#0891b2,color:#083344,stroke-width:2px
  classDef security fill:#f3e8ff,stroke:#9333ea,color:#3b0764,stroke-width:2px
```

**High-level design:** React/Vite is the browser client. Express handles authenticated request/response work; Socket.IO handles live events and call signaling. MongoDB persists application records when configured. Media storage and Web Push are optional integrations. WebRTC carries call media between browsers; Google Meet is outside this system.

### User and sign-in flow

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#f5f3ff","lineColor":"#8b5cf6","fontFamily":"ui-sans-serif,system-ui"}}}%%
flowchart TD
  A["Open RoomChat"] --> B["FocusFlow cover<br/>tasks + notes"]
  B --> C["Private entry flow"]
  C --> D["Account ID + password"]
  D --> E{"Credentials valid?"}
  E -- "No" --> D
  E -- "Yes" --> F["PIN verification"]
  F --> G{"PIN valid?"}
  G -- "No" --> F
  G -- "Yes" --> H["JWT held in frontend memory"]
  H --> I["Load profile + message history"]
  I --> J["Connect authenticated Socket.IO"]
  J --> K["Chat, media, calls and settings"]
  K --> L["Emergency exit"]
  L --> B
  classDef screen fill:#ede9fe,stroke:#7c3aed,color:#2e1065,stroke-width:2px
  classDef auth fill:#dbeafe,stroke:#2563eb,color:#172554,stroke-width:2px
  classDef success fill:#dcfce7,stroke:#16a34a,color:#052e16,stroke-width:2px
  classDef choice fill:#fef3c7,stroke:#d97706,color:#451a03,stroke-width:2px
  class A,B,C,K,L screen
  class D,F auth
  class H,I,J success
  class E,G choice
```

The browser stores the chat token in JavaScript memory rather than `localStorage`; a page reload therefore requires signing in again. FocusFlow tasks, notes and selected UI preferences are separate browser-local data.

## Communication pathways

### Text message

```mermaid
sequenceDiagram
  autonumber
  actor A as Sender browser
  participant API as Express / Socket.IO
  participant DB as MongoDB or memory
  actor B as Recipient browser
  A->>API: send_message over authenticated socket
  API->>DB: Save message / status
  API-->>A: Acknowledge and broadcast message
  API-->>B: receive_message
  B->>API: message_delivered / message_read
  API-->>A: message_status_updated
  Note over A,B: If B is offline, message is stored and optional Web Push is attempted.
```

### Audio/video call

```mermaid
sequenceDiagram
  autonumber
  actor A as Caller
  participant S as RoomChat Socket.IO server
  participant DB as Call record store
  actor B as Callee
  participant P as WebRTC peer connection
  A->>S: call_user (offer + audio/video type)
  S->>DB: Create ringing call record
  S-->>B: incoming_call
  B->>S: answer_call (answer)
  S->>DB: Mark ongoing + answeredAt
  S-->>A: call_answered
  A<<->>B: ICE candidates via Socket.IO
  A<<->>B: WebRTC audio/video media (direct or TURN relay)
  A->>S: end_call
  S->>DB: Set final status, endedAt, duration
  Note over S,DB: Reject, cancel, timeout, and no-answer have separate history outcomes.
  Note over S,B: An offline or unanswered attempt may trigger one missed-call push; it does not connect a call.
```

The signaling server authenticates sockets and relays offers, answers, and ICE candidates. The actual media path is WebRTC, not a video stream proxied through the chat API. STUN assists connection discovery; a configured TURN service relays media when direct paths fail.

## Component design (UML)

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#f5f3ff","primaryBorderColor":"#8b5cf6","lineColor":"#64748b","fontFamily":"ui-sans-serif,system-ui"}}}%%
classDiagram
  direction LR
  class App {
    +renderCover()
    +renderAuthentication()
    +renderChat()
  }
  class FocusFlow {
    +manageTasks()
    +saveNotesLocally()
  }
  class AuthFlow {
    +submitCredentials()
    +submitPIN()
  }
  class ChatApp {
    +loadHistory()
    +sendMessage()
    +managePresence()
    +openCallHistory()
  }
  class MessageList {
    +renderConversation()
    +loadOlderMessages()
  }
  class MessageBubble {
    +renderTextAndMedia()
    +showMessageActions()
    +openImage()
  }
  class MessageInput {
    +sendText()
    +uploadMedia()
    +pasteImage()
    +recordVoice()
  }
  class CallModal {
    +startOrAnswer()
    +manageMediaTracks()
    +endCall()
  }
  class APIClient {
    +request()
    +getHistory()
    +uploadMedia()
  }
  class SocketClient {
    +connectWithToken()
    +emitRealtimeEvent()
    +listenForEvents()
  }
  class ExpressControllers {
    +authenticateRequest()
    +handleChatAPI()
  }
  class SocketHandlers {
    +authenticateSocket()
    +handleMessagesPresenceCalls()
  }
  class MongoModels {
    +User
    +Message
    +Call
    +CoupleMeta
  }

  App *-- FocusFlow
  App *-- AuthFlow
  App *-- ChatApp
  ChatApp *-- MessageList
  ChatApp *-- MessageInput
  ChatApp *-- CallModal
  MessageList *-- MessageBubble
  ChatApp --> APIClient
  ChatApp --> SocketClient
  APIClient --> ExpressControllers
  SocketClient --> SocketHandlers
  ExpressControllers --> MongoModels
  SocketHandlers --> MongoModels
```

## Database design (ER)

MongoDB documents are modeled with Mongoose. User IDs are paired account identifiers; message and call records refer to participants by those IDs. This is a deliberately small two-user conversation model rather than a general group/membership schema.

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#eff6ff","primaryBorderColor":"#2563eb","lineColor":"#64748b","fontFamily":"ui-sans-serif,system-ui"}}}%%
erDiagram
  USER {
    string userId PK
    string partnerId FK
    string displayName
    string avatarUrl
    string passwordHash
    string pinHash
    datetime lastSeen
    object notificationPreferences
  }
  MESSAGE {
    objectId _id PK
    string sender FK
    string receiver FK
    string type
    string text
    string mediaUrl
    string status
    datetime createdAt
    datetime deliveredAt
    datetime readAt
    boolean isBurnNote
    boolean isViewOnce
    datetime viewOnceViewedAt
  }
  CALL {
    objectId _id PK
    string caller FK
    string receiver FK
    string callType
    string status
    datetime startedAt
    datetime answeredAt
    datetime endedAt
    int durationSeconds
  }
  USER ||--o{ MESSAGE : sends
  USER ||--o{ MESSAGE : receives
  USER ||--o{ CALL : initiates
  USER ||--o{ CALL : receives
  USER }o--|| USER : paired_partner
```

The repository also defines a `CoupleMeta` model; core message and call history are stored in their own collections. Mongoose timestamps and indexes support recency/history lookups. No database foreign-key constraint enforces the paired IDs; the application authenticates a user and restricts chat operations to that user's configured partner.

### Low-level message lifecycle

1. The client creates an optimistic message so the conversation remains responsive.
2. The sender's authenticated socket emits `send_message`; the server validates the socket identity and derives the receiver from the paired session rather than trusting a client-supplied recipient.
3. The server persists a message when MongoDB is available, otherwise stores it in the process-local development fallback.
4. A view-once media URL is stripped from normal broadcasts and history responses. The recipient fetches it through an authenticated one-time endpoint; the server claims the record and clears its stored URL before returning image bytes without cache.
5. Delivery/read events update message status and notify the sender. If the recipient is offline, configured Web Push may alert them.

## Server and API design

The backend runs one Node.js HTTP server with Express routes and a Socket.IO server attached to it. CORS is restricted to configured client origins; production requires HTTPS client origins, MongoDB, strong JWT configuration, and two configured accounts. Health routes are public; authentication and chat routes are protected as indicated.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health`, `/ping` | Health and uptime checks. |
| `POST` | `/api/auth/login-step1` | Verify account ID and password; rate limited. |
| `POST` | `/api/auth/login-step2` | Verify PIN; rate limited and issue session token. |
| `GET`, `PUT` | `/api/auth/profile` | Read/update signed-in profile. |
| `GET` | `/api/chat/messages` | Load/search paginated conversation history. |
| `DELETE` | `/api/chat/messages` | Clear the pair's conversation history. |
| `PUT`, `DELETE` | `/api/chat/messages/:messageId` | Edit or delete a message. |
| `POST` | `/api/chat/messages/:messageId/react` | Add or toggle reaction. |
| `POST` | `/api/chat/messages/:messageId/star` | Toggle a starred message. |
| `POST` | `/api/chat/messages/:messageId/pin` | Toggle a pinned message. |
| `POST` | `/api/chat/upload` | Upload image/video/audio media. |
| `POST` | `/api/chat/view-once` | Claim and return a recipient's view-once image. |
| `POST` | `/api/chat/burn-note` | Record a burn-note action. |
| `GET` | `/api/chat/calls` | Load recent call history. |
| `POST` | `/api/chat/vibe` | Update the account's status/vibe. |
| `PUT` | `/api/chat/notification-preferences` | Save notification preview/caller-name preferences. |
| `GET`, `POST`, `DELETE` | `/api/chat/push-key`, `/api/chat/push-subscribe`, `/api/chat/push-unsubscribe` | Read VAPID key and manage push subscription. |

### Realtime Socket.IO event groups

| Group | Typical events | Purpose |
| --- | --- | --- |
| Connection and presence | `presence_status`, `partner_typing`, `typing_start`, `typing_stop` | Online/last-seen and typing state. |
| Messages | `send_message`, `receive_message`, `message_delivered`, `message_read`, `message_status_updated`, `messages_status_bulk_update` | Send/broadcast messages and update receipts. |
| Message actions | `message_edited`, `message_deleted`, `message_reaction_updated`, `burn_note_incinerated`, `view_once_opened` | Synchronize edits, deletes, reactions and ephemeral-message state. |
| Calling | `call_user`, `incoming_call`, `answer_call`, `call_answered`, `ice_candidate`, `reject_call`, `end_call`, `call_ended`, `call_failed` | WebRTC signaling and call lifecycle. |
| Offline call attempt | `request_offline_call`, `call_attempt_logged` | Record a missed-call attempt and request push notification. |
| Health | `ping_latency` | Basic client/server latency measurement. |

## Calling, media and notifications

### Call states

Calls are represented in history as `ringing`, `ongoing`, `completed`, `missed`, `declined` or `cancelled`. Records include participants, audio/video type, start/answer/end timestamps and duration. A no-answer timeout changes a ringing call to missed; an offline attempt is also logged and can produce a generic or caller-named push depending on the recipient's privacy setting.

### Media storage

- Browser uploads pass through the authenticated backend upload route; Multer accepts in-memory file buffers (maximum 50 MiB).
- Cloudinary is used when configured. Local fallback can put media in inline data URLs; this is useful for development, not recommended for production persistence.
- GIFs are recognized as GIF messages; stickers are sent as emoji-based sticker messages. The image lightbox can crop regular images in-browser and save the result locally.
- View-once media is only available to the intended recipient through the authenticated endpoint. It is not a DRM mechanism and cannot prevent screenshots.

### Web Push

Background push needs all of: a supported browser, HTTPS (localhost is permitted for development), notification permission, a registered service worker, and configured backend VAPID keys. Subscriptions are associated with the signed-in user. Delivery depends on the browser, device, operating system and push provider; RoomChat cannot promise that a push will arrive.

## Configuration and deployment

### Backend: `backend/.env`

Start from `backend/.env.example`. Never commit real environment files, credentials, VAPID private keys or Cloudinary secrets.

| Variable | Needed for | Notes |
| --- | --- | --- |
| `PORT` | Optional | Defaults to `5000`. |
| `NODE_ENV` | Deployment | Set `production` for strict startup checks. |
| `CLIENT_URL` | Production | Exact frontend HTTPS origin(s), comma-separated. |
| `MONGO_URI` | Production | MongoDB connection string; local can use memory mode. |
| `JWT_SECRET` | Production | Unique random value with at least 32 characters. |
| `JWT_EXPIRES_IN` | Optional | Token lifetime; defaults to `24h`. |
| `PARTNER_ONE_USER_ID`, `PARTNER_ONE_PASS`, `PARTNER_ONE_PIN` | Production | Credentials for paired account one. |
| `PARTNER_TWO_USER_ID`, `PARTNER_TWO_PASS`, `PARTNER_TWO_PIN` | Production | Credentials for paired account two. |
| `PARTNER_ONE_NAME`, `PARTNER_TWO_NAME`, `PIN_PEPPER` | Optional | Initial display names and optional PIN pepper. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Optional | Persistent external media storage. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional | Web Push. Generate keys with `npx web-push generate-vapid-keys` in `backend`. |
| `AUTO_PING_URL` | Optional | Backend self-ping target for deployments that need it. |

### Frontend: `frontend/.env`

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Backend origin, e.g. `http://localhost:5000`; omit trailing slash. |
| `VITE_TURN_URLS` | Optional comma-separated TURN relay URLs. |
| `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | Optional TURN credentials; frontend build values are visible to clients, so prefer short-lived relay credentials. |

### Production topology

1. Deploy `backend` as a Node.js service (`npm install`, then `npm start`) with secrets in the host's secret manager.
2. Provide MongoDB and an exact HTTPS frontend origin in `CLIENT_URL`.
3. Deploy `frontend` as a static Vite site (`npm install`, `npm run build`, publish `frontend/dist`) with `VITE_API_URL` pointing to the backend HTTPS origin.
4. Configure Cloudinary, VAPID and TURN separately only if those capabilities are needed.

`/health` and `/ping` are available for platform health checks. Free-tier sleep, resource quotas, third-party outages, browser push policies and TURN costs are outside RoomChat's control.

## Privacy and operational notes

- The app is designed for two known partners and does not provide public account registration or contact discovery.
- Passwords/PINs are verified server-side; the client holds the issued token in memory. Keep the backend secret and database private.
- MongoDB-backed history persists according to your database/backup policy. In-memory fallback disappears on backend restart and is not shared across multiple backend instances.
- FocusFlow tasks, notes and selected cover preferences use that browser's local storage; chat credentials are not stored there.
- Push content can reveal information on a lock screen. Message preview is off unless selected; caller names in missed-call alerts are separately configurable.
- Use HTTPS for deployed frontend and backend. Keep the frontend and backend CORS origins aligned.
- This project has no automated test script defined at present; `npm run lint` and `npm run build` are the available frontend checks.

## Development

Run frontend checks from `frontend`:

```bash
npm run lint
npm run build
```

Run `npm run dev` in each app directory to start the backend and Vite development server. Backend scripts are `npm start`, `npm run dev` and `npm run seed`.

## Repository map

```text
backend/
  src/
    config/       MongoDB and Cloudinary setup
    controllers/  Authentication, chat, upload and history logic
    middleware/   HTTP/socket authentication
    models/       User, Message, Call and CoupleMeta schemas
    routes/       Auth, chat and health HTTP endpoints
    sockets/      Realtime messages, presence, receipts and calls
    utils/        Seeding and Web Push
frontend/
  public/         Service worker, app icons and notification artwork
  src/
    App.jsx       App shell and cover/auth/chat transitions
    components/
      Auth/          Two-step sign-in UI
      Chat/          Conversation header, list, bubble and composer
      Modals/        Call, crop/lightbox, settings and message details
      StealthCover/  FocusFlow tasks and notes
    services/      REST API and Socket.IO clients
    utils/         Push, sound and wallpaper helpers
docs/
  roomchat-banner.svg  Animated README banner artwork
```

## License

See [`LICENSE`](LICENSE).
