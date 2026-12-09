import { BackendError, callBackend } from './backend-client.ts';

export async function extractSource(input: {
  backendUrl: string;
  backendKey: string;
  url: string;
  allowedUrls: string[];
}): Promise<string> {
  if (!input.allowedUrls.includes(input.url)) {
    throw new Error('This source is not from the cited results.');
  }
  let data: unknown;
  try {
    data = await callBackend({
      baseUrl: input.backendUrl,
      backendKey: input.backendKey,
      path: '/api/extract',
      body: { url: input.url, allowedUrls: input.allowedUrls },
    });
  } catch (error) {
    if (error instanceof BackendError) {
      throw error;
    }
    throw new Error('The page could not be read. Check your connection.');
  }
  const markdown = (data as { markdown?: unknown } | null)?.markdown;
  if (typeof markdown !== 'string' || !markdown.trim()) {
    throw new Error('The page had no readable text.');
  }
  return markdown;
}
