# Diary Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate the Sentino Diary Service so the AI agent auto-generates diary entries after each conversation, with a draggable popup UI to view past entries.

**Architecture:** The backend proxies all 5 diary endpoints to Sentino, injecting `template_id` and `workspace_id` from env vars so secrets never reach the client. The frontend auto-triggers diary generation when a conversation ends and provides a toolbar button to view past diary entries in a draggable popup matching the existing image/video popup pattern.

**Tech Stack:** Node.js/Express (server proxy), Vanilla JS (no build step), existing Agora RTC/RTM SDK setup.

> **Note:** This project has no automated test framework. Verification steps are manual (curl + browser devtools). Each task ends with a curl or browser check before committing.

---

## File Map

| File | Change |
|------|--------|
| `.env.example` | Add `SENTINO_TEMPLATE_ID`, `SENTINO_WORKSPACE_ID` |
| `server.js` | Add 5 diary proxy routes; update `/api/config` |
| `public/js/config.js` | Add `API.diary.*` helpers |
| `public/index.html` | Add diary toggle to settings modal; add `#diary-btn` to toolbar |
| `public/js/controlsManager.js` | Load/save `enableDiary`; wire toggle → `API.diary.setEnabled` |
| `public/js/main.js` | Store `this.appId`; auto-generate on stop; add `_showDiaryPanel()` |
| `public/styles/main.css` | Add `.diary-btn`, `.diary-popup-*` styles |

---

## Task 1: Add env vars

**Files:**
- Modify: `.env.example`
- Modify: `.env` (manually — not committed)

- [ ] **Step 1: Update `.env.example`**

Replace the existing content with:

```
# Sentino API credentials
SENTINO_API_KEY=your_sentino_api_key_here
SENTINO_BASE_URL=https://api.sentino.jp/api/v1

# Default agent ID (can be overridden in the UI settings)
SENTINO_AGENT_ID=your_default_agent_id_here

# Diary service — template (character) ID and optional workspace ID
SENTINO_TEMPLATE_ID=your_template_id_here
SENTINO_WORKSPACE_ID=your_workspace_id_here

# Server port
PORT=3000
```

- [ ] **Step 2: Add vars to `.env`**

Open `.env` and add (with real values from `internal_guide/diary.md`):
```
SENTINO_TEMPLATE_ID=7d693f9d-7738-4117-8262-734f86aa80f4
SENTINO_WORKSPACE_ID=8b9df869-ca49-4cb8-a30b-5545ed69953d
```

- [ ] **Step 3: Commit `.env.example` only**

```bash
git add .env.example
git commit -m "Add SENTINO_TEMPLATE_ID and SENTINO_WORKSPACE_ID to env example"
```

---

## Task 2: Backend diary proxy routes

**Files:**
- Modify: `server.js`

- [ ] **Step 1: Add template/workspace vars at top of `server.js`**

After the existing constants block (after line `const SENTINO_AGENT_ID = ...`), add:

```js
const SENTINO_TEMPLATE_ID = process.env.SENTINO_TEMPLATE_ID;
const SENTINO_WORKSPACE_ID = process.env.SENTINO_WORKSPACE_ID;
```

- [ ] **Step 2: Update `/api/config` to expose `diarySupported`**

Find the existing `/api/config` route:
```js
app.get('/api/config', (req, res) => {
  res.json({ defaultAgentId: SENTINO_AGENT_ID || '' });
});
```

Replace with:
```js
app.get('/api/config', (req, res) => {
  res.json({
    defaultAgentId: SENTINO_AGENT_ID || '',
    diarySupported: !!SENTINO_TEMPLATE_ID,
  });
});
```

- [ ] **Step 3: Add diary helper to build the common body**

After `sentinoHeaders()`, add a helper function that merges caller-supplied fields with the server-side template/workspace IDs:

```js
function diaryBody(fields) {
  const body = { ...fields };
  if (SENTINO_TEMPLATE_ID) body.template_id = SENTINO_TEMPLATE_ID;
  if (SENTINO_WORKSPACE_ID) body.workspace_id = SENTINO_WORKSPACE_ID;
  return body;
}
```

- [ ] **Step 4: Add `POST /api/diary/settings` route**

Add before `app.listen(...)`:

```js
// Enable/disable diary for a user
app.post('/api/diary/settings', async (req, res) => {
  try {
    const { app_id, user_id, enabled, language } = req.body;
    const body = diaryBody({ app_id, user_id, switch: enabled, language: language || 'en' });
    const response = await fetch(`${SENTINO_BASE_URL}/diary/settings`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/settings] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});
```

- [ ] **Step 5: Add `POST /api/diary/query-settings` route**

```js
// Check if diary is enabled for a user
app.post('/api/diary/query-settings', async (req, res) => {
  try {
    const { app_id, user_id } = req.body;
    const body = diaryBody({ app_id, user_id });
    const response = await fetch(`${SENTINO_BASE_URL}/diary/query-settings`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/query-settings] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});
```

- [ ] **Step 6: Add `POST /api/diary/query` route**

```js
// List diary entries for a user (optional date range)
app.post('/api/diary/query', async (req, res) => {
  try {
    const { app_id, user_id, start_date, end_date } = req.body;
    const fields = { app_id, user_id };
    if (start_date) fields.start_date = start_date;
    if (end_date) fields.end_date = end_date;
    const body = diaryBody(fields);
    const response = await fetch(`${SENTINO_BASE_URL}/diary/query`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/query] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});
```

- [ ] **Step 7: Add `POST /api/diary/generate` route**

```js
// Manually generate a diary entry (targetDate is optional ms timestamp query param)
app.post('/api/diary/generate', async (req, res) => {
  try {
    const { app_id, user_id, target_date } = req.body;
    const body = diaryBody({ app_id, user_id });
    const url = target_date
      ? `${SENTINO_BASE_URL}/diary/generate?targetDate=${target_date}`
      : `${SENTINO_BASE_URL}/diary/generate`;
    const response = await fetch(url, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    console.log(`[diary/generate] status=${response.status} user=${user_id}`);
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/generate] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});
```

- [ ] **Step 8: Add `DELETE /api/diary/delete` route**

```js
// Delete a diary entry (targetDate is optional ms timestamp query param)
app.delete('/api/diary/delete', async (req, res) => {
  try {
    const { app_id, user_id, target_date } = req.body;
    const body = diaryBody({ app_id, user_id });
    const url = target_date
      ? `${SENTINO_BASE_URL}/diary/delete?targetDate=${target_date}`
      : `${SENTINO_BASE_URL}/diary/delete`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/delete] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});
```

- [ ] **Step 9: Verify routes with curl**

Start the server (`npm run dev`) and run:

```bash
# Check config now exposes diarySupported
curl http://localhost:3000/api/config
# Expected: {"defaultAgentId":"...","diarySupported":true}

# Check query-settings (replace user_id and app_id with real values)
curl -s -X POST http://localhost:3000/api/diary/query-settings \
  -H "Content-Type: application/json" \
  -d '{"app_id":"default","user_id":"test_user"}'
# Expected: {"code":0,"message":"success","data":{"enabled":false}} or similar
```

- [ ] **Step 10: Commit**

```bash
git add server.js
git commit -m "Add diary proxy routes to backend"
```

---

## Task 3: Frontend API.diary helpers

**Files:**
- Modify: `public/js/config.js`

- [ ] **Step 1: Add `API.diary` namespace**

In `config.js`, after the closing `};` of the `API` object (before `// --- localStorage utilities ---`), add:

