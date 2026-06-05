require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const SENTINO_BASE_URL = process.env.SENTINO_BASE_URL || 'https://api.sentino.jp/api/v1';
const SENTINO_API_KEY = process.env.SENTINO_API_KEY;
const SENTINO_AGENT_ID = process.env.SENTINO_AGENT_ID;
const SENTINO_TEMPLATE_ID = process.env.SENTINO_TEMPLATE_ID;
const SENTINO_WORKSPACE_ID = process.env.SENTINO_WORKSPACE_ID;
const AUTH_USERNAME = process.env.AUTH_USERNAME;
const AUTH_PASSWORD = process.env.AUTH_PASSWORD;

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
app.use(express.static('public'));
app.use('/lib/agora-rtc', express.static('node_modules/agora-rtc-sdk-ng'));
app.use('/lib/agora-rtm', express.static('node_modules/agora-rtm-sdk'));
app.use('/api', basicAuth);

function sentinoHeaders() {
  return {
    'Authorization': `Bearer ${SENTINO_API_KEY}`,
    'Content-Type': 'application/json',
    'X-Trace-ID': uuidv4(),
  };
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
    
    const response = await fetch(`${SENTINO_BASE_URL}/conversations`, {
      method: 'POST',
      headers: sentinoHeaders(),
      body: JSON.stringify(body),
    });

    const data = await response.json();
    console.log(`[start] status=${response.status} conversation_id=${data.conversation_id} full json:`, data);
    res.status(response.status).json(data);
  } catch (err) {
    console.error('[start] error:', err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

// Stop conversation
app.post('/api/stop', async (req, res) => {
  try {
    const { conversation_id } = req.body;
    if (!conversation_id) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'conversation_id required' } });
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

app.listen(PORT, () => {
  console.log(`Agora Voice Chat server running at http://localhost:${PORT}`);
});
