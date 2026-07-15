// main.js — App orchestration: wires together API, RTC DataStream, and UI

class App {
  constructor() {
    this.agoraManager = new AgoraManager();
    this.chatManager = new ChatManager();
    this.controlsManager = new ControlsManager(this);

    this.conversationId = null;
    this.isConnecting = false;
    this._popupCount = 0;
    this._statsInterval = null;
    this._statsHistory = { rtt: [], recvBitrate: [], fps: [] };
    this.appId = null;
    this.provider = 'sentino';
    this.sessionDebug = {};
    this.diarySupported = false;
    this._diaryPopup = null;

    // Local 3D avatar (hidden feature — activated via ?avatar=3d URL param)
    this.vrmAvatarManager = VrmAvatarManager.isEnabled() ? new VrmAvatarManager() : null;
    if (this.vrmAvatarManager) {
      console.log('[App] 3D VRM avatar mode enabled');
      VrmAvatarManager.initPoseDebugPanel(this.vrmAvatarManager);
    }

    this.bgMusic = new Audio('/assets/cyberpunk_bg_music.mp3');
    this.bgMusic.loop = true;
    this.bgMusic.volume = 0.3;
    const startBgMusic = () => {
      if (this.controlsManager.getSettings().enableBgMusic !== false) {
        this.bgMusic.play().catch(() => {});
      }
      document.removeEventListener('click', startBgMusic);
    };
    document.addEventListener('click', startBgMusic);

    this.controlsManager.onSettingsSaved = (settings) => {
      if (settings.enableBgMusic) {
        if (this.bgMusic.paused && !this.conversationId) {
          this.bgMusic.play().catch(() => {});
        }
      } else {
        this.bgMusic.pause();
      }
    };

    this._setupAgentCallbacks();
    this._setupUnloadHandler();
    this._setupUsernamePopup();
    this._setupOrbClick();
    this._resetDebugPanel();
    document.getElementById('diary-btn')?.addEventListener('click', () => {
      if (this._diaryPopup && document.body.contains(this._diaryPopup)) {
        this._diaryPopup.style.zIndex = ++App._topZ;
        return;
      }
      this._showDiaryPanel();
    });
    API.getConfig().then(cfg => {
      this.diarySupported = !!cfg.diarySupported;
      if (this.diarySupported) {
        const label = document.getElementById('enable-diary-label');
        if (label) label.style.display = '';
        const diaryEnabled = document.getElementById('enable-diary')?.checked ?? false;
        const btn = document.getElementById('diary-btn');
        if (btn) btn.style.display = diaryEnabled ? '' : 'none';
      }
    }).catch(() => {});
  }

