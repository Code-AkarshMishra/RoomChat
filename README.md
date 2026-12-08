![Animated RoomChat banner](docs/roomchat-banner.svg)

# RoomChat

**A private, real-time conversation for two people.** Messaging, media sharing, and audio/video calls in a mobile-friendly interface.

[Features](#features) · [Run locally](#run-locally) · [Configuration](#configuration) · [Deployment](#deployment) · [Privacy](#privacy-and-security)

---

RoomChat is a personal one-to-one messaging app. It opens on a usable FocusFlow tasks-and-notes cover, then provides a private login flow for the paired chat accounts. It is not a group-chat or contact-discovery platform.

> **Keep access private:** The hidden entry phrase is intentionally not published in this README. Share it only with the intended chat partner.

## Features

### FocusFlow cover

- Add, edit, complete, search, filter, and delete tasks; organize tasks by category.
- Keep personal notes with automatic local saving, copy, and clear controls.
- Switch between light and dark themes; the layout works on mobile and desktop.
- The task field suggests saved task names without exposing the private entry phrase.

### One-to-one chat

- Real-time text messages with typing status, online/last-seen presence, and sent, delivered, and read indicators.
- Search the conversation, load older messages, and jump to a reply or pinned message.
- Reply, react, copy, star, pin, edit, and delete supported messages. Text messages can be edited for 15 minutes.
- Share images and videos, take a photo with the device camera, and record voice messages.
- Optional burn-after-reading notes with a selectable timer.
- Message details and notification preferences. RoomChat alerts work while it is open; background alerts require HTTPS, browser permission, and configured server push keys.
- Audio and video calls using WebRTC. A connected call can be minimized while you continue messaging.
- **Google Meet shortcut:** Opens Google Meet in a separate tab. RoomChat does not embed Meet, create meetings through Google APIs, or control Google's account or plan limits; share the meeting link in the chat yourself.
- Conversation wallpaper, profile name/avatar, and light/dark theme controls.
- Emergency exit returns to the cover and clears the in-memory chat session.

## Stack

| Area | Technologies |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Socket.IO Client |
| Backend | Node.js, Express, Socket.IO |
| Persistence | MongoDB with Mongoose; in-memory mode for local development |
| Calls | WebRTC with STUN; optional TURN relay |
| Media and notifications | Cloudinary (optional), Web Push with VAPID (optional) |

## Run locally

You need Node.js compatible with Vite 8 (Node.js `20.19+` or `22.12+`) and npm.

### 1. Configure and start the backend

In PowerShell:

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Edit `backend/.env` and set unique values for both partner accounts. For a first local run, `MONGO_URI` can be left blank or set to the placeholder in `.env.example`; the backend then uses temporary in-memory data. Start the server:

```powershell
npm run dev
```

The API and Socket.IO server listen on `http://localhost:5000` by default.

### 2. Configure and start the frontend

In a second terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The frontend defaults to the local backend at `http://localhost:5000`.

On macOS/Linux, use `cp .env.example .env` instead of `Copy-Item`.

### 3. Sign in

Use the private entry method shared with you, then sign in with one of the two partner accounts configured in `backend/.env`: first the account ID and password, then that account's four-digit PIN. Sign in as the other configured partner in a second browser or device to try the conversation.

## Configuration

### Backend: `backend/.env`

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | HTTP/Socket.IO port; defaults to `5000`. |
| `NODE_ENV` | No | Set to `production` for deployment checks. |
| `CLIENT_URL` | Production | Allowed frontend origin(s) for HTTP and Socket.IO CORS. Use exact HTTPS origins; separate multiple origins with commas. |
| `MONGO_URI` | Production | MongoDB connection string. Without it, local development uses in-memory storage. |
| `JWT_SECRET` | Production | Unique random secret, at least 32 characters. |
| `JWT_EXPIRES_IN` | No | Session-token lifetime; defaults to `24h`. |
| `PARTNER_ONE_USER_ID`, `PARTNER_ONE_PASS`, `PARTNER_ONE_PIN` | Production | Credentials for the first paired account. |
| `PARTNER_TWO_USER_ID`, `PARTNER_TWO_PASS`, `PARTNER_TWO_PIN` | Production | Credentials for the second paired account. |
| `PARTNER_ONE_NAME`, `PARTNER_TWO_NAME` | No | Initial display names. |
| `PIN_PEPPER` | No | Optional additional secret mixed into PIN hashing. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Cloudinary media uploads. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | No | Web Push setup; generate keys with `npx web-push generate-vapid-keys` from `backend`. |

The checked-in `.env.example` contains development placeholders only. Never deploy with example credentials or commit a real `.env` file. Production startup rejects missing database/auth/account configuration, weak or example JWT secrets, and non-HTTPS client origins.

### Frontend: `frontend/.env`

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | No | Backend origin, e.g. `http://localhost:5000`; do not add a trailing slash. |
| `VITE_TURN_URLS` | No | Comma-separated TURN URLs for restrictive networks. |
| `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | No | TURN relay credentials. These values are included in the frontend build; use short-lived credentials where your TURN provider supports them. |

Changing frontend variables requires rebuilding/restarting Vite.

## Privacy and security

- The app is designed for two paired accounts, not arbitrary users or public rooms.
- Passwords and PINs are verified by the backend; the frontend keeps the issued session token in JavaScript memory rather than browser storage. Reloading the page ends the local session.
- In-memory development mode loses messages and other server-side data when the backend restarts. Configure MongoDB for persistent chat history and push subscriptions.
- FocusFlow tasks, notes, and selected UI preferences are stored in that browser's local storage. They are separate from chat credentials.
- Media uploads use Cloudinary when configured. Without Cloudinary credentials the backend falls back to inline data URLs; use Cloudinary for production media to avoid large database records.
- **RoomChat does not currently provide end-to-end encryption.** Production deployments must use HTTPS/WSS. WebRTC media is negotiated through RoomChat's signaling channel and may use a configured TURN relay when a direct connection is unavailable.
- RoomChat alerts are enabled while it is open. Background alerts need HTTPS and configured server push keys (VAPID); the browser must also grant notification permission. Message previews can be controlled in chat settings.
- Browser camera and microphone access also require user permission. Calls require the other partner to be online.

## Calls and connectivity

RoomChat uses WebRTC for call media and Socket.IO for call signaling. STUN may establish a direct connection; networks with restrictive NAT/firewalls can require a TURN relay. TURN configuration is optional and provider-specific.

The Google Meet menu item is only a shortcut to Google's meeting page. It does not connect Google accounts to RoomChat or guarantee that a meeting is free for every account or use case.

## API overview

All `/api/chat` routes require a valid authenticated session. Health endpoints are public.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health`, `/ping` | Health and uptime checks. |
| `POST` | `/api/auth/login-step1` | Verify account ID and password. |
| `POST` | `/api/auth/login-step2` | Verify the PIN and issue a chat session. |
| `GET`, `PUT` | `/api/auth/profile` | Read or update the signed-in profile. |
| `GET` | `/api/chat/messages` | Load/search conversation history; supports cursor pagination. |
| `DELETE` | `/api/chat/messages` | Clear the conversation history for both partners. |
| `PUT`, `DELETE` | `/api/chat/messages/:messageId` | Edit or delete a message. |
| `POST` | `/api/chat/messages/:messageId/react` | Add or toggle a reaction. |
| `POST` | `/api/chat/messages/:messageId/star` | Toggle a starred message. |
| `POST` | `/api/chat/messages/:messageId/pin` | Toggle the conversation pin. |
| `POST` | `/api/chat/upload` | Upload supported media. |
| `POST` | `/api/chat/burn-note` | Record a burn-note view/expiry action. |
| `PUT` | `/api/chat/notification-preferences` | Save notification preview preference. |
| `GET`, `POST` | `/api/chat/push-key`, `/api/chat/push-subscribe` | Configure Web Push. |
| `POST` | `/api/chat/push-unsubscribe` | Remove a Web Push subscription. |

## Deployment

The app can be deployed as two services:

1. **Backend:** Deploy the `backend` directory as a Node.js service. Install with `npm install`, start with `npm start`, and configure the production backend variables above. Provide MongoDB and an exact HTTPS `CLIENT_URL`.
2. **Frontend:** Deploy the `frontend` directory as a Vite app. Build with `npm run build`, publish `frontend/dist`, and set `VITE_API_URL` to the backend's HTTPS origin.
3. Configure Cloudinary, VAPID, and TURN only if you need those optional services. Keep server secrets in the hosting provider's secret manager, not in frontend variables.

The backend exposes `/ping` and `/health` for host health checks. A monitor can request `/ping`; an always-on monitor does not guarantee a free hosting plan will keep an instance warm.

## Development checks

Run these from `frontend`:

```bash
npm run lint
npm run build
```

The repository does not currently define an automated test script.

## Repository layout

```text
backend/
  src/
    config/       Database and media configuration
    controllers/  Authentication and chat API logic
    middleware/   Session authentication
    models/       User, message, and couple metadata schemas
    routes/       Auth, chat, and health endpoints
    sockets/      Real-time messages, presence, receipts, and call signaling
    utils/        User seeding and Web Push
frontend/
  src/
    components/
      Auth/          Two-step login
      Chat/          Conversation header, messages, and composer
      Modals/        Calls, settings, media preview, and message details
      StealthCover/  FocusFlow tasks-and-notes cover
    services/      API and Socket.IO clients
    utils/         Push notifications, sound, and wallpapers
  public/          App icons and service worker
docs/
  roomchat-banner.svg  Animated README header artwork
```

## License

See [`LICENSE`](LICENSE).
