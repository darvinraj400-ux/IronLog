import { HttpError } from './errors.ts';

export interface ProviderConfig {
  baseUrl: string;
  apiKey: string;
  extraHeaders: Record<string, string>;
  chatPath: string;
}

function envPrefix(name: string): string {
  return `PROVIDER_${name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

function parseHeaders(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function getProvider(name: string): ProviderConfig {
  const prefix = envPrefix(name);
  const baseUrl = process.env[`${prefix}_BASE_URL`];
  const apiKey = process.env[`${prefix}_KEY`];
  if (!baseUrl || !apiKey) throw new HttpError(400, 'http_400', `Unknown provider "${name}".`);
  return {
    baseUrl,
    apiKey,
    extraHeaders: parseHeaders(process.env[`${prefix}_HEADERS_JSON`]),
    chatPath: process.env[`${prefix}_CHAT_PATH`] ?? '/chat/completions',
  };
}

export function listProviders(): string[] {
  const names: string[] = [];
  for (const key of Object.keys(process.env)) {
    const match = /^PROVIDER_([A-Z0-9_]+)_BASE_URL$/.exec(key);
    if (!match?.[1]) continue;
    // Complete config only: a base URL without its key is not a usable provider.
    if (process.env[key] && process.env[`PROVIDER_${match[1]}_KEY`]) {
      names.push(match[1].toLowerCase());
    }
  }
  return names.sort();
}

export function getTavilyKey(): string {
  const key = process.env.TAVILY_KEY;
  if (!key) throw new HttpError(400, 'http_400', 'Research is not configured.');
  return key;
}

export function getFirecrawlKey(): string {
  const key = process.env.FIRECRAWL_KEY;
  if (!key) throw new HttpError(400, 'http_400', 'Research is not configured.');
  return key;
}
