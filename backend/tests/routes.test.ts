import assert from 'node:assert/strict';
import test from 'node:test';

import chatHandler from '../api/chat.ts';
import extractHandler from '../api/extract.ts';
import providersHandler from '../api/providers.ts';
import researchHandler from '../api/research.ts';

const APP_AUTH_FAILED_MESSAGE = 'The backend did not accept the backend key.';

async function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    await fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

interface MockReq {
  headers: Record<string, unknown>;
  body?: unknown;
}

interface MockRes {
  statusCode: number;
  body: unknown;
  status(code: number): MockRes;
  json(payload: unknown): void;
}

function mockReq(headers: Record<string, unknown>, body?: unknown): MockReq {
  return { headers, body };
}

function mockRes(): MockRes {
  const res: MockRes = {
    statusCode: 0,
    body: undefined,
    status(code: number): MockRes {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown): void {
      res.body = payload;
    },
  };
  return res;
}

function okJson(payload: unknown): Response {
  return { ok: true, status: 200, json: async () => payload } as unknown as Response;
}

test('chat forwards through the registry and returns the reply', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv(
    {
      APP_SHARED_SECRET: 's3cret',
      PROVIDER_OPENAI_BASE_URL: 'https://api.openai.test',
      PROVIDER_OPENAI_KEY: 'sk-test-key',
      PROVIDER_OPENAI_CHAT_PATH: '/v1/chat/completions',
    },
    async () => {
      const calls: Array<{ url: unknown; init: { headers: Record<string, string>; body: string } }> = [];
      globalThis.fetch = (async (url: unknown, init: unknown) => {
        calls.push({ url, init: init as { headers: Record<string, string>; body: string } });
        return okJson({ choices: [{ message: { content: 'Hello there.' } }] });
      }) as unknown as typeof fetch;

      const res = mockRes();
      await chatHandler(
        mockReq(
          { 'x-ironlog-key': 's3cret' },
          {
            provider: 'openai',
            model: 'gpt-test',
            system: 'Be brief.',
            messages: [{ role: 'user', content: 'Hi' }],
          },
        ),
        res,
      );

      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.url, 'https://api.openai.test/v1/chat/completions');
      assert.equal(calls[0]?.init.headers['Authorization'], 'Bearer sk-test-key');
      assert.match(calls[0]?.init.headers['x-opencode-session'] ?? '', /^ses_[0-9a-f]{32}$/);
      const sent = JSON.parse(calls[0]?.init.body ?? '{}') as Record<string, unknown>;
      assert.equal(sent['model'], 'gpt-test');
      assert.ok(!('system' in sent), 'system must merge into messages, not ride top-level');
      assert.deepEqual(sent['messages'], [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Hi' },
      ]);
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, { reply: 'Hello there.' });
    },
  );
});

test('research caps results and never sends training data', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv(
    { APP_SHARED_SECRET: 's3cret', TAVILY_KEY: 'tvly-test' },
    async () => {
      let sentBody: unknown;
      let seenUrl: unknown;
      let seenAuth: unknown;
      globalThis.fetch = (async (url: unknown, init: unknown) => {
        seenUrl = url;
        const typed = init as { headers: Record<string, string>; body: string };
        seenAuth = typed.headers['Authorization'];
        sentBody = JSON.parse(typed.body);
        return okJson({
          results: [
            {
              title: 'Title',
              url: 'https://example.com/a',
              content: 'Snippet text.',
              published_date: '2026-01-01',
            },
          ],
        });
      }) as unknown as typeof fetch;

      const res = mockRes();
      await researchHandler(
        mockReq({ 'x-ironlog-key': 's3cret' }, { query: 'Goal line here. What is X?', maxResults: 50 }),
        res,
      );

      assert.equal(seenUrl, 'https://api.tavily.com/search');
      assert.equal(seenAuth, 'Bearer tvly-test');
      assert.deepEqual(sentBody, { query: 'Goal line here. What is X?', max_results: 20 });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, {
        results: [
          {
            title: 'Title',
            url: 'https://example.com/a',
            snippet: 'Snippet text.',
            publishedDate: '2026-01-01',
          },
        ],
      });
    },
  );
});

test('extract enforces the allowlist server-side', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv({ APP_SHARED_SECRET: 's3cret', FIRECRAWL_KEY: undefined }, async () => {
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return okJson({ data: { markdown: '# should never arrive' } });
    }) as unknown as typeof fetch;

    const res = mockRes();
    await extractHandler(
      mockReq(
        { 'x-ironlog-key': 's3cret' },
        { url: 'https://evil.example/p', allowedUrls: ['https://good.example/a'] },
      ),
      res,
    );

    assert.equal(fetchCalls, 0);
    assert.equal(res.statusCode, 403);
  });
});

