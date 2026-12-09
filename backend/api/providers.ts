import { requireAuth } from '../lib/auth.ts';
import { toEnvelope } from '../lib/errors.ts';
import { listProviders } from '../lib/providers.ts';

interface ApiRequest {
  headers: { [key: string]: unknown };
  body?: unknown;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    requireAuth(req.headers);
  } catch (error) {
    const envelope = toEnvelope(error);
    res.status(envelope.status).json(envelope.body);
    return;
  }
  res.status(200).json({ providers: listProviders() });
}
