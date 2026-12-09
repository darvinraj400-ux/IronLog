import assert from 'node:assert/strict';
import test from 'node:test';
import { getFirecrawlKey, getProvider, getTavilyKey, listProviders } from '../lib/providers.ts';

function withEnv(vars: Record<string, string | undefined>, fn: () => void): void {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('unknown provider names a friendly error', () => {
  withEnv({ PROVIDER_NOPE_BASE_URL: undefined, PROVIDER_NOPE_KEY: undefined }, () => {
    assert.throws(() => getProvider('nope'), /Unknown provider "nope"/);
  });
});

test('registry happy-path reads stubbed env', () => {
  withEnv(
    {
      PROVIDER_OPENCODE_BASE_URL: 'https://opencode.example.com',
      PROVIDER_OPENCODE_KEY: 'opencode-key',
      PROVIDER_OPENCODE_HEADERS_JSON: '{"X-Custom": "yes"}',
    },
    () => {
      const provider = getProvider('opencode');
      assert.equal(provider.baseUrl, 'https://opencode.example.com');
      assert.equal(provider.apiKey, 'opencode-key');
      assert.deepEqual(provider.extraHeaders, { 'X-Custom': 'yes' });
      assert.equal(provider.chatPath, '/chat/completions');
      assert.ok(listProviders().includes('opencode'));
    },
  );
});

test('registry lists only providers with complete config', () => {
  withEnv(
    {
      PROVIDER_FULL_BASE_URL: 'https://full.example.com',
      PROVIDER_FULL_KEY: 'full-key',
      PROVIDER_HALF_BASE_URL: 'https://half.example.com',
      PROVIDER_HALF_KEY: undefined,
    },
    () => {
      const names = listProviders();
      assert.ok(names.includes('full'));
      assert.ok(!names.includes('half'));
    },
  );
});

test('invalid HEADERS_JSON parses leniently to {}', () => {
  withEnv(
    {
      PROVIDER_LENIENT_BASE_URL: 'https://lenient.example.com',
      PROVIDER_LENIENT_KEY: 'lenient-key',
      PROVIDER_LENIENT_HEADERS_JSON: 'not-json{{{',
    },
    () => {
      assert.deepEqual(getProvider('lenient').extraHeaders, {});
    },
  );
});

test('missing Tavily key throws', () => {
  withEnv({ TAVILY_KEY: undefined }, () => {
    assert.throws(() => getTavilyKey(), /Research is not configured/);
  });
});

test('missing Firecrawl key throws', () => {
  withEnv({ FIRECRAWL_KEY: undefined }, () => {
    assert.throws(() => getFirecrawlKey(), /Research is not configured/);
  });
});
