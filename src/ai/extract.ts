export async function extractSource(input: { key: string; url: string; allowedUrls: string[] }): Promise<string> {
  if (!input.allowedUrls.includes(input.url)) {
    throw new Error('This source is not from the cited results.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    let response: Response;
    try {
      response = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: input.url,
          formats: ['markdown'],
        }),
        signal: controller.signal,
      });
    } catch (error) {
      // Name check (not instanceof) so aborts map correctly on Hermes too.
      if ((error as { name?: string } | null)?.name === 'AbortError' || controller.signal.aborted) {
        throw new Error('The page could not be read. Check your connection.');
      }
      if (error instanceof TypeError) {
        throw new Error('The page could not be read. Check your connection.');
      }
      // Any other fetch throw means no HTTP response arrived either.
      throw new Error('The page could not be read. Check your connection.');
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('The extract key was rejected.');
      }
      throw new Error(`Reading the page failed (HTTP ${response.status}).`);
    }
    let data: { data?: { markdown?: unknown } };
    try {
      data = (await response.json()) as typeof data;
    } catch {
      throw new Error('The page had no readable text.');
    }
    const markdown = data?.data?.markdown;
    if (typeof markdown !== 'string' || !markdown.trim()) {
      throw new Error('The page had no readable text.');
    }
    return markdown;
  } finally {
    clearTimeout(timeout);
  }
}
