import type { ModelRuntime } from '@earendil-works/pi-coding-agent';

export const CODEX_PROVIDER = 'openai-codex';
export type CodexModel = ReturnType<ModelRuntime['getModels']>[number];

const codexBaseUrl = 'https://chatgpt.com/backend-api';
const codexReleaseUrl = 'https://registry.npmjs.org/@openai%2fcodex/latest';

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

async function catalogVersion(signal: AbortSignal, previousVersion?: string): Promise<string> {
  try {
    const response = await fetch(codexReleaseUrl, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(2_000)]), redirect: 'error',
      headers: { accept: 'application/json', 'accept-encoding': 'identity' },
    });
    if (response.ok) {
      const release: unknown = await response.json();
      if (record(release) && typeof release.version === 'string' && /^\d+\.\d+\.\d+$/.test(release.version)) {
        return release.version;
      }
    }
  } catch { /* Keep the last working version if the release lookup fails. */ }
  signal.throwIfAborted();
  if (previousVersion) return previousVersion;
  throw new Error('Could not resolve the latest Codex release');
}

function accountId(token: string): string {
  const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
  const id: unknown = claims?.['https://api.openai.com/auth']?.chatgpt_account_id;
  if (typeof id !== 'string' || !id) throw new Error('Missing Codex account ID');
  return id;
}

function reasoningOptions(entry: Record<string, unknown>, known?: CodexModel): Pick<CodexModel, 'reasoning' | 'thinkingLevelMap'> {
  if (!Array.isArray(entry.supported_reasoning_levels)) {
    return { reasoning: known?.reasoning ?? false, thinkingLevelMap: known?.thinkingLevelMap };
  }
  const efforts = new Set(entry.supported_reasoning_levels.flatMap((option: unknown) =>
    record(option) && typeof option.effort === 'string' && option.effort ? [option.effort] : []));
  if (typeof entry.default_reasoning_level === 'string' && entry.default_reasoning_level) efforts.add(entry.default_reasoning_level);
  const levels = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
  const thinkingLevelMap: CodexModel['thinkingLevelMap'] = { off: efforts.has('none') ? 'none' : null };
  for (const level of levels) thinkingLevelMap[level] = efforts.has(level) ? level : null;
  const defaultEffort = [...efforts].find(effort => effort !== 'none');
  if (defaultEffort && !levels.some(level => thinkingLevelMap[level])) thinkingLevelMap.medium = defaultEffort;
  return { reasoning: defaultEffort !== undefined, thinkingLevelMap };
}

export async function fetchCodexModels(token: string, builtin: readonly CodexModel[], signal: AbortSignal, previousVersion?: string) {
  const modelUrl = new URL(`${codexBaseUrl}/codex/models`);
  const version = await catalogVersion(signal, previousVersion);
  modelUrl.searchParams.set('client_version', version);
  const response = await fetch(modelUrl, {
    signal, redirect: 'error',
    // Some gateways strip Content-Encoding while leaving the response compressed.
    headers: { accept: 'application/json', 'accept-encoding': 'identity', authorization: `Bearer ${token}`, 'chatgpt-account-id': accountId(token), originator: 'pi' },
  });
  if (!response.ok) throw new Error(`Codex model catalog HTTP ${response.status}`);
  const data: unknown = await response.json().catch(() => null);
  if (!record(data) || !Array.isArray(data.models)) throw new Error('Invalid Codex model catalog');

  const models = new Map<string, { model: CodexModel; priority: number }>();
  for (const entry of data.models as unknown[]) {
    if (!record(entry) || entry.visibility !== 'list' || typeof entry.slug !== 'string') continue;
    const id = entry.slug.trim();
    if (!id || id.length > 150 || models.has(id)) continue;
    const known = builtin.find(model => model.id === id);
    const modalities = Array.isArray(entry.input_modalities) ? entry.input_modalities : known?.input ?? ['text', 'image'];
    if (!modalities.includes('text')) continue;
    const contextWindow = typeof entry.context_window === 'number' && Number.isSafeInteger(entry.context_window) && entry.context_window > 0
      ? entry.context_window : known?.contextWindow ?? 128_000;
    models.set(id, {
      priority: typeof entry.priority === 'number' ? entry.priority : Number.MAX_SAFE_INTEGER,
      model: {
        ...known, id,
        name: typeof entry.display_name === 'string' ? entry.display_name.trim() || id : id,
        api: 'openai-codex-responses', provider: CODEX_PROVIDER, baseUrl: codexBaseUrl,
        input: modalities.includes('image') ? ['text', 'image'] : ['text'],
        contextWindow, maxTokens: Math.min(known?.maxTokens ?? 16_384, contextWindow),
        cost: known?.cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        ...reasoningOptions(entry, known),
      },
    });
  }
  return { version, models: [...models.values()].sort((a, b) => a.priority - b.priority).map(({ model }) => model) };
}
