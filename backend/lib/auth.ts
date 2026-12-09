import { HttpError } from './errors.ts';

export const APP_AUTH_FAILED_MESSAGE = 'The backend did not accept the backend key.';

export function requireAuth(headers: { 'x-ironlog-key'?: unknown }): void {
  const expected = process.env.APP_SHARED_SECRET;
  const actual = headers['x-ironlog-key'];
  // Fail closed: no configured secret means every request is rejected.
  if (!expected || typeof actual !== 'string' || actual !== expected) {
    throw new HttpError(401, 'rejected', APP_AUTH_FAILED_MESSAGE);
  }
}
