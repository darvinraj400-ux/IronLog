// Thin transport for the Cloud AI backend: every third-party AI call goes
// through these routes with the shared secret, so no provider key lives on
// the device. Network failures propagate raw so each caller maps them to its
// own existing offline message; backend envelope failures throw BackendError.
export type BackendPath = '/api/chat' | '/api/research' | '/api/extract' | '/api/providers';

export class BackendError extends Error {}

export async function callBackend(input: {
  baseUrl: string;
  backendKey: string;
  path: BackendPath;
  body?: unknown;
}): Promise<any> {
  const base = input.baseUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(`${base}${input.path}`, {
      method: input.body === undefined ? 'GET' : 'POST',
      headers:
        input.body === undefined
          ? { 'x-ironlog-key': input.backendKey }
          : { 'Content-Type': 'application/json', 'x-ironlog-key': input.backendKey },
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
      signal: controller.signal,
    });
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new BackendError('The backend reply was not usable.');
    }
    const maybeError = (data as { error?: { message?: unknown } } | null)?.error;
    if (!response.ok || (typeof data === 'object' && data !== null && 'error' in data)) {
      const message = typeof maybeError?.message === 'string' && maybeError.message
        ? maybeError.message
        : `The backend returned an error (HTTP ${response.status}).`;
      throw new BackendError(message);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}
