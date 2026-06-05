// vrmAvatarManager.js — Local 3D VRM avatar rendering with audio-driven lip-sync.
// Activated via ?avatar=3d URL parameter. Zero impact when param is absent.

// Resting arm pose values (mirrored; Z brings arms down from T-pose)
const POSE_LIBRARY = {
  idle: {
    bones: {
      head:  { x: 0,     y: 0,     z:  0.0  },
      neck:  { x: 0,     y: 0,     z:  0.0  },
      spine:  { x: 0,     y: 0,     z:  0.0  },
      chest:  { x: 0,     y: 0,     z:  0.0  },

      leftShoulder:  { x: 0,     y: 0,     z:  0.1  },
      rightShoulder: { x: 0,     y: 0,     z: -0.1  },
      leftUpperArm:  { x: 0.15,  y: 0,     z:  1.2  },
      rightUpperArm: { x: 0.15,  y: 0,     z: -1.2  },
      leftLowerArm:  { x: 0,     y: 0,     z:  0.25 },
      rightLowerArm: { x: 0,     y: 0,     z: -0.25 },
    },
    duration: null,
  },
  wave: {
    bones: {
      rightShoulder: { x: 0.0,  y: 1.2,  z: -1.00 },
      rightUpperArm: { x: -0.03, y: -0.22, z: 0.68 },
      rightLowerArm: { x: 0.0, y: 0.0, z: 0.0 },
    },
    duration: 3.0,
    oscillate: { 
      bone: 'rightLowerArm', 
      axis: 'z', 
      center: 2.0, 
      amplitude: 0.18, 
      frequency: 2.7
    },
  },
  listening: {
    bones: {
      head:          { x:  0.03, y:  0.04, z:  0.10 },
      neck:          { x:  0.01, y:  0.02, z:  0.04 },
      spine:         { x:  0.02, y:  0.00, z:  0.01 },
      chest:         { x:  0.02, y:  0.00, z:  0.01 },
    },
    duration: null,
  },
  thinking: {
    bones: {
      head:          { x:  0.30, y:  0.0, z:  0.10 },
      neck:          { x:  0.03, y:  0.02, z:  0.04 },
      spine:         { x:  0.02, y:  0.00, z:  0.01 },
      chest:         { x:  0.02, y:  0.00, z:  0.01 },
    },
    duration: null,
  },
  heart: {
    // Widening the arms to create the "top" of the heart, 
    // and pulling the lower arms inward to meet at the "bottom."
    bones: {
      leftShoulder:  { x: 0,    y: 0.2,   z:  0.2  },
      rightShoulder: { x: 0,    y: -0.2,  z: -0.2  },
      leftUpperArm:  { x: 0.8,  y: -0.8,  z:  0.5  }, // Lifted and pushed out
      rightUpperArm: { x: 0.8,  y:  0.8,  z: -0.5  }, // Mirrored
      leftLowerArm:  { x: -1.0, y:  1.2,  z:  0.8  }, // Bent sharply back toward center
      rightLowerArm: { x: -1.0, y: -1.2,  z: -0.8  }, // Bent sharply back toward center
    },
    duration: null,
  }, 
  speaking: {
    bones: {
      rightShoulder: { x: 0.1,  y: 0.7, z: -0.70 },
      rightUpperArm: { x: 0.3, y: 0.8, z: 0.1 },
      rightLowerArm: { x: 0.8, y: 0.5, z: -0.25},
    },
    duration: null,
    // oscillate: { 
    //   bone: 'rightLowerArm', 
    //   axis: 'y', 
    //   center: 0.35, 
    //   amplitude: 0.10, 
    //   frequency: 0.7
    // }
  }, 
  shakehand: { 
    "bones": {
      rightShoulder: {x: 0.1, y: 0.7, z: -0.7},
      rightUpperArm: {x: 0.3, y: 0.8, z: 0.1
      },
      rightLowerArm: {x: 1.05, y: 0.0, z: -0.25
      }
    },
    duration: null
  }
};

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
    this._visibilityHandler = null; // for tab visibility AudioContext resume
    this._audioSource = null;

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

    // Lip-sync dynamics — smooth envelope prevents mouth from locking open
    this._energyEnvelope = 0;  // slow-following energy tracker
    this._speechTime = 0;      // elapsed time while speaking, for periodic modulation

    // Pose animation
    this._poseActive = null;     // current pose name, or null
    this._poseCurrent = {};      // live interpolated bone values { boneName: {x,y,z} }
    this._poseElapsed = 0;       // seconds since pose started
    this._poseOscPhase = 0;      // phase accumulator for oscillation
    this._poseReturning = false; // true while lerping back to idle after timed pose ends
  }

  // Returns true if ?avatar=3d is present in the URL
  static isEnabled() {
    return new URLSearchParams(window.location.search).get('avatar') === '3d';
  }

  // Returns custom VRM URL from ?vrm=<url> param, or null
  static customModelUrl() {
    return new URLSearchParams(window.location.search).get('vrm') || null;
  }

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

      const onReady = () => {
        clearTimeout(timeout);
        console.log('[VRM] CDN libraries loaded');
        resolve();
      };

      const timeout = setTimeout(() => {
        window.removeEventListener('vrm-libs-ready', onReady);
        reject(new Error('[VRM] CDN libraries failed to load within 15 seconds'));
      }, 15000);

      window.addEventListener('vrm-libs-ready', onReady, { once: true });
    });
  }

  _setupScene(container) {
    const { THREE } = window;

    // Renderer — transparent background so CSS glows show through
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // Canvas sits on top of the placeholder orb, behind UI elements
    const canvas = this.renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.zIndex = '1';
    container.appendChild(canvas);

    // Tap avatar → random pose for 3 seconds
    const tapPoses = Object.keys(POSE_LIBRARY).filter(p => p !== 'idle');
    canvas.addEventListener('click', () => {
      const pose = "wave"; //tapPoses[Math.floor(Math.random() * tapPoses.length)];
      this.playPose(pose);
      clearTimeout(this._tapPoseTimeout);
      // For timed poses (wave), let their own duration handle return;
      // for held poses, auto-return after 3s
      if (POSE_LIBRARY[pose].duration === null) {
        this._tapPoseTimeout = setTimeout(() => this.playPose('idle'), 3000);
      }
    });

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

    // Natural key light for accurate base colors, cyberpunk accents for rim/fill
    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.5); // warm white
    keyLight.position.set(2, 3, 2);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x8b2fc9, 0.3); // magenta accent
    fillLight.position.set(-2, 1, 1);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x00c8d8, 0.4); // cyan edge glow
    rimLight.position.set(0, 2, -2);
    this.scene.add(rimLight);

    const ambient = new THREE.AmbientLight(0x404050, 0.5); // neutral fill
    this.scene.add(ambient);

    // Clock for delta time
    this.clock = new THREE.Clock();

    // Responsive resize
    this._resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.setSize(w, h);
    });
    this._resizeObserver.observe(container);

    console.log('[VRM] Scene set up');
  }

  _loadVRM(url, onProgress) {
    return new Promise((resolve, reject) => {
      const { GLTFLoader, VRMLoaderPlugin, VRMUtils } = window;
      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));

      loader.load(
        url,
        (gltf) => {
          try {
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
            if (onProgress) onProgress(100);
            resolve(vrm);
          } catch (e) {
            reject(e);
          }
        },
        (progress) => {
          if (progress.total > 0) {
            const pct = Math.round((progress.loaded / progress.total) * 100);
            console.log(`[VRM] Loading model: ${pct}%`);
            if (onProgress) onProgress(pct);
          }
        },
        (err) => reject(new Error('[VRM] Model load failed: ' + err.message))
      );
    });
  }

  // Map frequency bands to VRM viseme weights using dynamic bin calculation.
  _computeVisemes(deltaTime) {
    if (!this.analyser || !this.frequencyData || !this.audioContext) {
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
    const gate = totalEnergy > 0.10 ? 1.0 : 0.0;

    // Smooth energy envelope — follows energy up fast, decays slowly.
    // This tracks the "sustained level" so we can detect variation within it.
    const envelopeUp = 6.0, envelopeDown = 1.5;
    const envelopeSpeed = totalEnergy > this._energyEnvelope ? envelopeUp : envelopeDown;
    this._energyEnvelope += (totalEnergy - this._energyEnvelope) * Math.min(1, envelopeSpeed * deltaTime);

    // Modulation factor: ratio of instantaneous energy to envelope creates natural dips.
    // When energy dips below the envelope (natural pauses/consonants), mouth partially closes.
    const envelopeSafe = Math.max(this._energyEnvelope, 0.05);
    let dynamicMod = Math.min(1.0, totalEnergy / envelopeSafe);

    // Periodic micro-variation simulates natural jaw rhythm (~6-8 Hz syllable rate)
    this._speechTime += deltaTime;
    const syllableWobble = 0.85 + 0.15 * Math.sin(this._speechTime * Math.PI * 2 * 7);
    dynamicMod *= syllableWobble;

    return {
      aa: Math.min(0.55, bandEnergy(0, 400) * 0.6 * gate * dynamicMod),
      oh: Math.min(0.50, bandEnergy(400, 1000) * 0.5 * gate * dynamicMod),
      ih: Math.min(0.45, bandEnergy(1000, 2000) * 0.5 * gate * dynamicMod),
      ee: Math.min(0.40, bandEnergy(2000, 3500) * 0.45 * gate * dynamicMod),
      ou: Math.min(0.35, bandEnergy(3500, 5000) * 0.35 * gate * dynamicMod),
    };
  }

  // Lerp blend shapes toward target viseme weights.
  _applyVisemes(visemes, deltaTime) {
    if (!this.vrm?.expressionManager) return;
    const speed = 12.0;
    for (const name of ['aa', 'ih', 'ou', 'ee', 'oh']) {
      const current = this.vrm.expressionManager.getValue(name) || 0;
      const next = current + (visemes[name] - current) * Math.min(1, speed * deltaTime);
      this.vrm.expressionManager.setValue(name, next);
    }
  }

  // Fade mouth closed when not speaking.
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

  _updateBlink(deltaTime) {
    if (!this.vrm?.expressionManager) return;

    if (this._blinkPhase === 'idle') {
      this._blinkTimer -= deltaTime;
      if (this._blinkTimer <= 0) {
        this._blinkPhase = 'closing';
        this._blinkProgress = 0;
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
        this._blinkTimer = 4.0 + Math.random() * 4.0; // next blink in 4–8s
      }
      this.vrm.expressionManager.setValue('blink', this._blinkProgress);
    }
  }

  _updateBreathing(deltaTime) {
    if (!this.vrm?.humanoid) return;
    this._breathPhase += deltaTime * 0.8; // ~0.8 Hz breathing rate
    const breath = Math.sin(this._breathPhase * Math.PI * 2) * 0.005;
    const spineNode = this.vrm.humanoid.getNormalizedBoneNode('spine');
    if (spineNode) spineNode.rotation.x = breath;
  }

  _updateHeadMovement(deltaTime) {
    if (!this.vrm?.humanoid) return;

    this._headSwayPhase += deltaTime;

    // State-driven head target
    switch (this.agentState) {
      case 'idle':
        this._headTarget.x = Math.sin(this._headSwayPhase * 0.3) * 0.04;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.2) * 0.06;
        break;
      case 'listening':
        this._headTarget.x = 0.04;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.15) * 0.03;
        break;
      case 'thinking':
        this._headTarget.x = Math.sin(this._headSwayPhase * 0.4) * 0.05;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.1) * 0.02;
        break;
      case 'speaking':
        this._headTarget.x = Math.sin(this._headSwayPhase * 0.6) * 0.03;
        this._headTarget.y = Math.sin(this._headSwayPhase * 0.5) * 0.05;
        break;
      default:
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

  _updateExpressions(deltaTime) {
    if (!this.vrm?.expressionManager) return;

    let happyTarget = 0;
    switch (this.agentState) {
      case 'listening': happyTarget = 0.15; break;
      case 'speaking':  happyTarget = 0.10; break;
      default:          happyTarget = 0;    break;
    }

    const speed = 2.0;
    const currentHappy = this.vrm.expressionManager.getValue('happy') || 0;
    this.vrm.expressionManager.setValue(
      'happy',
      currentHappy + (happyTarget - currentHappy) * Math.min(1, speed * deltaTime)
    );
  }

  _animate() {
    if (!this.renderer) return; // guard: renderer disposed while frame was in-flight
    this.animationId = requestAnimationFrame(() => this._animate());
    const delta = this.clock.getDelta();

    if (this.vrm) {
      this.vrm.update(delta); // spring bones (hair/clothing physics)

      // Lip-sync
      if (this.agentState === 'speaking' && this.analyser) {
        this._applyVisemes(this._computeVisemes(delta), delta);
      } else {
        this._relaxVisemes(delta);
        this._speechTime = 0; // reset syllable phase for next utterance
        this._energyEnvelope = 0;
      }

      // Always-on animations
      this._updateBlink(delta);
      this._updateBreathing(delta);
      this._updateHeadMovement(delta);
      this._updateExpressions(delta);
      this._updatePoseAnimation(delta);
    }

    this.renderer.render(this.scene, this.camera);
  }

  // Trigger a named gesture. Smoothly transitions to the target pose and, for
  // timed poses (e.g. wave), automatically returns to resting when done.
  // Call playPose('idle') at any time to return to rest immediately.
  playPose(name) {
    if (!POSE_LIBRARY[name]) { console.warn('[VRM] Unknown pose:', name); return; }
    if (!this.vrm?.humanoid) return;
    const h = this.vrm.humanoid;
    const def = POSE_LIBRARY[name];

    // Collect all bones that need tracking: target pose + idle (return path) + oscillated bone
    const allBones = new Set([
      ...Object.keys(def.bones),
      ...Object.keys(POSE_LIBRARY.idle.bones),
    ]);
    if (def.oscillate) allBones.add(def.oscillate.bone);

    // Snapshot live rotations as lerp start points — ensures smooth transition
    // even when interrupting a mid-way pose
    this._poseCurrent = {};
    for (const bone of allBones) {
      const node = h.getNormalizedBoneNode(bone);
      if (node) this._poseCurrent[bone] = { x: node.rotation.x, y: node.rotation.y, z: node.rotation.z };
    }

    this._poseActive = name;
    this._poseElapsed = 0;
    this._poseOscPhase = 0;
    this._poseReturning = name === 'idle'; // 'idle' goes straight to returning mode
  }

  _updatePoseAnimation(deltaTime) {
    if (!this._poseActive) return;
    if (!this.vrm?.humanoid) return;
    const h = this.vrm.humanoid;
    const def = POSE_LIBRARY[this._poseActive];
    const SPEED = 4.0; // lerp speed in radians/sec

    this._poseElapsed += deltaTime;

    // Timed pose expired → begin return-to-idle
    if (def.duration !== null && this._poseElapsed >= def.duration && !this._poseReturning) {
      this._poseReturning = true;
      // Re-snapshot current positions (oscillation may have moved bones)
      for (const bone of Object.keys(this._poseCurrent)) {
        const node = h.getNormalizedBoneNode(bone);
        if (node) this._poseCurrent[bone] = { x: node.rotation.x, y: node.rotation.y, z: node.rotation.z };
      }
    }

    const targetBones = this._poseReturning ? POSE_LIBRARY.idle.bones : def.bones;

    // Lerp all tracked bones toward target
    for (const [boneName, cur] of Object.entries(this._poseCurrent)) {
      // Oscillated bone is owned by the sine during active phase — skip lerp for it
      if (!this._poseReturning && def.oscillate?.bone === boneName) continue;

      const tgt = targetBones[boneName] ?? POSE_LIBRARY.idle.bones[boneName];
      if (!tgt) continue;
      const node = h.getNormalizedBoneNode(boneName);
      if (!node) continue;

      cur.x += (tgt.x - cur.x) * Math.min(1, SPEED * deltaTime);
      cur.y += (tgt.y - cur.y) * Math.min(1, SPEED * deltaTime);
      cur.z += (tgt.z - cur.z) * Math.min(1, SPEED * deltaTime);
      node.rotation.x = cur.x;
      node.rotation.y = cur.y;
      node.rotation.z = cur.z;
    }

    // Oscillation — only during active (non-returning) phase
    if (def.oscillate && !this._poseReturning) {
      const osc = def.oscillate;
      this._poseOscPhase += deltaTime * osc.frequency * Math.PI * 2;
      const value = osc.center + Math.sin(this._poseOscPhase) * osc.amplitude;
      const node = h.getNormalizedBoneNode(osc.bone);
      if (node) {
        node.rotation[osc.axis] = value;
        if (this._poseCurrent[osc.bone]) this._poseCurrent[osc.bone][osc.axis] = value;
      }
    }

    // Convergence check — clear active pose once return-to-idle is complete
    if (this._poseReturning) {
      let err = 0;
      const idle = POSE_LIBRARY.idle.bones;
      for (const [boneName, cur] of Object.entries(this._poseCurrent)) {
        const tgt = idle[boneName];
        if (!tgt) continue;
        const dx = tgt.x - cur.x, dy = tgt.y - cur.y, dz = tgt.z - cur.z;
        err += dx * dx + dy * dy + dz * dz;
      }
      if (err < 0.0005) {
        this._poseActive = null;
        this._poseReturning = false;
      }
    }
  }

  // Set a natural resting arm pose, overriding the model's default T-pose.
  // Called once after model load. Uses VRM normalized bone rotations (radians).
  _applyRestingPose() {
    if (!this.vrm?.humanoid) return;
    const h = this.vrm.humanoid;
    const setPose = (boneName, rx, ry, rz) => {
      const node = h.getNormalizedBoneNode(boneName);
      if (!node) return;
      node.rotation.x = rx;
      node.rotation.y = ry;
      node.rotation.z = rz;
    };

    // Shoulders — small drop to soften the shoulder line
    setPose('leftShoulder',   0,     0,  0.1);
    setPose('rightShoulder',  0,     0, -0.1);

    // Upper arms — rotate Z to bring arms down from T-pose (~70°), slight forward pitch
    setPose('leftUpperArm',   0.15,  0,  1.2);
    setPose('rightUpperArm',  0.15,  0, -1.2);

    // Lower arms — gentle elbow bend so arms don't look rigid-straight
    setPose('leftLowerArm',   0,     0,  0.25);
    setPose('rightLowerArm',  0,     0, -0.25);
  }

  // Reframe camera to the model's actual head position after loading.
  // Handles models of different heights (e.g. short characters vs. tall ones).
  _fitCameraToModel() {
    if (!this.vrm || !this.camera) return;
    const { THREE } = window;

    // Update VRM once so bone world positions are current
    this.vrm.update(0);

    let targetY;
    const headNode = this.vrm.humanoid?.getNormalizedBoneNode('head');
    if (headNode) {
      const headPos = new THREE.Vector3();
      headNode.getWorldPosition(headPos);
      targetY = headPos.y;
    } else {
      // Fallback: top 12% of bounding box ≈ head region
      const box = new THREE.Box3().setFromObject(this.vrm.scene);
      targetY = box.max.y - (box.max.y - box.min.y) * 0.12;
    }

    // Position camera slightly below head center for a natural head-and-shoulders framing
    this.camera.position.set(0, targetY - 0.05, 3.5);
    this.camera.lookAt(0, targetY, 0);
    console.log('[VRM] Camera fitted to model head at y =', targetY.toFixed(3));
  }

  // Initialise scene, load model, start render loop.
  // containerId: the DOM id of the container element (e.g. 'avatar-container')
  // onProgress(pct): optional callback called with integer 0-100 as loading proceeds
  async init(containerId, onProgress) {
    console.log('[VRM] Initialising local 3D avatar');
    await this._loadDependencies();
    if (onProgress) onProgress(20); // CDN libs loaded = 20%

    const container = document.getElementById(containerId);
    if (!container) throw new Error(`[VRM] Container #${containerId} not found`);

    this._setupScene(container);

    const modelUrl = VrmAvatarManager.customModelUrl() || CONFIG.VRM_MODEL_URL;
    await this._loadVRM(modelUrl, onProgress ? (p) => onProgress(20 + Math.round(p * 0.8)) : null);

    this._applyRestingPose();
    this._fitCameraToModel();
    this._animate();
    console.log('[VRM] Render loop started');

    // Connect queued audio track if one arrived before init completed
    if (this._pendingAudioTrack) {
      this.connectAudioTrack(this._pendingAudioTrack);
      this._pendingAudioTrack = null;
    }
  }

  // Pipe an Agora remote audio track into Web Audio for lip-sync analysis.
  connectAudioTrack(agoraAudioTrack) {
    // Tear down any existing pipeline before building a new one
    if (this.audioContext) {
      this.disconnectAudio();
    }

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
        this.audioContext.resume().catch(err => {
          console.warn('[VRM] AudioContext resume failed:', err);
        });
      }

      const source = this.audioContext.createMediaStreamSource(mediaStream);
      this._audioSource = source;

      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;               // 128 frequency bins
      this.analyser.smoothingTimeConstant = 0.8; // smooth between frames

      // Connect source → analyser only (NOT to destination — Agora handles playback)
      source.connect(this.analyser);

      // Resume AudioContext if tab was backgrounded and auto-suspended
      this._visibilityHandler = () => {
        if (document.visibilityState === 'visible' && this.audioContext?.state === 'suspended') {
          this.audioContext.resume().catch(err => {
            console.warn('[VRM] AudioContext visibility-resume failed:', err);
          });
        }
      };
      document.addEventListener('visibilitychange', this._visibilityHandler);

      this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount); // length 128
      console.log('[VRM] Audio analysis pipeline connected. Sample rate:', this.audioContext.sampleRate);
    } catch (err) {
      console.warn('[VRM] Failed to connect audio track:', err);
    }
  }

  // Tear down the Web Audio pipeline.
  disconnectAudio() {
    if (this._audioSource) {
      this._audioSource.disconnect();
      this._audioSource = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    this.analyser = null;
    this.frequencyData = null;
    this._pendingAudioTrack = null;
    console.log('[VRM] Audio pipeline disconnected');
  }

  // Drive expressions and head movement based on agent state.
  setAgentState(state) {
    this.agentState = state;
    console.log('[VRM] Agent state:', state);
  }

  // ── Pose Lab ────────────────────────────────────────────────────────────────
  // Dev panel: exposes POSE_LIBRARY as editable JSON so designers can tweak
  // values and hit Test without touching source files.
  static initPoseDebugPanel(vrmManager) {
    const panel   = document.getElementById('pose-lab');
    const trigger = document.getElementById('pose-lab-btn');
    if (!panel || !trigger) return;

    trigger.classList.remove('hidden');

    const select   = document.getElementById('pose-lab-select');
    const textarea = document.getElementById('pose-lab-json');
    const errorEl  = document.getElementById('pose-lab-error');
    const testBtn  = document.getElementById('pose-lab-test');
    const resetBtn = document.getElementById('pose-lab-reset');
    const closeBtn = document.getElementById('pose-lab-close');

    // Snapshot originals at startup so Reset always returns to launch-time values
    const originals = {};
    for (const name of Object.keys(POSE_LIBRARY)) {
      originals[name] = JSON.parse(JSON.stringify(POSE_LIBRARY[name]));
    }

    // Populate pose selector
    for (const name of Object.keys(POSE_LIBRARY)) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name.toUpperCase();
      select.appendChild(opt);
    }

    // Default to first non-idle pose
    const defaultPose = Object.keys(POSE_LIBRARY).find(p => p !== 'idle') || Object.keys(POSE_LIBRARY)[0];
    select.value = defaultPose;

    const loadPose = (name) => {
      textarea.value = JSON.stringify(POSE_LIBRARY[name], null, 2);
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    };
    loadPose(defaultPose);

    select.addEventListener('change', () => loadPose(select.value));

    // Test: parse textarea JSON → update POSE_LIBRARY → trigger pose live
    testBtn.addEventListener('click', () => {
      try {
        const parsed = JSON.parse(textarea.value);
        if (!parsed.bones || typeof parsed.bones !== 'object') {
          throw new Error('"bones" object is required');
        }
        POSE_LIBRARY[select.value] = parsed;
        vrmManager.playPose(select.value);
        errorEl.classList.add('hidden');
      } catch (e) {
        errorEl.textContent = '✗ ' + e.message;
        errorEl.classList.remove('hidden');
      }
    });

    // Reset: restore snapshot → reload textarea → return avatar to idle
    resetBtn.addEventListener('click', () => {
      const name = select.value;
      POSE_LIBRARY[name] = JSON.parse(JSON.stringify(originals[name]));
      loadPose(name);
      vrmManager.playPose('idle');
    });

    trigger.addEventListener('click', () => panel.classList.toggle('hidden'));
    closeBtn.addEventListener('click', () => panel.classList.add('hidden'));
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

    // Clean up audio pipeline if disconnectAudio() was not called first
    if (this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }

    // Reset animation state for clean re-init
    this._blinkTimer = 3.0;
    this._blinkPhase = 'idle';
    this._blinkProgress = 0;
    this._breathPhase = 0;
    this._headTarget = { x: 0, y: 0 };
    this._headCurrent = { x: 0, y: 0 };
    this._headSwayPhase = 0;
    this._energyEnvelope = 0;
    this._speechTime = 0;
    this._poseActive = null;
    this._poseCurrent = {};
    this._poseElapsed = 0;
    this._poseOscPhase = 0;
    this._poseReturning = false;

    // Restore the placeholder orb that was hidden during VRM rendering
    const container = document.getElementById('avatar-container');
    if (container) {
      const placeholder = container.querySelector('.avatar-placeholder');
      if (placeholder) placeholder.style.display = '';
    }

    console.log('[VRM] Disposed');
  }
}
