# Agora Sentino Voice Chat Demo

A real-time AI voice chat web demo powered by [Sentino](https://sentino.jp) Conversational AI and Agora RTC. Sentino handles all the AI pipeline (ASR → LLM → TTS) and delivers the avatar as a video stream — the client just joins the Agora channel and talks.

## How It Works

```
Browser mic → Agora RTC channel ← Avatar video (from Sentino agent)
                    ↕
             Agora RTM channel  ← Live transcription + agent state
                    ↕
              Express server    → Sentino API (start/stop/history)
```

1. Backend calls `POST /conversations` to Sentino with your `agent_id`
2. Sentino returns an Agora `app_id` and `channel`
3. Browser joins that channel via Agora RTC — publishes mic audio, subscribes to the agent's avatar video + audio
4. Agora RTM delivers live transcription and agent state (thinking/speaking/idle)
5. Stop the conversation via `POST /conversations/{id}/stop`

## Prerequisites

- Node.js 18+
- A Sentino account with an API key and agent ID
- A modern browser (Chrome recommended for Agora RTC)

## Setup

**1. Clone and install**
```bash
npm install
```

**2. Configure environment**
```bash
cp .env.example .env
```

Edit `.env`:
```
SENTINO_API_KEY=your_api_key_here
SENTINO_AGENT_ID=your_agent_id_here   # shown in Sentino dashboard
SENTINO_BASE_URL=https://api.sentino.jp/api/v1
PORT=3000
```

**3. Start the server**
```bash
npm run dev     # development (auto-restarts on file changes)
npm start       # production
```

**4. Open the demo**

Navigate to `http://localhost:3000`

## Usage

| Action | How |
|--------|-----|
| Configure agent | Click the ⚙️ gear icon → enter Agent ID, languages, greeting |
| Start a call | Click **Start Call** — grant microphone permission when prompted |
| Speak | Talk naturally; live transcription appears in the chat panel |
| Type a message | Use the text input at the bottom of the chat panel |
| Mute mic | Click the microphone button in the control bar |
| End call | Click **End Call** — full conversation history loads |

## Project Structure

```
Agora_Sentino_Agents/
├── server.js                  # Express backend — Sentino API proxy
├── package.json
├── .env.example               # Template for environment variables
└── public/
    ├── index.html             # Single-page UI
    ├── styles/
    │   └── main.css           # Dark immersive theme
    └── js/
        ├── config.js          # API helpers, localStorage utils, constants
        ├── agoraManager.js    # Agora RTC + RTM client
        ├── chatManager.js     # Chat transcript display
        ├── controlsManager.js # UI controls and settings modal
        └── main.js            # App orchestration
```

## Sentino API Reference

The backend proxies four Sentino endpoints:

| Backend Route | Sentino Endpoint | Description |
|---------------|-----------------|-------------|
| `POST /api/start` | `POST /conversations` | Start a conversation. Returns `app_id`, `channel`, `conversation_id` |
| `POST /api/stop` | `POST /conversations/{id}/stop` | Stop a running conversation |
| `GET /api/status` | `GET /conversations/{id}/status` | Poll conversation status |
| `GET /api/history` | `GET /conversations/{id}/history` | Fetch full message history |

See `Sentino Conversational AI API Documentation.pdf` for the full API spec.

## Troubleshooting

**No avatar video appears**
- Confirm the Sentino agent has avatar support enabled in the Sentino dashboard
- Check browser console for RTC `user-published` events — the agent should join as a remote participant with a video track

**No transcription in chat panel**
- Open browser DevTools → Console; look for `[RTM]` log lines
- If RTM connects but messages don't appear, the agent's RTM message format may differ — log `rawMsg` in `chatManager.receiveRtmMessage()` to inspect the payload and adjust the parser

**Microphone permission denied**
- Click the lock icon in the browser address bar → allow microphone access → refresh

**"Please set an Agent ID" error**
- Set `SENTINO_AGENT_ID` in `.env`, or enter the agent ID in the settings modal (⚙️) before starting

**CORS errors in browser**
- All API calls go through the local Express server (`/api/*`), so CORS should not be an issue in normal usage

## Architecture Notes

- **No build step** — vanilla JS served as static files; edit and refresh
- **API key stays server-side** — the browser never sees `SENTINO_API_KEY`; it only calls your local `/api/*` proxy routes
