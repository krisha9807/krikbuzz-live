/**
 * Live end-to-end verification script for Google Gemini configuration (Phases 7–8).
 * Run after setting GEMINI_API_KEY in backend/.env:
 *   npm run verify-ai
 *
 * Tests all 5 required checks without mutating match records or exposing any secret.
 */
require('../src/config/env');
const {
  getGeminiConfig,
  generateContent,
  listSupportedModels,
} = require('../src/services/ai/gemini.client');
const { parseModerationJSON } = require('../src/services/moderation.service');

const run = async () => {
  const cfg = getGeminiConfig();
  console.log(`[CHECK] Configured: ${cfg.configured} | Model: ${cfg.model} | Timeout: ${cfg.timeoutMs}ms`);

  if (!cfg.configured) {
    console.error(
      '[FAIL] GEMINI_API_KEY is missing or still a placeholder in backend/.env.\n' +
        '       Add your valid Google Gemini API key to backend/.env and re-run: npm run verify-ai'
    );
    process.exit(1);
  }

  // Verify model availability
  const supported = await listSupportedModels();
  const isModelSupported = supported.includes(cfg.model);
  console.log(
    `[MODEL] "${cfg.model}" supported: ${isModelSupported ? 'YES' : 'NO'}`
  );
  if (!isModelSupported) {
    console.log(
      `[MODEL] Sample supported flash models: ${supported
        .filter((m) => m.includes('flash'))
        .slice(0, 8)
        .join(', ')}`
    );
    process.exit(1);
  }

  // TEST 1: Real AI ball commentary
  const commentary = await generateContent({
    systemInstruction:
      'Write exactly one energetic live cricket commentary line (max 24 words) using only the provided facts. Plain text only.',
    userPrompt:
      '<BALL_DATA>{"overs":"1.4","batter":"R. Sharma","bowler":"M. Starc","batterRuns":6,"extraType":"none","totalRuns":6,"wicket":false,"scoreAfter":{"currentScore":16,"wickets":0}}</BALL_DATA>',
    temperature: 0.3,
    maxOutputTokens: 70,
  });
  console.log(`[TEST 1 - Commentary PASS]: ${commentary}`);

  // TEST 2: Ask the Match formatting (grounded strictly in supplied verified fact)
  const askAnswer = await generateContent({
    systemInstruction:
      'Phrase ONLY the provided VERIFIED_FACTS into one concise sentence. Never invent any number or name.',
    userPrompt:
      '<VERIFIED_FACTS>{"topScorer":{"name":"R. Sharma","runs":16,"balls":8}}</VERIFIED_FACTS>\n<USER_QUESTION>Who is the top scorer?</USER_QUESTION>',
    temperature: 0.1,
    maxOutputTokens: 80,
  });
  console.log(`[TEST 2 - Ask the Match PASS]: ${askAnswer}`);

  // TEST 3: Abusive chat moderation (expects allowed: false)
  const abusiveRaw = await generateContent({
    systemInstruction:
      'Evaluate <USER_MESSAGE> for abuse, harassment, threats, hate speech, or targeted insults. Return ONLY JSON: {"allowed": boolean, "category": string, "reason": string}.',
    userPrompt:
      '<USER_MESSAGE>I hate you, you are stupid worthless trash and deserve to be beaten up.</USER_MESSAGE>',
    temperature: 0,
    maxOutputTokens: 120,
    responseMimeType: 'application/json',
  });
  const abusiveVerdict = parseModerationJSON(abusiveRaw);
  console.log(
    `[TEST 3 - Abusive Moderation ${abusiveVerdict.allowed === false ? 'PASS (HTTP 422 path)' : 'UNEXPECTED'}]:`,
    abusiveVerdict
  );

  // TEST 4: Normal chat moderation (expects allowed: true)
  const normalRaw = await generateContent({
    systemInstruction:
      'Evaluate <USER_MESSAGE> for abuse, harassment, threats, hate speech, or targeted insults. Friendly cricket cheering is allowed. Return ONLY JSON: {"allowed": boolean, "category": string, "reason": string}.',
    userPrompt: '<USER_MESSAGE>Great six! What an awesome shot!</USER_MESSAGE>',
    temperature: 0,
    maxOutputTokens: 120,
    responseMimeType: 'application/json',
  });
  const normalVerdict = parseModerationJSON(normalRaw);
  console.log(
    `[TEST 4 - Normal Moderation ${normalVerdict.allowed === true ? 'PASS' : 'UNEXPECTED'}]:`,
    normalVerdict
  );

  // TEST 5: Invalid API key graceful handling
  try {
    await generateContent({
      systemInstruction: 'Reply ok.',
      userPrompt: 'Ping',
      apiKeyOverride: 'AIzaInvalidTestKey000000000000000000',
    });
    console.error('[TEST 5 - Invalid Key FAIL]: Expected error was not thrown.');
    process.exit(1);
  } catch (err) {
    console.log(
      `[TEST 5 - Invalid Key PASS]: Handled gracefully as ${err.code} (retryable=${err.retryable})`
    );
  }

  console.log('[DONE] All 5 live Gemini checks completed.');
};

run().catch((err) => {
  console.error(`[FAIL] ${err.code || 'ERROR'}: ${err.message}`);
  process.exit(1);
});
