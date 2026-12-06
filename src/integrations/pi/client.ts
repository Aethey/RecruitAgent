import { formatMessage } from '../../generated/localizations.ts';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager, type AgentSession } from '@earendil-works/pi-coding-agent';
import { AppError } from '../../shared/errors.ts';
import type { Locale } from '../../shared/i18n/locales.ts';
import { Diagnostics } from '../../shared/diagnostics.ts';
import type { LoginInteraction, ModelOption, ModelCatalogStatus, AIImage, AIMode, AI } from '../../shared/ai/types.ts';
import { CODEX_PROVIDER, fetchCodexModels, type CodexModel } from './codex-models.ts';

export class PiAI implements AI {
  private session?: AgentSession;
  private catalog: readonly CodexModel[] = [];
  private catalogVersion?: string;
  private catalogStatus: ModelCatalogStatus = 'disconnected';
  private catalogRefresh?: Promise<ModelCatalogStatus>;
  private nextRefreshAt = 0;
  private modelId = '';
  private readonly configuredModel = process.env.PI_MODEL;
  private constructor(private runtime: ModelRuntime, private agentDir: string, private preferredModel: string | undefined, private log: Diagnostics, private promptFor: (mode: AIMode, language: Locale) => string) {}
  static async create(dataDir: string, promptFor: (mode: AIMode, language: Locale) => string, log = new Diagnostics(dataDir), savedModel?: string) {
    const agentDir = resolve(dataDir, "pi");
    await mkdir(agentDir, { recursive: true, mode: 0o700 });
    const runtime = await ModelRuntime.create({ authPath: resolve(dataDir, "auth.json"), modelsPath: null, refreshOnCreate: false });
    return new PiAI(runtime, agentDir, savedModel, log, promptFor);
  }
  models(): readonly ModelOption[] {
    return this.catalog.map(model => ({ id: model.id, name: model.name, vision: model.input.includes('image') }));
  }
  private resetCatalog() {
    this.catalog = [];
    this.catalogStatus = 'disconnected';
    this.catalogRefresh = undefined;
    this.nextRefreshAt = 0;
    this.modelId = '';
  }
  async refreshModels({ force, canApply }: { force: boolean; canApply: () => boolean }): Promise<ModelCatalogStatus> {
    if (!canApply() || this.session) return this.catalogStatus;
    if (!this.catalogRefresh) {
      const refresh: Promise<ModelCatalogStatus> = this.loadModels(force, () => this.catalogRefresh === refresh && canApply() && !this.session)
        .finally(() => { if (this.catalogRefresh === refresh) this.catalogRefresh = undefined; });
      this.catalogRefresh = refresh;
    }
    return this.catalogRefresh;
  }
  private async loadModels(force: boolean, canApply: () => boolean): Promise<ModelCatalogStatus> {
    try {
      const { authenticated } = await this.status();
      if (!canApply()) return this.catalogStatus;
      if (!authenticated) {
        this.resetCatalog();
        return this.catalogStatus;
      }
      if (!force && Date.now() < this.nextRefreshAt) return this.catalogStatus;
      const signal = AbortSignal.timeout(8_000);
      const token = (await this.runtime.getAuth(CODEX_PROVIDER, { signal }))?.auth.apiKey;
      if (!token) throw new Error('Codex OAuth is unavailable');
      const { models, version } = await fetchCodexModels(token, this.runtime.getModels(CODEX_PROVIDER), signal, this.catalogVersion);
      if (!canApply()) return this.catalogStatus;
      this.catalog = models;
      this.catalogVersion = version;
      this.modelId = [this.preferredModel, this.configuredModel, this.modelId].find(id => models.some(model => model.id === id)) ?? models[0]?.id ?? '';
      this.catalogStatus = 'ready';
      this.nextRefreshAt = Date.now() + 5 * 60_000;
    } catch (error) {
      if (!canApply()) return this.catalogStatus;
      this.log.record('text', 'model-catalog-unavailable', { error });
      this.catalogStatus = 'unavailable';
      this.nextRefreshAt = Date.now() + 30_000;
    }
    return this.catalogStatus;
  }
  visionModel() {
    const models = this.models(), selected = models.find(m => m.id === this.modelId && m.vision);
    return selected ?? models.find(m => m.vision && /luna/.test(m.id)) ?? models.find(m => m.vision);
  }
  setModel(id: string) {
    if (this.session) throw new AppError(409, formatMessage('zh', "ui.pleaseWaitForOrCancelTheCurrentTask"));
    if (!this.catalog.some(model => model.id === id)) throw new AppError(400, formatMessage('zh', "ui.pleaseChooseACodexModelFromTheList"));
    this.preferredModel = this.modelId = id;
  }
  async status() {
    const credential = (await this.runtime.listCredentials()).find(c => c.providerId === CODEX_PROVIDER);
    return { authenticated: credential?.type === 'oauth', provider: CODEX_PROVIDER, model: this.modelId };
  }
  async login(interaction: LoginInteraction) {
    await this.runtime.login(CODEX_PROVIDER, 'oauth', interaction);
    this.resetCatalog();
    // The returned credential is intentionally never forwarded to the HTTP layer.
  }
  async ask(prompt: string, signal: AbortSignal, progress: (characters: number, delta?: string, cumulativeText?: string) => void, mode: AIMode = "algorithm", images?: AIImage[], userLanguage: Locale = "zh") {
    if (signal.aborted) throw signal.reason;
    if (this.session) throw new AppError(409, formatMessage('zh', "ui.codexIsProcessingAnotherTask"));
    if (!(await this.status()).authenticated) throw new AppError(401, formatMessage('zh', "ui.pleaseConnectYourCodexSubscriptionOnTheWeb"));
    const model = this.catalog.find(model => model.id === (images?.length ? this.visionModel()?.id : this.modelId));
    if (!model) throw new AppError(400, formatMessage('zh', images?.length ? 'ui.theCurrentCodexModelCatalogHasNoAvailable' : 'models.unavailable'));
    const requestModel = model.id;
    const settingsManager = SettingsManager.inMemory({ retry: { enabled: true, maxRetries: 2 }, compaction: { enabled: false } });
    const loader = new DefaultResourceLoader({
      cwd: this.agentDir, agentDir: this.agentDir, settingsManager,
      noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
      systemPromptOverride: () => this.promptFor(mode, userLanguage),
    });
    await loader.reload();
    signal.throwIfAborted();
    const { session } = await createAgentSession({
      cwd: this.agentDir, agentDir: this.agentDir, modelRuntime: this.runtime,
      model, thinkingLevel: "medium",
      noTools: "all", resourceLoader: loader, settingsManager, sessionManager: SessionManager.inMemory(this.agentDir),
    });
    this.session = session;
    let characters = 0;
    const unsubscribe = session.subscribe(event => {
      if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
        const output = event.assistantMessageEvent.partial.content.filter(block => block.type === "text").map(block => block.text).join("");
        characters = output.length;
        progress(characters, event.assistantMessageEvent.delta, output);
      }
    });
    const abort = () => { void session.abort().catch(() => {}); };
    signal.addEventListener("abort", abort, { once: true });
    try {
      signal.throwIfAborted();
      await session.prompt(prompt, { expandPromptTemplates: false, ...(images?.length ? { images } : {}) });
      signal.throwIfAborted();
      const messages = session.messages;
      const last = messages.findLast(m => m.role === "assistant");
      if (last?.role === "assistant" && (last.stopReason === "error" || last.stopReason === "aborted")) {
        this.log.record('text','provider-failed',{model:requestModel,mode,stopReason:last.stopReason,error:last.errorMessage});
        throw new AppError(502, formatMessage('zh', "ui.codexRequestFailedCheckYourSubscriptionPermissionsNetwork"));
      }
      const output = session.getLastAssistantText();
      if (!output) throw new AppError(502, formatMessage('zh', "ui.codexReturnedNoContentPleaseTryAgain"));
      return output;
    } finally {
      signal.removeEventListener("abort", abort);
      unsubscribe();
      session.dispose();
      this.session = undefined;
    }
  }
}
