# Local 3D VRM Avatar — Design Spec

## Context

The Agora Sentino Voice Chat app currently receives avatar video as a server-rendered Agora RTC video track from Sentino. This works but ties avatar rendering to the server. This feature adds a **hidden local 3D avatar** mode that renders a VRM model client-side using Three.js, with lip-sync driven by real-time audio analysis of the Agora remote audio stream. The goal is a polished demo showcasing that Agora's WebRTC audio data can drive local 3D character animation.

## Activation

- URL parameter: `?avatar=3d`
- Optional custom model: `?avatar=3d&vrm=<url>`
- When active, the conversation starts with `enableAvatar: false` (no server-rendered avatar), saving bandwidth
- When inactive, zero code runs — CDN libs are not loaded, no performance impact

## Architecture

### New Files

| File | Purpose |
|------|---------|
| `public/js/managers/vrmAvatarManager.js` | VrmAvatarManager class — scene setup, audio analysis, animation, lifecycle |
| `public/assets/avatar.vrm` | Default VRM model (free-to-use, <10MB) |

### Modified Files

| File | Change |
|------|--------|
| `public/js/managers/agoraManager.js` | Store remote audio track ref, add `onRemoteAudioReady` callback, add `suppressVideoSubscribe` flag |
| `public/js/core/main.js` | Feature gate in constructor, wire VrmAvatarManager into conversation lifecycle, forward agent state |
| `public/js/core/config.js` | Add `CONFIG.VRM_MODEL_URL` and `CONFIG.VRM_CDN` entries |
| `public/index.html` | Add `<script>` tag for `vrmAvatarManager.js` |

### CDN Dependencies (loaded dynamically)

Loaded via dynamic import map injection only when `?avatar=3d` is active:

- `three` @ 0.168.0 — 3D rendering engine
- `three/addons/loaders/GLTFLoader.js` — model loader
- `@pixiv/three-vrm` @ 3.2.0 — VRM model support (blend shapes, spring bones, humanoid)

Loading mechanism: VrmAvatarManager injects a `<script type="importmap">` followed by a `<script type="module">` that imports the libs and exposes them as `window.THREE`, `window.GLTFLoader`, `window.VRMLoaderPlugin`, `window.VRMUtils`. Fires `vrm-libs-ready` event when done. 15-second timeout for error handling.

## VrmAvatarManager Class

### Public API

```js
class VrmAvatarManager {
  static isEnabled()                      // Check URL param
  async init(containerId)                 // Load CDN, create scene, load VRM, start render loop
  connectAudioTrack(agoraAudioTrack)      // Pipe remote audio into Web Audio AnalyserNode
  disconnectAudio()                       // Tear down audio pipeline
  setAgentState(state)                    // 'idle' | 'listening' | 'thinking' | 'speaking'
  dispose()                               // Stop render loop, dispose Three.js resources, remove canvas
}
```

### Internal State

```js
// Three.js
this.scene, this.camera, this.renderer, this.vrm, this.clock

// Audio analysis
this.audioContext, this.analyser, this.frequencyData (Uint8Array, 128 bins)

// Animation
this.agentState        // current agent state
this._blinkTimer       // countdown to next blink
this._headTarget       // target head rotation {x, y}
this._headCurrent      // current head rotation (lerped)
this._breathPhase      // breathing oscillator phase
```

## Audio Analysis Pipeline

### Step 1: Capture Agora Remote Audio

In `agoraManager.js`, after subscribing to remote audio:

```js
// Store reference (currently discarded after play())
this.remoteAudioTrack = user.audioTrack;

// Fire callback
if (this.onRemoteAudioReady) this.onRemoteAudioReady(user.audioTrack);
```

### Step 2: Web Audio API Setup

```js
connectAudioTrack(agoraAudioTrack) {
  const mediaStreamTrack = agoraAudioTrack.getMediaStreamTrack();
  const mediaStream = new MediaStream([mediaStreamTrack]);

  this.audioContext = new AudioContext();
  const source = this.audioContext.createMediaStreamSource(mediaStream);

  this.analyser = this.audioContext.createAnalyser();
  this.analyser.fftSize = 256;              // 128 frequency bins
  this.analyser.smoothingTimeConstant = 0.8;

  source.connect(this.analyser);
  // NOT connected to audioContext.destination — Agora handles playback

  this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);
}
```

