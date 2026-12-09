export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export function toEnvelope(error: unknown): {
  status: number;
  body: { error: { code: string; message: string } };
} {
  // HttpError messages are written by our own code, so they pass through verbatim.
  // Every other error maps to a canned message: never echo unknown internals (keys,
  // request bodies, stack traces) back to the client.
  if (error instanceof HttpError) {
    if (error.status === 401) {
      return { status: 401, body: { error: { code: 'rejected', message: error.message } } };
    }
    if (error.status === 429) {
      return {
        status: 429,
        body: { error: { code: 'rate_limited', message: error.message } },
      };
    }
    return {
      status: 502,
      body: { error: { code: `http_${error.status}`, message: error.message } },
    };
  }
  if (isAbort(error) || error instanceof TypeError) {
    return {
      status: 502,
      body: { error: { code: 'unreachable', message: 'The upstream provider is unreachable.' } },
    };
  }
  if (error instanceof SyntaxError) {
    return {
      status: 502,
      body: {
        error: { code: 'unusable', message: 'The upstream provider returned an unusable response.' },
      },
    };
  }
  return {
    status: 500,
    body: { error: { code: 'unusable', message: 'The backend could not complete the request.' } },
  };
}
