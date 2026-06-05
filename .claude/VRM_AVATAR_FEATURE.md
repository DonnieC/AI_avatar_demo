# Local 3D VRM Avatar Feature

**Branch:** `cyberpunk-theme`
**Activated by:** `?avatar=3d` URL parameter (zero impact when absent)

---

## What It Does

Replaces the Sentino server-rendered avatar video with a locally rendered 3D VRM model. The model is animated in real-time: lip-sync driven by the agent's audio, plus idle animations (blink, breathing, head sway, expressions).

Bandwidth is saved by disabling the server avatar (`enable_avatar: false`) and skipping Agora video subscription entirely when this mode is active.

---

## How to Use

```bash
npm run dev
```

| Mode | URL |
|------|-----|
| Default model (`/assets/avatars/Milk.vrm`) | `http://localhost:3000?avatar=3d` |
| Custom model | `http://localhost:3000?avatar=3d&vrm=/assets/avatars/Butter.vrm` |
| Normal mode (server avatar) | `http://localhost:3000` |

Place any VRM 1.0-compatible model in `public/assets/avatars/` and update `CONFIG.VRM_MODEL_URL` in `config.js` to use it as the default. Available models: `Butter.vrm`, `Coolbanana.vrm`, `Coolbee.vrm`, `Juanita.vrm`, `Milk.vrm`, `Mrsquirrel.vrm`.

---

## Architecture

### Feature Gate
`VrmAvatarManager.isEnabled()` checks for `?avatar=3d`. The `App` class instantiates `VrmAvatarManager` only when enabled — no code runs in normal mode.

### Files Changed

| File | What Changed |
|------|-------------|
| `public/js/managers/vrmAvatarManager.js` | New class — all VRM logic |
| `public/js/core/main.js` | Feature gate, VRM lifecycle, agent state forwarding |
| `public/js/managers/agoraManager.js` | `remoteAudioTrack`, `suppressVideoSubscribe`, `onRemoteAudioReady` |
| `public/js/core/config.js` | `CONFIG.VRM_MODEL_URL`, `CONFIG.VRM_CDN` |
| `public/index.html` | Script tag for `vrmAvatarManager.js`; `id="loading-text"` on overlay `<p>` for dynamic progress |

### Dependencies (CDN, no build step)
Loaded dynamically at runtime via importmap injection — zero cost when feature is inactive:
- **Three.js r168** — renderer, scene, camera, lighting
- **@pixiv/three-vrm v3** — VRM loader, expression manager, humanoid bones

### Audio Tap (no double playback)
`agoraAudioTrack.getMediaStreamTrack()` → `MediaStream` → `AudioContext.createMediaStreamSource()` → `AnalyserNode`. The analyser is a side-channel only — NOT connected to `destination`. Agora handles playback.

### Loading Order
VRM init runs **before** the Sentino API call and Agora join. This ensures the model is visible as soon as the conversation connects. The loading overlay (`#loading-overlay`) shows live progress via `#loading-text`: "Loading avatar... X%" during CDN/model download, then "Connecting..." during Agora join.

### Async Init Race
If the remote audio track arrives before `init()` finishes loading the VRM, `connectAudioTrack()` stores it in `_pendingAudioTrack`. `init()` drains this at completion.

---

## VrmAvatarManager Class

### Key Methods

| Method | Purpose |
|--------|---------|
| `init(containerId, onProgress?)` | Load CDN libs, set up Three.js scene, load VRM, start render loop. `onProgress(pct)` called with 0–100 as loading proceeds (20% = CDN ready, 20–100% = model download) |
| `connectAudioTrack(track)` | Build Web Audio analysis pipeline from Agora audio track |
| `disconnectAudio()` | Tear down audio pipeline, remove visibilitychange listener |
| `setAgentState(state)` | Update `agentState` — drives head movement and expressions |
| `dispose()` | Stop render loop, remove canvas, restore placeholder orb |

### Animation Pipeline (per frame in `_animate()`)

1. `vrm.update(delta)` — spring-bone physics (hair, clothing)
2. **Lip-sync** — when `agentState === 'speaking'` and analyser connected:
   - `_computeVisemes(deltaTime)` — maps 5 frequency bands to viseme weights with silence gate, then applies two modulation layers:
     - **Energy envelope** — slow-following average (rises at 6×, decays at 1.5×); ratio of instantaneous energy to envelope creates natural dips during consonants/pauses
     - **Syllable wobble** — ±15% sine at ~7 Hz to simulate natural jaw rhythm
   - `_applyVisemes()` — lerps blend shapes toward target at speed 12.0
   - otherwise `_relaxVisemes()` — fades mouth closed at speed 5.0; resets `_energyEnvelope` and `_speechTime` to 0