  async startConversation() {
    if (this.isConnecting) return;
    this.isConnecting = true;

    this._setStatus('Connecting...');
    this._showLoading(true);
    this._setAgentState('idle');
    const connectingSound = new Audio('/assets/cyberpunk-innovation-soun-uacckb6b.wav');
    connectingSound.loop = true;
    connectingSound.play().catch(() => {});
    this.chatManager.clearMessages();

    try {
      const settings = this.controlsManager.getSettings();
      this.provider = settings.provider || 'sentino';

      // In 3D avatar mode: disable Sentino server avatar (saves bandwidth), suppress Agora video
      if (this.vrmAvatarManager) {
        settings.enableAvatar = false;
        this.agoraManager.suppressVideoSubscribe = true;
      }

      // 1. Load local 3D avatar first (if enabled) so model is ready before conversation starts
      if (this.vrmAvatarManager) {
        this._setStatus('Loading avatar...');
        try {
          await this.vrmAvatarManager.init('avatar-container', (pct) => {
            this._setLoadingText(`Loading avatar... ${pct}%`);
          });
          this._setLoadingText('Connecting...');
        } catch (vrmErr) {
          console.warn('[App] VRM init failed, continuing without 3D avatar:', vrmErr);
          this.vrmAvatarManager = null;
          this._setLoadingText('Connecting...');
        }
        this._setStatus('Connecting...');
      }

      // 2. Call Sentino to start conversation
      const useRTM = settings.transcriptMode !== 'datastream';
      const startResult = await API.start({
        provider: this.provider,
        user_id: STORAGE.getUserId(),
        device_id: STORAGE.getDeviceId(),
        rtc_uid: '1',
        greeting_message: settings.greeting,
        system_prompt: settings.systemPrompt,
        languages: settings.languages,
        sample_rate: settings.sampleRate,
        enable_avatar: settings.enableAvatar,
        enable_rtm: useRTM,
      });
      const { app_id, channel, conversation_id, rtc_token, rtm_token, rtc_uid, agent_id, agent_rtc_uid } = startResult;

      this.conversationId = conversation_id;
      this.appId = app_id;
      console.log('[App] Conversation started:', conversation_id, 'channel:', channel, 'uid:', rtc_uid);
      console.log('[App] Agent ID:', agent_id || conversation_id || '(not returned)');
      this.sessionDebug = {
        provider: this.provider,
        channel,
        agentId: agent_id || conversation_id,
        rtcUid: rtc_uid,
        agentRtcUid: agent_rtc_uid || '--',
        transcriptMode: settings.transcriptMode,
      };
      this._updateDebugPanel(this.sessionDebug);

      // 3. Join Agora RTC channel (audio + avatar video)
      await this.agoraManager.initRTC(app_id, channel, rtc_token, rtc_uid);
      this.sessionDebug.rtcUid = this.agoraManager.uid || rtc_uid || '--';
      this._updateDebugPanel(this.sessionDebug);
      await this.agoraManager.publishMicrophone();

      // 4. Join RTM channel for transcripts and text messaging (skip in DataStream mode)
      if (useRTM) {
        await this.agoraManager.initRTM(app_id, channel, rtm_token || rtc_token, this.agoraManager.uid || rtc_uid);
      }

      connectingSound.pause();
      this.bgMusic.volume = 0;
      this.controlsManager.setRunning(true);
      this._setStatus('Connected');
      this._showConversationId(conversation_id);
      this._startStatsPolling();

    } catch (err) {
      connectingSound.pause();
      console.error('[App] startConversation error:', err);
      this._showError(err.message);
      this._setStatus('Error');
      // Cleanup partial state
      await this.agoraManager.leaveChannel().catch(() => {});
      this.agoraManager.suppressVideoSubscribe = false;
      this.conversationId = null;
      this.appId = null;
      this.provider = 'sentino';
      this.sessionDebug = {};
      this._resetDebugPanel();
    } finally {
      this.isConnecting = false;
      this._showLoading(false);
    }
  }

  async stopConversation() {
    const conversationId = this.conversationId;
    if (!conversationId) return;
    const provider = this.provider || this.controlsManager.getSettings().provider || 'sentino';

    this._stopStatsPolling();

    // Dispose and reset 3D avatar for next session
    if (this.vrmAvatarManager) {
      this.vrmAvatarManager.disconnectAudio();
      this.vrmAvatarManager.dispose();
      this.vrmAvatarManager = new VrmAvatarManager(); // fresh instance for next call
    }
    // Reset video suppress flag
    this.agoraManager.suppressVideoSubscribe = false;

    this._setStatus('Disconnecting...');
    this.conversationId = null;

    // Stop Agora and Sentino in parallel
    const rtcLeave = this.agoraManager.leaveChannel().catch(err => console.warn('[App] RTC leave error:', err));
    const apiStop = API.stop(conversationId, provider).then(() => {
      console.log('[App] Conversation stopped:', conversationId);
    }).catch(err => console.warn('[App] stop error:', err));

    await Promise.all([rtcLeave, apiStop]);

    // // Optionally fetch final history to show complete transcript
    // try {
    //   const history = await API.history(conversationId);
    //   if (history.messages?.length > 0) {
    //     this.chatManager.clearMessages();
    //     history.messages.forEach(m => {
    //       this.chatManager.addHistoryMessage(m.role, m.content, m.timestamp);
    //     });
    //   }
    // } catch {
    //   // ignore history fetch errors
    // }

    if (this.controlsManager.getSettings().enableBgMusic !== false) {
      this.bgMusic.volume = 0.3;
      this.bgMusic.play().catch(() => {});
    }
    this.controlsManager.setRunning(false);
    this._setStatus('Disconnected');
    this._setAgentState('idle');
    this.appId = null;
    this.provider = 'sentino';
    this.sessionDebug = {};
    this._resetDebugPanel();
    this.chatManager.setTyping(false);
    this._showConversationId('');
  }

  // --- Private ---

  _debugValue(value) {
    if (value === undefined || value === null || value === '') return '--';
    return String(value);
  }

