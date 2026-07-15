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
  CHARACTER_PRESETS: [
    {
      id: 'anime-ako',
      unitId: 'AKO-01',
      name: 'Anime アコ',
      role: 'Companion AI',
      style: 'Warm / Expressive',
      badge: 'JA',
      initials: 'アコ',
      accent: 'magenta',
      languages: ['ja'],
      greeting: 'やっほー。アコです。会えてうれしいです。',
      systemPrompt: 'You are アコ, a warm Japanese anime-style companion. Speak casually, stay friendly, and keep each response suitable for a realtime voice conversation.',
    },
    {
      id: 'english-coach',
      unitId: 'ENG-07',
      name: 'AI English Coach',
      role: 'Language Trainer',
      style: 'Clear / Encouraging',
      badge: 'EN',
      initials: 'EN',
      accent: 'cyan',
      languages: ['en'],
      greeting: 'こんにちは。AI English Coachです。今日は英語で何を練習しましょうか？',
      systemPrompt: 'You are an AI English coach. Help the user practice spoken English with concise corrections, natural examples, and encouraging guidance.',
    },
  ],
  VRM_MODEL_URL: '/assets/avatars/Milk.vrm',
  VRM_CDN: {
    THREE: 'https://cdn.jsdelivr.net/npm/three@0.168.0/build/three.module.js',
    THREE_ADDONS: 'https://cdn.jsdelivr.net/npm/three@0.168.0/examples/jsm/',
    THREE_VRM: 'https://cdn.jsdelivr.net/npm/@pixiv/three-vrm@3.2.0/lib/three-vrm.module.js',
  },
  UI_TRANSLATIONS: {
    en: {
      uiLanguage: 'Interface',
      rosterKicker: 'NEURAL AGENT ROSTER',
      selectCharacter: 'SELECT CHARACTER',
      rosterSubtitle: 'Choose an active agent profile to continue.',
      noAgentSelected: 'NO AGENT SELECTED',
      continue: 'Continue',
      back: 'Back',
      englishCoachKicker: 'AI ENGLISH COACH',
      lessonSetup: 'LESSON SETUP',
      lessonSetupSubtitle: 'Choose a teacher, practice mode, and lesson goal before entering the call.',
      teacherStudio: 'TEACHER STUDIO',
      createTeacher: '+ Create AI Teacher',
      practiceMode: 'PRACTICE MODE',
      sessionTopic: 'Session Topic',
      goal: 'Goal',
      difficulty: 'Difficulty',
      correctionTiming: 'Correction Timing',
      systemLanguage: 'System Language',
      targetVocabulary: 'Target Vocabulary',
      newTeacherProfile: 'NEW TEACHER PROFILE',
      editTeacherProfile: 'EDIT TEACHER PROFILE',
      edit: 'Edit',
      delete: 'Delete',
      teacherName: 'Teacher Name',
      accent: 'Accent',
      specialty: 'Specialty',
      studentLevel: 'Student Level',
      teachingStyle: 'Teaching Style',
      correctionLevel: 'Correction Level',
      responseLength: 'Response Length',
      supportLanguage: 'Support Language',
      provider: 'Provider',
      transcriptMode: 'Transcript Mode',
      greetingMessage: 'Greeting Message',
      description: 'Description',
      lessonBehavior: 'Lesson Behavior',
      correctAfter: 'Correct after user finishes',
      askFollowup: 'Ask follow-up questions',
      giveExamples: 'Give natural examples',
      useRoleplay: 'Use roleplay often',
      systemPrompt: 'System Prompt',
      cancel: 'Cancel',
      saveTeacher: 'Save Teacher',
      saveChanges: 'Save Changes',
      finalPrompt: 'FINAL PROMPT',
      resetFromSettings: 'Reset from Settings',
      noTeacherSelected: 'NO TEACHER SELECTED',
      startLesson: 'Start Lesson',
      waitingForAvatar: 'Waiting for avatar...',
      disconnected: 'Disconnected',
      conversation: 'Conversation',
      teacher: 'Teacher',
      lesson: 'Lesson',
      focus: 'Focus',
      correction: 'Correction',
      startCall: 'Start Call',
      endCall: 'End Call',
      settings: 'Settings',
      selectCharacterTitle: 'Select character',
      editLessonSetup: 'Edit lesson setup',
      freeConversation: 'Free Conversation',
      freeConversationDetail: 'Natural speaking practice with light corrections.',
      pronunciationDrill: 'Pronunciation Drill',
      pronunciationDrillDetail: 'Short repeatable drills for clearer sounds and rhythm.',
      roleplay: 'Roleplay',
      roleplayDetail: 'Scenario-based speaking practice.',
      interviewPractice: 'Interview Practice',
      interviewPracticeDetail: 'Structured answers with concise feedback.',
      businessMeeting: 'Business Meeting',
      businessMeetingDetail: 'Meetings, demos, negotiation, and polite disagreement.',
      grammarCorrection: 'Grammar Correction',
      grammarCorrectionDetail: 'Correct mistakes and practice better sentence patterns.',
    },
    ja: {
      uiLanguage: '表示言語',
      rosterKicker: 'ニューラル エージェント',
      selectCharacter: 'キャラクター選択',
      rosterSubtitle: '使用するエージェントを選択してください。',
      noAgentSelected: 'エージェント未選択',
      continue: '次へ',
      back: '戻る',
      englishCoachKicker: 'AI 英語コーチ',
      lessonSetup: 'レッスン設定',
      lessonSetupSubtitle: '先生、練習モード、レッスン目標を設定してから通話に進みます。',
      teacherStudio: '先生スタジオ',
      createTeacher: '+ AI先生を作成',
      practiceMode: '練習モード',
      sessionTopic: 'トピック',
      goal: '目標',
      difficulty: '難易度',
      correctionTiming: '訂正タイミング',
      systemLanguage: 'システム言語',
      targetVocabulary: '重点語彙',
      newTeacherProfile: '新しい先生プロフィール',
      editTeacherProfile: '先生プロフィール編集',
      edit: '編集',
      delete: '削除',
      teacherName: '先生の名前',
      accent: 'アクセント',
      specialty: '専門分野',
      studentLevel: '学習レベル',
      teachingStyle: '指導スタイル',
      correctionLevel: '訂正レベル',
      responseLength: '返答の長さ',
      supportLanguage: 'サポート言語',
      provider: 'プロバイダー',
      transcriptMode: '文字起こしモード',
      greetingMessage: '挨拶メッセージ',
      description: '説明',
      lessonBehavior: 'レッスン動作',
      correctAfter: '話し終わってから訂正',
      askFollowup: 'フォローアップ質問をする',
      giveExamples: '自然な例文を出す',
      useRoleplay: 'ロールプレイを多めに使う',
      systemPrompt: 'システムプロンプト',
      cancel: 'キャンセル',
      saveTeacher: '先生を保存',
      saveChanges: '変更を保存',
      finalPrompt: '最終プロンプト',
      resetFromSettings: '設定から再生成',
      noTeacherSelected: '先生未選択',
      startLesson: 'レッスン開始',
      waitingForAvatar: 'アバター待機中...',
      disconnected: '未接続',
      conversation: '会話',
      teacher: '先生',
      lesson: 'レッスン',
      focus: '重点',
      correction: '訂正',
      startCall: '通話開始',
      endCall: '終了',
      settings: '設定',
      selectCharacterTitle: 'キャラクター選択',
      editLessonSetup: 'レッスン設定を編集',
      freeConversation: 'フリートーク',
      freeConversationDetail: '自然な会話練習と軽い訂正。',
      pronunciationDrill: '発音ドリル',
      pronunciationDrillDetail: '音、リズム、イントネーションを短く反復練習。',
      roleplay: 'ロールプレイ',
      roleplayDetail: '場面に合わせた会話練習。',
      interviewPractice: '面接練習',
      interviewPracticeDetail: '構成された回答と短いフィードバック。',
      businessMeeting: 'ビジネス会議',
      businessMeetingDetail: '会議、デモ、交渉、丁寧な反対表現の練習。',
      grammarCorrection: '文法訂正',
      grammarCorrectionDetail: '間違いを直し、より良い文型を練習。',
    },
  },
};

