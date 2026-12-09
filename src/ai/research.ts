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

export async function searchTavily(input: { key: string; query: string }): Promise<WebSource[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    let response: Response;
    try {
      response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: input.query,
          max_results: 5,
          search_depth: 'basic',
          include_answer: false,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      // Name check (not instanceof) so aborts map correctly on Hermes too.
      if ((error as { name?: string } | null)?.name === 'AbortError' || controller.signal.aborted) {
        throw new Error('Research is unreachable. Check your connection.');
      }
      if (error instanceof TypeError) {
        throw new Error('Research is unreachable. Check your connection.');
      }
      // Any other fetch throw means no HTTP response arrived either.
      throw new Error('Research is unreachable. Check your connection.');
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('The research key was rejected.');
      }
      throw new Error(`Research failed (HTTP ${response.status}).`);
    }
    let data: { results?: unknown };
    try {
      data = (await response.json()) as typeof data;
    } catch {
      throw new Error('The research reply was not usable.');
    }
    if (!Array.isArray(data?.results)) {
      return [];
    }
    const sources: WebSource[] = [];
    for (const item of data.results) {
      const entry = item as { title?: unknown; url?: unknown; content?: unknown; published_date?: unknown };
      if (typeof entry?.url !== 'string' || !entry.url) {
        continue;
      }
      sources.push({
        title: typeof entry.title === 'string' ? entry.title : '',
        url: entry.url,
        snippet: typeof entry.content === 'string' ? entry.content : '',
        publishedDate: typeof entry.published_date === 'string' ? entry.published_date : null,
      });
    }
    return sources;
  } finally {
    clearTimeout(timeout);
  }
}
