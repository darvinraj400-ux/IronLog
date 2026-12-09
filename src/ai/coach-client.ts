import { BackendError, callBackend } from './backend-client.ts';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export async function sendCoachMessage(input: {
  backendUrl: string;
  backendKey: string;
  provider: string;
  model: string;
  system: string;
  messages: ChatMessage[];
}): Promise<string> {
  let data: unknown;
  try {
    data = await callBackend({
      baseUrl: input.backendUrl,
      backendKey: input.backendKey,
      path: '/api/chat',
      body: {
        provider: input.provider,
        model: input.model,
        system: input.system,
        messages: input.messages,
      },
    });
  } catch (error) {
    // Envelope failures carry the backend's friendly message verbatim; only
    // fetch-to-backend failures map here. Name check (not instanceof) so
    // aborts map correctly on Hermes too.
    if (error instanceof BackendError) {
      throw error;
    }
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new Error('The request timed out. Try again.');
    }
    throw new Error('You appear to be offline. Your message is kept — try again when connected.');
  }
  const reply = (data as { reply?: unknown } | null)?.reply;
  if (typeof reply !== 'string' || !reply) {
    throw new Error('The backend reply was not usable.');
  }
  return reply;
}
