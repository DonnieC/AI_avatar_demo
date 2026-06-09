// config.js — API helpers, constants, localStorage utilities

const CONFIG = {
  DEFAULT_SAMPLE_RATE: 16000,
  DEFAULT_LANGUAGES: ['zh', 'en', 'ja'],
  SUPPORTED_LANGUAGES: [
    { code: 'zh', label: '中文（简体）' },
    { code: 'en', label: 'English' },
    { code: 'ja', label: '日本語' },
    { code: 'ko', label: '한국어' },
    { code: 'fr', label: 'Français' },
    { code: 'de', label: 'Deutsch' },
    { code: 'es', label: 'Español' },
    { code: 'pt', label: 'Português' },
    { code: 'ru', label: 'Русский' },
    { code: 'ar', label: 'العربية' },
    { code: 'hi', label: 'हिन्दी' },
    { code: 'id', label: 'Bahasa Indonesia' },
    { code: 'ms', label: 'Bahasa Melayu' },
    { code: 'th', label: 'ภาษาไทย' },
    { code: 'vi', label: 'Tiếng Việt' },
    { code: 'tr', label: 'Türkçe' },
    { code: 'it', label: 'Italiano' },
    { code: 'nl', label: 'Nederlands' },
    { code: 'fa', label: 'فارسی' },
  ],
  VRM_MODEL_URL: '/assets/avatars/Milk.vrm',
  VRM_CDN: {
    THREE: 'https://cdn.jsdelivr.net/npm/three@0.168.0/build/three.module.js',
    THREE_ADDONS: 'https://cdn.jsdelivr.net/npm/three@0.168.0/examples/jsm/',
    THREE_VRM: 'https://cdn.jsdelivr.net/npm/@pixiv/three-vrm@3.2.0/lib/three-vrm.module.js',
  },
};

// --- API helpers ---

const API = {
  async start({ provider, agent_id, user_id, device_id, greeting_message, languages, sample_rate, enable_avatar, enable_rtm }) {
    const res = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, agent_id, user_id, device_id, greeting_message, languages, sample_rate, enable_avatar, enable_rtm }),
    });
    const data = await res.json();
    console.log('[API] Start response:', {
      provider: data.provider || provider || 'sentino',
      channel: data.channel,
      conversation_id: data.conversation_id,
      agent_id: data.agent_id,
      rtc_uid: data.rtc_uid,
    });
    if (!res.ok) throw new Error(data.error?.message || `Start failed: ${res.status}`);
    return data; // { app_id, channel, conversation_id, status }
  },

  async stop(conversation_id, provider) {
    const res = await fetch('/api/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversation_id, provider }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Stop failed: ${res.status}`);
    return data;
  },

  async status(conversation_id) {
    const res = await fetch(`/api/status?conversation_id=${encodeURIComponent(conversation_id)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Status failed: ${res.status}`);
    return data;
  },

  async history(conversation_id) {
    const res = await fetch(`/api/history?conversation_id=${encodeURIComponent(conversation_id)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `History failed: ${res.status}`);
    return data;
  },

  async getConfig() {
    const res = await fetch('/api/config');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Config failed: ${res.status}`);
    return data;
  },
};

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

// --- localStorage utilities ---

const STORAGE = {
  getUsername() {
    return localStorage.getItem('sentino_username') || null;
  },

  setUsername(name) {
    if (name) localStorage.setItem('sentino_username', name);
  },

  getUserId() {
    const username = STORAGE.getUsername();
    if (username) return username;
    let id = localStorage.getItem('sentino_user_id');
    if (!id) {
      id = 'user_' + crypto.randomUUID();
      localStorage.setItem('sentino_user_id', id);
    }
    return id;
  },

  getDeviceId() {
    let id = localStorage.getItem('sentino_device_id');
    if (!id) {
      id = 'device_' + crypto.randomUUID();
      localStorage.setItem('sentino_device_id', id);
    }
    return id;
  },

  saveSettings(settings) {
    localStorage.setItem('sentino_settings', JSON.stringify(settings));
  },

  loadSettings() {
    try {
      const raw = localStorage.getItem('sentino_settings');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
};
