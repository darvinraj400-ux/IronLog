import { requireAuth } from '../lib/auth.ts';
import { HttpError, toEnvelope } from '../lib/errors.ts';
import { getFirecrawlKey } from '../lib/providers.ts';

interface ApiRequest {
  headers: { [key: string]: unknown };
  body?: unknown;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

function incomplete(): { error: { code: string; message: string } } {
  return { error: { code: 'http_400', message: 'The request was incomplete.' } };
}

function readBody(raw: unknown): Record<string, unknown> | undefined {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
  if (typeof raw === 'object' && raw !== null) return raw as Record<string, unknown>;
  return undefined;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    requireAuth(req.headers);
  } catch (error) {
    const envelope = toEnvelope(error);
    res.status(envelope.status).json(envelope.body);
    return;
  }

  const body = readBody(req.body);
  const url = body?.['url'];
  const allowedUrls = body?.['allowedUrls'];
  if (!body || typeof url !== 'string' || !url || !Array.isArray(allowedUrls)) {
    res.status(400).json(incomplete());
    return;
  }
  // Allowlist is enforced here, before any upstream fetch.
  if (!allowedUrls.includes(url)) {
    res.status(403).json({ error: { code: 'http_403', message: 'The requested URL is not allowed.' } });
    return;
  }

  try {
    const key = getFirecrawlKey();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const upstream = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({ url, formats: ['markdown'] }),
        signal: controller.signal,
      });
      if (!upstream.ok) {
        throw new HttpError(
          upstream.status,
          `http_${upstream.status}`,
          `The upstream provider returned status ${upstream.status}.`,
        );
      }
      const data = (await upstream.json()) as { data?: { markdown?: unknown } };
      const markdown = data.data?.markdown;
      if (typeof markdown !== 'string') {
        throw new SyntaxError('Upstream scrape response had no markdown.');
      }
      res.status(200).json({ markdown });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    const envelope = toEnvelope(error);
    res.status(envelope.status).json(envelope.body);
  }
}
