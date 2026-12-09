import { requireAuth } from '../lib/auth.ts';
import { HttpError, toEnvelope } from '../lib/errors.ts';
import { getTavilyKey } from '../lib/providers.ts';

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

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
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
  const query = body?.['query'];
  const maxResults = body?.['maxResults'];
  if (
    !body ||
    typeof query !== 'string' ||
    !query ||
    (maxResults !== undefined && typeof maxResults !== 'number')
  ) {
    res.status(400).json(incomplete());
    return;
  }

  try {
    const key = getTavilyKey();
    // Only the query crosses the wire: no system prompts, no training data.
    const upstreamBody = { query, max_results: Math.min(maxResults ?? 5, 20) };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const upstream = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(upstreamBody),
        signal: controller.signal,
      });
      if (!upstream.ok) {
        throw new HttpError(
          upstream.status,
          `http_${upstream.status}`,
          `The upstream provider returned status ${upstream.status}.`,
        );
      }
      const data = (await upstream.json()) as {
        results?: Array<{
          title?: unknown;
          url?: unknown;
          content?: unknown;
          published_date?: unknown;
        }>;
      };
      const results = Array.isArray(data.results)
        ? data.results.map((r) => ({
            title: asString(r.title),
            url: asString(r.url),
            snippet: asString(r.content),
            publishedDate: asString(r.published_date),
          }))
        : [];
      res.status(200).json({ results });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    const envelope = toEnvelope(error);
    res.status(envelope.status).json(envelope.body);
  }
}