### Step 3: Per-Frame Frequency Sampling

Each animation frame calls `this.analyser.getByteFrequencyData(this.frequencyData)` to fill the 128-bin array (0-255 per bin).

## Viseme Mapping

Split frequency spectrum into 5 bands, map each to a VRM viseme blend shape. Bin width depends on `audioContext.sampleRate` and `fftSize=256`.

| Band | Frequency Range | Primary Viseme | Mouth Shape |
|------|----------------|----------------|-------------|
| Low | 0–400 Hz | `aa` | Open jaw |
| Low-mid | 400–1000 Hz | `oh` | Rounded |
| Mid | 1000–2000 Hz | `ih` | Spread |
| High-mid | 2000–3500 Hz | `ee` | Tight spread |
| High | 3500–5000 Hz | `ou` | Pursed |

### Algorithm

```js
_computeVisemes() {
  const data = this.frequencyData;
  const binWidth = this.audioContext.sampleRate / this.analyser.fftSize;

  const bandEnergy = (freqLow, freqHigh) => {
    const startBin = Math.floor(freqLow / binWidth);
    const endBin = Math.min(Math.floor(freqHigh / binWidth), data.length - 1);
    let sum = 0;
    for (let i = startBin; i <= endBin; i++) sum += data[i];
    return sum / ((endBin - startBin + 1) * 255);  // normalize 0–1
  };

  const totalEnergy = bandEnergy(0, 5000);
  const gate = totalEnergy > 0.05 ? 1.0 : 0.0;  // silence gate

  return {
    aa: Math.min(1.0, bandEnergy(0, 400) * 2.5 * gate),
    oh: Math.min(1.0, bandEnergy(400, 1000) * 2.0 * gate),
    ih: Math.min(1.0, bandEnergy(1000, 2000) * 2.0 * gate),
    ee: Math.min(1.0, bandEnergy(2000, 3500) * 1.8 * gate),
    ou: Math.min(1.0, bandEnergy(3500, 5000) * 1.5 * gate),
  };
}
```

### Smoothing

Viseme weights are lerped toward target each frame to avoid jitter:

```js
_applyVisemes(visemes, deltaTime) {
  const speed = 12.0;  // fast but smooth
  for (const name of ['aa', 'ih', 'ou', 'ee', 'oh']) {
    const current = this.vrm.expressionManager.getValue(name) || 0;
    const target = visemes[name];
    const next = current + (target - current) * Math.min(1, speed * deltaTime);
    this.vrm.expressionManager.setValue(name, next);
  }
}
```

When agent is not speaking, visemes relax to 0 at a slower rate (speed=5).

## Animation System

### Render Loop

```js
_animate() {
  this.animationId = requestAnimationFrame(() => this._animate());
  const delta = this.clock.getDelta();

  this.vrm.update(delta);                    // Spring bones (hair/clothing physics)

  if (this.agentState === 'speaking' && this.analyser) {
    this.analyser.getByteFrequencyData(this.frequencyData);
    this._applyVisemes(this._computeVisemes(), delta);
  } else {
    this._relaxVisemes(delta);
  }

  this._updateBlink(delta);
  this._updateHeadMovement(delta);
  this._updateBreathing(delta);
  this._updateExpressions(delta);

  this.renderer.render(this.scene, this.camera);
}
```

### Eye Blink

- Random interval: 2.5–5.5 seconds
- Blink animation: ramp weight to 1.0 over 0.06s, hold 0.04s, ramp down over 0.1s
- Uses `vrm.expressionManager.setValue('blink', weight)`

### Breathing

- Continuous sine wave on spine bone rotation.x at ~0.8Hz
- Amplitude: ~0.005 radians (subtle)

### Head Movement

State-driven patterns applied to the VRM `head` bone via `vrm.humanoid.getNormalizedBoneNode('head')`:

| State | Movement |
|-------|----------|
| `idle` | Slow gentle sinusoidal sway |
| `listening` | Slight tilt toward user (fixed direction) |
| `thinking` | Small slow nods |
| `speaking` | Slight movement synced to overall audio energy |

