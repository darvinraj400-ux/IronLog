import type * as SecureStore from 'expo-secure-store';

const BASE_URL_KEY = 'ironlog.ai.baseUrl';
const MODEL_KEY = 'ironlog.ai.model';
const KEY_KEY = 'ironlog.ai.key';
const TAVILY_KEY = 'ironlog.ai.tavilyKey';
const FIRECRAWL_KEY = 'ironlog.ai.firecrawlKey';
const BACKEND_URL_KEY = 'ironlog.ai.backendUrl';
const BACKEND_KEY_KEY = 'ironlog.ai.backendKey';
const BACKEND_PROVIDER_KEY = 'ironlog.ai.backendProvider';
const BACKEND_MODEL_KEY = 'ironlog.ai.backendModel';

const CHAT_COMPLETIONS_SUFFIX = '/chat/completions';

export interface EndpointConfig {
  baseUrl: string;
  model: string;
  hasKey: boolean;
  persisted: boolean;
}

export interface BackendConfig {
  baseUrl: string;
  provider: string;
  model: string;
  hasBackendKey: boolean;
  persisted: boolean;
}

// SecureStore is unavailable on web (and under plain node); fall back to
// module memory so the key still works for the session without persistence.
const memory = new Map<string, string>();
let secureStore: typeof SecureStore | null | undefined;

async function secureStoreAvailable(): Promise<boolean> {
  if (secureStore === undefined) {
    try {
      const module = await import('expo-secure-store');
      secureStore = (await module.isAvailableAsync()) ? module : null;
    } catch {
      secureStore = null;
    }
  }
  return secureStore !== null;
}

async function readItem(key: string): Promise<string | null> {
  if (await secureStoreAvailable()) {
    return secureStore!.getItemAsync(key);
  }
  return memory.get(key) ?? null;
}

async function writeItem(key: string, value: string): Promise<void> {
  if (await secureStoreAvailable()) {
    await secureStore!.setItemAsync(key, value);
    return;
  }
  memory.set(key, value);
}

async function removeItem(key: string): Promise<void> {
  if (await secureStoreAvailable()) {
    await secureStore!.deleteItemAsync(key);
    return;
  }
  memory.delete(key);
}

export function normalizeEndpointUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.endsWith(CHAT_COMPLETIONS_SUFFIX)) {
    return trimmed;
  }
  return `${trimmed}${CHAT_COMPLETIONS_SUFFIX}`;
}

export async function getEndpointConfig(): Promise<EndpointConfig> {
  const [baseUrl, model, key] = await Promise.all([
    readItem(BASE_URL_KEY),
    readItem(MODEL_KEY),
    readItem(KEY_KEY),
  ]);
  return {
    baseUrl: baseUrl ?? '',
    model: model ?? '',
    hasKey: (key ?? '').length > 0,
    persisted: await secureStoreAvailable(),
  };
}

export async function saveEndpointConfig(input: {
  baseUrl: string;
  model: string;
  key: string;
}): Promise<void> {
  // Error messages name the field, never the value, so secrets can't leak.
  if (!input.baseUrl.trim()) {
    throw new Error('Enter a base URL for the AI endpoint.');
  }
  if (!input.model.trim()) {
    throw new Error('Enter a model name for the AI endpoint.');
  }
  if (!input.key.trim()) {
    throw new Error('Enter an API key for the AI endpoint.');
  }
  await Promise.all([
    writeItem(BASE_URL_KEY, normalizeEndpointUrl(input.baseUrl)),
    writeItem(MODEL_KEY, input.model.trim()),
    writeItem(KEY_KEY, input.key.trim()),
  ]);
}

export async function clearEndpointConfig(): Promise<void> {
  await Promise.all([removeItem(BASE_URL_KEY), removeItem(MODEL_KEY), removeItem(KEY_KEY)]);
}

export async function readEndpointKey(): Promise<string | null> {
  return readItem(KEY_KEY);
}

export async function getBackendConfig(): Promise<BackendConfig> {
  const [baseUrl, backendKey, provider, model] = await Promise.all([
    readItem(BACKEND_URL_KEY),
    readItem(BACKEND_KEY_KEY),
    readItem(BACKEND_PROVIDER_KEY),
    readItem(BACKEND_MODEL_KEY),
  ]);
  return {
    baseUrl: baseUrl ?? '',
    provider: provider ?? '',
    model: model ?? '',
    hasBackendKey: (backendKey ?? '').length > 0,
    persisted: await secureStoreAvailable(),
  };
}

export async function saveBackendConfig(input: {
  baseUrl: string;
  backendKey: string;
  provider?: string;
  model?: string;
}): Promise<void> {
  // Error messages name the field, never the value, so secrets can't leak.
  if (!input.baseUrl.trim()) {
    throw new Error('Enter a base URL for the backend.');
  }
  await writeItem(BACKEND_URL_KEY, input.baseUrl.trim().replace(/\/+$/, ''));
  // A blank key keeps the stored one so editing the URL never forces
  // re-typing it. The full key is never rendered.
  if (input.backendKey.trim()) {
    await writeItem(BACKEND_KEY_KEY, input.backendKey.trim());
  }
  // Omitted keeps the stored value; a defined value (even blank) replaces it
  // so clearing the provider/model field and saving clears the stored one.
  if (input.provider !== undefined) {
    const provider = input.provider.trim();
    if (provider) {
      await writeItem(BACKEND_PROVIDER_KEY, provider);
    } else {
      await removeItem(BACKEND_PROVIDER_KEY);
    }
  }
  if (input.model !== undefined) {
    const model = input.model.trim();
    if (model) {
      await writeItem(BACKEND_MODEL_KEY, model);
    } else {
      await removeItem(BACKEND_MODEL_KEY);
    }
  }
}

export async function clearBackendConfig(): Promise<void> {
  await Promise.all([
    removeItem(BACKEND_URL_KEY),
    removeItem(BACKEND_KEY_KEY),
    removeItem(BACKEND_PROVIDER_KEY),
    removeItem(BACKEND_MODEL_KEY),
  ]);
}

export async function readBackendKey(): Promise<string | null> {
  return readItem(BACKEND_KEY_KEY);
}

export async function getResearchKeys(): Promise<{ tavilyKey: string | null; firecrawlKey: string | null }> {
  const [tavilyKey, firecrawlKey] = await Promise.all([readItem(TAVILY_KEY), readItem(FIRECRAWL_KEY)]);
  return { tavilyKey, firecrawlKey };
}

export async function saveResearchKeys(input: { tavilyKey?: string; firecrawlKey?: string }): Promise<void> {
  // Blank clears that key, omitted leaves it untouched; keys are optional so
  // blanks never throw. Error names the operation, never the value.
  const saveOne = async (storageKey: string, value: string | undefined): Promise<void> => {
    if (value === undefined) return;
    if (value.trim()) {
      await writeItem(storageKey, value.trim());
    } else {
      await removeItem(storageKey);
    }
  };
  try {
    await Promise.all([saveOne(TAVILY_KEY, input.tavilyKey), saveOne(FIRECRAWL_KEY, input.firecrawlKey)]);
  } catch {
    throw new Error('Could not save the research keys.');
  }
}
