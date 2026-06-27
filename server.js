// Optional zero-dependency .env loader: if a .env file sits next to this
// script, load it into process.env (without overriding existing vars).
// Docker Compose injects env vars directly, so this is mainly for local runs.
try {
  const fs = require('fs');
  const path = require('path');
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) process.env[key] = val;
    }
  }
} catch { /* ignore malformed .env */ }

const express = require('express');

const app = express();
app.use(express.json({ limit: '50mb' }));

const UPSTREAM_URL = process.env.UPSTREAM_URL || 'https://opencode.ai/zen/v1';
const PROXY_PORT = process.env.PROXY_PORT || 3000;
const API_KEY = process.env.API_KEY || 'sk-opencode-proxy';
const ZEN_API_KEY = process.env.ZEN_API_KEY || process.env.OPENCODE_API_KEY || '';
const REQUEST_TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT || '120000');

// Model name mapping: client name -> upstream name
const MODEL_MAP = {
  // Full names (with opencode/ prefix)
  'opencode/deepseek-v4-flash-free': 'deepseek-v4-flash-free',
  'opencode/big-pickle': 'big-pickle',
  'opencode/mimo-v2.5-free': 'mimo-v2.5-free',
  'opencode/nemotron-3-super-free': 'nemotron-3-super-free',
  'openclaw-algae/algae/glm-intl/glm-5.1': 'glm-5.1',
  'opencode/qwen3.6-plus-free': 'qwen3.6-plus-free',
  'opencode/minimax-m3-free': 'minimax-m3-free',
  // Short names (without prefix — Hermes, CC Switch, etc. may strip it)
  'deepseek-v4-flash-free': 'deepseek-v4-flash-free',
  'big-pickle': 'big-pickle',
  'mimo-v2.5-free': 'mimo-v2.5-free',
  'nemotron-3-super-free': 'nemotron-3-super-free',
  'glm-5.1': 'glm-5.1',
  'qwen3.6-plus-free': 'qwen3.6-plus-free',
  'minimax-m3-free': 'minimax-m3-free',
};

const MODEL_CONTEXT = {
  'opencode/deepseek-v4-flash-free': 1_000_000,
  'opencode/big-pickle': 200_000,
  'opencode/mimo-v2.5-free': 200_000,
  'opencode/nemotron-3-super-free': 204_800,
  'openclaw-algae/algae/glm-intl/glm-5.1': 202_752,
  'opencode/qwen3.6-plus-free': 131_072,
  'opencode/minimax-m3-free': 200_000,
  // Short names
  'deepseek-v4-flash-free': 1_000_000,
  'big-pickle': 200_000,
  'mimo-v2.5-free': 200_000,
  'nemotron-3-super-free': 204_800,
  'glm-5.1': 202_752,
  'qwen3.6-plus-free': 131_072,
  'minimax-m3-free': 200_000,
};

// Models that support vision/multimodal input
// Images pass through untouched; text-only models strip image_url parts
const VISION_MODELS = new Set([
  'opencode/qwen3.6-plus-free',
  'opencode/minimax-m3-free',
]);

const MODELS = Object.entries(MODEL_MAP).map(([id]) => ({
  id, object: 'model', created: Date.now(), owned_by: 'opencode',
  context_length: MODEL_CONTEXT[id],
}));

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token || token !== API_KEY) {
    return res.status(401).json({ error: { message: 'Invalid API key', type: 'auth_error', code: 401 } });
  }
  next();
}

async function fetchUpstream(path, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (ZEN_API_KEY) headers.Authorization = `Bearer ${ZEN_API_KEY}`;
    const res = await fetch(`${UPSTREAM_URL}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

// GET /v1/models
app.get('/v1/models', auth, (req, res) => {
  res.json({ object: 'list', data: MODELS });
});

// Strip image_url and other non-text content parts from messages.
// Only applies to text-only models — vision-capable models pass images through.
function sanitizeMessages(messages, model) {
  if (VISION_MODELS.has(model)) return messages;
  return messages.map(msg => {
    if (!msg.content || !Array.isArray(msg.content)) return msg;
    const textParts = msg.content.filter(p => p.type === 'text' || !p.type);
    if (textParts.length === 0) return { ...msg, content: '(image omitted)' };
    if (textParts.length === 1) return { ...msg, content: textParts[0].text };
    return { ...msg, content: textParts.map(p => p.text).join('\n') };
  });
}

// POST /v1/chat/completions
app.post('/v1/chat/completions', auth, async (req, res) => {
  const { model, messages, stream = false, tools, tool_choice, max_tokens, temperature, top_p, reasoning_effort, stop } = req.body;

  if (!messages?.length) {
    return res.status(400).json({ error: { message: 'messages is required', type: 'invalid_request_error' } });
  }

  const upstreamModel = MODEL_MAP[model];
  if (!upstreamModel) {
    return res.status(404).json({ error: { message: `Model '${model}' not found`, type: 'invalid_request_error' } });
  }

  const body = { model: upstreamModel, messages: sanitizeMessages(messages, model), stream };
  if (tools !== undefined) body.tools = tools;
  if (tool_choice !== undefined) body.tool_choice = tool_choice;
  if (max_tokens !== undefined) body.max_tokens = max_tokens;
  if (temperature !== undefined) body.temperature = temperature;
  if (top_p !== undefined) body.top_p = top_p;
  if (reasoning_effort !== undefined) body.reasoning_effort = reasoning_effort;
  if (stop !== undefined) body.stop = stop;
  if (stream) body.stream_options = { include_usage: true };

  try {
    const upstreamRes = await fetchUpstream('/chat/completions', body);

    const { Readable } = require('stream');

    if (!upstreamRes.ok) {
      const text = await upstreamRes.text();
      let data;
      try { data = JSON.parse(text); } catch { data = { error: { message: text.slice(0, 200), type: 'upstream_error' } }; }
      const retryAfter = upstreamRes.headers.get('retry-after');
      if (retryAfter) data.error.retry_after = parseInt(retryAfter);
      return res.status(upstreamRes.status).json(data);
    }

    if (stream) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      });
      const nodeStream = Readable.fromWeb(upstreamRes.body);
      nodeStream.on('data', c => res.write(c));
      nodeStream.on('end', () => res.end());
      nodeStream.on('error', () => res.end());
      req.on('close', () => nodeStream.destroy());
      return;
    }

    // Non-streaming: read full response
    const data = await upstreamRes.json();
    res.status(upstreamRes.status).json(data);
  } catch (err) {
    console.error('[proxy] Error:', err.message);
    if (!res.headersSent) {
      res.status(502).json({ error: { message: `Upstream error: ${err.message}` } });
    }
  }
});

// Health
app.get('/v1/health', auth, (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/', (req, res) => {
  res.json({
    name: 'OpenCode Proxy v2',
    endpoints: {
      'GET /v1/models': 'List models',
      'POST /v1/chat/completions': 'Chat completions (streaming + tool calls)',
      'GET /v1/health': 'Health check',
    },
    usage: 'OPENAI_API_KEY=sk-opencode-proxy OPENAI_BASE_URL=http://localhost:3000/v1',
  });
});

app.listen(PROXY_PORT, '0.0.0.0', () => {
  console.log(`OpenCode Proxy v2 running on http://0.0.0.0:${PROXY_PORT}`);
  console.log(`Upstream: ${UPSTREAM_URL}`);
  console.log(`Zen auth: ${ZEN_API_KEY ? 'configured' : 'anonymous (IP rate limit)'}`);
  console.log(`Models: ${Object.keys(MODEL_MAP).join(', ')}`);
});