```js
API.diary = {
  async setEnabled(app_id, user_id, enabled) {
    const res = await fetch('/api/diary/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id, user_id, enabled }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Diary settings failed: ${res.status}`);
    return data;
  },

  async getSettings(app_id, user_id) {
    const res = await fetch('/api/diary/query-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id, user_id }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Diary query-settings failed: ${res.status}`);
    return data; // { code, data: { enabled } }
  },

  async query(app_id, user_id, start_date, end_date) {
    const body = { app_id, user_id };
    if (start_date) body.start_date = start_date;
    if (end_date) body.end_date = end_date;
    const res = await fetch('/api/diary/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Diary query failed: ${res.status}`);
    return data; // { code, data: { diaries: [{id, content, create_at}] } }
  },

  async generate(app_id, user_id, target_date) {
    const body = { app_id, user_id };
    if (target_date) body.target_date = target_date;
    const res = await fetch('/api/diary/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Diary generate failed: ${res.status}`);
    return data;
  },
};
```

- [ ] **Step 2: Verify in browser console**

Open http://localhost:3000, open DevTools console, run:

```js
API.diary.getSettings('default', 'test_user').then(console.log).catch(console.error)
```

Expected: `{code: 0, message: "success", data: {enabled: false}}` (or similar)

- [ ] **Step 3: Commit**

```bash
git add public/js/config.js
git commit -m "Add API.diary helpers to config.js"
```

---

## Task 4: Settings toggle — Enable Diary

**Files:**
- Modify: `public/index.html`
- Modify: `public/js/controlsManager.js`

- [ ] **Step 1: Add diary toggle to settings modal in `index.html`**

Find the existing Enable Avatar toggle:
```html
        <label class="form-label toggle-label">
          Enable Avatar
          <input id="enable-avatar" type="checkbox" checked />
        </label>
```

Add the diary toggle directly after it:
```html
        <label class="form-label toggle-label" id="enable-diary-label" style="display:none">
          Enable Diary
          <input id="enable-diary" type="checkbox" />
        </label>
```

It starts hidden (`display:none`) and is shown only when `diarySupported` is true (wired in Task 6 when we call `API.getConfig()`).

- [ ] **Step 2: Update `getSettings()` in `controlsManager.js`**

Find the existing `getSettings()` method body. After the `enableAvatar` line:
```js
    const enableAvatar = document.getElementById('enable-avatar')?.checked ?? true;
```

Add:
```js
    const enableDiary = document.getElementById('enable-diary')?.checked ?? false;
```

And add `enableDiary` to the returned object:
```js
    return {
      username: username || undefined,
      greeting: greeting || undefined,
      sampleRate,
      languages: languages.length > 0 ? languages : CONFIG.DEFAULT_LANGUAGES,
      enableAvatar,
      enableDiary,
    };
```

- [ ] **Step 3: Update `_loadSettings()` in `controlsManager.js`**

Find the existing `enableAvatar` restore block:
```js
      if (saved.enableAvatar !== undefined) {
        const el = document.getElementById('enable-avatar');
        if (el) el.checked = saved.enableAvatar;
      }
```

Add after it:
```js
      if (saved.enableDiary !== undefined) {
        const el = document.getElementById('enable-diary');
        if (el) el.checked = saved.enableDiary;
      }
```

- [ ] **Step 4: Wire diary toggle change → API call in `_bindEvents()`**

In the `_bindEvents()` method, after the existing `settingsModal?.addEventListener('click', ...)` block, add:

```js
    document.getElementById('enable-diary')?.addEventListener('change', async (e) => {
      const enabled = e.target.checked;
      const appId = this.app.appId;
      const userId = STORAGE.getUserId();
      if (!appId) return; // no active session yet; setting saved to localStorage on modal close
      try {
        await API.diary.setEnabled(appId, userId, enabled);
      } catch (err) {
        console.warn('[Diary] setEnabled error:', err);
        this.app._showError('Could not update diary setting.');
        e.target.checked = !enabled; // revert toggle
      }
    });
```

- [ ] **Step 5: Verify toggle appears and saves**

In browser: open Settings, confirm "Enable Diary" is hidden by default. After Task 6 wires `diarySupported`, it will become visible. For now verify `getSettings()` returns `enableDiary: false` in the console:

```js
app.controlsManager.getSettings()
// Expected: { ..., enableDiary: false }
```

- [ ] **Step 6: Commit**

```bash
git add public/index.html public/js/controlsManager.js
git commit -m "Add Enable Diary toggle to settings"
```

---

## Task 5: Store appId on App; auto-generate diary after stop

**Files:**
- Modify: `public/js/main.js`

- [ ] **Step 1: Initialize `appId` and `diarySupported` on `App`**

In the `App` constructor, after `this._popupCount = 0;`, add:

```js
    this.appId = null;
    this.diarySupported = false;
```

- [ ] **Step 2: Fetch config and show diary toggle on startup**

In the `App` constructor, after `this._setupUnloadHandler();`, add:

```js
    API.getConfig().then(cfg => {
      this.diarySupported = !!cfg.diarySupported;
      if (this.diarySupported) {
        const label = document.getElementById('enable-diary-label');
        if (label) label.style.display = '';
        const btn = document.getElementById('diary-btn');
        if (btn) btn.style.display = '';
      }
    }).catch(() => {});
```

- [ ] **Step 3: Store `appId` when conversation starts**

In `startConversation()`, find this line:
```js
      const { app_id, channel, conversation_id, rtc_token, rtc_uid } = await API.start({
```

After `this.conversationId = conversation_id;`, add:
```js
      this.appId = app_id;
```

- [ ] **Step 4: Auto-generate diary entry after stop**

In `stopConversation()`, find:
```js
    await Promise.all([rtcLeave, apiStop]);
```

After that line, add:

```js
    // Fire-and-forget diary generation — non-critical, must not block end-call UX
    const settings = this.controlsManager.getSettings();
    if (this.diarySupported && settings.enableDiary && this.appId) {
      API.diary.generate(this.appId, STORAGE.getUserId()).catch(err => {
        console.warn('[Diary] auto-generate failed:', err);
      });
    }
```

- [ ] **Step 5: Clear `appId` at end of stop**

In `stopConversation()`, after `this._setAgentState('idle');`, add:
```js
    this.appId = null;
```

- [ ] **Step 6: Verify in browser**

1. Enable diary in Settings, start a conversation, end it.
2. Check browser console — should see `[diary/generate] status=200` in server logs.
3. If diary is disabled, the generate call should not fire.

- [ ] **Step 7: Commit**

```bash
git add public/js/main.js
git commit -m "Store appId on App; auto-generate diary on session end"
```

---

## Task 6: Diary panel popup UI

**Files:**
- Modify: `public/index.html`
- Modify: `public/js/main.js`

- [ ] **Step 1: Add diary button to the control bar in `index.html`**

Find the chat toggle button:
```html
    <!-- Chat toggle -->
    <button id="chat-toggle-btn" class="icon-btn chat-toggle-btn" title="Toggle chat">
```

Add the diary button before it:
```html
    <!-- Diary -->
    <button id="diary-btn" class="icon-btn diary-btn" title="View diary" style="display:none">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
        <polyline points="10 9 9 9 8 9"/>
      </svg>
    </button>
```

- [ ] **Step 2: Add `_showDiaryPanel()` method to `App` in `main.js`**

Add this method to the `App` class, after `_showMediaPopup(...)`:

```js
  async _showDiaryPanel() {
    const ac = new AbortController();
    const { signal } = ac;

    const offset = this._popupCount * 24;
    this._popupCount++;

    const popup = document.createElement('div');
    popup.className = 'image-popup diary-popup';
    popup.style.top = (76 + offset) + 'px';
    popup.style.left = `calc(50vw + 40px + ${offset}px)`;
    popup.style.zIndex = ++App._topZ;

    const card = document.createElement('div');
    card.className = 'image-popup-card diary-popup-card';

    const header = document.createElement('div');
    header.className = 'image-popup-header';
    header.textContent = '◈ DIARY';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn image-popup-close';
    closeBtn.title = 'Close';
    closeBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

    const body = document.createElement('div');
    body.className = 'diary-popup-body';
    body.innerHTML = `<div class="diary-loading">Loading…</div>`;

    const footer = document.createElement('div');
    footer.className = 'diary-popup-footer';
    const genBtn = document.createElement('button');
    genBtn.className = 'diary-generate-btn';
    genBtn.textContent = 'Generate Today\'s Entry';
    footer.appendChild(genBtn);

    card.appendChild(header);
    card.appendChild(closeBtn);
    card.appendChild(body);
    card.appendChild(footer);
    popup.appendChild(card);
    document.body.appendChild(popup);

    // Bring to front on click
    popup.addEventListener('mousedown', () => {
      popup.style.zIndex = ++App._topZ;
    }, { signal });

    // Close
    closeBtn.addEventListener('click', () => {
      ac.abort();
      popup.remove();
    }, { signal });

    // Drag
    this._makeDraggable(popup, header, signal);

    // Load entries
    const loadEntries = async () => {
      body.innerHTML = `<div class="diary-loading">Loading…</div>`;
      try {
        const appId = this.appId || 'default';
        const result = await API.diary.query(appId, STORAGE.getUserId());
        const diaries = result.data?.diaries || [];
        if (diaries.length === 0) {
          body.innerHTML = `<div class="diary-empty">No diary entries yet.<br>Start a conversation and enable diary in settings.</div>`;
        } else {
          body.innerHTML = '';
          diaries.forEach(entry => {
            const item = document.createElement('div');
            item.className = 'diary-entry';
            const date = new Date(entry.create_at);
            const dateStr = date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
            item.innerHTML = `<div class="diary-entry-date">${dateStr}</div><div class="diary-entry-content">${entry.content}</div>`;
            body.appendChild(item);
          });
        }
      } catch (err) {
        body.innerHTML = `<div class="diary-error">Failed to load entries.<br>${err.message}</div>`;
      }
    };

    await loadEntries();

    // Generate button
    genBtn.addEventListener('click', async () => {
      genBtn.disabled = true;
      genBtn.textContent = 'Generating…';
      try {
        const appId = this.appId || 'default';
        await API.diary.generate(appId, STORAGE.getUserId());
        await loadEntries();
      } catch (err) {
        this._showError('Failed to generate diary entry.');
      } finally {
        genBtn.disabled = false;
        genBtn.textContent = 'Generate Today\'s Entry';
      }
    }, { signal });
  }
```

- [ ] **Step 3: Wire diary button click in `App` constructor**

In the `App` constructor, after `this._setupUsernamePopup();`, add:

```js
    document.getElementById('diary-btn')?.addEventListener('click', () => {
      this._showDiaryPanel();
    });
```

- [ ] **Step 4: Verify popup opens**

In browser DevTools console, manually force the button visible and click:
```js
document.getElementById('diary-btn').style.display = ''
```
Then click it. Confirm the popup opens and shows "Loading…" then either entries or the empty state.

- [ ] **Step 5: Commit**

```bash
git add public/index.html public/js/main.js
git commit -m "Add diary panel popup and toolbar button"
```

---

## Task 7: CSS for diary popup

**Files:**
- Modify: `public/styles/main.css`

- [ ] **Step 1: Add diary popup styles**

Append to `public/styles/main.css`:

```css
/* ===== Diary popup ===== */

.diary-popup-card {
  width: 340px;
  min-height: 300px;
  max-height: 520px;
  display: flex;
  flex-direction: column;
}

.diary-popup-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.diary-loading,
.diary-empty,
.diary-error {
  text-align: center;
  padding: 24px 12px;
  font-size: 0.82rem;
  color: var(--color-muted, #888);
  line-height: 1.5;
}

.diary-error {
  color: var(--color-danger, #ff4444);
}

.diary-entry {
  border: 1px solid rgba(0, 200, 216, 0.18);
  border-radius: 6px;
  padding: 10px 12px;
  background: rgba(0, 200, 216, 0.04);
}

.diary-entry-date {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: #00C8D8;
  margin-bottom: 6px;
  text-transform: uppercase;
}

.diary-entry-content {
  font-size: 0.82rem;
  line-height: 1.55;
  color: #d0d8e0;
  white-space: pre-wrap;
}

.diary-popup-footer {
  padding: 10px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  justify-content: center;
}

.diary-generate-btn {
  background: rgba(0, 200, 216, 0.12);
  border: 1px solid rgba(0, 200, 216, 0.4);
  color: #00C8D8;
  border-radius: 4px;
  padding: 6px 16px;
  font-size: 0.8rem;
  cursor: pointer;
  transition: background 0.15s;
}

.diary-generate-btn:hover:not(:disabled) {
  background: rgba(0, 200, 216, 0.22);
}

.diary-generate-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

/* Diary toolbar button */
.diary-btn svg {
  width: 18px;
  height: 18px;
}
```

- [ ] **Step 2: Verify visually**

Open the diary panel in the browser. Confirm:
- Panel is 340px wide, entries are readable
- "Generate Today's Entry" button has cyan border
- Scrolls correctly if many entries
- Matches the dark cyberpunk theme of the rest of the UI

- [ ] **Step 3: Commit**

```bash
git add public/styles/main.css
git commit -m "Add diary popup CSS styles"
```

---

## Task 8: Push and smoke test

- [ ] **Step 1: Run full smoke test**

1. Start server: `npm run dev`
2. Open http://localhost:3000
3. Open Settings → confirm "Enable Diary" toggle is visible
4. Enable diary and close settings
5. Start a conversation, talk briefly, end the call
6. Check server logs for `[diary/generate]`
7. Click the diary book icon in the toolbar
8. Confirm popup opens and shows entries (or empty state if no history)
9. Click "Generate Today's Entry" manually
10. Confirm it either creates an entry or shows error `1001` (already exists / no history)

- [ ] **Step 2: Push to remote**

```bash
git push origin cyberpunk-theme
```
