require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const SENTINO_BASE_URL = process.env.SENTINO_BASE_URL || 'https://api.sentino.jp/api/v1';
const SENTINO_API_KEY = process.env.SENTINO_API_KEY;
const SENTINO_AGENT_ID = process.env.SENTINO_AGENT_ID;
const SENTINO_TEMPLATE_ID = process.env.SENTINO_TEMPLATE_ID;
const SENTINO_WORKSPACE_ID = process.env.SENTINO_WORKSPACE_ID;
const AUTH_USERNAME = process.env.AUTH_USERNAME;
const AUTH_PASSWORD = process.env.AUTH_PASSWORD;
const AGORA_APP_ID = process.env.AGORA_APP_ID;
const AGORA_CONVOAI_BASE_URL = (process.env.AGORA_CONVOAI_BASE_URL || '').replace(/\/+$/, '');
const AGORA_AUTH_HEADER = process.env.AGORA_AUTH_HEADER;
const AGORA_CUSTOMER_ID = process.env.AGORA_CUSTOMER_ID;
const AGORA_CUSTOMER_SECRET = process.env.AGORA_CUSTOMER_SECRET;
const AGORA_VENDOR_LLM_PRESET = process.env.AGORA_VENDOR_LLM_PRESET;
const AGORA_VENDOR_LLM_URL = process.env.AGORA_VENDOR_LLM_URL || 'https://api.openai.com/v1/chat/completions';
const AGORA_VENDOR_LLM_API_KEY = process.env.AGORA_VENDOR_LLM_API_KEY;
const AGORA_RTC_TOKEN = process.env.AGORA_RTC_TOKEN || '';
const AGORA_CHANNEL_PREFIX = process.env.AGORA_CHANNEL_PREFIX || 'sentino-avatar';
const AGORA_ASR_VENDOR = process.env.AGORA_ASR_VENDOR || 'deepgram';
const AGORA_ASR_LANGUAGE = process.env.AGORA_ASR_LANGUAGE || 'en-US';
const AGORA_ASR_MODEL = process.env.AGORA_ASR_MODEL || '';
const AGORA_TTS_VENDOR = process.env.AGORA_TTS_VENDOR || 'azure';
const AGORA_TTS_VOICE = process.env.AGORA_TTS_VOICE || '';
const AGORA_TTS_MODEL = process.env.AGORA_TTS_MODEL || '';
const AGORA_IDLE_TIMEOUT_SECONDS = Number.parseInt(process.env.AGORA_IDLE_TIMEOUT_SECONDS || '3600', 10);
const AGORA_RTC_UID = process.env.AGORA_RTC_UID || '1';
const AGORA_AGENT_RTC_UID = process.env.AGORA_AGENT_RTC_UID || '0';
const AGORA_AKOOL_AVATAR_ENABLED = process.env.AGORA_AKOOL_AVATAR_ENABLED === 'true';
const AGORA_AKOOL_AVATAR_API_KEY = process.env.AGORA_AKOOL_AVATAR_API_KEY || '';
const AGORA_AKOOL_AVATAR_ID = process.env.AGORA_AKOOL_AVATAR_ID || '';
const AGORA_AKOOL_AVATAR_UID = process.env.AGORA_AKOOL_AVATAR_UID || '3';
const AGORA_AVATAR_AGENT_RTC_UID = process.env.AGORA_AVATAR_AGENT_RTC_UID || '2';

