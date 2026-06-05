# Diary Integration Design
**Date:** 2026-03-26
**Feature:** Sentino Diary Service — AI agent writes diary entries from conversations
**Branch:** cyberpunk-theme

---

## Overview

The Sentino Diary Service lets the AI agent generate diary entries (written from the agent's perspective) based on conversation history. After a session, an LLM summarizes the chat into a character-voice diary entry. Entries are stored per `user_id` + `template_id` and can be queried, generated manually, or deleted.

This design integrates the Diary API into the existing project while following established patterns: backend proxy routes (API key stays server-side), `API.*` helpers in `config.js`, and popup-based UI consistent with the image/video popups.

---

## Architecture

### Data Flow
1. User ends a conversation → `stopConversation()` fires
2. Backend auto-triggers `POST /api/v1/diary/generate` (fire-and-forget) if diary is enabled
3. User can open the Diary panel via a toolbar button to view past entries
4. Diary panel fetches entries via `GET /api/diary/query` on open

### Required Parameters
All diary endpoints need `app_id`, `user_id`, and `template_id`. These map to:
- `app_id` — returned from `/api/start` response, stored in `App` class
- `user_id` — `STORAGE.getUserId()` (already tracked)
- `template_id` — new env var `SENTINO_TEMPLATE_ID` (injected server-side, never sent to client)
- `workspace_id` — new optional env var `SENTINO_WORKSPACE_ID`

---

## Components

### 1. Environment Variables (`.env`)
Add two new vars:
```
SENTINO_TEMPLATE_ID=<character/persona ID>
SENTINO_WORKSPACE_ID=<workspace ID, optional>
```

### 2. Backend: `server.js` — Diary Proxy Routes
Add 5 proxy routes. The server injects `template_id` and `workspace_id` from env so the frontend never handles them. Frontend only sends `app_id`, `user_id`, and optional date params.

| Route | Method | Proxies to |
|-------|--------|-----------|
| `/api/diary/settings` | POST | `/api/v1/diary/settings` |
| `/api/diary/query-settings` | POST | `/api/v1/diary/query-settings` |
| `/api/diary/query` | POST | `/api/v1/diary/query` |
| `/api/diary/generate` | POST | `/api/v1/diary/generate` |
| `/api/diary/delete` | DELETE | `/api/v1/diary/delete` |

Also update `/api/config` to expose `diarySupported: !!SENTINO_TEMPLATE_ID` so the UI knows whether to show diary controls.

### 3. Frontend: `config.js` — `API.diary` Helpers
Add an `API.diary` namespace with methods:
- `API.diary.getSettings(app_id, user_id)`
- `API.diary.setEnabled(app_id, user_id, enabled)`
- `API.diary.query(app_id, user_id, start_date?, end_date?)`
- `API.diary.generate(app_id, user_id, target_date?)`

### 4. `main.js` — Auto-generate on Session End
- Store `app_id` on `App` instance when conversation starts (it's already destructured but not stored)
- In `stopConversation()`, after the parallel stop: if diary is enabled, fire `API.diary.generate(this.appId, STORAGE.getUserId())` as a fire-and-forget (no await, errors swallowed)
- Store `diaryEnabled` flag on `App`, initialized from `STORAGE.loadSettings().enableDiary`

### 5. `controlsManager.js` + `index.html` — Settings Toggle
Add an "Enable Diary" checkbox to the settings modal (same pattern as the "Enable Avatar" checkbox added in the last commit). On change, call `API.diary.setEnabled(...)`.

### 6. UI: Diary Panel Popup (`main.js`)
A new `_showDiaryPanel()` method on `App`, triggered by a diary button in the toolbar. Reuses the draggable/resizable popup pattern already in the codebase.

**Panel structure:**
- Header: `◈ DIARY` with close button (same style as image popup header)
- Entry list: scrollable, each entry shows date + content
- Footer: "Generate Today's Entry" button (manual trigger)
- States: loading spinner, empty state ("No diary entries yet"), error state

**Trigger:** New `#diary-btn` button in the toolbar (in `index.html`), hidden if `diarySupported` is false.

---

## Error Handling

- Diary generate on session end: silently swallowed — diary is non-critical, must not disrupt end-call UX
- Diary panel load errors: show inline error message within the panel
- `setEnabled` errors: show the existing `_showError()` toast

---

## Out of Scope

- Diary prompt management (endpoints 8.x) — admin-only, not exposed in the UI
- Batch generate-all (endpoint 6) — admin-only
- LLM test endpoint (endpoint 7) — admin-only
- Delete diary from UI — can be added later
- Diary notification/badge — can be added later
