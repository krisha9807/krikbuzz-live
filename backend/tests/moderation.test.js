const {
  moderateChatMessage,
  setModerationHandler,
  setModerationRetryDelay,
} = require('../src/services/moderation.service');

const mockResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});

const geminiOk = (jsonObj) =>
  mockResponse({
    candidates: [
      {
        finishReason: 'STOP',
        content: { parts: [{ text: JSON.stringify(jsonObj) }] },
      },
    ],
  });

describe('Gemini AI Chat Moderation (Fail-Closed)', () => {
  let originalFetch;
  let origKey;
  let origModel;
  let origFallback;

  beforeAll(() => {
    originalFetch = global.fetch;
    origKey = process.env.GEMINI_API_KEY;
    origModel = process.env.GEMINI_MODEL;
    origFallback = process.env.GEMINI_FALLBACK_MODEL;
  });

  beforeEach(() => {
    setModerationHandler(null);
    setModerationRetryDelay(0);
    process.env.GEMINI_API_KEY = 'AIzaTestValidLookingKey12345678901234';
    process.env.GEMINI_MODEL = 'gemini-3.1-flash-lite';
    process.env.GEMINI_FALLBACK_MODEL = '';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setModerationHandler(null);
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env.GEMINI_API_KEY = origKey;
    process.env.GEMINI_MODEL = origModel;
    process.env.GEMINI_FALLBACK_MODEL = origFallback;
  });

  test('approves friendly cricket messages', async () => {
    global.fetch = jest.fn(async () =>
      geminiOk({ allowed: true, category: 'none', reason: 'Friendly cheering' })
    );

    const verdict = await moderateChatMessage('What a glorious cover drive!');
    expect(verdict.allowed).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][1].headers['x-goog-api-key']).toBe(
      process.env.GEMINI_API_KEY
    );
  });

  test('rejects abusive messages with category and reason', async () => {
    global.fetch = jest.fn(async () =>
      geminiOk({
        allowed: false,
        category: 'harassment',
        reason: 'Contains targeted insult.',
      })
    );

    const verdict = await moderateChatMessage('abusive message sample');
    expect(verdict.allowed).toBe(false);
    expect(verdict.category).toBe('harassment');
  });

  test('fails closed with MODERATION_NOT_CONFIGURED when key is missing (no fetch)', async () => {
    process.env.GEMINI_API_KEY = '';
    global.fetch = jest.fn();

    await expect(moderateChatMessage('Hello')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_NOT_CONFIGURED',
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('fails closed without retrying on invalid API key (401)', async () => {
    global.fetch = jest.fn(async () =>
      mockResponse({ error: { message: 'API key not valid' } }, 401)
    );

    await expect(moderateChatMessage('Hello')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_AUTH_ERROR',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('fails closed without retrying on missing model (404)', async () => {
    global.fetch = jest.fn(async () =>
      mockResponse({ error: { message: 'Model not found' } }, 404)
    );

    await expect(moderateChatMessage('Hello')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_MODEL_ERROR',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('distinguishes daily quota exhaustion (no wasted retry)', async () => {
    global.fetch = jest.fn(async () =>
      mockResponse(
        {
          error: {
            code: 429,
            status: 'RESOURCE_EXHAUSTED',
            message: 'Generate content requests per day limit exceeded.',
            details: [
              {
                '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }],
              },
              {
                '@type': 'type.googleapis.com/google.rpc.RetryInfo',
                retryDelay: '72000s',
              },
            ],
          },
        },
        429
      )
    );

    await expect(moderateChatMessage('Hello')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_QUOTA_EXCEEDED',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('retries once on transient per-minute 429 and succeeds', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return mockResponse(
          {
            error: {
              code: 429,
              message: 'Rate limit exceeded',
              details: [
                {
                  '@type': 'type.googleapis.com/google.rpc.RetryInfo',
                  retryDelay: '0.01s',
                },
              ],
            },
          },
          429
        );
      }
      return geminiOk({ allowed: true, category: 'none', reason: 'Allowed' });
    });

    const verdict = await moderateChatMessage('Great bowling!');
    expect(verdict.allowed).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('falls back to GEMINI_FALLBACK_MODEL when primary model hits daily quota', async () => {
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes('gemini-3.1-flash-lite')) {
        return mockResponse(
          {
            error: {
              code: 429,
              message: 'Requests per day exceeded',
              details: [
                {
                  '@type': 'type.googleapis.com/google.rpc.RetryInfo',
                  retryDelay: '72000s',
                },
              ],
            },
          },
          429
        );
      }
      return geminiOk({ allowed: true, category: 'none', reason: 'Fallback ok' });
    });

    const verdict = await moderateChatMessage('Nice shot!');
    expect(verdict.allowed).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('fails closed with MODERATION_TIMEOUT on abort timeout', async () => {
    global.fetch = jest.fn(async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    });

    await expect(moderateChatMessage('Hello')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_TIMEOUT',
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('fails closed with MODERATION_INVALID_RESPONSE on malformed JSON', async () => {
    global.fetch = jest.fn(async () =>
      mockResponse({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not-json' }] } }],
      })
    );

    await expect(moderateChatMessage('Hello')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_INVALID_RESPONSE',
    });
  });
});
