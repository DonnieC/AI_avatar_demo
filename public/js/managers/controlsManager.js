// controlsManager.js — Start/stop, mute, settings modal

class ControlsManager {
  constructor(app) {
    this.app = app;
    this.isRunning = false;

    this.startBtn = document.getElementById('start-btn');
    this.muteBtn = document.getElementById('mute-btn');
    this.settingsBtn = document.getElementById('settings-btn');
    this.settingsModal = document.getElementById('settings-modal');
    this.settingsForm = document.getElementById('settings-form');
    this.closeSettingsBtn = document.getElementById('close-settings');
    this.textInput = document.getElementById('text-input');
    this.sendBtn = document.getElementById('send-btn');
    this.chatToggleBtn = document.getElementById('chat-toggle-btn');
    this.chatPanel = document.querySelector('.chat-panel');

    this._bindEvents();
    this._loadSettings();
  }

  _bindEvents() {
    this.startBtn?.addEventListener('click', () => {
      if (this.isRunning) {
        this.app.stopConversation();
      } else {
        this.app.startConversation();
      }
    });

    this.muteBtn?.addEventListener('click', async () => {
      const muted = await this.app.agoraManager.toggleMute();
      this._updateMuteBtn(muted);
    });

    this.settingsBtn?.addEventListener('click', () => {
      this.settingsModal?.classList.remove('hidden');
    });

    this.closeSettingsBtn?.addEventListener('click', () => {
      this._saveSettings();
      this.settingsModal?.classList.add('hidden');
    });

    this.settingsModal?.addEventListener('click', (e) => {
      if (e.target === this.settingsModal) {
        this._saveSettings();
        this.settingsModal.classList.add('hidden');
      }
    });

    document.getElementById('enable-diary')?.addEventListener('change', async (e) => {
      const enabled = e.target.checked;
      const diaryBtn = document.getElementById('diary-btn');
      if (diaryBtn) diaryBtn.style.display = enabled ? '' : 'none';
      const appId = this.app.appId;
      const userId = STORAGE.getUserId();
      if (!appId) return;
      try {
        await API.diary.setEnabled(appId, userId, enabled);
      } catch (err) {
        console.warn('[Diary] setEnabled error:', err);
        this.app._showError('Could not update diary setting.');
        e.target.checked = !enabled;
        if (diaryBtn) diaryBtn.style.display = !enabled ? '' : 'none';
      }
    });

    this.chatToggleBtn?.addEventListener('click', () => {
      const hidden = this.chatPanel?.classList.toggle('hidden');
      this.chatToggleBtn.classList.toggle('active', !hidden);
    });

    this.sendBtn?.addEventListener('click', () => this._sendText());
    this.textInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this._sendText();
      }
    });
  }

  _sendText() {
    const text = this.textInput?.value?.trim();
    if (!text || !this.isRunning) return;
    this.app.agoraManager.sendTextMessage(text);
    this.textInput.value = '';
  }

  setRunning(running) {
    this.isRunning = running;
    if (this.startBtn) {
      if (running) {
        this.startBtn.textContent = 'End Call';
        this.startBtn.classList.add('running');
      } else {
        this.startBtn.textContent = 'Start Call';
        this.startBtn.classList.remove('running');
      }
    }
    if (this.muteBtn) this.muteBtn.disabled = !running;
    const useDataStream = document.querySelector('input[name="transcript-mode"]:checked')?.value === 'datastream';
    const chatInputRow = document.querySelector('.chat-input-row');
    if (this.textInput) this.textInput.disabled = !running || useDataStream;
    if (this.sendBtn) this.sendBtn.disabled = !running || useDataStream;
    if (chatInputRow) chatInputRow.style.display = useDataStream ? 'none' : '';
    if (this.chatPanel) {
      this.chatPanel.classList.toggle('hidden', !running);
      this.chatToggleBtn?.classList.toggle('active', running);
    }
  }

  getSettings() {
    const providerEl = document.querySelector('input[name="agent-provider"]:checked');
    const provider = providerEl?.value || 'sentino';
    const username = document.getElementById('username')?.value?.trim() || '';
    const greeting = document.getElementById('greeting-message')?.value?.trim() || '';
    const sampleRate = parseInt(document.getElementById('sample-rate')?.value) || CONFIG.DEFAULT_SAMPLE_RATE;
    const languages = Array.from(
      document.querySelectorAll('#language-checkboxes input:checked')
    ).map(cb => cb.value);

    const enableAvatar = document.getElementById('enable-avatar')?.checked ?? true;
    const enableDiary = document.getElementById('enable-diary')?.checked ?? false;
    const enableBgMusic = document.getElementById('enable-bgmusic')?.checked ?? true;
    const transcriptModeEl = document.querySelector('input[name="transcript-mode"]:checked');
    const transcriptMode = transcriptModeEl?.value || 'datastream';

    return {
      provider,
      username: username || undefined,
      greeting: greeting || undefined,
      sampleRate,
      languages: languages.length > 0 ? languages : CONFIG.DEFAULT_LANGUAGES,
      enableAvatar,
      enableDiary,
      enableBgMusic,
      transcriptMode,
    };
  }

  _saveSettings() {
    const settings = this.getSettings();
    if (settings.username) STORAGE.setUsername(settings.username);
    STORAGE.saveSettings(settings);
    if (typeof this.onSettingsSaved === 'function') this.onSettingsSaved(settings);
  }

  _loadSettings() {
    const savedUsername = STORAGE.getUsername();
    if (savedUsername) {
      const el = document.getElementById('username');
      if (el) el.value = savedUsername;
    }

    const saved = STORAGE.loadSettings();
    if (saved) {
      if (saved.provider) {
        const el = document.querySelector(`input[name="agent-provider"][value="${saved.provider}"]`);
        if (el) el.checked = true;
      }
      if (saved.greeting) {
        const el = document.getElementById('greeting-message');
        if (el) el.value = saved.greeting;
      }
      if (saved.sampleRate) {
        const el = document.getElementById('sample-rate');
        if (el) el.value = saved.sampleRate;
      }
      if (saved.languages) {
        document.querySelectorAll('#language-checkboxes input').forEach(cb => {
          cb.checked = saved.languages.includes(cb.value);
        });
      }
      if (saved.enableAvatar !== undefined) {
        const el = document.getElementById('enable-avatar');
        if (el) el.checked = saved.enableAvatar;
      }
      if (saved.enableDiary !== undefined) {
        const el = document.getElementById('enable-diary');
        if (el) el.checked = saved.enableDiary;
      }
      if (saved.enableBgMusic !== undefined) {
        const el = document.getElementById('enable-bgmusic');
        if (el) el.checked = saved.enableBgMusic;
      }
      if (saved.transcriptMode) {
        const el = document.querySelector(`input[name="transcript-mode"][value="${saved.transcriptMode}"]`);
        if (el) el.checked = true;
      }
    }
  }

  _updateMuteBtn(muted) {
    if (this.muteBtn) {
      this.muteBtn.innerHTML = muted
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>';
      this.muteBtn.classList.toggle('muted', muted);
      this.muteBtn.title = muted ? 'Unmute' : 'Mute';
    }
  }

}
