# Local 3D VRM Avatar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a hidden `?avatar=3d` mode that renders a local VRM 3D avatar with audio-driven lip-sync instead of the Sentino server-rendered video.

**Architecture:** A new `VrmAvatarManager` class handles all 3D rendering (Three.js + three-vrm), audio analysis (Web Audio API), and animation. It is instantiated in `App` only when the URL param is present, so there is zero impact on the normal code path. Agora's remote audio track is tapped via `getMediaStreamTrack()` and piped into an `AnalyserNode` for real-time frequency data that drives VRM viseme blend shapes.

**Tech Stack:** Three.js r168 (CDN), @pixiv/three-vrm v3 (CDN), Web Audio API, Agora RTC Web SDK 4.x (existing), Vanilla JS (no build step).

**Spec:** `docs/superpowers/specs/2026-03-27-local-3d-vrm-avatar-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `public/js/managers/vrmAvatarManager.js` | **Create** | All VRM rendering, audio analysis, animation |
| `public/assets/avatar.vrm` | **Create** | Default VRM model file |
| `public/js/core/config.js` | **Modify** | Add `CONFIG.VRM_CDN` and `CONFIG.VRM_MODEL_URL` |
| `public/index.html` | **Modify** | Add `<script>` tag for vrmAvatarManager.js |
| `public/js/managers/agoraManager.js` | **Modify** | Store remote audio track, callbacks, suppress video flag |
| `public/js/core/main.js` | **Modify** | Feature gate, VRM manager lifecycle, agent state forwarding |

---

## Task 1: Add VRM config and script tag

**Files:**
- Modify: `public/js/core/config.js` (end of CONFIG object, line 27)
- Modify: `public/index.html` (scripts section, line 343)

- [ ] **Step 1: Add VRM_CDN and VRM_MODEL_URL to CONFIG in `public/js/core/config.js`**

  Replace the closing `};` of CONFIG (line 27) with:
  ```js
    VRM_MODEL_URL: '/assets/avatar.vrm',
    VRM_CDN: {
      THREE: 'https://cdn.jsdelivr.net/npm/three@0.168.0/build/three.module.js',
      THREE_ADDONS: 'https://cdn.jsdelivr.net/npm/three@0.168.0/examples/jsm/',
      THREE_VRM: 'https://cdn.jsdelivr.net/npm/@pixiv/three-vrm@3.2.0/lib/three-vrm.module.js',
    },
  };
  ```

- [ ] **Step 2: Add script tag to `public/index.html`**

  After line 342 (`<script src="js/managers/agoraManager.js"></script>`), add:
  ```html
  <script src="js/managers/vrmAvatarManager.js"></script>
  ```
  It must appear before `main.js` (line 344).

- [ ] **Step 3: Verify config is accessible**

  Open `http://localhost:3000` in browser, open console, run:
  ```js
  CONFIG.VRM_MODEL_URL   // should log '/assets/avatar.vrm'
  CONFIG.VRM_CDN.THREE   // should log the CDN URL
  ```

- [ ] **Step 4: Commit**
  ```bash
  git add public/js/core/config.js public/index.html
  git commit -m "feat: add VRM CDN config and script tag placeholder"
  ```

---

## Task 2: VrmAvatarManager class skeleton

