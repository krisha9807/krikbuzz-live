const env = require('../../config/env');
const { recordError } = require('../../utils/errorTracker');

class GeminiError extends Error {
  constructor(code, message, { status = null, retryable = false } = {}) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

const redactSecrets = (text) => {
  if (typeof text !== 'string') return '';
  return text
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED]')
    .replace(/AQ\.[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
};

const isPlaceholderKey = (key) => {
  if (!key || typeof key !== 'string') return true;
  const trimmed = key.trim();
  if (!trimmed) return true;
  return /^(your_|replace_|paste_|example_|changeme|<)/i.test(trimmed);
};

const getGeminiConfig = () => {
  const hasExplicitEnv = Object.prototype.hasOwnProperty.call(
    process.env,
    'GEMINI_API_KEY'
  );
  const rawKey = (
    hasExplicitEnv ? process.env.GEMINI_API_KEY : env.geminiApiKey || ''
  ).trim();
  const apiKey = isPlaceholderKey(rawKey) ? '' : rawKey;
  const model = (
    process.env.GEMINI_MODEL ||
    env.geminiModel ||
    'gemini-3.5-flash-lite'
  ).trim();
  const timeoutMs =
    Number.parseInt(process.env.GEMINI_TIMEOUT_MS, 10) ||
    env.geminiTimeoutMs ||
    15000;

  return {
    apiKey,
    configured: Boolean(apiKey),
    model,
    timeoutMs,
  };
};

const classifyHttpError = (status, errorPayload) => {
  const reason =
    errorPayload?.error?.details?.[0]?.reason ||
    errorPayload?.error?.status ||
    '';
  const apiMessage = redactSecrets(errorPayload?.error?.message || '');

  if (
    status === 401 ||
    reason === 'API_KEY_INVALID' ||
    /api key not valid|invalid api key/i.test(apiMessage)
  ) {
    return new GeminiError(
      'GEMINI_INVALID_API_KEY',
      'Configured GEMINI_API_KEY is invalid or rejected by Google Gemini.',
      { status, retryable: false }
    );
  }

  if (status === 403) {
    return new GeminiError(
      'GEMINI_FORBIDDEN',
      'Gemini API access was denied for the configured key or project.',
      { status, retryable: false }
    );
  }

  if (status === 404) {
    return new GeminiError(
      'GEMINI_MODEL_NOT_FOUND',
      apiMessage || 'Configured GEMINI_MODEL was not found or is unsupported.',
      { status, retryable: false }
    );
  }

  if (status === 429) {
    return new GeminiError(
      'GEMINI_RATE_LIMITED',
      'Gemini API quota or rate limit exceeded (HTTP 429).',
      { status, retryable: true }
    );
  }

  return new GeminiError(
    'GEMINI_HTTP_ERROR',
    `Gemini API returned HTTP ${status}.`,
    { status, retryable: status >= 500 }
  );
};

/**
 * Shared backend-only Google Gemini REST client.
 * - Reads API key exclusively from backend environment variables.
 * - Sends key via x-goog-api-key header (never query string, never logged).
 * - Enforces AbortController timeout.
 * - Explicitly classifies invalid key, unsupported model, rate limit, and timeout errors.
 */
const generateContent = async ({
  systemInstruction,
  userPrompt,
  temperature = 0.2,
  maxOutputTokens = 160,
  responseMimeType = 'text/plain',
  apiKeyOverride = null,
  modelOverride = null,
}) => {
  const cfg = getGeminiConfig();
  const apiKey = apiKeyOverride !== null ? String(apiKeyOverride).trim() : cfg.apiKey;
  const model = (modelOverride || cfg.model).trim();
  const timeoutMs = cfg.timeoutMs;

  if (!apiKey || isPlaceholderKey(apiKey)) {
    throw new GeminiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the backend. Add it to backend/.env and restart the server.',
      { retryable: false }
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType,
        },
      }),
    });

    if (!response.ok) {
      let errorPayload = null;
      try {
        errorPayload = await response.json();
      } catch (_err) {
        errorPayload = null;
      }
      throw classifyHttpError(response.status, errorPayload);
    }

    const body = await response.json();
    const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (typeof text !== 'string' || !text.trim()) {
      throw new GeminiError(
        'GEMINI_EMPTY_RESPONSE',
        'Gemini returned an empty response.',
        { retryable: true }
      );
    }

    return text.trim();
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    if (err?.name === 'AbortError') {
      throw new GeminiError(
        'GEMINI_TIMEOUT',
        `Gemini request timed out after ${timeoutMs}ms.`,
        { retryable: true }
      );
    }
    throw new GeminiError(
      'GEMINI_NETWORK_ERROR',
      'Network error contacting Gemini API.',
      { retryable: true }
    );
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * List generateContent-capable models visible to the configured API key.
 */
const listSupportedModels = async () => {
  const { apiKey, timeoutMs } = getGeminiConfig();
  if (!apiKey) {
    throw new GeminiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the backend.',
      { retryable: false }
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: controller.signal,
    });
    if (!response.ok) {
      let errorPayload = null;
      try {
        errorPayload = await response.json();
      } catch (_err) {
        errorPayload = null;
      }
      throw classifyHttpError(response.status, errorPayload);
    }
    const body = await response.json();
    return (body.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''));
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * Secret-safe error logging helper.
 */
const logGeminiError = (scope, err) => {
  const safeCode = err?.code || 'UNKNOWN';
  const safeMessage = redactSecrets(err?.message || 'Unknown AI error');
  recordError({ scope: `AI:${scope}`, code: safeCode, message: safeMessage });
  console.error(`[AI:${scope}] ${safeCode}: ${safeMessage}`);
};

module.exports = {
  GeminiError,
  getGeminiConfig,
  generateContent,
  listSupportedModels,
  isPlaceholderKey,
  redactSecrets,
  logGeminiError,
};