All movements lerped for smooth transitions.

### State-Driven Expressions

| State | Expression | Weight |
|-------|-----------|--------|
| `idle` | neutral | 0 (all reset) |
| `listening` | `happy` | 0.15 (attentive) |
| `thinking` | `angry` | 0.1 (focused look) |
| `speaking` | `happy` | 0.1 + viseme-driven |

Transitions lerp over ~0.3 seconds.

## Three.js Scene Setup

### Renderer

- `WebGLRenderer` with `alpha: true` (transparent background — existing CSS glows show through)
- `antialias: true`, pixel ratio capped at 2
- ACES Filmic tone mapping, sRGB color space
- Canvas positioned absolute inside `#avatar-container`

### Camera

- `PerspectiveCamera` with narrow FOV (20deg) for portrait head-and-shoulders framing
- Position: `(0, 1.35, 2.5)` looking at `(0, 1.25, 0)` (neck area)

### Lighting (Cyberpunk Three-Point)

| Light | Color | Direction | Intensity |
|-------|-------|-----------|-----------|
| Key | Cyan #00C8D8 | Upper-right | 1.8 |
| Fill | Magenta #8B2FC9 | Left | 0.8 |
| Rim | Lime #88CC00 | Behind | 0.6 |
| Ambient | Dark blue #111122 | Omnidirectional | 0.3 |

Matches existing cyberpunk theme colors used for CSS glow effects.

### Resize Handling

`ResizeObserver` on container updates camera aspect ratio and renderer size.

## Integration with Existing Code

### main.js — App Class

```js
// Constructor
this.vrmAvatarManager = null;
if (VrmAvatarManager.isEnabled()) {
  this.vrmAvatarManager = new VrmAvatarManager();
}

// startConversation()
if (this.vrmAvatarManager) {
  settings.enableAvatar = false;
  this.agoraManager.suppressVideoSubscribe = true;
}
// ... after RTC join:
if (this.vrmAvatarManager) {
  await this.vrmAvatarManager.init('avatar-container');
}

// Wire callbacks
this.agoraManager.onRemoteAudioReady = (audioTrack) => {
  if (this.vrmAvatarManager) this.vrmAvatarManager.connectAudioTrack(audioTrack);
};
// Forward agent state
if (this.vrmAvatarManager) this.vrmAvatarManager.setAgentState(state);

// stopConversation()
if (this.vrmAvatarManager) {
  this.vrmAvatarManager.disconnectAudio();
  this.vrmAvatarManager.dispose();
}
```

### agoraManager.js

```js
// In rtcSubscribe(), audio branch:
this.remoteAudioTrack = user.audioTrack;
if (this.onRemoteAudioReady) this.onRemoteAudioReady(user.audioTrack);

// In rtcSubscribe(), video branch:
if (mediaType === 'video' && this.suppressVideoSubscribe) return;
```

## Edge Cases

- **AudioContext suspension**: Created after user clicks "Start Call" (user gesture), so auto-play policy is satisfied. Resume explicitly if suspended.
- **Audio track timing**: If remote audio arrives before VRM init completes, queue the track and connect after init.
- **Browser support**: Import maps require Chrome 89+, Safari 16.4+, Firefox 108+. Acceptable for a demo.
- **VRM model size**: Keep under 10MB for fast load. Show loading indicator during model fetch.
- **Performance**: Monitor FPS. Skip spring bone updates if below 30fps.

## Verification Plan

1. Open `http://localhost:3000?avatar=3d` — confirm VRM model loads and renders in the container
2. Click "Start Call" — confirm `enableAvatar: false` is sent (check network tab)
3. When agent speaks — confirm lip-sync visemes animate the mouth
4. Observe idle behaviors — blinks, breathing, head sway should be visible
5. Check agent state transitions — expression changes when listening vs thinking vs speaking
6. Stop call — confirm Three.js resources are disposed, canvas removed
7. Open `http://localhost:3000` (no param) — confirm normal server avatar flow is unaffected
8. Test `?avatar=3d&vrm=<custom-url>` — confirm custom model loads