**Files:**
- Create: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Create the file with class skeleton**

  Create `public/js/managers/vrmAvatarManager.js`:
  ```js
  // vrmAvatarManager.js — Local 3D VRM avatar rendering with audio-driven lip-sync.
  // Activated via ?avatar=3d URL parameter. Zero impact when param is absent.

  class VrmAvatarManager {
    constructor() {
      // Three.js
      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.vrm = null;
      this.clock = null;
      this.animationId = null;
      this._resizeObserver = null;

      // Web Audio
      this.audioContext = null;
      this.analyser = null;
      this.frequencyData = null;
      this._pendingAudioTrack = null; // queued if audio arrives before init completes

      // Agent state
      this.agentState = 'idle'; // 'idle' | 'listening' | 'thinking' | 'speaking'

      // Animation state
      this._blinkTimer = 3.0;
      this._blinkPhase = 'idle'; // 'idle' | 'closing' | 'holding' | 'opening'
      this._blinkProgress = 0;
      this._breathPhase = 0;
      this._headTarget = { x: 0, y: 0 };
      this._headCurrent = { x: 0, y: 0 };
      this._headSwayPhase = 0;
      this._targetExpression = 'neutral';
    }

    // Returns true if ?avatar=3d is present in the URL
    static isEnabled() {
      return new URLSearchParams(window.location.search).get('avatar') === '3d';
    }

    // Returns custom VRM URL from ?vrm=<url> param, or null
    static customModelUrl() {
      return new URLSearchParams(window.location.search).get('vrm') || null;
    }

    // Initialise scene, load model, start render loop.
    // containerId: the DOM id of the container element (e.g. 'avatar-container')
    async init(containerId) {
      console.log('[VRM] Initialising local 3D avatar');
      // stubbed — implemented in later tasks
    }

    // Pipe an Agora remote audio track into Web Audio for lip-sync analysis.
    connectAudioTrack(agoraAudioTrack) {
      // stubbed — implemented in Task 5
      this._pendingAudioTrack = agoraAudioTrack;
    }

    // Tear down the Web Audio pipeline.
    disconnectAudio() {
      // stubbed — implemented in Task 5
    }

    // Drive expressions and head movement based on agent state.
    setAgentState(state) {
      this.agentState = state;
      console.log('[VRM] Agent state:', state);
    }

    // Stop render loop and remove canvas.
    dispose() {
      if (this.animationId) {
        cancelAnimationFrame(this.animationId);
        this.animationId = null;
      }
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this.renderer) {
        this.renderer.domElement.remove();
        this.renderer.dispose();
        this.renderer = null;
      }
      this.vrm = null;
      this.scene = null;
      this.camera = null;
      this.clock = null;
      console.log('[VRM] Disposed');
    }
  }
  ```

- [ ] **Step 2: Verify class loads without errors**

  Open `http://localhost:3000`, open console, run:
  ```js
  VrmAvatarManager.isEnabled()   // false (no param)
  ```
  Open `http://localhost:3000?avatar=3d`, run:
  ```js
  VrmAvatarManager.isEnabled()   // true
  ```

- [ ] **Step 3: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: add VrmAvatarManager skeleton with isEnabled()"
  ```

---

## Task 3: Dynamic CDN library loading

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Add `_loadDependencies()` method to VrmAvatarManager**

  Add this method inside the class, before `init()`:
  ```js
  // Dynamically inject Three.js + three-vrm via import map + module script.
  // Exposes window.THREE, window.GLTFLoader, window.VRMLoaderPlugin, window.VRMUtils.
  _loadDependencies() {
    return new Promise((resolve, reject) => {
      // If already loaded (e.g. second init call), resolve immediately
      if (window.THREE && window.VRMLoaderPlugin) {
        resolve();
        return;
      }

      // Inject importmap — must come before any module script
      const importMap = document.createElement('script');
      importMap.type = 'importmap';
      importMap.textContent = JSON.stringify({
        imports: {
          'three': CONFIG.VRM_CDN.THREE,
          'three/addons/': CONFIG.VRM_CDN.THREE_ADDONS,
          '@pixiv/three-vrm': CONFIG.VRM_CDN.THREE_VRM,
        },
      });
      document.head.appendChild(importMap);

      // Inject module that imports libs and attaches them to window globals
      const loaderScript = document.createElement('script');
      loaderScript.type = 'module';
      loaderScript.textContent = `
        import * as THREE from 'three';
        import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
        import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
        window.THREE = THREE;
        window.GLTFLoader = GLTFLoader;
        window.VRMLoaderPlugin = VRMLoaderPlugin;
        window.VRMUtils = VRMUtils;
        window.dispatchEvent(new Event('vrm-libs-ready'));
      `;
      document.head.appendChild(loaderScript);

      const timeout = setTimeout(() => {
        reject(new Error('[VRM] CDN libraries failed to load within 15 seconds'));
      }, 15000);

      window.addEventListener('vrm-libs-ready', () => {
        clearTimeout(timeout);
        console.log('[VRM] CDN libraries loaded');
        resolve();
      }, { once: true });
    });
  }
  ```

- [ ] **Step 2: Call `_loadDependencies()` from `init()`**

  Replace the stub body of `init()` with:
  ```js
  async init(containerId) {
    console.log('[VRM] Initialising local 3D avatar');
    await this._loadDependencies();
    console.log('[VRM] Dependencies ready — scene setup next');
    // rest implemented in Task 4
  }
  ```

- [ ] **Step 3: Verify CDN loads**

  Open `http://localhost:3000?avatar=3d`, run in console:
  ```js
  const mgr = new VrmAvatarManager();
  await mgr.init('avatar-container');
  // Should log: [VRM] CDN libraries loaded
  // Should log: [VRM] Dependencies ready — scene setup next
  window.THREE?.REVISION   // should print e.g. '168'
  window.VRMLoaderPlugin   // should print the class constructor
  ```

