# VRM Avatar Feature — Development Handoff

**Branch:** `cyberpunk-theme`
**Last completed task:** Task 7 (Web Audio analysis pipeline)
**Remaining:** Tasks 8–11
**Plan file:** `docs/superpowers/plans/2026-03-27-local-3d-vrm-avatar.md`
**Spec file:** `docs/superpowers/specs/2026-03-27-local-3d-vrm-avatar-design.md`

---

## What This Feature Is

A hidden local 3D VRM avatar mode activated via `?avatar=3d` URL parameter. When active:

- The Sentino server-rendered avatar is **disabled** (`enableAvatar: false`) to save bandwidth
- A VRM 3D model is loaded and rendered locally via Three.js + @pixiv/three-vrm
- The Agora remote audio track is tapped and analysed in real-time via Web Audio API
- Frequency data drives VRM viseme blend shapes for lip-sync
- Agent state events drive expressions, head movement, and idle animations

Normal mode (`localhost:3000` without param) is **completely unaffected** — zero code runs from this feature.

---

## Architecture Decisions

### 1. No build step — CDN via dynamic import map injection
Three.js v168+ is ES-module-only. Since this project is vanilla JS (no bundler), we cannot `import` at the top of a classic script. The solution: `_loadDependencies()` dynamically injects a `<script type="importmap">` + a `<script type="module">` at runtime, which loads Three.js, GLTFLoader, VRMLoaderPlugin, and VRMUtils from jsDelivr CDN and exposes them as `window` globals. This fires the `vrm-libs-ready` event when done. Zero performance cost when feature is inactive.

### 2. Audio tap without double playback
`agoraAudioTrack.getMediaStreamTrack()` extracts the underlying browser `MediaStreamTrack`. We wrap it in a `new MediaStream([...])` and feed it into an `AudioContext.createMediaStreamSource()` → `AnalyserNode`. We deliberately **do NOT** connect to `audioContext.destination` — Agora's SDK is already playing audio through the speakers. The analyser sits as a side-channel tap.

### 3. Feature-gated with `suppressVideoSubscribe`
When `?avatar=3d` is active, `main.js` sets `agoraManager.suppressVideoSubscribe = true` before the call starts. This causes `rtcSubscribe()` to skip subscribing to the Sentino video track entirely — the slot is simply not consumed, saving ~1–2 Mbps bandwidth.

### 4. Async init race handled by `_pendingAudioTrack`
The remote audio track can arrive (via `onRemoteAudioReady` callback) before `init()` finishes loading the VRM model. `connectAudioTrack()` detects this (`!this.renderer`) and stores the track in `_pendingAudioTrack`. At the end of `init()`, this is drained and re-passed to `connectAudioTrack()`.

---

## Files Changed So Far

| File | What Changed |
|------|-------------|
| `public/js/core/config.js` | Added `CONFIG.VRM_MODEL_URL` and `CONFIG.VRM_CDN` |
| `public/index.html` | Added `<script src="js/managers/vrmAvatarManager.js">` before `main.js` |
| `public/js/managers/vrmAvatarManager.js` | **New file** — full class, Tasks 1–7 complete |
| `public/js/managers/agoraManager.js` | Added `remoteAudioTrack`, `suppressVideoSubscribe`, `onRemoteAudioReady`; modified `rtcSubscribe()` and `_onUserUnpublished()` |
| `public/assets/avatar.vrm` | **Placeholder file** — needs a real VRM model (see below) |

---

## ⚠️ Critical: VRM Model Missing

`public/assets/avatar.vrm` is currently a 12-byte placeholder text file. CDN download failed during development (SSL error in that environment). The feature **will not render** without a real VRM model.

**To fix:** Download any VRM 1.0-compatible model and replace the file:
```bash
# Option 1: from three-vrm test models (GitHub)
curl -L "https://github.com/pixiv/three-vrm/raw/dev/packages/three-vrm/tests/models/VRM1_Constraint_Twist_Sample.vrm" \
  -o "public/assets/avatar.vrm"

# Option 2: from VRoid Hub (free/CC0 models)
# Visit https://hub.vroid.com/, download a model, export as VRM, rename to avatar.vrm

# Option 3: use a custom URL param instead of the default
# Open http://localhost:3000?avatar=3d&vrm=https://example.com/yourmodel.vrm
```

---

