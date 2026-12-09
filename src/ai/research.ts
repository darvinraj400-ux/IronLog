import { BackendError, callBackend } from './backend-client.ts';

export type WebSource = {
  title: string;
  url: string;
  snippet: string;
  publishedDate: string | null;
};

export function buildResearchQuery(message: string, goal: string | null): string {
  return goal ? `${message}\nGoal: ${goal}` : message;
}

export const CITATION_RULE =
  'Factual claims must cite [n] from ## Web sources; if the sources don\'t cover it, say so.';
export const UNVERIFIED_RULE = 'State explicitly that this answer is unverified.';

export function formatSourcesBlock(results: WebSource[]): string {
  const lines = results.map((source, index) => {
    const date = source.publishedDate ? ` (${source.publishedDate})` : '';
    return `[${index + 1}] ${source.title} — ${source.url} — ${source.snippet}${date}`;
  });
  return ['## Web sources', ...lines].join('\n');
}

export function citeSources(reply: string, results: WebSource[]): WebSource[] {
  const seen = new Set<number>();
  const cited: WebSource[] = [];
  for (const match of reply.matchAll(/\[(\d+)\]/g)) {
    const index = Number(match[1]) - 1;
    const source = results[index];
    if (source && !seen.has(index)) {
      seen.add(index);
      cited.push(source);
    }
  }
  return cited;
}

// Empty search results carry no grounding, so the prompt must not cite a
// sources block that isn't there — fall back to the unverified rule instead.
export function buildGroundedPrompt(sources: WebSource[]): {
  systemAddition: string;
  notice: string | null;
} {
  if (sources.length === 0) {
    return {
      systemAddition: `\n\n${UNVERIFIED_RULE}`,
      notice: 'No web sources found. This answer is unverified.',
    };
  }
  return {
    systemAddition: `\n\n${formatSourcesBlock(sources)}\n${CITATION_RULE}`,
    notice: null,
  };
}

// Pure empty-vs-nonempty branch for the coach prompt: empty results carry
// no grounding, so fall back to the unverified rule with a notice; otherwise
// cite the sources block. handleSend injects `rule` into the system prompt.
export function researchPromptFor(sources: WebSource[]): {
  rule: string;
  notice: string | null;
} {
  if (sources.length === 0) {
    return { rule: UNVERIFIED_RULE, notice: 'No web sources found. This answer is unverified.' };
  }
  return { rule: `${formatSourcesBlock(sources)}\n${CITATION_RULE}`, notice: null };
}

export async function searchTavily(input: {
  backendUrl: string;
  backendKey: string;
  query: string;
  maxResults?: number;
}): Promise<WebSource[]> {
  let data: unknown;
  try {
    data = await callBackend({
      baseUrl: input.backendUrl,
      backendKey: input.backendKey,
      path: '/api/research',
      body: { query: input.query, maxResults: input.maxResults },
    });
  } catch (error) {
    if (error instanceof BackendError) {
      throw error;
    }
    throw new Error('Research is unreachable. Check your connection.');
  }
  const results = (data as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) {
    return [];
  }
  const sources: WebSource[] = [];
  for (const item of results) {
    const entry = item as { title?: unknown; url?: unknown; snippet?: unknown; publishedDate?: unknown };
    if (typeof entry?.url !== 'string' || !entry.url) {
      continue;
    }
    sources.push({
      title: typeof entry.title === 'string' ? entry.title : '',
      url: entry.url,
      snippet: typeof entry.snippet === 'string' ? entry.snippet : '',
      publishedDate:
        typeof entry.publishedDate === 'string' && entry.publishedDate ? entry.publishedDate : null,
    });
  }
  return sources;
}