- [ ] **Step 4: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: implement dynamic CDN loading for Three.js + three-vrm"
  ```

---

## Task 4: Three.js scene setup

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Add `_setupScene()` method**

  Add this method inside the class, after `_loadDependencies()`:
  ```js
  _setupScene(container) {
    const { THREE } = window;

    // Renderer — transparent background so CSS glows show through
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    // Canvas sits on top of the placeholder orb, behind UI elements
    const canvas = this.renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.zIndex = '1';
    container.appendChild(canvas);

    // Hide placeholder text/orb while VRM is showing
    const placeholder = container.querySelector('.avatar-placeholder');
    if (placeholder) placeholder.style.display = 'none';

    // Camera — narrow FOV for portrait head-and-shoulders framing
    this.camera = new THREE.PerspectiveCamera(
      20,
      container.clientWidth / container.clientHeight,
      0.1,
      20
    );
    this.camera.position.set(0, 1.35, 2.5);
    this.camera.lookAt(0, 1.25, 0);

    // Scene
    this.scene = new THREE.Scene();

    // Cyberpunk three-point lighting (matches app theme colours)
    const keyLight = new THREE.DirectionalLight(0x00c8d8, 1.8); // cyan
    keyLight.position.set(2, 3, 2);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x8b2fc9, 0.8); // magenta
    fillLight.position.set(-2, 1, 1);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x88cc00, 0.6); // lime
    rimLight.position.set(0, 2, -2);
    this.scene.add(rimLight);

    const ambient = new THREE.AmbientLight(0x111122, 0.3); // deep blue ambient
    this.scene.add(ambient);

    // Clock for delta time
    this.clock = new THREE.Clock();

    // Responsive resize
    this._resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
    this._resizeObserver.observe(container);

    console.log('[VRM] Scene set up');
  }
  ```

- [ ] **Step 2: Call `_setupScene()` from `init()` after dependencies load**

  Replace `init()` body:
  ```js
  async init(containerId) {
    console.log('[VRM] Initialising local 3D avatar');
    await this._loadDependencies();

    const container = document.getElementById(containerId);
    if (!container) throw new Error(`[VRM] Container #${containerId} not found`);

    this._setupScene(container);
    console.log('[VRM] Ready — awaiting VRM model load');
    // model loading in Task 5
  }
  ```

- [ ] **Step 3: Verify scene renders (empty black canvas)**

  Open `http://localhost:3000?avatar=3d`, run:
  ```js
  const mgr = new VrmAvatarManager();
  await mgr.init('avatar-container');
  // Canvas should appear in avatar-container, placeholder orb should be hidden
  // renderer renders a single black frame
  mgr.renderer.render(mgr.scene, mgr.camera);
  ```
  Inspect `#avatar-container` in DevTools — should contain a `<canvas>` element.

- [ ] **Step 4: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: add Three.js scene with cyberpunk lighting"
  ```

---

## Task 5: VRM model loading and render loop

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`
- Add: `public/assets/avatar.vrm` (download separately — see step 1)

- [ ] **Step 1: Download a free VRM model**

  Download the official three-vrm sample model and place it at `public/assets/avatar.vrm`.
  One option — run in terminal:
  ```bash
  curl -L "https://github.com/pixiv/three-vrm/raw/dev/packages/three-vrm/tests/models/VRM1_Constraint_Twist_Sample.vrm" \
    -o "public/assets/avatar.vrm"
  ```
  Alternatively download any VRM 1.0-compatible model from VRoid Hub (free/CC0) and rename it `avatar.vrm`.

