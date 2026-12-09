import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_AUTH_FAILED_MESSAGE, requireAuth } from '../lib/auth.ts';

function withSecret(value: string | undefined, fn: () => void): void {
  const saved = process.env.APP_SHARED_SECRET;
  if (value === undefined) delete process.env.APP_SHARED_SECRET;
  else process.env.APP_SHARED_SECRET = value;
  try {
    fn();
  } finally {
    if (saved === undefined) delete process.env.APP_SHARED_SECRET;
    else process.env.APP_SHARED_SECRET = saved;
  }
}

test('missing shared secret rejects without upstream contact', () => {
  withSecret(undefined, () => {
    assert.throws(() => requireAuth({}), /did not accept/);
  });
});

test('wrong key rejects with the shared failure message', () => {
  withSecret('correct-secret', () => {
    assert.throws(() => requireAuth({ 'x-ironlog-key': 'wrong' }), /did not accept/);
  });
});

test('matching key passes', () => {
  withSecret('correct-secret', () => {
    assert.doesNotThrow(() => requireAuth({ 'x-ironlog-key': 'correct-secret' }));
  });
});

test('failure message constant is exact', () => {
  assert.equal(APP_AUTH_FAILED_MESSAGE, 'The backend did not accept the backend key.');
});