  _setDebugText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = this._debugValue(value);
  }

  _updateDebugPanel(debug = {}) {
    this._setDebugText('debug-provider', debug.provider);
    this._setDebugText('debug-channel', debug.channel);
    this._setDebugText('debug-agent-id', debug.agentId);
    this._setDebugText('debug-rtc-uid', debug.rtcUid);
    this._setDebugText('debug-agent-rtc-uid', debug.agentRtcUid);
    this._setDebugText('debug-transcript-mode', debug.transcriptMode);
  }

  _resetDebugPanel() {
    this._updateDebugPanel({
      provider: '--',
      channel: '--',
      agentId: '--',
      rtcUid: '--',
      agentRtcUid: '--',
      transcriptMode: '--',
    });
  }

  _setupUsernamePopup() {
    if (STORAGE.getUsername()) return; // already set

    const modal = document.getElementById('username-modal');
    const input = document.getElementById('username-popup-input');
    const btn = document.getElementById('username-continue-btn');
    if (!modal || !input || !btn) return;

    modal.classList.remove('hidden');

    input.addEventListener('input', () => {
      btn.disabled = input.value.trim().length === 0;
    });

    btn.addEventListener('click', () => {
      const name = input.value.trim();
      if (!name) return;
      STORAGE.setUsername(name);
      // Also populate the settings field
      const settingsInput = document.getElementById('username');
      if (settingsInput) settingsInput.value = name;
      modal.classList.add('hidden');
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !btn.disabled) btn.click();
    });

    input.focus();
  }

  _setupAgentCallbacks() {
    this.agoraManager.onAgentState = (state) => {
      this._setAgentState(state);
      this.chatManager.setTyping(state === 'thinking');
      if (this.vrmAvatarManager) {
        this.vrmAvatarManager.setAgentState(state);
        if (state === 'thinking') this.vrmAvatarManager.playPose('thinking');
        else if (state !== 'thinking') this.vrmAvatarManager.playPose('idle');
      }
    };

    this.agoraManager.onMessage = (rawMsg) => {
      this.chatManager.receiveMessage(rawMsg);
    };

    this.agoraManager.onMedia = (content) => {
      this.chatManager.receiveMedia(content);
      if (content.type === 'image' && content.image_urls?.length > 0) {
        this._showMediaPopup('image', content.image_urls[0]);
      } else if (content.type === 'video' && content.download_url) {
        this._showMediaPopup('video', content.download_url);
      }
    };

    this.agoraManager.onTextSent = (text) => {
      this.chatManager.addLocalMessage('user', text);
    };

    this.agoraManager.onAgentLeft = () => {
      console.log('[App] Agent left channel unexpectedly');
      // Conversation may have ended server-side
      if (this.conversationId) {
        this.stopConversation();
      }
    };

    this.agoraManager.onRemoteAudioReady = (audioTrack) => {
      if (this.vrmAvatarManager) {
        this.vrmAvatarManager.connectAudioTrack(audioTrack);
      }
    };
  }

  _setupOrbClick() {
    const orb = document.querySelector('.placeholder-orb');
    if (!orb) return;
    const orbClickSound = new Audio('/assets/orb_click.wav');
    let clickCount = 0;
    orb.addEventListener('click', () => {
      clickCount++;
      orbClickSound.currentTime = 0;
      orbClickSound.play().catch(() => {});
      // CSS burst on the orb itself
      orb.classList.remove('clicked');
      void orb.offsetWidth;
      orb.classList.add('clicked');
      orb.addEventListener('animationend', (e) => {
        if (e.animationName === 'orb-click-burst') orb.classList.remove('clicked');
      }, { once: true });

      // Particle explosion from orb center
      const rect = orb.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      if (clickCount % 3 === 0) {
        window.spawnOrbHeartBurst?.(cx, cy);
      } else {
        window.spawnOrbBurst?.(cx, cy, rect.width / 2);
      }
    });
  }

  _setupUnloadHandler() {
    window.addEventListener('beforeunload', () => {
      if (this.conversationId) {
        // Use fetch with keepalive so the request fires even as the page unloads
        // (sendBeacon cannot include auth headers required for Basic Auth)
        fetch('/api/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversation_id: this.conversationId }),
          keepalive: true,
        });
      }
    });
  }

  _setStatus(status) {
    const el = document.getElementById('connection-status');
    if (el) {
      el.textContent = status;
      el.className = 'connection-status ' + status.toLowerCase().replace(/[^a-z]/g, '-');
    }
  }

  _setAgentState(state) {
    const el = document.getElementById('agent-state');
    if (el) {
      el.className = `agent-state ${state}`;
      const label = el.querySelector('.state-label');
      if (label) {
        label.textContent = state.charAt(0).toUpperCase() + state.slice(1);
      }
    }
    const avatarEl = document.getElementById('avatar-container');
    if (avatarEl) avatarEl.dataset.agentState = state;
  }

  _showLoading(visible) {
    const el = document.getElementById('loading-overlay');
    if (el) el.classList.toggle('hidden', !visible);
  }

  _setLoadingText(text) {
    const el = document.getElementById('loading-text');
    if (el) el.textContent = text;
  }

  _showError(message) {
    const el = document.getElementById('error-toast');
    if (el) {
      el.textContent = message;
      el.classList.remove('hidden');
      setTimeout(() => el.classList.add('hidden'), 5000);
    }
  }

  _showConversationId(id) {
    const el = document.getElementById('conversation-id');
    if (el) el.textContent = id ? `ID: ${id.slice(0, 12)}…` : '';
  }

  _showMediaPopup(type, url) {
    const ac = new AbortController();
    const { signal } = ac;

    // Cascade position: stack each new popup slightly down
    const offset = this._popupCount * 24;
    this._popupCount++;

    // --- Build popup DOM ---
    // Spawn next to avatar top-left: 1/3 of popup width (≈107px) overlaps avatar,
    // 2/3 (≈213px) sits to its left. Avatar left edge = calc(50vw - 28.125vh).
    const popup = document.createElement('div');
    popup.className = 'image-popup';
    popup.style.top = (76 + offset) + 'px';
    popup.style.left = `calc(50vw - 28.125vh - 213px + ${offset}px)`;
    popup.style.zIndex = ++App._topZ;

    const card = document.createElement('div');
    card.className = 'image-popup-card';

    // Drag header
    const header = document.createElement('div');
    header.className = 'image-popup-header';
    header.textContent = type === 'video' ? '▶ VIDEO' : '◈ IMAGE';

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn image-popup-close';
    closeBtn.title = 'Close';
    closeBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

    // Media element
    let mediaEl;
    if (type === 'image') {
      mediaEl = document.createElement('img');
      mediaEl.className = 'image-popup-img';
      mediaEl.alt = 'Generated image';
      mediaEl.src = url;
    } else {
      mediaEl = document.createElement('video');
      mediaEl.className = 'image-popup-video';
      mediaEl.controls = true;
      mediaEl.playsInline = true;
      mediaEl.src = url;
      mediaEl.load();
    }

    // Download button
    const downloadBtn = document.createElement('button');
    downloadBtn.className = 'image-popup-download';
    downloadBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Download`;

    // Resize handle
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'image-popup-resize-handle';

    card.appendChild(header);
    card.appendChild(closeBtn);
    card.appendChild(mediaEl);
    card.appendChild(downloadBtn);
    card.appendChild(resizeHandle);
    popup.appendChild(card);
    document.body.appendChild(popup);

    // --- Wire close ---
    closeBtn.addEventListener('click', () => {
      if (type === 'video') { /** @type {HTMLVideoElement} */ (mediaEl).pause(); mediaEl.src = ''; }
      ac.abort();
      popup.remove();
    }, { signal });

    // --- Wire download ---
    const ext = type === 'video' ? 'mp4' : 'jpg';
    downloadBtn.addEventListener('click', () => {
      const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(url)}`;
      fetch(proxyUrl)
        .then(r => r.blob())
        .then(blob => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `${type}-${Date.now()}.${ext}`;
          a.click();
          URL.revokeObjectURL(a.href);
        })
        .catch(() => window.open(url, '_blank'));
    }, { signal });

    // --- Bring to front on any click ---
    popup.addEventListener('mousedown', () => {
      popup.style.zIndex = ++App._topZ;
    }, { signal });

    // --- Drag & resize ---
    this._makeDraggable(popup, header, signal);
    this._makeResizable(popup, card, resizeHandle, signal);
  }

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
    this._diaryPopup = popup;

    const card = document.createElement('div');
    card.className = 'image-popup-card diary-popup-card';

    const header = document.createElement('div');
    header.className = 'image-popup-header';
    header.textContent = '◈ DIARY';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn image-popup-close';
    closeBtn.title = 'Close';
    closeBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

    // 7-day date strip
    const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let selectedDay = today;

    const dateStrip = document.createElement('div');
    dateStrip.className = 'diary-date-strip';

    const dayBtns = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const btn = document.createElement('button');
      btn.className = 'diary-date-btn' + (i === 0 ? ' active' : '');
      btn.innerHTML = `<span class="diary-date-btn-day">${DAY_NAMES[d.getDay()]}</span><span class="diary-date-btn-num">${d.getDate()}</span>`;
      btn.dataset.ts = d.getTime();
      dateStrip.appendChild(btn);
      dayBtns.push(btn);
    }

    const body = document.createElement('div');
    body.className = 'diary-popup-body';
    body.innerHTML = `<div class="diary-loading">Loading…</div>`;

    const footer = document.createElement('div');
    footer.className = 'diary-popup-footer';
    const genBtn = document.createElement('button');
    genBtn.className = 'diary-generate-btn';
    genBtn.textContent = 'Generate Entry';
    footer.appendChild(genBtn);

    card.appendChild(header);
    card.appendChild(closeBtn);
    card.appendChild(dateStrip);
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
      this._diaryPopup = null;
    }, { signal });

    // Drag
    this._makeDraggable(popup, header, signal);

    // Load entries for a given day
    const loadEntries = async (day) => {
      body.innerHTML = `<div class="diary-loading">Loading…</div>`;
      try {
        const appId = this.appId || 'default';
        const startOfDay = new Date(day);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(day);
        endOfDay.setHours(23, 59, 59, 999);
        const result = await API.diary.query(appId, STORAGE.getUserId(), startOfDay.getTime(), endOfDay.getTime());
        const diaries = result.data?.diaries || [];
        if (diaries.length === 0) {
          body.innerHTML = `<div class="diary-empty">No entry for this day.<br>Click "Generate Entry" to create one.</div>`;
        } else {
          body.innerHTML = '';
          diaries.forEach(entry => {
            const item = document.createElement('div');
            item.className = 'diary-entry';

            const contentDiv = document.createElement('div');
            contentDiv.className = 'diary-entry-content';
            contentDiv.textContent = entry.content;

            item.appendChild(contentDiv);
            body.appendChild(item);
          });
        }
      } catch (err) {
        body.innerHTML = '';
        const errDiv = document.createElement('div');
        errDiv.className = 'diary-error';
        errDiv.textContent = `Failed to load entries. ${err.message}`;
        body.appendChild(errDiv);
      }
    };

    // Day strip click handler
    dateStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('.diary-date-btn');
      if (!btn) return;
      dayBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedDay = new Date(Number(btn.dataset.ts));
      loadEntries(selectedDay);
    }, { signal });

    await loadEntries(selectedDay);

    // Generate button
    genBtn.addEventListener('click', async () => {
      genBtn.disabled = true;
      genBtn.textContent = 'Generating…';
      try {
        const appId = this.appId || 'default';
        await API.diary.generate(appId, STORAGE.getUserId(), selectedDay.getTime());
        await loadEntries(selectedDay);
      } catch (err) {
        this._showError('Failed to generate diary entry.');
      } finally {
        genBtn.disabled = false;
        genBtn.textContent = 'Generate Entry';
      }
    }, { signal });
  }

  _startStatsPolling() {
    const panel = document.getElementById('stats-panel');
    if (panel) panel.classList.add('active');

    this._statsInterval = setInterval(() => {
      const stats = this.agoraManager.getStats();
      if (stats) this._updateStatsPanel(stats);
    }, 2000);
  }

  _stopStatsPolling() {
    if (this._statsInterval) { clearInterval(this._statsInterval); this._statsInterval = null; }
    const panel = document.getElementById('stats-panel');
    if (panel) panel.classList.remove('active');
    this._statsHistory = { rtt: [], recvBitrate: [], fps: [] };
    ['spark-rtt-line','spark-rtt-area','spark-recv-line','spark-recv-area','spark-fps-line','spark-fps-area']
      .forEach(id => { const el = document.getElementById(id); if (el) el.setAttribute('points',''); });
    // Reset all stat values
    const resets = {
      'stat-rtt': '-- ms', 'stat-recv-bitrate': '-- kbps', 'stat-send-bitrate': '-- kbps',
      'stat-uptime': '00m:00s', 'stat-resolution': '--', 'stat-fps': '-- fps',
      'stat-video-delay': '-- ms', 'stat-pkt-loss': '0%', 'stat-audio-bitrate': '-- kbps',
      'stat-audio-delay': '-- ms', 'stat-volume-val': '0', 'stat-quality-label': '-- / --',
      'stat-conn-state': 'OFFLINE',
    };
    for (const [id, val] of Object.entries(resets)) {
      const el = document.getElementById(id); if (el) el.textContent = val;
    }
    const pktBar = document.getElementById('stat-pkt-loss-bar');
    if (pktBar) pktBar.style.width = '0%';
    const volBar = document.getElementById('stat-volume-bar');
    if (volBar) volBar.style.width = '0%';
    this._updateBars('stat-uplink-bars', 0);
    this._updateBars('stat-downlink-bars', 0);
  }

  _updateStatsPanel(stats) {
    // RTT + sparkline
    const rttEl = document.getElementById('stat-rtt');
    if (rttEl) rttEl.textContent = stats.rtt > 0 ? `${stats.rtt} ms` : '-- ms';
    if (stats.rtt > 0) {
      this._statsHistory.rtt.push(stats.rtt);
      if (this._statsHistory.rtt.length > 15) this._statsHistory.rtt.shift();
      this._drawSparkline('spark-rtt-line', 'spark-rtt-area', this._statsHistory.rtt);
    }

    // Bitrates (SDK gives bps → convert to kbps)
    const recvEl = document.getElementById('stat-recv-bitrate');
    const recvKbps = stats.recvBitrate > 0 ? Math.round(stats.recvBitrate / 1000) : 0;
    if (recvEl) recvEl.textContent = recvKbps > 0 ? `${recvKbps} kbps` : '-- kbps';
    if (recvKbps > 0) {
      this._statsHistory.recvBitrate.push(recvKbps);
      if (this._statsHistory.recvBitrate.length > 15) this._statsHistory.recvBitrate.shift();
      this._drawSparkline('spark-recv-line', 'spark-recv-area', this._statsHistory.recvBitrate);
    }
    const sendEl = document.getElementById('stat-send-bitrate');
    if (sendEl) sendEl.textContent = stats.sendBitrate > 0 ? `${Math.round(stats.sendBitrate / 1000)} kbps` : '-- kbps';

    // Session uptime
    const uptimeEl = document.getElementById('stat-uptime');
    if (uptimeEl && stats.duration > 0) {
      const m = Math.floor(stats.duration / 60).toString().padStart(2, '0');
      const s = (stats.duration % 60).toString().padStart(2, '0');
      uptimeEl.textContent = `${m}m:${s}s`;
    }

    // Network quality bars (scale 1-6: 1=best, 6=worst; 0=unknown)
    const { uplink, downlink } = stats.networkQuality;
    this._updateBars('stat-uplink-bars', uplink);
    this._updateBars('stat-downlink-bars', downlink);
    const qualityEl = document.getElementById('stat-quality-label');
    if (qualityEl) {
      const labels = ['--', 'EXC', 'GD', 'FAIR', 'POOR', 'BAD', 'OFF'];
      qualityEl.textContent = `${labels[uplink] || '--'} / ${labels[downlink] || '--'}`;
    }

    // Video stats
    if (stats.video) {
      const resEl = document.getElementById('stat-resolution');
      if (resEl) {
        const w = stats.video.receiveResolutionWidth;
        const h = stats.video.receiveResolutionHeight;
        resEl.textContent = (w && h) ? `${w}×${h}` : '--';
      }
      const fpsEl = document.getElementById('stat-fps');
      const fps = stats.video.receiveFrameRate;
      if (fpsEl) fpsEl.textContent = fps != null ? `${fps} fps` : '-- fps';
      if (fps != null && fps > 0) {
        this._statsHistory.fps.push(fps);
        if (this._statsHistory.fps.length > 15) this._statsHistory.fps.shift();
        this._drawSparkline('spark-fps-line', 'spark-fps-area', this._statsHistory.fps);
      }
      const vDelayEl = document.getElementById('stat-video-delay');
      if (vDelayEl) vDelayEl.textContent = stats.video.receiveDelay != null ? `${parseFloat(stats.video.receiveDelay).toFixed(2)} ms` : '-- ms';
      const pktLoss = stats.video.packetLossRate != null ? Math.min(100, Math.round(stats.video.packetLossRate * 100)) : 0;
      const pktEl = document.getElementById('stat-pkt-loss');
      if (pktEl) pktEl.textContent = `${pktLoss}%`;
      const pktBar = document.getElementById('stat-pkt-loss-bar');
      if (pktBar) pktBar.style.width = `${pktLoss}%`;
    }

    // Audio stats
    if (stats.audio) {
      const aBitrateEl = document.getElementById('stat-audio-bitrate');
      if (aBitrateEl) aBitrateEl.textContent = stats.audio.receiveBitrate != null ? `${Math.round(stats.audio.receiveBitrate / 1000)} kbps` : '-- kbps';
      const aDelayEl = document.getElementById('stat-audio-delay');
      if (aDelayEl) aDelayEl.textContent = stats.audio.receiveDelay != null ? `${parseFloat(stats.audio.receiveDelay).toFixed(2)} ms` : '-- ms';
    }

    // Volume level (0-100)
    const vol = Math.round(Math.min(100, stats.volumeLevel));
    const volBar = document.getElementById('stat-volume-bar');
    if (volBar) volBar.style.width = `${vol}%`;
    const volVal = document.getElementById('stat-volume-val');
    if (volVal) volVal.textContent = vol;

    // Connection state
    const connEl = document.getElementById('stat-conn-state');
    if (connEl) connEl.textContent = 'ONLINE';
  }

  // Draws a sparkline polyline + filled area polygon into SVG elements by id.
  // history: array of numbers; viewBox is 200×30.
  _drawSparkline(lineId, areaId, history) {
    if (history.length < 2) return;
    const W = 200, H = 28;
    const min = Math.min(...history);
    const max = Math.max(...history);
    const range = max - min || 1;
    const pts = history.map((v, i) => {
      const x = (i / (history.length - 1)) * W;
      const y = H - ((v - min) / range) * H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const lineEl = document.getElementById(lineId);
    if (lineEl) lineEl.setAttribute('points', pts.join(' '));
    const areaEl = document.getElementById(areaId);
    if (areaEl) areaEl.setAttribute('points', `0,${H} ${pts.join(' ')} ${W},${H}`);
  }

  // quality: 0=unknown, 1=excellent … 6=disconnected
  _updateBars(containerId, quality) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const bars = container.querySelectorAll('span');
    // Map quality → number of lit bars (0=0, 1=6, 2=5, 3=4, 4=3, 5=2, 6=1)
    const litCount = quality === 0 ? 0 : Math.max(0, 7 - quality);
    // Determine color class
    const colorClass = quality <= 2 ? 'lit' : quality <= 4 ? 'lit-warn' : 'lit-bad';
    const baseHeights = [5, 9, 13, 17, 22, 28];
    bars.forEach((bar, i) => {
      bar.style.height = baseHeights[i] + 'px';
      bar.className = i < litCount ? colorClass : '';
    });
  }

  _makeDraggable(popup, handle, signal) {
    let isDragging = false, offsetX = 0, offsetY = 0;

    handle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      isDragging = true;
      offsetX = e.clientX - popup.offsetLeft;
      offsetY = e.clientY - popup.offsetTop;
      e.preventDefault();
    }, { signal });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      popup.style.left = (e.clientX - offsetX) + 'px';
      popup.style.top = (e.clientY - offsetY) + 'px';
    }, { signal });

    document.addEventListener('mouseup', () => {
      isDragging = false;
    }, { signal });
  }

  _makeResizable(_popup, card, handle, signal) {
    let isResizing = false, startX = 0, startY = 0, startW = 0, startH = 0;

    handle.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      isResizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startW = card.offsetWidth;
      startH = card.offsetHeight;
      e.preventDefault();
      e.stopPropagation();
    }, { signal });

    document.addEventListener('mousemove', (e) => {
      if (!isResizing) return;
      const newW = Math.max(160, startW + (e.clientX - startX));
      const newH = Math.max(140, startH + (e.clientY - startY));
      card.style.width = newW + 'px';
      card.style.height = newH + 'px';
    }, { signal });

    document.addEventListener('mouseup', () => {
      isResizing = false;
    }, { signal });
  }

}

App._topZ = 60;

// Bootstrap
window.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