- [ ] **Step 2: Add `_loadVRM()` method**

  Add after `_setupScene()`:
  ```js
  _loadVRM(url) {
    return new Promise((resolve, reject) => {
      const { GLTFLoader, VRMLoaderPlugin, VRMUtils } = window;
      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));

      loader.load(
        url,
        (gltf) => {
          const vrm = gltf.userData.vrm;
          if (!vrm) {
            reject(new Error('[VRM] Loaded file is not a VRM model'));
            return;
          }
          VRMUtils.removeUnnecessaryJoints(vrm.scene);
          VRMUtils.removeUnnecessaryVertices(vrm.scene);
          // VRM models face +Z by default; rotate to face camera (-Z)
          vrm.scene.rotation.y = Math.PI;
          this.scene.add(vrm.scene);
          this.vrm = vrm;
          console.log('[VRM] Model loaded');
          resolve(vrm);
        },
        (progress) => {
          if (progress.total > 0) {
            const pct = Math.round((progress.loaded / progress.total) * 100);
            console.log(`[VRM] Loading model: ${pct}%`);
          }
        },
        (err) => reject(new Error('[VRM] Model load failed: ' + err.message))
      );
    });
  }
  ```

- [ ] **Step 3: Add `_animate()` method (basic render loop, no animations yet)**

  Add after `_loadVRM()`:
  ```js
  _animate() {
    this.animationId = requestAnimationFrame(() => this._animate());
    const delta = this.clock.getDelta();

    if (this.vrm) {
      this.vrm.update(delta); // spring bones (hair/clothing physics)
    }

    this.renderer.render(this.scene, this.camera);
  }
  ```

- [ ] **Step 4: Wire `_loadVRM()` and `_animate()` into `init()`**

  Replace `init()` body:
  ```js
  async init(containerId) {
    console.log('[VRM] Initialising local 3D avatar');
    await this._loadDependencies();

    const container = document.getElementById(containerId);
    if (!container) throw new Error(`[VRM] Container #${containerId} not found`);

    this._setupScene(container);

    const modelUrl = VrmAvatarManager.customModelUrl() || CONFIG.VRM_MODEL_URL;
    await this._loadVRM(modelUrl);

    this._animate();
    console.log('[VRM] Render loop started');

    // Connect queued audio track if one arrived before init completed
    if (this._pendingAudioTrack) {
      this.connectAudioTrack(this._pendingAudioTrack);
      this._pendingAudioTrack = null;
    }
  }
  ```

- [ ] **Step 5: Verify model renders**

  Open `http://localhost:3000?avatar=3d`, run in console:
  ```js
  const mgr = new VrmAvatarManager();
  await mgr.init('avatar-container');
  // VRM model should be visible in the browser, rotating slowly with spring bones
  // Check: mgr.vrm !== null
  ```
  You should see the 3D model rendered in the avatar container with cyberpunk lighting.

- [ ] **Step 6: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js public/assets/avatar.vrm
  git commit -m "feat: load VRM model and start render loop"
  ```

---

## Task 6: Agora manager modifications

**Files:**
- Modify: `public/js/managers/agoraManager.js`

- [ ] **Step 1: Add `suppressVideoSubscribe` and `onRemoteAudioReady` to constructor**

  In the `constructor()` of `AgoraManager`, after line 19 (`this.onAgentLeft = null;`), add:
  ```js
  this.onRemoteAudioReady = null; // (audioTrack) => void — fired when remote audio subscribed
  this.suppressVideoSubscribe = false; // set true in 3D avatar mode
  this.remoteAudioTrack = null;
  ```

- [ ] **Step 2: Modify `rtcSubscribe()` to store audio track, fire callback, and respect video suppress flag**

  Replace the entire `rtcSubscribe()` method (lines 120-132):
  ```js
  async rtcSubscribe(user, mediaType) {
    if (mediaType === 'audio') {
      await this.rtcClient.subscribe(user, mediaType);
      user.audioTrack.play();
      this.remoteAudioTrack = user.audioTrack;
      if (this.onRemoteAudioReady) this.onRemoteAudioReady(user.audioTrack);
    }

    if (mediaType === 'video') {
      if (this.suppressVideoSubscribe) {
        console.log('[RTC] Video subscription suppressed (3D avatar mode)');
        return;
      }
      await this.rtcClient.subscribe(user, mediaType);
      const container = document.getElementById('avatar-container');
      if (container) user.videoTrack.play(container);
    }
  }
  ```

- [ ] **Step 3: Clear `remoteAudioTrack` on `leaveChannel()`**

  In `leaveChannel()`, after `this.agentUid = null;` (line 110), add:
  ```js
  this.remoteAudioTrack = null;
  ```

- [ ] **Step 4: Verify in console (normal mode — no regression)**

  Open `http://localhost:3000` (no `?avatar=3d`), start a call. In console check:
  ```js
  app.agoraManager.suppressVideoSubscribe  // false
  // Server avatar should still work normally
  ```