test('extract returns markdown for listed urls', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv(
    { APP_SHARED_SECRET: 's3cret', FIRECRAWL_KEY: 'fc-test' },
    async () => {
      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        return okJson({ data: { markdown: '# Hello' } });
      }) as unknown as typeof fetch;

      const res = mockRes();
      await extractHandler(
        mockReq(
          { 'x-ironlog-key': 's3cret' },
          { url: 'https://good.example/a', allowedUrls: ['https://good.example/a'] },
        ),
        res,
      );

      assert.equal(fetchCalls, 1);
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, { markdown: '# Hello' });
    },
  );
});

test('chat surfaces unknown provider without calling upstream', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv(
    { APP_SHARED_SECRET: 's3cret', PROVIDER_NOPE_BASE_URL: undefined, PROVIDER_NOPE_KEY: undefined },
    async () => {
      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        return okJson({ choices: [{ message: { content: 'x' } }] });
      }) as unknown as typeof fetch;

      const res = mockRes();
      await chatHandler(
        mockReq(
          { 'x-ironlog-key': 's3cret' },
          { provider: 'nope', model: 'm', messages: [{ role: 'user', content: 'Hi' }] },
        ),
        res,
      );

      assert.equal(fetchCalls, 0);
      assert.deepEqual(res.body, {
        error: { code: 'http_400', message: 'Unknown provider "nope".' },
      });
    },
  );
});

test('research surfaces unconfigured key without calling upstream', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv({ APP_SHARED_SECRET: 's3cret', TAVILY_KEY: undefined }, async () => {
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return okJson({ results: [] });
    }) as unknown as typeof fetch;

    const res = mockRes();
    await researchHandler(mockReq({ 'x-ironlog-key': 's3cret' }, { query: 'What is X?' }), res);

    assert.equal(fetchCalls, 0);
    assert.deepEqual(res.body, {
      error: { code: 'http_400', message: 'Research is not configured.' },
    });
  });
});

test('extract surfaces unconfigured key without calling upstream', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv({ APP_SHARED_SECRET: 's3cret', FIRECRAWL_KEY: undefined }, async () => {
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return okJson({ data: { markdown: '# should never arrive' } });
    }) as unknown as typeof fetch;

    const res = mockRes();
    await extractHandler(
      mockReq(
        { 'x-ironlog-key': 's3cret' },
        { url: 'https://good.example/a', allowedUrls: ['https://good.example/a'] },
      ),
      res,
    );

    assert.equal(fetchCalls, 0);
    assert.deepEqual(res.body, {
      error: { code: 'http_400', message: 'Research is not configured.' },
    });
  });
});

test('chat rejects missing fields without calling upstream', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv({ APP_SHARED_SECRET: 's3cret' }, async () => {
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return okJson({ choices: [{ message: { content: 'x' } }] });
    }) as unknown as typeof fetch;

    const res = mockRes();
    await chatHandler(mockReq({ 'x-ironlog-key': 's3cret' }, { provider: 'openai' }), res);

    assert.equal(fetchCalls, 0);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, {
      error: { code: 'http_400', message: 'The request was incomplete.' },
    });
  });
});

test('routes reject without the shared secret and skip upstream', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await withEnv({ APP_SHARED_SECRET: 's3cret' }, async () => {
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return okJson({});
    }) as unknown as typeof fetch;

    const cases: Array<{ run: (res: MockRes) => Promise<void> }> = [
      {
        run: (res) =>
          chatHandler(
            mockReq({}, { provider: 'openai', model: 'm', messages: [] }),
            res,
          ),
      },
      { run: (res) => researchHandler(mockReq({}, { query: 'q' }), res) },
      {
        run: (res) =>
          extractHandler(mockReq({}, { url: 'https://good.example/a', allowedUrls: [] }), res),
      },
      { run: (res) => providersHandler(mockReq({}), res) },
    ];
    for (const c of cases) {
      const res = mockRes();
      await c.run(res);
      assert.equal(res.statusCode, 401);
      assert.deepEqual(res.body, {
        error: { code: 'rejected', message: APP_AUTH_FAILED_MESSAGE },
      });
    }
    assert.equal(fetchCalls, 0);
  });
});

test('providers lists configured providers', async () => {
  await withEnv(
    {
      APP_SHARED_SECRET: 's3cret',
      PROVIDER_OPENAI_BASE_URL: 'https://api.openai.test',
      PROVIDER_OPENAI_KEY: 'sk-test-key',
    },
    async () => {
      const res = mockRes();
      await providersHandler(mockReq({ 'x-ironlog-key': 's3cret' }), res);
      assert.equal(res.statusCode, 200);
      assert.ok(
        (res.body as { providers: string[] }).providers.includes('openai'),
        'expected openai in provider list',
      );
    },
  );
});
