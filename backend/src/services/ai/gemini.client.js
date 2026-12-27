const env = require('../../config/env');
const { recordError } = require('../../utils/errorTracker');

class GeminiError extends Error {
  constructor(
    code,
    message,
    { status = null, retryable = false, retryAfterMs = null } = {}
  ) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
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
  const hasExplicitFallback = Object.prototype.hasOwnProperty.call(
    process.env,
    'GEMINI_FALLBACK_MODEL'
  );
  const fallbackModel = (
    hasExplicitFallback
      ? process.env.GEMINI_FALLBACK_MODEL
      : env.geminiFallbackModel || ''
  ).trim();
  const timeoutMs =
    Number.parseInt(process.env.GEMINI_TIMEOUT_MS, 10) ||
    env.geminiTimeoutMs ||
    15000;

  return {
    apiKey,
    configured: Boolean(apiKey),
    model,
    fallbackModel,
    timeoutMs,
  };
};

const parseRetryDelayMs = (errorPayload) => {
  const details = errorPayload?.error?.details;
  if (!Array.isArray(details)) return null;
  const retryInfo = details.find(
    (d) => typeof d?.['@type'] === 'string' && d['@type'].includes('RetryInfo')
  );
  if (!retryInfo?.retryDelay) return null;
  const match = String(retryInfo.retryDelay).match(/^(\d+(?:\.\d+)?)s$/i);
  if (!match) return null;
  return Math.round(Number(match[1]) * 1000);
};

const isDailyQuotaExhausted = (errorPayload, retryAfterMs) => {
  const message = String(errorPayload?.error?.message || '');
  const details = Array.isArray(errorPayload?.error?.details)
    ? errorPayload.error.details
    : [];
  const quotaFailure = details.find(
    (d) => typeof d?.['@type'] === 'string' && d['@type'].includes('QuotaFailure')
  );
  const quotaIds = (quotaFailure?.violations || [])
    .map((v) => `${v?.quotaId || ''} ${v?.description || ''}`)
    .join(' ');

  if (/per\s*day|RequestsPerDay/i.test(`${message} ${quotaIds}`)) {
    return true;
  }
  if (typeof retryAfterMs === 'number' && retryAfterMs > 30000) {
    return true;
  }
  return false;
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
    const retryAfterMs = parseRetryDelayMs(errorPayload);
    if (isDailyQuotaExhausted(errorPayload, retryAfterMs)) {
      return new GeminiError(
        'GEMINI_QUOTA_EXCEEDED',
        apiMessage || 'Gemini API daily free-tier quota exceeded (HTTP 429).',
        { status, retryable: false, retryAfterMs }
      );
    }
    return new GeminiError(
      'GEMINI_RATE_LIMITED',
      'Gemini API rate limit exceeded (HTTP 429).',
      { status, retryable: true, retryAfterMs }
    );
  }

  return new GeminiError(
    'GEMINI_HTTP_ERROR',
    `Gemini API returned HTTP ${status}.`,
    { status, retryable: status >= 500 }
  );
};

const invokeModelOnce = async ({
  apiKey,
  model,
  timeoutMs,
  systemInstruction,
  userPrompt,
  temperature,
  maxOutputTokens,
  responseMimeType,
}) => {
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
    const candidate = body?.candidates?.[0];
    const text = candidate?.content?.parts?.[0]?.text;

    if (typeof text !== 'string' || !text.trim()) {
      const finishReason = candidate?.finishReason || 'EMPTY';
      throw new GeminiError(
        'GEMINI_EMPTY_RESPONSE',
        `Gemini returned an empty response (finishReason=${finishReason}).`,
        { retryable: finishReason !== 'SAFETY' }
      );
    }

    return text.trim();
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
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
 * Shared backend-only Google Gemini REST client.
 * - Sends key exclusively via x-goog-api-key header (never query string, never logged).
 * - Distinguishes daily quota exhaustion (non-retryable) from short rate limits.
 * - Supports optional GEMINI_FALLBACK_MODEL when primary model hits quota or 404.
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
  const apiKey =
    apiKeyOverride !== null ? String(apiKeyOverride).trim() : cfg.apiKey;
  const primaryModel = (modelOverride || cfg.model).trim();
  const timeoutMs = cfg.timeoutMs;

  if (!apiKey || isPlaceholderKey(apiKey)) {
    throw new GeminiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the backend. Add it to backend/.env and restart the server.',
      { retryable: false }
    );
  }

  try {
    return await invokeModelOnce({
      apiKey,
      model: primaryModel,
      timeoutMs,
      systemInstruction,
      userPrompt,
      temperature,
      maxOutputTokens,
      responseMimeType,
    });
  } catch (err) {
    const canTryFallback =
      !modelOverride &&
      cfg.fallbackModel &&
      cfg.fallbackModel !== primaryModel &&
      (err?.code === 'GEMINI_QUOTA_EXCEEDED' ||
        err?.code === 'GEMINI_MODEL_NOT_FOUND');

    if (canTryFallback) {
      logGeminiError('FALLBACK_TRIGGER', err);
      return invokeModelOnce({
        apiKey,
        model: cfg.fallbackModel,
        timeoutMs,
        systemInstruction,
        userPrompt,
        temperature,
        maxOutputTokens,
        responseMimeType,
      });
    }

    throw err;
  }
};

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
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models',
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: controller.signal,
      }
    );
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
      .filter((m) =>
        (m.supportedGenerationMethods || []).includes('generateContent')
      )
      .map((m) => String(m.name || '').replace(/^models\//, ''));
  } finally {
    clearTimeout(timeoutId);
  }
};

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