- [ ] **Step 5: Commit**
  ```bash
  git add public/js/managers/agoraManager.js
  git commit -m "feat: add remote audio track storage and video suppress flag to AgoraManager"
  ```

---

## Task 7: Web Audio analysis pipeline

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Implement `connectAudioTrack()`**

  Replace the stub `connectAudioTrack()` method:
  ```js
  connectAudioTrack(agoraAudioTrack) {
    if (!agoraAudioTrack) return;

    // If VRM not yet initialised, queue for later (handled in init())
    if (!this.renderer) {
      this._pendingAudioTrack = agoraAudioTrack;
      return;
    }

    try {
      const mediaStreamTrack = agoraAudioTrack.getMediaStreamTrack();
      const mediaStream = new MediaStream([mediaStreamTrack]);

      this.audioContext = new AudioContext();
      // Resume in case browser auto-suspended it
      if (this.audioContext.state === 'suspended') {
        this.audioContext.resume();
      }

      const source = this.audioContext.createMediaStreamSource(mediaStream);

      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;               // 128 frequency bins
      this.analyser.smoothingTimeConstant = 0.8; // smooth between frames

      // Connect source → analyser only (NOT to destination — Agora handles playback)
      source.connect(this.analyser);

      this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount); // length 128
      console.log('[VRM] Audio analysis pipeline connected. Sample rate:', this.audioContext.sampleRate);
    } catch (err) {
      console.warn('[VRM] Failed to connect audio track:', err);
    }
  }
  ```

- [ ] **Step 2: Implement `disconnectAudio()`**

  Replace the stub `disconnectAudio()` method:
  ```js
  disconnectAudio() {
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    this.analyser = null;
    this.frequencyData = null;
    this._pendingAudioTrack = null;
    console.log('[VRM] Audio pipeline disconnected');
  }
  ```

- [ ] **Step 3: Verify audio pipeline (manual test)**

  With a running call in `?avatar=3d` mode, in console:
  ```js
  app.vrmAvatarManager.analyser !== null          // true after agent joins
  app.vrmAvatarManager.audioContext.state         // 'running'
  app.vrmAvatarManager.audioContext.sampleRate    // 44100 or 48000
  // Manually sample frequency data while agent speaks:
  const data = new Uint8Array(128);
  app.vrmAvatarManager.analyser.getByteFrequencyData(data);
  Math.max(...data)    // should be > 0 when agent is speaking
  ```

