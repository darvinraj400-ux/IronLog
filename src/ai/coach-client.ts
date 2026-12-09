async function readErrorDetail(response: Response): Promise<string> {
  try {
    // Guarded: test stubs and some runtimes lack .text().
    if (typeof response.text !== 'function') return '';
    const text = await response.text();
    const snippet = text.length > 300 ? `${text.slice(0, 300)}…` : text;
    return snippet ? ` Details: ${snippet}` : '';
  } catch {
    return '';
  }
}

export async function sendCoachMessage(input: {
  url: string;
  model: string;
  key: string;
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
}): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  // Per-request id mirroring the gateway's own session header convention.
  const sessionId = `ses_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16)}`;
  try {
    let response: Response;
    try {
      response = await fetch(input.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.key}`,
          'Content-Type': 'application/json',
          'x-opencode-session': sessionId,
        },
        body: JSON.stringify({
          model: input.model,
          messages: [{ role: 'system', content: input.system }, ...input.messages],
        }),
        signal: controller.signal,
      });
    } catch (error) {
      // Name check (not instanceof) so aborts map correctly on Hermes too.
      if ((error as { name?: string } | null)?.name === 'AbortError' || controller.signal.aborted) {
        throw new Error('The request timed out. Try again.');
      }
      // Any fetch throw here means no HTTP response arrived (offline, DNS, TLS,
      // CORS, or an opaque runtime error), so it maps to the offline message.
      throw new Error('You appear to be offline. Your message is kept — try again when connected.');
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      if (response.status === 401) {
        throw new Error(`The endpoint rejected the API key.${detail}`);
      }
      if (response.status === 429) {
        throw new Error(`The endpoint is rate-limited. Wait a moment and retry.${detail}`);
      }
      throw new Error(`The endpoint returned an error (HTTP ${response.status}).${detail}`);
    }
    let data: { choices?: { message?: { content?: unknown } }[] };
    try {
      data = (await response.json()) as typeof data;
    } catch {
      throw new Error('The endpoint reply was not usable.');
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content) {
      throw new Error('The endpoint reply was not usable.');
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}
