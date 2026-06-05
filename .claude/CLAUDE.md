# Agora Sentino Voice Chat — Project Context for Claude

## What This Project Is

A web demo that integrates **Sentino's Conversational AI API** with **Agora RTC** for real-time voice + avatar conversations. Sentino is a third-party wrapper around Agora ConvoAI that adds its own tools/agents — the key difference is that the client only needs to pass an `agent_id`; all ASR/LLM/TTS/avatar configuration is handled server-side by Sentino.

The avatar video is delivered by Sentino as a remote Agora RTC participant — same pattern as Akool in the Agora_Akool_Web_Anime_Girlfriend reference project.

## Architecture

- **Backend**: `server.js` — Node.js/Express proxy. Keeps `SENTINO_API_KEY` secret. 4 routes: `/api/start`, `/api/stop`, `/api/status`, `/api/history`, `/api/config`.
- **Frontend**: Vanilla JS (no build step). Served as static files from `public/`.
  - `js/config.js` — API helpers (`API.*`), localStorage utils (`STORAGE.*`), language list (`CONFIG.*`)
  - `js/agoraManager.js` — `AgoraManager` class managing both Agora RTC (audio + avatar video) and RTM 2.x (transcription + agent state)
  - `js/chatManager.js` — `ChatManager` class for transcript bubbles, RTM message parsing, partial/final de-duplication
  - `js/controlsManager.js` — `ControlsManager` class for start/stop button, mute, settings modal
  - `js/main.js` — `App` class that orchestrates the full conversation lifecycle

## Sentino API (base URL: https://api.sentino.jp/api/v1)

Auth: `Authorization: Bearer <API_KEY>` header on every request.

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/conversations` | Start — returns `{ app_id, channel, conversation_id }` |
| POST | `/conversations/{id}/stop` | Stop conversation |
| GET  | `/conversations/{id}/status` | Poll status (RUNNING/STOPPED/FAILED etc.) |
| GET  | `/conversations/{id}/history` | Get full message history |

The start response gives `app_id` + `channel` for Agora — **no token needed** (Agora project is in App ID only auth mode via Sentino).

## Agora Integration

- **RTC**: `mode: 'live'`, `codec: 'vp8'`. Client joins with `null` token. Avatar video arrives as remote participant video track → rendered to `#avatar-container`. Agent audio auto-plays.
- **RTM 2.x**: Client subscribes to the same channel name. Incoming JSON messages are parsed for transcription (`message.transcribe`, `message.tts`, `message.llm`). Presence events carry agent state (`thinking`/`speaking`/`idle`).

## Key Files

```
server.js                         Backend proxy (only file with API key)
public/index.html                 Single-page HTML, loads Agora SDKs via CDN
public/js/config.js               CONFIG, API, STORAGE globals
public/js/agoraManager.js         AgoraManager class (RTC + RTM)
public/js/chatManager.js          ChatManager class
public/js/controlsManager.js      ControlsManager class
public/js/main.js                 App class + DOMContentLoaded bootstrap
public/styles/main.css            Full dark-theme CSS
.env                              SENTINO_API_KEY, SENTINO_AGENT_ID, PORT
```

## Environment Variables

```
SENTINO_API_KEY        Bearer token for Sentino API
SENTINO_BASE_URL       https://api.sentino.jp/api/v1 (default)
SENTINO_AGENT_ID       Default agent ID (pre-fills UI settings)
PORT                   3000 (default)
```

## Dev Commands

```bash
npm install
npm run dev      # node --watch server.js
# Open http://localhost:3000
```

## Reference Material

- Sentino API documentation PDF: `Sentino Conversational AI API Documentation.pdf` (in project root)
- Reference project for UI pattern: https://github.com/Bac1314/Agora_Akool_Web_Anime_Girlfriend
- Agora RTC Web SDK 4.x docs: https://api-ref.agora.io/en/voice-sdk/web/4.x/index.html
- Agora RTM Web SDK 2.x docs: https://api-ref.agora.io/en/signaling/web/2.x/index.html

## Known Considerations

- **RTM message schema**: Sentino's RTM transcription message format may differ from standard Agora ConvoAI. `chatManager.js` handles `message.transcribe`, `message.tts`, `message.llm`, and `assistant.transcribe` object types. If messages aren't appearing, inspect raw RTM payloads in the browser console and update `chatManager.receiveRtmMessage()`.
- **No token**: Agora join uses `null` token. If Sentino ever adds token support, update `agoraManager.initRTC()` to pass it.
- **Agent state from presence**: `agoraManager._handlePresence()` reads `s.states.agent_rtc_status` or `s.states.status`. Field name may vary by Sentino version.