## Current State of `vrmAvatarManager.js`

The class currently has these fully implemented:
- `isEnabled()` / `customModelUrl()` — static URL param detection
- `_loadDependencies()` — CDN loading with importmap injection
- `_setupScene()` — Three.js renderer, camera, cyberpunk lighting, resize observer
- `_loadVRM()` — GLTFLoader + VRMLoaderPlugin, with try/catch error handling
- `_animate()` — rAF loop with null guard + spring bone update
- `init()` — full async orchestration
- `connectAudioTrack()` — Web Audio pipeline (with teardown guard, resume error handling, explicit source storage)
- `disconnectAudio()` — full cleanup including source disconnect

Still stubs (to be implemented in Tasks 8–11):
- `setAgentState()` — currently just stores the value and logs it
- `dispose()` — implemented but missing placeholder restore (Task 11)
- `disconnectAudio()` — implemented but missing `_visibilityHandler` cleanup (Task 11)

---

## Commits Made

```
03829e0  feat: add VRM CDN config and script tag placeholder
6e99282  feat: add VrmAvatarManager skeleton with isEnabled()
4d19408  feat: implement dynamic CDN loading for Three.js + three-vrm
6db4136  fix: clean up vrm-libs-ready listener on CDN load timeout
8a52846  feat: add Three.js scene with cyberpunk lighting
a46214c  fix: re-apply pixel ratio on resize for HiDPI display changes
de3163e  feat: load VRM model and start render loop
d6f8598  fix: null guard in _animate, robust VRM load error handling, fix stale comments
f2b639d  feat: add remote audio track storage and video suppress flag to AgoraManager
4dd0da4  fix: clear remoteAudioTrack when agent unpublishes audio
3a5dfd4  feat: implement Web Audio analysis pipeline for lip-sync
9eb5ab5  fix: prevent AudioContext leak on reconnect and improve audio cleanup
```

---

## Remaining Tasks

### Task 8: Viseme lip-sync

**File:** `public/js/managers/vrmAvatarManager.js`

Add three methods:

**`_computeVisemes()`** — reads `this.frequencyData` (Uint8Array, 128 bins) and maps 5 frequency bands to 5 VRM viseme weights. Uses `this.audioContext.sampleRate / this.analyser.fftSize` to compute bin width dynamically (don't hardcode). The 5 bands and their visemes:
- 0–400 Hz → `aa` (open jaw), multiply by 2.5
- 400–1000 Hz → `oh` (rounded), multiply by 2.0
- 1000–2000 Hz → `ih` (spread), multiply by 2.0
- 2000–3500 Hz → `ee` (tight), multiply by 1.8
- 3500–5000 Hz → `ou` (pursed), multiply by 1.5
- Gate: if total energy (0–5000 Hz average) < 0.05, set all weights to 0 (silence detection)
- Clamp all outputs to [0, 1]

```js
_computeVisemes() {
  if (!this.analyser || !this.frequencyData) {
    return { aa: 0, oh: 0, ih: 0, ee: 0, ou: 0 };
  }
  this.analyser.getByteFrequencyData(this.frequencyData);
  const sampleRate = this.audioContext.sampleRate;
  const binWidth = sampleRate / this.analyser.fftSize;
  const bandEnergy = (freqLow, freqHigh) => {
    const startBin = Math.floor(freqLow / binWidth);
    const endBin = Math.min(Math.floor(freqHigh / binWidth), this.frequencyData.length - 1);
    if (startBin > endBin) return 0;
    let sum = 0;
    for (let i = startBin; i <= endBin; i++) sum += this.frequencyData[i];
    return sum / ((endBin - startBin + 1) * 255);
  };
  const totalEnergy = bandEnergy(0, 5000);
  const gate = totalEnergy > 0.05 ? 1.0 : 0.0;
  return {
    aa: Math.min(1.0, bandEnergy(0, 400) * 2.5 * gate),
    oh: Math.min(1.0, bandEnergy(400, 1000) * 2.0 * gate),
    ih: Math.min(1.0, bandEnergy(1000, 2000) * 2.0 * gate),
    ee: Math.min(1.0, bandEnergy(2000, 3500) * 1.8 * gate),
    ou: Math.min(1.0, bandEnergy(3500, 5000) * 1.5 * gate),
  };
}
```

**`_applyVisemes(visemes, deltaTime)`** — lerp blend shapes toward target at speed 12.0:
```js
_applyVisemes(visemes, deltaTime) {
  if (!this.vrm?.expressionManager) return;
  const speed = 12.0;
  for (const name of ['aa', 'ih', 'ou', 'ee', 'oh']) {
    const current = this.vrm.expressionManager.getValue(name) || 0;
    const next = current + (visemes[name] - current) * Math.min(1, speed * deltaTime);
    this.vrm.expressionManager.setValue(name, next);
  }
}
```

**`_relaxVisemes(deltaTime)`** — fade mouth closed at speed 5.0:
```js
_relaxVisemes(deltaTime) {
  if (!this.vrm?.expressionManager) return;
  const speed = 5.0;
  for (const name of ['aa', 'ih', 'ou', 'ee', 'oh']) {
    const current = this.vrm.expressionManager.getValue(name) || 0;
    if (current > 0.001) {
      this.vrm.expressionManager.setValue(name, current - current * Math.min(1, speed * deltaTime));
    } else {
      this.vrm.expressionManager.setValue(name, 0);
    }
  }
}
```

Wire into `_animate()` — replace the existing `_animate()` method:
```js
_animate() {
  if (!this.renderer) return;
  this.animationId = requestAnimationFrame(() => this._animate());
  const delta = this.clock.getDelta();

  if (this.vrm) {
    this.vrm.update(delta);
    if (this.agentState === 'speaking' && this.analyser) {
      this._applyVisemes(this._computeVisemes(), delta);
    } else {
      this._relaxVisemes(delta);
    }
  }

  this.renderer.render(this.scene, this.camera);
}
```

Commit message: `"feat: implement viseme lip-sync driven by Web Audio frequency analysis"`

---

### Task 9: Idle animations

**File:** `public/js/managers/vrmAvatarManager.js`

Add four methods and update `_animate()`:

**`_updateBlink(deltaTime)`** — state machine with phases: `'idle'` → `'closing'` → `'holding'` → `'opening'` → back to `'idle'`. Uses `this._blinkTimer`, `this._blinkPhase`, `this._blinkProgress`. Timing: close in 0.06s, hold for 0.04s, open in 0.1s. Random interval 2.5–5.5s. Expression name: `'blink'`.

**`_updateBreathing(deltaTime)`** — increment `this._breathPhase += deltaTime * 0.8`, apply `Math.sin(this._breathPhase * Math.PI * 2) * 0.005` to spine bone `rotation.x`. Access bone via `this.vrm.humanoid.getNormalizedBoneNode('spine')`.

**`_updateHeadMovement(deltaTime)`** — increment `this._headSwayPhase += deltaTime`, then set `this._headTarget` based on `this.agentState`:
- `'idle'`: `x = sin(phase*0.3)*0.04`, `y = sin(phase*0.2)*0.06`
- `'listening'`: `x = 0.04`, `y = sin(phase*0.15)*0.03`
- `'thinking'`: `x = sin(phase*0.4)*0.05`, `y = sin(phase*0.1)*0.02`
- `'speaking'`: `x = sin(phase*0.6)*0.03`, `y = sin(phase*0.5)*0.05`

Lerp `this._headCurrent` toward `this._headTarget` at speed 3.0. Apply to `this.vrm.humanoid.getNormalizedBoneNode('head')` `rotation.x` / `rotation.y`.

**`_updateExpressions(deltaTime)`** — lerp `'happy'` expression at speed 2.0 toward:
- `'listening'`: 0.15
- `'speaking'`: 0.10
- all others: 0.0

Wire ALL four into `_animate()`:
```js
// After this.vrm.update(delta) and the lip-sync block, add:
this._updateBlink(delta);
this._updateBreathing(delta);
this._updateHeadMovement(delta);
this._updateExpressions(delta);
```

Commit message: `"feat: add idle animations — blink, breathing, head movement, expressions"`

---

### Task 10: App lifecycle integration

**File:** `public/js/core/main.js`

Four changes to the `App` class:

**1. Constructor** — after `this._diaryPopup = null;` (line ~16), add:
```js
this.vrmAvatarManager = VrmAvatarManager.isEnabled() ? new VrmAvatarManager() : null;
if (this.vrmAvatarManager) console.log('[App] 3D VRM avatar mode enabled');
```

**2. `startConversation()`** — after `const settings = this.controlsManager.getSettings();` (line ~63), add:
```js
if (this.vrmAvatarManager) {
  settings.enableAvatar = false;
  this.agoraManager.suppressVideoSubscribe = true;
}
```
After `await this.agoraManager.initRTM(...)` (line ~84), add:
```js
if (this.vrmAvatarManager) {
  await this.vrmAvatarManager.init('avatar-container');
}
```

**3. `_setupAgentCallbacks()`** — after `this.agoraManager.onAgentLeft = ...` block, add:
```js
this.agoraManager.onRemoteAudioReady = (audioTrack) => {
  if (this.vrmAvatarManager) this.vrmAvatarManager.connectAudioTrack(audioTrack);
};
```
Replace the existing `onAgentState` assignment to also forward state:
```js
this.agoraManager.onAgentState = (state) => {
  this._setAgentState(state);
  this.chatManager.setTyping(state === 'thinking');
  if (this.vrmAvatarManager) this.vrmAvatarManager.setAgentState(state);
};
```

**4. `stopConversation()`** — after `this._stopStatsPolling();` (line ~112), add:
```js
if (this.vrmAvatarManager) {
  this.vrmAvatarManager.disconnectAudio();
  this.vrmAvatarManager.dispose();
  this.vrmAvatarManager = new VrmAvatarManager();
}
this.agoraManager.suppressVideoSubscribe = false;
```

Commit message: `"feat: integrate VrmAvatarManager into App lifecycle with feature gate"`

---

### Task 11: Polish and edge cases

**File:** `public/js/managers/vrmAvatarManager.js`

**1. Restore placeholder on dispose** — in `dispose()`, before `console.log('[VRM] Disposed')`:
```js
const container = document.getElementById('avatar-container');
if (container) {
  const placeholder = container.querySelector('.avatar-placeholder');
  if (placeholder) placeholder.style.display = '';
}
```

**2. Handle AudioContext auto-suspend (tab visibility)** — in `connectAudioTrack()`, after `source.connect(this.analyser);`:
```js
this._visibilityHandler = () => {
  if (document.visibilityState === 'visible' && this.audioContext?.state === 'suspended') {
    this.audioContext.resume();
  }
};
document.addEventListener('visibilitychange', this._visibilityHandler);
```

In `disconnectAudio()`, before `this.analyser = null;`:
```js
if (this._visibilityHandler) {
  document.removeEventListener('visibilitychange', this._visibilityHandler);
  this._visibilityHandler = null;
}
```

Commit message: `"feat: polish VRM avatar — restore placeholder on dispose, handle audio context suspend"`

---

## Verification (full end-to-end)

1. Place a real `.vrm` file at `public/assets/avatar.vrm`
2. `npm run dev` → open `http://localhost:3000?avatar=3d`
3. VRM model should render in container, placeholder orb hidden
4. Click "Start Call" — check Network tab: `POST /api/start` body should have `enable_avatar: false`
5. When agent speaks: mouth should visually move in sync with speech
6. Agent state transitions should change expressions and head movement
7. Click Stop — placeholder orb should return, canvas removed
8. Click Start again — should reinitialise cleanly
9. Open `http://localhost:3000` (no param) — Sentino server avatar should work exactly as before

---

## Key Technical Notes for Remaining Tasks

- **`vrm.expressionManager`** is the API for both visemes and expressions in three-vrm v3. Use `.getValue(name)` and `.setValue(name, weight)`. Expression names for visemes: `'aa'`, `'ih'`, `'ou'`, `'ee'`, `'oh'`. Expression names for face: `'blink'`, `'happy'`, `'angry'`, `'neutral'`.
- **`vrm.humanoid.getNormalizedBoneNode(boneName)`** returns a Three.js `Object3D` whose `.rotation` you can set directly in radians. Bone names: `'head'`, `'spine'`.
- **`vrm.update(delta)`** must be called every frame — it drives spring-bone physics (hair, clothing). It's already in `_animate()`.
- **`this.clock.getDelta()`** returns seconds since last call. The `_animate()` method already calls this and passes `delta` to all animation methods.
- The `agentState` property is already updated by `setAgentState()` — animation methods can just read `this.agentState`.
- All animation methods should guard with `if (!this.vrm?.expressionManager)` or `if (!this.vrm?.humanoid)` — the VRM may not be loaded yet when the first frame fires.