function basicAuth(req, res, next) {
  // Skip auth if credentials are not configured
  if (!AUTH_USERNAME || !AUTH_PASSWORD) return next();

  const authHeader = req.headers['authorization'] || '';
  const match = authHeader.match(/^Basic (.+)$/);
  if (match) {
    const [user, pass] = Buffer.from(match[1], 'base64').toString().split(':');
    if (user === AUTH_USERNAME && pass === AUTH_PASSWORD) return next();
  }

  res.setHeader('WWW-Authenticate', 'Basic realm="Sentino Voice Chat"');
  res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/lib/agora-rtc', express.static(path.join(__dirname, 'node_modules/agora-rtc-sdk-ng')));
app.use('/lib/agora-rtm', express.static(path.join(__dirname, 'node_modules/agora-rtm-sdk')));
app.use('/api', basicAuth);

function sentinoHeaders() {
  return {
    'Authorization': `Bearer ${SENTINO_API_KEY}`,
    'Content-Type': 'application/json',
    'X-Trace-ID': uuidv4(),
  };
}

function parseJsonObject(value, fallback = {}) {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parseJsonArray(value, fallback = []) {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function deepMerge(baseValue, overrideValue) {
  if (
    typeof baseValue !== 'object' ||
    baseValue == null ||
    Array.isArray(baseValue) ||
    typeof overrideValue !== 'object' ||
    overrideValue == null ||
    Array.isArray(overrideValue)
  ) {
    return overrideValue;
  }

  const result = { ...baseValue };
  Object.entries(overrideValue).forEach(([key, value]) => {
    result[key] = key in result ? deepMerge(result[key], value) : value;
  });
  return result;
}

function addIfPresent(target, key, value) {
  if (value !== undefined && value !== null && value !== '') target[key] = value;
}

function agoraBaseUrl() {
  if (AGORA_CONVOAI_BASE_URL) return AGORA_CONVOAI_BASE_URL;
  if (!AGORA_APP_ID) return '';
  return `https://api.agora.io/api/conversational-ai-agent/v2/projects/${AGORA_APP_ID}`;
}

function agoraAuthHeader() {
  if (AGORA_AUTH_HEADER) return AGORA_AUTH_HEADER;
  if (AGORA_CUSTOMER_ID && AGORA_CUSTOMER_SECRET) {
    const token = Buffer.from(`${AGORA_CUSTOMER_ID}:${AGORA_CUSTOMER_SECRET}`).toString('base64');
    return `Basic ${token}`;
  }
  return '';
}

function redactAgoraPayload(payload) {
  const cloned = JSON.parse(JSON.stringify(payload));
  if (cloned?.properties?.llm?.api_key) cloned.properties.llm.api_key = '<redacted>';
  if (cloned?.properties?.asr?.params?.key) cloned.properties.asr.params.key = '<redacted>';
  if (cloned?.properties?.tts?.params?.key) cloned.properties.tts.params.key = '<redacted>';
  if (cloned?.properties?.avatar?.params?.api_key) cloned.properties.avatar.params.api_key = '<redacted>';
  if (cloned?.properties?.parameters?.asr_stream?.params?.api_key) {
    cloned.properties.parameters.asr_stream.params.api_key = '<redacted>';
  }
  return cloned;
}

function extractAgoraAgentId(data) {
  return data?.agent_id || data?.agentId || data?.data?.agent_id || data?.data?.agentId || data?.id || null;
}

async function readJsonResponse(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function systemMessagesFromRequest(body) {
  if (Array.isArray(body.systemMessages) && body.systemMessages.length > 0) return body.systemMessages;
  if (body.system_prompt) return [{ role: 'system', content: body.system_prompt }];

  const envMessages = parseJsonArray(process.env.AGORA_VENDOR_LLM_SYSTEM_MESSAGES_JSON);
  if (envMessages.length > 0) return envMessages;

  if (body.greeting_message) return [{ role: 'system', content: body.greeting_message }];
  return undefined;
}

function shouldEnableAgoraAvatar(body = {}) {
  return AGORA_AKOOL_AVATAR_ENABLED && (body.enable_avatar === true || body.enableAvatar === true);
}

function buildAkoolAvatarConfig() {
  if (!AGORA_AKOOL_AVATAR_API_KEY || !AGORA_AKOOL_AVATAR_ID) {
    throw new Error('Akool avatar is enabled but AGORA_AKOOL_AVATAR_API_KEY and AGORA_AKOOL_AVATAR_ID are required.');
  }

  return {
    enable: true,
    vendor: 'akool',
    params: {
      api_key: AGORA_AKOOL_AVATAR_API_KEY,
      avatar_id: AGORA_AKOOL_AVATAR_ID,
      agora_uid: AGORA_AKOOL_AVATAR_UID,
    },
  };
}

function buildAgoraJoinPayload(body = {}) {
  const channel = body.channel || `${AGORA_CHANNEL_PREFIX}-${uuidv4().slice(0, 8)}`;
  const agentName = body.agent_name || `avatar_agent_${uuidv4().slice(0, 8)}`;
  const avatarEnabled = shouldEnableAgoraAvatar(body);
  const remoteRtcUids = Array.isArray(body.remoteRtcUids) && body.remoteRtcUids.length > 0
    ? body.remoteRtcUids.map(String)
    : [String(body.rtc_uid || body.rtcUid || AGORA_RTC_UID)];
  const rawLlmParams = {
    ...parseJsonObject(process.env.AGORA_VENDOR_LLM_PARAMS_JSON),
    ...parseJsonObject(process.env.AGORA_LLM_PARAMS_JSON),
    ...(body.llmParams || {}),
  };
  const {
    failure_message: ignoredFailureMessage,
    style: ignoredStyle,
    system_messages: ignoredSystemMessages,
    ...llmParams
  } = rawLlmParams;
  const systemMessages = systemMessagesFromRequest(body);
  const llmFailureMessage = body.llmFailureMessage || process.env.AGORA_LLM_FAILURE_MESSAGE || '問題が発生しました';
  const llmStyle = body.llmStyle || process.env.AGORA_LLM_STYLE || 'openai';

  const llm = AGORA_VENDOR_LLM_PRESET
    ? llmParams
    : {
        url: body.llmUrl || AGORA_VENDOR_LLM_URL,
        api_key: body.llmApiKey || AGORA_VENDOR_LLM_API_KEY,
        params: llmParams,
        failure_message: llmFailureMessage,
        style: llmStyle,
      };
  if (systemMessages) llm.system_messages = systemMessages;

  if (!AGORA_VENDOR_LLM_PRESET && !llm.api_key) {
    throw new Error('AGORA_VENDOR_LLM_API_KEY is required for Agora ConvoAI vendor mode.');
  }

  const asrParams = {
    ...parseJsonObject(process.env.AGORA_ASR_PARAMS_JSON),
    ...(body.asrParams || {}),
  };
  addIfPresent(asrParams, 'model', body.asrModel || AGORA_ASR_MODEL);

  const ttsParams = {
    ...parseJsonObject(process.env.AGORA_TTS_PARAMS_JSON),
    ...(body.ttsParams || {}),
  };
  addIfPresent(ttsParams, 'voice', body.ttsVoice || AGORA_TTS_VOICE);
  addIfPresent(ttsParams, 'model', body.ttsModel || AGORA_TTS_MODEL);
  if (avatarEnabled && ttsParams.voice_setting) {
    ttsParams.voice_setting.sample_rate = 16000;
  }

  const payload = {
    name: agentName,
    properties: {
      channel,
      token: body.rtcToken || AGORA_RTC_TOKEN || null,
      idle_timeout: body.idleTimeoutSeconds || AGORA_IDLE_TIMEOUT_SECONDS || 3600,
      agent_rtc_uid: String(body.agentRtcUid || (avatarEnabled ? AGORA_AVATAR_AGENT_RTC_UID : AGORA_AGENT_RTC_UID)),
      remote_rtc_uids: remoteRtcUids,
      llm,
      asr: {
        vendor: body.asrVendor || AGORA_ASR_VENDOR,
        language: body.asrLanguage || AGORA_ASR_LANGUAGE,
        params: asrParams,
      },
      tts: {
        vendor: body.ttsVendor || AGORA_TTS_VENDOR,
        params: ttsParams,
      },
      vad: {
        interrupt_duration_ms: 400,
        prefix_padding_ms: 300,
        silence_duration_ms: 500,
        threshold: 0.5,
        ...parseJsonObject(process.env.AGORA_VAD_JSON),
        ...(body.vad || {}),
      },
      parameters: {
        data_channel: 'rtm',
        enable_metrics: true,
        enable_error_message: true,
        ...parseJsonObject(process.env.AGORA_PARAMETERS_JSON),
        ...(body.parameters || {}),
      },
      advanced_features: {
        enable_aivad: true,
        enable_bhvs: true,
        enable_rtm: true,
        ...parseJsonObject(process.env.AGORA_ADVANCED_FEATURES_JSON),
        ...(body.advancedFeatures || {}),
      },
    },
  };

  if (avatarEnabled) payload.properties.avatar = buildAkoolAvatarConfig();

  if (AGORA_VENDOR_LLM_PRESET) payload.preset = AGORA_VENDOR_LLM_PRESET;
  return deepMerge(payload, parseJsonObject(process.env.AGORA_JOIN_OVERRIDE_JSON));
}

async function startAgoraConvoAI(body = {}) {
  if (!AGORA_APP_ID) throw new Error('AGORA_APP_ID is required.');

  const baseUrl = agoraBaseUrl();
  const authorization = agoraAuthHeader();
  if (!baseUrl) throw new Error('Agora ConvoAI base URL could not be resolved.');
  if (!authorization) {
    throw new Error('Agora auth is not configured. Set AGORA_AUTH_HEADER or AGORA_CUSTOMER_ID and AGORA_CUSTOMER_SECRET.');
  }

  const payload = buildAgoraJoinPayload(body);
  console.log('[agora/start] join request:', JSON.stringify(redactAgoraPayload(payload)));

  const response = await fetch(`${baseUrl}/join`, {
    method: 'POST',
    headers: {
      'Authorization': authorization,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await readJsonResponse(response);
  const agoraAgentId = extractAgoraAgentId(data);
  console.log('[agora/start] status=', response.status, 'agent_id=', agoraAgentId);
  console.log('[agora/start] AGENT_ID:', agoraAgentId || '(not returned)');

  if (!response.ok) {
    const detail = data?.detail || data?.reason || data?.error?.message || data?.raw || 'Unknown Agora join error';
    const err = new Error(`Agora join failed: ${detail}`);
    err.statusCode = response.status;
    throw err;
  }

  return {
    provider: 'agora-convoai',
    app_id: AGORA_APP_ID,
    channel: payload.properties.channel,
    conversation_id: agoraAgentId,
    agent_id: agoraAgentId,
    rtc_token: payload.properties.token,
    rtc_uid: String(body.rtc_uid || AGORA_RTC_UID),
    agent_rtc_uid: payload.properties.agent_rtc_uid,
    rtm_token: body.rtmToken || process.env.AGORA_RTM_TOKEN || payload.properties.token,
    agora: data,
  };
}

async function stopAgoraConvoAI(agentId) {
  if (!agentId) {
    return { ok: true, skipped: true, reason: 'agent_id not provided' };
  }

  const baseUrl = agoraBaseUrl();
  const authorization = agoraAuthHeader();
  if (!baseUrl) throw new Error('Agora ConvoAI base URL could not be resolved.');
  if (!authorization) {
    throw new Error('Agora auth is not configured. Set AGORA_AUTH_HEADER or AGORA_CUSTOMER_ID and AGORA_CUSTOMER_SECRET.');
  }

  const response = await fetch(`${baseUrl}/agents/${encodeURIComponent(agentId)}/leave`, {
    method: 'POST',
    headers: {
      'Authorization': authorization,
      'Content-Type': 'application/json',
    },
  });
  const data = await readJsonResponse(response);
  console.log('[agora/stop] status=', response.status, 'agent_id=', agentId);
  if (!response.ok) {
    const detail = data?.detail || data?.reason || data?.error?.message || data?.raw || 'Unknown Agora leave error';
    const err = new Error(`Agora leave failed: ${detail}`);
    err.statusCode = response.status;
    throw err;
  }
  return data;
}

function diaryBody(fields) {
  const body = { ...fields };
  if (SENTINO_TEMPLATE_ID) body.template_id = SENTINO_TEMPLATE_ID;
  if (SENTINO_WORKSPACE_ID) body.workspace_id = SENTINO_WORKSPACE_ID;
  return body;
}

// Start conversation
app.post('/api/start', async (req, res) => {
  try {
    if (req.body.provider === 'agora-convoai') {
      const data = await startAgoraConvoAI(req.body);
      return res.json(data);
    }

    const {
      agent_id,
      user_id,
      device_id,
      greeting_message,
      languages,
      sample_rate,
      device_info,
      enable_avatar,
      enable_rtm,
    } = req.body;

    const body = {
      agent_id: agent_id || SENTINO_AGENT_ID,
      user_id,
      device_id,
    };
    if (greeting_message) body.greeting_message = greeting_message;
    if (languages && languages.length > 0) body.languages = languages;
    if (sample_rate) body.sample_rate = sample_rate;
    if (device_info) body.device_info = device_info;
    body.extParams = { enableAvatar: enable_avatar !== false, enableRTM: enable_rtm !== false };

    console.log('[start] Requesting conversation start with body:', body);
    console.log('[sentino/start] AGENT_ID:', body.agent_id || '(not configured)');
    
    const response = await fetch(`${SENTINO_BASE_URL}/conversations`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });

    const data = await response.json();
    console.log(`[start] status=${response.status} conversation_id=${data.conversation_id}`);
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[start] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Stop conversation
app.post('/api/stop', async (req, res) => {
  try {
    const { conversation_id, provider } = req.body;
    if (!conversation_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'conversation_id required' } });
    }

    if (provider === 'agora-convoai') {
      const data = await stopAgoraConvoAI(conversation_id);
      return res.json(data);
    }

    const response = await fetch(`${SENTINO_BASE_URL}/conversations/${conversation_id}/stop`, {
      method: 'POST',
      headers: sentinoHeaders(),
    });

    const data = await response.json();
    console.log(`[stop] status=${response.status} conversation_id=${conversation_id}`);
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[stop] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Get conversation status
app.get('/api/status', async (req, res) => {
  try {
    const { conversation_id } = req.query;
    if (!conversation_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'conversation_id required' } });
    }

    const response = await fetch(`${SENTINO_BASE_URL}/conversations/${conversation_id}/status`, {
      method: 'GET',
      headers: sentinoHeaders(),
    });

    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[status] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Get conversation history
app.get('/api/history', async (req, res) => {
  try {
    const { conversation_id } = req.query;
    if (!conversation_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'conversation_id required' } });
    }

    const response = await fetch(`${SENTINO_BASE_URL}/conversations/${conversation_id}/history`, {
      method: 'GET',
      headers: sentinoHeaders(),
    });

    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[history] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Get default agent ID for settings prefill (does not expose API key)
app.get('/api/config', (req, res) => {
  res.json({
    defaultAgentId: SENTINO_AGENT_ID || '',
    diarySupported: !!SENTINO_TEMPLATE_ID,
  });
});

// Image proxy — fetches external image server-side to avoid browser CORS restrictions
app.get('/api/proxy-image', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'url required' });
  try {
    const upstream = await fetch(url);
    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', 'attachment; filename="image.jpg"');
    const buffer = await upstream.arrayBuffer();
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[proxy-image] error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Enable/disable diary for a user
app.post('/api/diary/settings', async (req, res) => {
  try {
    const { app_id, user_id, enabled, language } = req.body;
    if (!app_id || !user_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'app_id and user_id required' } });
    }
    const body = diaryBody({ app_id, user_id, switch: enabled, language: language || 'en' });
    const response = await fetch(`${SENTINO_BASE_URL}/diary/settings`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/settings] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Check if diary is enabled for a user
app.post('/api/diary/query-settings', async (req, res) => {
  try {
    const { app_id, user_id } = req.body;
    if (!app_id || !user_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'app_id and user_id required' } });
    }
    const body = diaryBody({ app_id, user_id });
    const response = await fetch(`${SENTINO_BASE_URL}/diary/query-settings`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/query-settings] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// List diary entries for a user (optional date range)
app.post('/api/diary/query', async (req, res) => {
  try {
    const { app_id, user_id, start_date, end_date } = req.body;
    if (!app_id || !user_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'app_id and user_id required' } });
    }
    const fields = { app_id, user_id };
    if (start_date) fields.start_date = start_date;
    if (end_date) fields.end_date = end_date;
    const body = diaryBody(fields);
    const response = await fetch(`${SENTINO_BASE_URL}/diary/query`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/query] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Manually generate a diary entry (target_date is optional ms timestamp in body)
app.post('/api/diary/generate', async (req, res) => {
  try {
    const { app_id, user_id, target_date } = req.body;
    if (!app_id || !user_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'app_id and user_id required' } });
    }
    const body = diaryBody({ app_id, user_id });
    const url = target_date
      ? `${SENTINO_BASE_URL}/diary/generate?targetDate=${encodeURIComponent(target_date)}`
      : `${SENTINO_BASE_URL}/diary/generate`;
    const response = await fetch(url, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    console.log(`[diary/generate] status=${response.status} user=${user_id}`);
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/generate] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Delete a diary entry (target_date is optional ms timestamp in body)
app.delete('/api/diary/delete', async (req, res) => {
  try {
    const { app_id, user_id, target_date } = req.body;
    if (!app_id || !user_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'app_id and user_id required' } });
    }
    const body = diaryBody({ app_id, user_id });
    const url = target_date
      ? `${SENTINO_BASE_URL}/diary/delete?targetDate=${encodeURIComponent(target_date)}`
      : `${SENTINO_BASE_URL}/diary/delete`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[diary/delete] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Agora Voice Chat server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
