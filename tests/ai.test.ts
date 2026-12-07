import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clearEndpointConfig,
  getEndpointConfig,
  normalizeEndpointUrl,
  readEndpointKey,
  saveEndpointConfig,
} from '../src/ai/endpoint-config.ts';

test('endpoint URL normalization handles pasted variants', () => {
  assert.equal(normalizeEndpointUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('https://api.openai.com/v1/chat/completions'), 'https://api.openai.com/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('http://localhost:11434/v1'), 'http://localhost:11434/v1/chat/completions');
  assert.equal(normalizeEndpointUrl('  https://api.openai.com/v1/  '), 'https://api.openai.com/v1/chat/completions');
});

test('blank fields and blank key are rejected without echoing input', async () => {
  await assert.rejects(saveEndpointConfig({ baseUrl: '', model: 'm', key: 'k' }), /base URL/);
  await assert.rejects(saveEndpointConfig({ baseUrl: 'https://x/v1', model: 'm', key: '   ' }), /key/i);
  const error = await saveEndpointConfig({ baseUrl: '   ', model: 'UNIQUE-MODEL-VALUE', key: 'k' }).then(
    () => {
      throw new Error('should have rejected a blank base URL');
    },
    (cause: unknown) => cause as Error,
  );
  assert.match(error.message, /base URL/);
  assert.doesNotMatch(error.message, /UNIQUE-MODEL-VALUE/);
});

test('config round-trips through the memory fallback when SecureStore is unavailable', async () => {
  await saveEndpointConfig({ baseUrl: 'https://x/v1/', model: 'm', key: 'k' });
  const config = await getEndpointConfig();
  assert.equal(config.baseUrl, 'https://x/v1/chat/completions');
  assert.equal(config.model, 'm');
  assert.equal(config.hasKey, true);
  assert.equal(config.persisted, false);
  assert.equal(await readEndpointKey(), 'k');
  await clearEndpointConfig();
  const cleared = await getEndpointConfig();
  assert.equal(cleared.hasKey, false);
  assert.equal(await readEndpointKey(), null);
});
