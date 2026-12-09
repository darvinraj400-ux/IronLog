import { randomBytes } from 'node:crypto';
import { requireAuth } from '../lib/auth.ts';
import { HttpError, toEnvelope } from '../lib/errors.ts';
import { getProvider } from '../lib/providers.ts';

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
  const provider = body?.['provider'];
  const model = body?.['model'];
  const system = body?.['system'];
  const messages = body?.['messages'];
  if (
    !body ||
    typeof provider !== 'string' ||
    !provider ||
    typeof model !== 'string' ||
    !model ||
    !Array.isArray(messages) ||
    (system !== undefined && typeof system !== 'string')
  ) {
    res.status(400).json(incomplete());
    return;
  }

  try {
    const config = getProvider(provider);
    // OpenAI-compatible shape: the system prompt travels as the leading
    // messages entry, and each upstream call mints a fresh session id.
    const upstreamMessages =
      system === undefined ? messages : [{ role: 'system', content: system }, ...messages];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const upstream = await fetch(`${config.baseUrl}${config.chatPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
          'x-opencode-session': `ses_${randomBytes(16).toString('hex')}`,
          ...config.extraHeaders,
        },
        body: JSON.stringify({ model, messages: upstreamMessages }),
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
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new SyntaxError('Upstream chat response had no content.');
      res.status(200).json({ reply: content });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    const envelope = toEnvelope(error);
    res.status(envelope.status).json(envelope.body);
  }
}
