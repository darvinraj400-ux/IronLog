import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpError, toEnvelope } from '../lib/errors.ts';

test('error envelope redacts keys', () => {
  const out = toEnvelope(Object.assign(new Error('x'), { key: 'SECRET-should-never-appear' }));
  assert.ok(!JSON.stringify(out).includes('SECRET-should-never-appear'));
});

test('auth-shaped failure maps to rejected (401)', () => {
  const out = toEnvelope(new HttpError(401, 'rejected', 'nope'));
  assert.equal(out.status, 401);
  assert.equal(out.body.error.code, 'rejected');
});

test('rate limiting maps to rate_limited (429)', () => {
  const out = toEnvelope(new HttpError(429, 'rate_limited', 'slow down'));
  assert.equal(out.status, 429);
  assert.equal(out.body.error.code, 'rate_limited');
});

test('fetch throw maps to unreachable', () => {
  const out = toEnvelope(new TypeError('fetch failed'));
  assert.equal(out.status, 502);
  assert.equal(out.body.error.code, 'unreachable');
});

test('bad JSON maps to unusable', () => {
  const out = toEnvelope(new SyntaxError('Unexpected token'));
  assert.equal(out.status, 502);
  assert.equal(out.body.error.code, 'unusable');
});

test('other upstream status maps to http_<status>', () => {
  const out = toEnvelope(new HttpError(500, 'http_500', 'boom'));
  assert.equal(out.status, 502);
  assert.equal(out.body.error.code, 'http_500');
});
