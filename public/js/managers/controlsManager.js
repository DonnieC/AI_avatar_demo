// controlsManager.js — Start/stop, mute, settings modal

class ControlsManager {
  constructor(app) {
    this.app = app;
    this.isRunning = false;

    this.startBtn = document.getElementById('start-btn');
    this.muteBtn = document.getElementById('mute-btn');
    this.settingsBtn = document.getElementById('settings-btn');
    this.uiLanguageSelect = document.getElementById('ui-language-select');
    this.callBackBtn = document.getElementById('call-back-btn');
    this.characterSelectBtn = document.getElementById('character-select-btn');
    this.settingsModal = document.getElementById('settings-modal');
    this.settingsForm = document.getElementById('settings-form');
    this.closeSettingsBtn = document.getElementById('close-settings');
    this.textInput = document.getElementById('text-input');
    this.sendBtn = document.getElementById('send-btn');
    this.chatToggleBtn = document.getElementById('chat-toggle-btn');
    this.chatPanel = document.querySelector('.chat-panel');
    this.characterScreen = document.getElementById('character-select-screen');
    this.characterRosterView = document.getElementById('character-roster-view');
    this.englishCoachView = document.getElementById('english-coach-view');
    this.characterCardGrid = document.getElementById('character-card-grid');
    this.characterContinueBtn = document.getElementById('character-continue-btn');
    this.characterReadout = document.getElementById('character-selected-readout');
    this.teacherCardGrid = document.getElementById('teacher-card-grid');
    this.teacherCreateToggleBtn = document.getElementById('teacher-create-toggle-btn');
    this.teacherFormPanel = document.getElementById('teacher-form-panel');
    this.teacherFormTitle = document.getElementById('teacher-form-title');
    this.teacherSaveBtn = document.getElementById('teacher-save-btn');
    this.teacherCancelBtn = document.getElementById('teacher-cancel-btn');
    this.teacherBackBtn = document.getElementById('teacher-back-btn');
    this.teacherContinueBtn = document.getElementById('teacher-continue-btn');
    this.teacherReadout = document.getElementById('teacher-selected-readout');
    this.practiceModeGrid = document.getElementById('practice-mode-grid');
    this.promptPreview = document.getElementById('coach-prompt-preview');
    this.promptResetBtn = document.getElementById('coach-reset-prompt-btn');
    this.selectedCharacterId = localStorage.getItem('selected_character_id') || CONFIG.CHARACTER_PRESETS[0]?.id || '';
    this.selectedTeacherId = localStorage.getItem('selected_english_teacher_id') || '';
    this.selectedPracticeMode = localStorage.getItem('english_coach_practice_mode') || 'free-conversation';

    this._buildCharacterOptions();
    this._buildCharacterCards();
    this._buildPracticeModeCards();
    this._renderTeacherCards();
    this._bindEvents();
    this._loadSettings();
    this._loadLessonSetup();
    this._initUiLanguage();
    this._selectCharacter(this.selectedCharacterId, { applyPreset: false });
    this._selectTeacher(this.selectedTeacherId || this._allEnglishTeachers()[0]?.id, { applySettings: false });
    this._syncProviderFields();
    this._updateCoachPromptPreview();
    this._updateLessonHud();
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
      this._syncProviderOptions();
      this.settingsModal?.classList.remove('hidden');
    });

    this.uiLanguageSelect?.addEventListener('change', (e) => {
      UI_I18N.set(e.target.value);
      this._refreshLocalizedUi();
    });

    this.callBackBtn?.addEventListener('click', () => {
      if (this.isRunning) return;
      this._showEnglishCoachView();
      this.characterScreen?.classList.remove('hidden');
    });

    this.characterSelectBtn?.addEventListener('click', () => {
      if (this.isRunning) return;
      if (this.selectedCharacterId === 'english-coach') {
        this._showEnglishCoachView();
      } else {
        this._showCharacterRoster();
      }
      this.characterScreen?.classList.remove('hidden');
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

    document.querySelectorAll('input[name="agent-provider"]').forEach(input => {
      input.addEventListener('change', () => this._syncProviderFields());
    });

    document.getElementById('character-preset')?.addEventListener('change', (e) => {
      this._selectCharacter(e.target.value);
    });

    this.characterContinueBtn?.addEventListener('click', () => {
      if (!this.selectedCharacterId) return;
      if (this.selectedCharacterId === 'english-coach') {
        this._showEnglishCoachView();
        return;
      }
      this._applyCharacterPreset(this.selectedCharacterId);
      this._saveSettings();
      this.characterScreen?.classList.add('hidden');
    });

    this.teacherBackBtn?.addEventListener('click', () => this._showCharacterRoster());

    this.teacherCreateToggleBtn?.addEventListener('click', () => {
      this._prefillTeacherForm(null);
      this.teacherFormPanel?.classList.remove('hidden');
    });

    this.teacherCancelBtn?.addEventListener('click', () => {
      this.teacherFormPanel?.classList.add('hidden');
    });

    this.teacherSaveBtn?.addEventListener('click', () => this._saveTeacherFromForm());

    this.teacherContinueBtn?.addEventListener('click', () => {
      const teacher = this._getTeacher(this.selectedTeacherId);
      if (!teacher) return;
      this._applyCoachLessonSettings(teacher);
      this._saveSettings();
      this.characterScreen?.classList.add('hidden');
    });

    this.promptResetBtn?.addEventListener('click', () => {
      this._updateCoachPromptPreview({ force: true });
    });

    [
      'lesson-topic',
      'lesson-goal',
      'lesson-difficulty',
      'lesson-correction-timing',
      'lesson-teaching-language',
      'lesson-vocabulary',
    ].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        this._saveLessonSetup();
        this._updateCoachPromptPreview();
        this._updateLessonHud();
      });
      document.getElementById(id)?.addEventListener('change', () => {
        this._saveLessonSetup();
        this._updateCoachPromptPreview();
        this._updateLessonHud();
      });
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

  _initUiLanguage() {
    if (this.uiLanguageSelect) this.uiLanguageSelect.value = UI_I18N.current();
    UI_I18N.apply();
    this._refreshLocalizedUi();
  }

  _t(key) {
    return UI_I18N.t(key);
  }

  _refreshLocalizedUi() {
    UI_I18N.apply();
    this._buildPracticeModeCards();
    this._renderTeacherCards();
    this._selectCharacter(this.selectedCharacterId, { applyPreset: false });
    this._selectTeacher(this.selectedTeacherId || this._allEnglishTeachers()[0]?.id, { applySettings: false });
    this._syncCallBackButton();
    if (this.startBtn && !this.isRunning) {
      this.startBtn.textContent = this.selectedCharacterId === 'english-coach' ? this._t('startLesson') : this._t('startCall');
    }
  }

  setRunning(running) {
    this.isRunning = running;
    if (this.startBtn) {
      if (running) {
        this.startBtn.textContent = this._t('endCall');
        this.startBtn.classList.add('running');
      } else {
        this.startBtn.textContent = this.selectedCharacterId === 'english-coach' ? this._t('startLesson') : this._t('startCall');
        this.startBtn.classList.remove('running');
      }
    }
    if (this.muteBtn) this.muteBtn.disabled = !running;
    if (this.characterSelectBtn) this.characterSelectBtn.disabled = running;
    this._syncCallBackButton();
    const useDataStream = document.querySelector('input[name="transcript-mode"]:checked')?.value === 'datastream';
    const chatInputRow = document.querySelector('.chat-input-row');
    if (this.textInput) this.textInput.disabled = !running || useDataStream;
    if (this.sendBtn) this.sendBtn.disabled = !running || useDataStream;
    if (chatInputRow) chatInputRow.style.display = useDataStream ? 'none' : '';
    if (this.chatPanel) {
      this.chatPanel.classList.toggle('hidden', !running);
      this.chatToggleBtn?.classList.toggle('active', running);
    }
    this._setLessonHudVisible(running && this.selectedCharacterId === 'english-coach');
  }

  getSettings() {
    const characterId = this.selectedCharacterId || document.getElementById('character-preset')?.value || CONFIG.CHARACTER_PRESETS[0]?.id;
    const providerEl = document.querySelector('input[name="agent-provider"]:checked');
    const provider = characterId === 'english-coach' ? 'agora-convoai' : (providerEl?.value || 'sentino');
    const coachTeacher = characterId === 'english-coach' ? this._getTeacher(this.selectedTeacherId) : null;
    const coachLesson = characterId === 'english-coach' ? this._getLessonSetup() : null;
    const coachPrompt = coachTeacher && coachLesson ? this._getFinalCoachPrompt(coachTeacher, coachLesson) : '';
    const systemPrompt = coachPrompt || document.getElementById('system-prompt')?.value?.trim() || '';
    const username = document.getElementById('username')?.value?.trim() || '';
    const greeting = coachTeacher?.greeting || document.getElementById('greeting-message')?.value?.trim() || '';
    const sampleRate = parseInt(document.getElementById('sample-rate')?.value) || CONFIG.DEFAULT_SAMPLE_RATE;
    const selectedLanguages = Array.from(
      document.querySelectorAll('#language-checkboxes input:checked')
    ).map(cb => cb.value);
    const languages = coachLesson
      ? this._asrLanguagesForLesson(coachLesson)
      : selectedLanguages;

    const enableAvatar = document.getElementById('enable-avatar')?.checked ?? true;
    const enableDiary = document.getElementById('enable-diary')?.checked ?? false;
    const enableBgMusic = document.getElementById('enable-bgmusic')?.checked ?? true;
    const transcriptModeEl = document.querySelector('input[name="transcript-mode"]:checked');
    const transcriptMode = transcriptModeEl?.value || 'datastream';

    return {
      provider,
      characterId,
      systemPrompt: systemPrompt || undefined,
      englishCoach: coachTeacher && coachLesson ? {
        teacherId: coachTeacher.id,
        teacherName: coachTeacher.name,
        practiceMode: coachLesson.modeId,
        practiceModeName: coachLesson.modeName,
        topic: coachLesson.topic,
        goal: coachLesson.goal,
        difficulty: coachLesson.difficulty,
        correctionTiming: coachLesson.correctionTiming,
        teachingLanguage: coachLesson.teachingLanguage,
        practiceLanguage: coachLesson.practiceLanguage,
        vocabulary: coachLesson.vocabulary,
      } : undefined,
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
      if (saved.characterId) {
        const el = document.getElementById('character-preset');
        if (el) el.value = saved.characterId;
        this.selectedCharacterId = saved.characterId;
      }
      if (saved.systemPrompt) {
        const el = document.getElementById('system-prompt');
        if (el) el.value = saved.systemPrompt;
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

  _buildCharacterOptions() {
    const select = document.getElementById('character-preset');
    if (!select) return;
    select.innerHTML = '';
    CONFIG.CHARACTER_PRESETS.forEach(character => {
      const option = document.createElement('option');
      option.value = character.id;
      option.textContent = character.name;
      select.appendChild(option);
    });
  }

  _getCharacterPreset(id) {
    return CONFIG.CHARACTER_PRESETS.find(character => character.id === id) || CONFIG.CHARACTER_PRESETS[0];
  }

  _practiceModes() {
    return [
      {
        id: 'free-conversation',
        name: 'Free Conversation',
        detail: 'Natural speaking practice with light corrections.',
        nameKey: 'freeConversation',
        detailKey: 'freeConversationDetail',
        focus: ['natural replies', 'follow-up questions', 'fluency'],
      },
      {
        id: 'pronunciation-drill',
        name: 'Pronunciation Drill',
        detail: 'Short repeatable drills for clearer sounds and rhythm.',
        nameKey: 'pronunciationDrill',
        detailKey: 'pronunciationDrillDetail',
        focus: ['sounds', 'stress', 'intonation'],
      },
      {
        id: 'roleplay',
        name: 'Roleplay',
        detail: 'Scenario-based speaking practice.',
        nameKey: 'roleplay',
        detailKey: 'roleplayDetail',
        focus: ['scenario', 'phrases', 'confidence'],
      },
      {
        id: 'interview-practice',
        name: 'Interview Practice',
        detail: 'Structured answers with concise feedback.',
        nameKey: 'interviewPractice',
        detailKey: 'interviewPracticeDetail',
        focus: ['STAR answers', 'clarity', 'confidence'],
      },
      {
        id: 'business-meeting',
        name: 'Business Meeting',
        detail: 'Meetings, demos, negotiation, and polite disagreement.',
        nameKey: 'businessMeeting',
        detailKey: 'businessMeetingDetail',
        focus: ['business tone', 'concise updates', 'discussion'],
      },
      {
        id: 'grammar-correction',
        name: 'Grammar Correction',
        detail: 'Correct mistakes and practice better sentence patterns.',
        nameKey: 'grammarCorrection',
        detailKey: 'grammarCorrectionDetail',
        focus: ['accuracy', 'patterns', 'examples'],
      },
    ];
  }

  _getPracticeMode(id) {
    return this._practiceModes().find(mode => mode.id === id) || this._practiceModes()[0];
  }

  _practiceModeLabel(mode) {
    return this._t(mode.nameKey) || mode.name;
  }

  _buildPracticeModeCards() {
    if (!this.practiceModeGrid) return;
    this.practiceModeGrid.innerHTML = '';
    this._practiceModes().forEach(mode => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'practice-mode-card';
      card.dataset.modeId = mode.id;
      card.innerHTML = `
        <div class="practice-mode-name">${this._escapeHtml(this._practiceModeLabel(mode))}</div>
        <div class="practice-mode-detail">${this._escapeHtml(this._t(mode.detailKey) || mode.detail)}</div>
      `;
      card.addEventListener('click', () => this._selectPracticeMode(mode.id));
      this.practiceModeGrid.appendChild(card);
    });
    this._selectPracticeMode(this.selectedPracticeMode, { updatePrompt: false });
  }

  _selectPracticeMode(id, options = {}) {
    const mode = this._getPracticeMode(id);
    this.selectedPracticeMode = mode.id;
    localStorage.setItem('english_coach_practice_mode', mode.id);
    document.querySelectorAll('.practice-mode-card').forEach(card => {
      card.classList.toggle('selected', card.dataset.modeId === mode.id);
    });
    if (options.updatePrompt !== false) {
      this._saveLessonSetup();
      this._updateCoachPromptPreview();
      this._updateLessonHud();
    }
  }

  _buildCharacterCards() {
    if (!this.characterCardGrid) return;
    this.characterCardGrid.innerHTML = '';
    CONFIG.CHARACTER_PRESETS.forEach(character => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `character-card accent-${character.accent || 'cyan'}`;
      card.dataset.characterId = character.id;
      card.innerHTML = `
        <div class="character-card-topline">
          <span>${character.unitId || character.id}</span>
          <span>ONLINE</span>
        </div>
        <div class="character-portrait" aria-hidden="true">
          <span>${character.initials || character.name.slice(0, 2)}</span>
        </div>
        <div class="character-card-name">${character.name}</div>
        <div class="character-card-role">${character.role || 'Voice Agent'}</div>
        <div class="character-card-meta">
          <span>LANG ${character.badge || (character.languages || []).join('/')}</span>
          <span>${character.style || 'Realtime'}</span>
        </div>
      `;
      card.addEventListener('click', () => this._selectCharacter(character.id, { applyPreset: false }));
      this.characterCardGrid.appendChild(card);
    });
  }

  _showCharacterRoster() {
    this.characterRosterView?.classList.remove('hidden');
    this.englishCoachView?.classList.add('hidden');
    this.teacherFormPanel?.classList.add('hidden');
  }

  _showEnglishCoachView() {
    this.characterRosterView?.classList.add('hidden');
    this.englishCoachView?.classList.remove('hidden');
    this._renderTeacherCards();
    if (!this.selectedTeacherId) {
      this._selectTeacher(this._allEnglishTeachers()[0]?.id, { applySettings: false });
    }
  }

  _defaultEnglishTeachers() {
    const character = this._getCharacterPreset('english-coach');
    return [
      {
        id: 'default-english-coach',
        builtIn: true,
        name: 'AI English Coach',
        specialty: 'Spoken English practice',
        level: 'Intermediate',
        style: 'Friendly corrections',
        accent: 'Neutral',
        correctionLevel: 'Balanced',
        responseLength: 'Short',
        description: 'Balanced coach for everyday spoken English.',
        behavior: {
          correctAfter: true,
          askFollowup: true,
          giveExamples: true,
          useRoleplay: false,
        },
        language: 'en',
        provider: 'agora-convoai',
        transcriptMode: 'rtm',
        greeting: character?.greeting || 'こんにちは。AI English Coachです。今日は英語で何を練習しましょうか？',
        systemPrompt: character?.systemPrompt || '',
      },
    ];
  }

  _loadCustomTeachers() {
    try {
      const raw = localStorage.getItem('english_coach_teachers');
      const teachers = raw ? JSON.parse(raw) : [];
      return Array.isArray(teachers) ? teachers : [];
    } catch {
      return [];
    }
  }

  _saveCustomTeachers(teachers) {
    localStorage.setItem('english_coach_teachers', JSON.stringify(teachers));
  }

  _allEnglishTeachers() {
    return [...this._defaultEnglishTeachers(), ...this._loadCustomTeachers()];
  }

  _getTeacher(id) {
    return this._allEnglishTeachers().find(teacher => teacher.id === id) || this._allEnglishTeachers()[0];
  }

  _renderTeacherCards() {
    if (!this.teacherCardGrid) return;
    const teachers = this._allEnglishTeachers();
    this.teacherCardGrid.innerHTML = '';
    teachers.forEach(teacher => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'teacher-card';
      card.dataset.teacherId = teacher.id;
      card.innerHTML = `
        <div class="teacher-card-topline">
          <span>${teacher.builtIn ? 'BUILT-IN' : 'CUSTOM'}</span>
          <span>${teacher.provider === 'agora-convoai' ? 'AGORA' : 'SENTINO'}</span>
        </div>
        <div class="teacher-card-name">${this._escapeHtml(teacher.name)}</div>
        <div class="teacher-card-specialty">${this._escapeHtml(teacher.specialty || 'English practice')}</div>
        <div class="teacher-card-meta">
          <span>${this._escapeHtml(teacher.level || 'Intermediate')}</span>
          <span>${this._escapeHtml(teacher.style || 'Friendly')}</span>
        </div>
        ${teacher.builtIn ? '' : `
          <div class="teacher-card-actions">
            <span class="teacher-action-btn" data-action="edit">${this._t('edit')}</span>
            <span class="teacher-action-btn danger" data-action="delete">${this._t('delete')}</span>
          </div>
        `}
      `;
      card.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (actionEl) {
          e.stopPropagation();
          const action = actionEl.dataset.action;
          if (action === 'edit') this._editTeacher(teacher.id);
          if (action === 'delete') this._deleteTeacher(teacher.id);
          return;
        }
        this._selectTeacher(teacher.id, { applySettings: false });
      });
      this.teacherCardGrid.appendChild(card);
    });
    this._selectTeacher(this.selectedTeacherId || teachers[0]?.id, { applySettings: false });
  }

  _selectTeacher(id, options = {}) {
    const teacher = this._getTeacher(id);
    if (!teacher) return;
    this.selectedTeacherId = teacher.id;
    localStorage.setItem('selected_english_teacher_id', teacher.id);
    document.querySelectorAll('.teacher-card').forEach(card => {
      card.classList.toggle('selected', card.dataset.teacherId === teacher.id);
    });
    if (this.teacherReadout) {
      const mode = this._getPracticeMode(this.selectedPracticeMode);
      this.teacherReadout.textContent = `${teacher.name} / ${this._practiceModeLabel(mode)} / ${teacher.level || 'Intermediate'}`;
    }
    if (this.teacherContinueBtn) this.teacherContinueBtn.disabled = false;
    if (options.applySettings) this._applyTeacherSettings(teacher);
    this._updateCoachPromptPreview();
    this._updateLessonHud();
  }

  _prefillTeacherForm(teacher = null) {
    const source = teacher || this._defaultEnglishTeachers()[0];
    this._setValue('teacher-edit-id', teacher?.builtIn ? '' : teacher?.id || '');
    if (this.teacherFormTitle) {
      this.teacherFormTitle.textContent = teacher && !teacher.builtIn ? this._t('editTeacherProfile') : this._t('newTeacherProfile');
    }
    if (this.teacherSaveBtn) {
      this.teacherSaveBtn.textContent = teacher && !teacher.builtIn ? this._t('saveChanges') : this._t('saveTeacher');
    }
    this._setValue('teacher-name', teacher && !teacher.builtIn ? teacher.name : '');
    this._setValue('teacher-accent', source.accent || 'Neutral');
    this._setValue('teacher-specialty', source.specialty || 'Daily conversation');
    this._setValue('teacher-level', source.level || 'Intermediate');
    this._setValue('teacher-style', source.style || 'Friendly corrections');
    this._setValue('teacher-correction-level', source.correctionLevel || 'Balanced');
    this._setValue('teacher-response-length', source.responseLength || 'Short');
    this._setValue('teacher-language', source.language || 'en');
    this._setValue('teacher-provider', 'agora-convoai');
    this._setValue('teacher-transcript-mode', source.transcriptMode || 'datastream');
    this._setValue('teacher-greeting', source.greeting || '');
    this._setValue('teacher-description', source.description || '');
    this._setChecked('teacher-correct-after', source.behavior?.correctAfter !== false);
    this._setChecked('teacher-ask-followup', source.behavior?.askFollowup !== false);
    this._setChecked('teacher-give-examples', source.behavior?.giveExamples !== false);
    this._setChecked('teacher-use-roleplay', source.behavior?.useRoleplay === true);
    this._setValue('teacher-system-prompt', source.systemPrompt || this._buildTeacherPrompt(source, this._getLessonSetup()));
  }

  _editTeacher(id) {
    const teacher = this._getTeacher(id);
    if (!teacher || teacher.builtIn) return;
    this._selectTeacher(teacher.id, { applySettings: false });
    this._prefillTeacherForm(teacher);
    this.teacherFormPanel?.classList.remove('hidden');
  }

  _deleteTeacher(id) {
    const teacher = this._getTeacher(id);
    if (!teacher || teacher.builtIn) return;

    const ok = window.confirm(`Delete "${teacher.name}"?`);
    if (!ok) return;

    const remaining = this._loadCustomTeachers().filter(item => item.id !== id);
    this._saveCustomTeachers(remaining);

    if (this.selectedTeacherId === id) {
      this.selectedTeacherId = this._defaultEnglishTeachers()[0]?.id || '';
      localStorage.setItem('selected_english_teacher_id', this.selectedTeacherId);
    }

    const editId = document.getElementById('teacher-edit-id')?.value;
    if (editId === id) this.teacherFormPanel?.classList.add('hidden');

    this._renderTeacherCards();
  }

  _saveTeacherFromForm() {
    const name = document.getElementById('teacher-name')?.value?.trim();
    if (!name) {
      this.app._showError('Teacher name is required.');
      return;
    }

    const accent = document.getElementById('teacher-accent')?.value || 'Neutral';
    const specialty = document.getElementById('teacher-specialty')?.value || 'English practice';
    const level = document.getElementById('teacher-level')?.value || 'Intermediate';
    const style = document.getElementById('teacher-style')?.value || 'Friendly corrections';
    const correctionLevel = document.getElementById('teacher-correction-level')?.value || 'Balanced';
    const responseLength = document.getElementById('teacher-response-length')?.value || 'Short';
    const language = document.getElementById('teacher-language')?.value || 'en';
    const provider = 'agora-convoai';
    const transcriptMode = document.getElementById('teacher-transcript-mode')?.value || 'datastream';
    const greeting = document.getElementById('teacher-greeting')?.value?.trim()
      || `Hi, I am ${name}. What should we practice today?`;
    const description = document.getElementById('teacher-description')?.value?.trim()
      || `${style} coach focused on ${specialty}.`;
    const behavior = {
      correctAfter: document.getElementById('teacher-correct-after')?.checked ?? true,
      askFollowup: document.getElementById('teacher-ask-followup')?.checked ?? true,
      giveExamples: document.getElementById('teacher-give-examples')?.checked ?? true,
      useRoleplay: document.getElementById('teacher-use-roleplay')?.checked ?? false,
    };
    const draftTeacher = {
      name,
      specialty,
      level,
      style,
      accent,
      correctionLevel,
      responseLength,
      language,
      provider,
      transcriptMode,
      greeting,
      description,
      behavior,
    };
    const systemPrompt = document.getElementById('teacher-system-prompt')?.value?.trim()
      || this._buildTeacherPrompt(draftTeacher, this._getLessonSetup());
    const editId = document.getElementById('teacher-edit-id')?.value || '';

    const teacher = {
      id: editId || `teacher_${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`,
      name,
      specialty,
      level,
      style,
      accent,
      correctionLevel,
      responseLength,
      language,
      provider,
      transcriptMode,
      greeting,
      description,
      behavior,
      systemPrompt,
    };

    const teachers = this._loadCustomTeachers();
    const existingIndex = teachers.findIndex(item => item.id === editId);
    if (existingIndex >= 0) {
      teacher.createdAt = teachers[existingIndex].createdAt;
      teacher.updatedAt = new Date().toISOString();
      teachers[existingIndex] = teacher;
    } else {
      teacher.createdAt = new Date().toISOString();
      teachers.push(teacher);
    }
    this._saveCustomTeachers(teachers);
    this.teacherFormPanel?.classList.add('hidden');
    this._renderTeacherCards();
    this._selectTeacher(teacher.id, { applySettings: true });
    this._updateCoachPromptPreview();
  }

  _getLessonSetup() {
    const mode = this._getPracticeMode(this.selectedPracticeMode);
    const vocabulary = (document.getElementById('lesson-vocabulary')?.value || '')
      .split(',')
      .map(item => item.trim())
      .filter(Boolean);
    return {
      modeId: mode.id,
      modeName: mode.name,
      modeDetail: mode.detail,
      topic: document.getElementById('lesson-topic')?.value?.trim() || 'Open speaking practice',
      goal: document.getElementById('lesson-goal')?.value?.trim() || 'Speak more naturally and confidently.',
      difficulty: document.getElementById('lesson-difficulty')?.value || 'Balanced',
      correctionTiming: document.getElementById('lesson-correction-timing')?.value || 'After I finish',
      teachingLanguage: document.getElementById('lesson-teaching-language')?.value || 'Japanese',
      practiceLanguage: 'English',
      vocabulary,
    };
  }

  _saveLessonSetup() {
    localStorage.setItem('english_coach_lesson_setup', JSON.stringify(this._getLessonSetup()));
  }

  _loadLessonSetup() {
    try {
      const saved = JSON.parse(localStorage.getItem('english_coach_lesson_setup') || '{}');
      this._setValue('lesson-topic', saved.topic || 'Daily conversation practice');
      this._setValue('lesson-goal', saved.goal || 'Speak naturally and get concise corrections.');
      this._setValue('lesson-difficulty', saved.difficulty || 'Balanced');
      this._setValue('lesson-correction-timing', saved.correctionTiming || 'After I finish');
      this._setValue('lesson-teaching-language', saved.teachingLanguage || 'Japanese');
      this._setValue('lesson-vocabulary', Array.isArray(saved.vocabulary) ? saved.vocabulary.join(', ') : 'Could I get, I would like, That sounds good');
    } catch {
      this._setValue('lesson-topic', 'Daily conversation practice');
      this._setValue('lesson-goal', 'Speak naturally and get concise corrections.');
      this._setValue('lesson-teaching-language', 'Japanese');
      this._setValue('lesson-vocabulary', 'Could I get, I would like, That sounds good');
    }
  }

  _buildTeacherPrompt(teacher, lesson) {
    const vocabulary = lesson.vocabulary?.length ? lesson.vocabulary.join(', ') : 'none';
    const behavior = teacher.behavior || {};
    const teachingLanguageRules = lesson.teachingLanguage === 'English'
      ? [
          '- Use English as the main teaching and practice language.',
          '- Keep explanations simple and concise for a realtime voice lesson.',
        ]
      : [
          `- Use ${lesson.teachingLanguage || 'Japanese'} as the main language for explanations, instructions, encouragement, and correction reasons.`,
          `- Use ${lesson.practiceLanguage || 'English'} for target sentences, corrected examples, vocabulary, pronunciation targets, and roleplay dialogue.`,
          `- Do not translate every ${lesson.practiceLanguage || 'English'} sentence unless the learner asks or seems confused.`,
          `- Keep ${lesson.teachingLanguage || 'Japanese'} explanations concise because this is a realtime voice lesson.`,
        ];
    return [
      'Highest priority language policy:',
      lesson.teachingLanguage === 'English'
        ? '- Start the conversation in English and use English as the main teaching language.'
        : `- Start the conversation in ${lesson.teachingLanguage || 'Japanese'}. Use ${lesson.teachingLanguage || 'Japanese'} as the main teaching language.`,
      `- Use ${lesson.practiceLanguage || 'English'} when giving target sentences, corrected examples, vocabulary, pronunciation targets, or roleplay dialogue.`,
      '',
      `You are ${teacher.name || 'an AI English coach'}, a realtime AI English teacher.`,
      '',
      'Teacher profile:',
      `- Specialty: ${teacher.specialty || 'Spoken English practice'}`,
      `- Target level: ${teacher.level || 'Intermediate'}`,
      `- Accent target: ${teacher.accent || 'Neutral'}`,
      `- Teaching style: ${teacher.style || 'Friendly corrections'}`,
      `- Correction level: ${teacher.correctionLevel || 'Balanced'}`,
      `- Response length: ${teacher.responseLength || 'Short'}`,
      `- Support language: ${teacher.language || 'en'}`,
      '',
      'Lesson setup:',
      `- Practice mode: ${lesson.modeName}`,
      `- Mode purpose: ${lesson.modeDetail}`,
      `- Topic: ${lesson.topic}`,
      `- Goal: ${lesson.goal}`,
      `- Difficulty: ${lesson.difficulty}`,
      `- Correction timing: ${lesson.correctionTiming}`,
      `- Teaching language: ${lesson.teachingLanguage || 'Japanese'}`,
      `- Practice target language: ${lesson.practiceLanguage || 'English'}`,
      `- ASR should accept: ${this._asrLanguagesForLesson(lesson).join(', ')}`,
      `- Target vocabulary: ${vocabulary}`,
      '',
      'Language rules:',
      ...teachingLanguageRules,
      '',
      'Behavior rules:',
      `- Correct after the user finishes: ${behavior.correctAfter !== false ? 'yes' : 'no'}`,
      `- Ask follow-up questions: ${behavior.askFollowup !== false ? 'yes' : 'no'}`,
      `- Give natural example sentences: ${behavior.giveExamples !== false ? 'yes' : 'no'}`,
      `- Use roleplay often: ${behavior.useRoleplay ? 'yes' : 'no'}`,
      '- Keep responses short enough for a live voice conversation.',
      '- Focus on spoken English, not long textbook explanations.',
      `- The learner will often speak ${lesson.practiceLanguage || 'English'} while practicing. Treat that as expected, not as a language mismatch.`,
      '- Correct important grammar, vocabulary, pronunciation, or naturalness issues.',
      '- When correcting, give the better sentence and one short reason.',
      '- End most turns with one clear question or speaking task.',
    ].join('\n');
  }

  _applyTeacherSettings(teacher) {
    this._selectCharacter('english-coach', { applyPreset: false });
    this._setCheckedRadio('agent-provider', 'agora-convoai');
    this._setCheckedRadio('transcript-mode', teacher.transcriptMode || 'datastream');
    this._setValue('greeting-message', teacher.greeting || '');
    this._setValue('system-prompt', teacher.systemPrompt || '');
    document.querySelectorAll('#language-checkboxes input').forEach(cb => {
      cb.checked = cb.value === (teacher.language || 'en');
    });
    this._syncProviderFields();
  }

  _applyCoachLessonSettings(teacher) {
    const lesson = this._getLessonSetup();
    const prompt = this._getFinalCoachPrompt(teacher, lesson);
    this._applyTeacherSettings({ ...teacher, systemPrompt: prompt });
    this._applyLessonAsrLanguage(lesson);
    localStorage.setItem('english_coach_active_lesson', JSON.stringify({ teacher, lesson, prompt }));
    this._saveLessonSetup();
    this._updateLessonHud({ teacher, lesson });
  }

  _languageCodeForTeachingLanguage(language) {
    const mapping = {
      Japanese: 'ja',
      English: 'en',
      Chinese: 'zh',
    };
    return mapping[language] || 'ja';
  }

  _asrLanguagesForLesson(lesson) {
    const teachingCode = this._languageCodeForTeachingLanguage(lesson?.teachingLanguage);
    return [...new Set(['en', teachingCode])];
  }

  _applyLessonAsrLanguage(lesson) {
    const codes = this._asrLanguagesForLesson(lesson);
    document.querySelectorAll('#language-checkboxes input').forEach(cb => {
      cb.checked = codes.includes(cb.value);
    });
  }

  _getFinalCoachPrompt(teacher, lesson) {
    const editedPrompt = this.promptPreview?.value?.trim();
    return editedPrompt || this._buildTeacherPrompt(teacher, lesson);
  }

  _updateCoachPromptPreview(options = {}) {
    const teacher = this._getTeacher(this.selectedTeacherId);
    if (!teacher || !this.promptPreview) return;
    const generated = this._buildTeacherPrompt(teacher, this._getLessonSetup());
    this.promptPreview.value = generated;
    if (options.force) {
      this._setValue('system-prompt', generated);
    }
  }

  _updateLessonHud(config = null) {
    const active = config || (() => {
      try {
        return JSON.parse(localStorage.getItem('english_coach_active_lesson') || 'null');
      } catch {
        return null;
      }
    })();
    const teacher = active?.teacher || this._getTeacher(this.selectedTeacherId);
    const lesson = active?.lesson || this._getLessonSetup();
    this._setText('lesson-hud-teacher', teacher?.name || '--');
    this._setText('lesson-hud-teacher-meta', `${teacher?.specialty || '--'} / ${teacher?.correctionLevel || 'Balanced'}`);
    this._setText('lesson-hud-mode', lesson?.modeId ? this._practiceModeLabel(this._getPracticeMode(lesson.modeId)) : lesson?.modeName || '--');
    this._setText('lesson-hud-topic', lesson?.topic || '--');
    this._setText('lesson-hud-goal', lesson?.goal || '--');
    this._setText('lesson-hud-correction', `${lesson?.teachingLanguage || 'Japanese'} teaching / ${lesson?.correctionTiming || '--'}`);
    const vocabEl = document.getElementById('lesson-hud-vocab');
    if (vocabEl) {
      const words = lesson?.vocabulary?.length ? lesson.vocabulary : this._getPracticeMode(this.selectedPracticeMode).focus;
      vocabEl.innerHTML = words.map(word => `<span>${this._escapeHtml(word)}</span>`).join('');
    }
  }

  _setLessonHudVisible(visible) {
    document.getElementById('lesson-hud-panel')?.classList.toggle('hidden', !visible);
  }

  _setValue(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value;
  }

  _setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  _setChecked(id, value) {
    const el = document.getElementById(id);
    if (el) el.checked = !!value;
  }

  _setCheckedRadio(name, value) {
    const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
    if (el) el.checked = true;
  }

  _escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  _selectCharacter(id, options = {}) {
    const character = this._getCharacterPreset(id);
    if (!character) return;
    this.selectedCharacterId = character.id;
    localStorage.setItem('selected_character_id', character.id);

    const select = document.getElementById('character-preset');
    if (select) select.value = character.id;

    document.querySelectorAll('.character-card').forEach(card => {
      card.classList.toggle('selected', card.dataset.characterId === character.id);
    });

    if (this.characterReadout) {
      this.characterReadout.textContent = `${character.unitId || character.id} / ${character.name}`;
    }
    if (this.characterContinueBtn) this.characterContinueBtn.disabled = false;
    if (this.startBtn && !this.isRunning) {
      this.startBtn.textContent = character.id === 'english-coach' ? this._t('startLesson') : this._t('startCall');
    }
    if (this.characterSelectBtn) {
      this.characterSelectBtn.title = character.id === 'english-coach' ? this._t('editLessonSetup') : this._t('selectCharacterTitle');
    }
    this._syncProviderOptions();
    this._syncCallBackButton();
    if (character.id !== 'english-coach') this._setLessonHudVisible(false);

    if (options.applyPreset !== false) this._applyCharacterPreset(character.id);
  }

  _applyCharacterPreset(id) {
    const character = this._getCharacterPreset(id);
    if (!character) return;

    const promptEl = document.getElementById('system-prompt');
    if (promptEl) promptEl.value = character.systemPrompt || '';

    const greetingEl = document.getElementById('greeting-message');
    if (greetingEl) greetingEl.value = character.greeting || '';

    if (Array.isArray(character.languages) && character.languages.length > 0) {
      document.querySelectorAll('#language-checkboxes input').forEach(cb => {
        cb.checked = character.languages.includes(cb.value);
      });
    }
  }

  _syncProviderFields() {
    const provider = document.querySelector('input[name="agent-provider"]:checked')?.value || 'sentino';
    const promptLabel = document.getElementById('system-prompt-label');
    if (promptLabel) promptLabel.style.display = provider === 'agora-convoai' ? '' : 'none';
  }

  _syncProviderOptions() {
    const coachSelected = this.selectedCharacterId === 'english-coach';
    const sentinoOption = document.getElementById('provider-sentino-option');
    if (sentinoOption) sentinoOption.style.display = coachSelected ? 'none' : '';
    if (coachSelected) this._setCheckedRadio('agent-provider', 'agora-convoai');
    this._syncProviderFields();
  }

  _syncCallBackButton() {
    const showCoachBack = this.selectedCharacterId === 'english-coach' && !this.isRunning;
    this.callBackBtn?.classList.toggle('hidden', !showCoachBack);
    this.characterSelectBtn?.classList.toggle('hidden', showCoachBack);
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