- [ ] **Step 4: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: implement Web Audio analysis pipeline for lip-sync"
  ```

---

## Task 8: Viseme lip-sync

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Add `_computeVisemes()` method**

  Add after `disconnectAudio()`:
  ```js
  // Map frequency spectrum to 5 VRM viseme weights. Returns object with keys aa, oh, ih, ee, ou.
  _computeVisemes() {
    if (!this.analyser || !this.frequencyData) {
      return { aa: 0, oh: 0, ih: 0, ee: 0, ou: 0 };
    }

    this.analyser.getByteFrequencyData(this.frequencyData);

    const sampleRate = this.audioContext.sampleRate;
    const binWidth = sampleRate / this.analyser.fftSize; // Hz per bin

    // Average energy in a frequency band, normalised 0–1
    const bandEnergy = (freqLow, freqHigh) => {
      const startBin = Math.floor(freqLow / binWidth);
      const endBin = Math.min(Math.floor(freqHigh / binWidth), this.frequencyData.length - 1);
      if (startBin > endBin) return 0;
      let sum = 0;
      for (let i = startBin; i <= endBin; i++) sum += this.frequencyData[i];
      return sum / ((endBin - startBin + 1) * 255);
    };

    // Silence gate — skip viseme update if overall energy is very low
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

- [ ] **Step 2: Add `_applyVisemes()` and `_relaxVisemes()` methods**

  Add after `_computeVisemes()`:
  ```js
  // Lerp viseme blend shapes toward target weights for smooth animation
  _applyVisemes(visemes, deltaTime) {
    if (!this.vrm?.expressionManager) return;
    const speed = 12.0; // fast tracking for responsive lip-sync
    for (const name of ['aa', 'ih', 'ou', 'ee', 'oh']) {
      const current = this.vrm.expressionManager.getValue(name) || 0;
      const next = current + (visemes[name] - current) * Math.min(1, speed * deltaTime);
      this.vrm.expressionManager.setValue(name, next);
    }
  }

  // Relax mouth to closed when not speaking
  _relaxVisemes(deltaTime) {
    if (!this.vrm?.expressionManager) return;
    const speed = 5.0; // slower close than open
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

- [ ] **Step 3: Wire viseme updates into `_animate()`**

  Replace the current `_animate()` method:
  ```js
  _animate() {
    this.animationId = requestAnimationFrame(() => this._animate());
    const delta = this.clock.getDelta();

    if (this.vrm) {
      this.vrm.update(delta); // spring bones

      // Lip-sync: only when speaking and audio pipeline is ready
      if (this.agentState === 'speaking' && this.analyser) {
        this._applyVisemes(this._computeVisemes(), delta);
      } else {
        this._relaxVisemes(delta);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
  ```

- [ ] **Step 4: Verify lip-sync visually**

  Start a call in `?avatar=3d` mode and have the agent speak. The avatar's mouth should open and close in rough sync with the speech. In console, you can also check:
  ```js
  // While agent is speaking, this should show non-zero values:
  app.vrmAvatarManager._computeVisemes()
  // e.g. { aa: 0.42, oh: 0.18, ih: 0.31, ee: 0.09, ou: 0.05 }
  ```

- [ ] **Step 5: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: implement viseme lip-sync driven by Web Audio frequency analysis"
  ```

---

## Task 9: Idle animations (blink, breathing, head movement, expressions)

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Add `_updateBlink()` method**

  Add after `_relaxVisemes()`:
  ```js
  _updateBlink(deltaTime) {
    if (!this.vrm?.expressionManager) return;

    if (this._blinkPhase === 'idle') {
      this._blinkTimer -= deltaTime;
      if (this._blinkTimer <= 0) {
        this._blinkPhase = 'closing';
        this._blinkProgress = 0;
        this._blinkTimer = 2.5 + Math.random() * 3.0; // next blink in 2.5–5.5s
      }
    } else if (this._blinkPhase === 'closing') {
      this._blinkProgress += deltaTime / 0.06; // close in 0.06s
      if (this._blinkProgress >= 1) {
        this._blinkProgress = 1;
        this._blinkPhase = 'holding';
        this._blinkTimer = 0.04; // hold for 0.04s
      }
      this.vrm.expressionManager.setValue('blink', this._blinkProgress);
    } else if (this._blinkPhase === 'holding') {
      this._blinkTimer -= deltaTime;
      if (this._blinkTimer <= 0) {
        this._blinkPhase = 'opening';
        this._blinkProgress = 1;
      }
    } else if (this._blinkPhase === 'opening') {
      this._blinkProgress -= deltaTime / 0.1; // open in 0.1s
      if (this._blinkProgress <= 0) {
        this._blinkProgress = 0;
        this._blinkPhase = 'idle';
      }
      this.vrm.expressionManager.setValue('blink', this._blinkProgress);
    }
  }
  ```

- [ ] **Step 2: Add `_updateBreathing()` method**

  Add after `_updateBlink()`:
  ```js
  _updateBreathing(deltaTime) {
    if (!this.vrm?.humanoid) return;
    this._breathPhase += deltaTime * 0.8; // ~0.8 Hz breathing rate
    const breath = Math.sin(this._breathPhase * Math.PI * 2) * 0.005;
    const spineNode = this.vrm.humanoid.getNormalizedBoneNode('spine');
    if (spineNode) spineNode.rotation.x = breath;
  }
  ```

- [ ] **Step 3: Add `_updateHeadMovement()` method**

  Add after `_updateBreathing()`:
  ```js
  _updateHeadMovement(deltaTime) {
    if (!this.vrm?.humanoid) return;

    this._headSwayPhase += deltaTime;

    // State-driven head target
    switch (this.agentState) {
      case 'idle':
        // Slow gentle sinusoidal sway
        this._headTarget.x = Math.sin(this._headSwayPhase * 0.3) * 0.04;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.2) * 0.06;
        break;
      case 'listening':
        // Slight attentive tilt
        this._headTarget.x = 0.04;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.15) * 0.03;
        break;
      case 'thinking':
        // Slow thoughtful nods
        this._headTarget.x = Math.sin(this._headSwayPhase * 0.4) * 0.05;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.1) * 0.02;
        break;
      case 'speaking':
        // Animated, energetic sway
        this._headTarget.x = Math.sin(this._headSwayPhase * 0.6) * 0.03;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.5) * 0.05;
        break;
    }

    // Smooth current toward target
    const speed = 3.0;
    this._headCurrent.x += (this._headTarget.x - this._headCurrent.x) * Math.min(1, speed * deltaTime);
    this._headCurrent.y += (this._headTarget.y - this._headCurrent.y) * Math.min(1, speed * deltaTime);

    const headNode = this.vrm.humanoid.getNormalizedBoneNode('head');
    if (headNode) {
      headNode.rotation.x = this._headCurrent.x;
      headNode.rotation.y = this._headCurrent.y;
    }
  }
  ```

- [ ] **Step 4: Add `_updateExpressions()` method**

  Add after `_updateHeadMovement()`:
  ```js
  _updateExpressions(deltaTime) {
    if (!this.vrm?.expressionManager) return;

    // Determine target expression weight for 'happy' by state
    let happyTarget = 0;
    switch (this.agentState) {
      case 'listening': happyTarget = 0.15; break;
      case 'speaking':  happyTarget = 0.10; break;
      default:          happyTarget = 0;    break;
    }

    const speed = 2.0; // slow expression transitions
    const currentHappy = this.vrm.expressionManager.getValue('happy') || 0;
    this.vrm.expressionManager.setValue(
      'happy',
      currentHappy + (happyTarget - currentHappy) * Math.min(1, speed * deltaTime)
    );
  }
  ```

- [ ] **Step 5: Wire all animations into `_animate()`**

  Replace `_animate()`:
  ```js
  _animate() {
    this.animationId = requestAnimationFrame(() => this._animate());
    const delta = this.clock.getDelta();

    if (this.vrm) {
      this.vrm.update(delta); // spring bones (hair/clothing physics)

      // Lip-sync
      if (this.agentState === 'speaking' && this.analyser) {
        this._applyVisemes(this._computeVisemes(), delta);
      } else {
        this._relaxVisemes(delta);
      }

      // Always-on animations
      this._updateBlink(delta);
      this._updateBreathing(delta);
      this._updateHeadMovement(delta);
      this._updateExpressions(delta);
    }

    this.renderer.render(this.scene, this.camera);
  }
  ```

- [ ] **Step 6: Verify animations visually**

  Open `http://localhost:3000?avatar=3d`, start a call. Observe:
  - Avatar should blink periodically (every few seconds)
  - Subtle chest/shoulder breathing movement visible
  - Head gently swaying in idle state
  - During agent speech: mouth moving, head moving faster, slight smile

- [ ] **Step 7: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: add idle animations — blink, breathing, head movement, expressions"
  ```

---

## Task 10: Integration with App lifecycle

**Files:**
- Modify: `public/js/core/main.js`

- [ ] **Step 1: Add `vrmAvatarManager` to App constructor**

  In `App.constructor()`, after `this._diaryPopup = null;` (line 16), add:
  ```js
  // Local 3D avatar (hidden feature — activated via ?avatar=3d URL param)
  this.vrmAvatarManager = VrmAvatarManager.isEnabled() ? new VrmAvatarManager() : null;
  if (this.vrmAvatarManager) {
    console.log('[App] 3D VRM avatar mode enabled');
  }
  ```

- [ ] **Step 2: Override `enable_avatar` and set `suppressVideoSubscribe` in `startConversation()`**

  In `startConversation()`, after `const settings = this.controlsManager.getSettings();` (line 63), add:
  ```js
  // In 3D avatar mode: disable Sentino server avatar (saves bandwidth), suppress Agora video
  if (this.vrmAvatarManager) {
    settings.enableAvatar = false;
    this.agoraManager.suppressVideoSubscribe = true;
  }
  ```

- [ ] **Step 3: Initialise VRM after RTC join in `startConversation()`**

  After `await this.agoraManager.initRTM(app_id, channel, rtc_token, rtc_uid);` (line 84), add:
  ```js
  // Start local 3D avatar if enabled
  if (this.vrmAvatarManager) {
    await this.vrmAvatarManager.init('avatar-container');
  }
  ```

- [ ] **Step 4: Wire `onRemoteAudioReady` callback in `_setupAgentCallbacks()`**

  In `_setupAgentCallbacks()` (line 179), after `this.agoraManager.onAgentLeft = ...` block, add:
  ```js
  this.agoraManager.onRemoteAudioReady = (audioTrack) => {
    if (this.vrmAvatarManager) {
      this.vrmAvatarManager.connectAudioTrack(audioTrack);
    }
  };
  ```

- [ ] **Step 5: Forward agent state to VrmAvatarManager**

  Replace the existing `this.agoraManager.onAgentState` assignment in `_setupAgentCallbacks()`:
  ```js
  this.agoraManager.onAgentState = (state) => {
    this._setAgentState(state);
    this.chatManager.setTyping(state === 'thinking');
    if (this.vrmAvatarManager) {
      this.vrmAvatarManager.setAgentState(state);
    }
  };
  ```

- [ ] **Step 6: Clean up VRM on `stopConversation()`**

  In `stopConversation()`, after `this._stopStatsPolling();` (line 112), add:
  ```js
  // Dispose and reset 3D avatar for next session
  if (this.vrmAvatarManager) {
    this.vrmAvatarManager.disconnectAudio();
    this.vrmAvatarManager.dispose();
    this.vrmAvatarManager = new VrmAvatarManager(); // fresh instance for next call
  }
  // Reset video suppress flag
  this.agoraManager.suppressVideoSubscribe = false;
  ```

- [ ] **Step 7: Full end-to-end verification**

  **Test A — 3D mode:**
  1. Open `http://localhost:3000?avatar=3d`
  2. Click "Start Call"
  3. Verify in Network tab: `POST /api/start` body has `enable_avatar: false`
  4. Verify: VRM model appears in avatar container (no server video)
  5. When agent speaks: mouth moves in sync with speech
  6. State indicator changes (listening/thinking/speaking): head and expressions change
  7. Click stop. Canvas disappears, placeholder orb reappears.
  8. Click "Start Call" again — should reinitialise cleanly.

  **Test B — Normal mode (no regression):**
  1. Open `http://localhost:3000` (no URL param)
  2. Click "Start Call"
  3. Verify: Sentino server avatar video appears as before
  4. All existing features work normally

- [ ] **Step 8: Commit**
  ```bash
  git add public/js/core/main.js
  git commit -m "feat: integrate VrmAvatarManager into App lifecycle with feature gate"
  ```

---

## Task 11: Polish — restore placeholder on dispose and handle edge cases

**Files:**
- Modify: `public/js/managers/vrmAvatarManager.js`

- [ ] **Step 1: Restore placeholder when VRM is disposed**

  In the `dispose()` method, after `this.clock = null;`, add:
  ```js
  // Restore the placeholder orb that was hidden during VRM rendering
  const container = document.getElementById('avatar-container');
  if (container) {
    const placeholder = container.querySelector('.avatar-placeholder');
    if (placeholder) placeholder.style.display = '';
  }
  ```

- [ ] **Step 2: Handle AudioContext auto-suspend (tab visibility)**

  Add a document visibility listener in `connectAudioTrack()`, after `source.connect(this.analyser);`:
  ```js
  // Resume AudioContext if tab was backgrounded and auto-suspended
  this._visibilityHandler = () => {
    if (document.visibilityState === 'visible' && this.audioContext?.state === 'suspended') {
      this.audioContext.resume();
    }
  };
  document.addEventListener('visibilitychange', this._visibilityHandler);
  ```

  And in `disconnectAudio()`, before `this.analyser = null;`, add:
  ```js
  if (this._visibilityHandler) {
    document.removeEventListener('visibilitychange', this._visibilityHandler);
    this._visibilityHandler = null;
  }
  ```

  Also add `this._visibilityHandler = null;` to the constructor.

- [ ] **Step 3: Final smoke test**

  Open `http://localhost:3000?avatar=3d`, run a conversation end-to-end:
  - Model loads and renders ✓
  - Mouth moves when agent speaks ✓
  - Blinks every few seconds ✓
  - Head movement matches agent state ✓
  - Stop call → placeholder orb returns ✓
  - Start call again → clean reinitialisation ✓
  - Open `http://localhost:3000` → normal server avatar unaffected ✓

- [ ] **Step 4: Commit**
  ```bash
  git add public/js/managers/vrmAvatarManager.js
  git commit -m "feat: polish VRM avatar — restore placeholder on dispose, handle audio context suspend"
  ```