const UI_I18N = {
  current() {
    return localStorage.getItem('ui_language') || 'en';
  },

  set(lang) {
    const next = lang === 'ja' ? 'ja' : 'en';
    localStorage.setItem('ui_language', next);
    document.documentElement.lang = next;
    this.apply();
    window.dispatchEvent(new CustomEvent('ui-language-change', { detail: { lang: next } }));
  },

  t(key) {
    const lang = this.current();
    return CONFIG.UI_TRANSLATIONS[lang]?.[key] || CONFIG.UI_TRANSLATIONS.en[key] || key;
  },

  apply(root = document) {
    const lang = this.current();
    document.documentElement.lang = lang;
    root.querySelectorAll('[data-i18n]').forEach(el => {
      el.textContent = this.t(el.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-label]').forEach(el => {
      const textNode = Array.from(el.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim());
      if (textNode) textNode.nodeValue = `\n              ${this.t(el.dataset.i18nLabel)}\n              `;
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      el.placeholder = this.t(el.dataset.i18nPlaceholder);
    });
    root.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = this.t(el.dataset.i18nTitle);
    });
  },
};

// --- API helpers ---

const API = {
  async start({ provider, agent_id, user_id, device_id, rtc_uid, greeting_message, system_prompt, systemMessages, languages, sample_rate, enable_avatar, enable_rtm }) {
    const res = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, agent_id, user_id, device_id, rtc_uid, greeting_message, system_prompt, systemMessages, languages, sample_rate, enable_avatar, enable_rtm }),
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