3. `_updateBlink()` — state machine: idle → closing (0.06s) → holding (0.04s) → opening (0.1s), random **4–8s** interval. Timer is set on blink **completion** (opening→idle transition), not at blink start.
4. `_updateBreathing()` — sine wave on spine `rotation.x` at 0.8 Hz, amplitude 0.005 rad
5. `_updateHeadMovement()` — state-driven head target, lerp speed 3.0:
   - `idle`: gentle dual-axis sway
   - `listening`: slight attentive tilt
   - `thinking`: slow thoughtful nods
   - `speaking`: energetic sway
6. `_updateExpressions()` — `happy` expression: 0.15 (listening), 0.10 (speaking), 0.0 (others)

### Viseme Frequency Bands

| Band | Viseme | Multiplier | Max cap |
|------|--------|-----------|---------|
| 0–400 Hz | `aa` (open jaw) | 0.6× | 0.55 |
| 400–1000 Hz | `oh` (rounded) | 0.5× | 0.50 |
| 1000–2000 Hz | `ih` (spread) | 0.5× | 0.45 |
| 2000–3500 Hz | `ee` (tight) | 0.45× | 0.40 |
| 3500–5000 Hz | `ou` (pursed) | 0.35× | 0.35 |

Silence gate: if total energy (0–5000 Hz) < 0.10, all weights set to 0. Viseme values are further modulated by the energy envelope and syllable wobble before being applied.

---

## Edge Cases Handled

- **VRM init failure** — isolated in its own try/catch; CDN timeout or model load error degrades gracefully (voice call continues without 3D avatar). Since VRM init now runs first, failure resets `vrmAvatarManager = null` and falls through to normal connection.
- **Avatar loading progress** — `init()` emits 0–100% via `onProgress` callback; `main.js` updates `#loading-text` in the overlay so the user sees live download progress
- **Audio arrives before init** — queued in `_pendingAudioTrack`, drained after model loads
- **Tab backgrounded** — `visibilitychange` listener resumes AudioContext when tab becomes visible
- **AudioContext leak on reconnect** — `connectAudioTrack()` calls `disconnectAudio()` first if a pipeline already exists
- **Render loop after dispose** — `if (!this.renderer) return` guard at top of `_animate()`
- **Stop without disconnectAudio** — `dispose()` cleans up `_visibilityHandler` even if `disconnectAudio()` was not called
- **Animation state on restart** — `dispose()` resets all animation state fields for clean re-init
- **suppressVideoSubscribe not reset on error** — reset in `startConversation()` catch block

---

## Commits

```
8aef2d2  fix: plug visibility handler leak in dispose and handle resume promise rejection
ff54954  feat: polish VRM avatar — restore placeholder on dispose, handle audio context suspend
6de4080  fix: isolate VRM init failure and reset suppressVideoSubscribe on error
6e1c480  feat: integrate VrmAvatarManager into App lifecycle with feature gate
63528bc  fix: reset animation state on dispose and add default switch branch in head movement
0274d6e  feat: add idle animations — blink, breathing, head movement, expressions
2e4028a  fix: guard audioContext null in _computeVisemes to prevent render loop crash
4cf42aa  feat: implement viseme lip-sync driven by Web Audio frequency analysis
9eb5ab5  fix: prevent AudioContext leak on reconnect and improve audio cleanup
3a5dfd4  feat: implement Web Audio analysis pipeline for lip-sync
4dd0da4  fix: clear remoteAudioTrack when agent unpublishes audio
f2b639d  feat: add remote audio track storage and video suppress flag to AgoraManager
d6f8598  fix: null guard in _animate, robust VRM load error handling, fix stale comments
de3163e  feat: load VRM model and start render loop
a46214c  fix: re-apply pixel ratio on resize for HiDPI display changes
8a52846  feat: add Three.js scene with cyberpunk lighting
6db4136  fix: clean up vrm-libs-ready listener on CDN load timeout
4d19408  feat: implement dynamic CDN loading for Three.js + three-vrm
6e99282  feat: add VrmAvatarManager skeleton with isEnabled()
03829e0  feat: add VRM CDN config and script tag placeholder
```
