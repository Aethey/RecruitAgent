// Text models through the user's own ChatGPT/Codex subscription (OAuth).
import { resolve } from "node:path";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { AiStatus } from "../../shared/model.ts";
import { AppError, describe } from "../errors.ts";
import { CODEX_PROVIDER, fetchCodexModels, type CodexModel } from "./codex-models.ts";
import type { AI, LoginEvents } from "./types.ts";

export class CodexAI implements AI {
  private models: readonly CodexModel[] = [];
  private version?: string;
  private catalog: AiStatus["catalog"] = "disconnected";
  private retryAt = 0;
  private loading?: Promise<void>;
  private constructor(private runtime: ModelRuntime, private preferred: string) {}

  static async create(dataDir: string, preferred: string) {
    const runtime = await ModelRuntime.create({ authPath: resolve(dataDir, "auth.json"), modelsPath: null, refreshOnCreate: false });
    return new CodexAI(runtime, preferred);
  }
  private async connected() {
    return (await this.runtime.listCredentials()).some(c => c.providerId === CODEX_PROVIDER && c.type === "oauth");
  }
  private get model() { return this.models.find(m => m.id === this.preferred) ?? this.models[0]; }
  async status(): Promise<AiStatus> {
    const connected = await this.connected();
    if (!connected) { this.models = []; this.catalog = "disconnected"; }
    else if (Date.now() > this.retryAt) await this.load();
    return { provider: "codex", connected, model: this.model?.id ?? "", models: this.models.map(({ id, name }) => ({ id, name })), catalog: this.catalog };
  }
  async refresh() { this.retryAt = 0; return this.status(); }
  setModel(id: string) { this.preferred = id; }

  private load() {
    return this.loading ??= (async () => {
      try {
        const signal = AbortSignal.timeout(10_000);
        const token = (await this.runtime.getAuth(CODEX_PROVIDER, { signal }))?.auth.apiKey;
        if (!token) throw new Error("No access token");
        const { models, version } = await fetchCodexModels(token, this.runtime.getModels(CODEX_PROVIDER), signal, this.version);
        this.models = models; this.version = version; this.catalog = "ready"; this.retryAt = Date.now() + 30 * 60_000;
      } catch (error) {
        console.error("モデル一覧を取得できません:", describe(error));
        this.catalog = "unavailable"; this.retryAt = Date.now() + 30_000;
      } finally { this.loading = undefined; }
    })();
  }
  async ask({ system, prompt, effort, signal }: Parameters<AI["ask"]>[0]) {
    const { connected } = await this.status();
    if (!connected) throw new AppError(401, "AI に接続していません。「マイ情報」から接続してください。");
    const model = this.model;
    if (!model) throw new AppError(502, "利用できる AI モデルを確認できません。少し待ってからもう一度お試しください。");
    const reply = await this.runtime.completeSimple(model, {
      systemPrompt: system,
      messages: [{ role: "user", content: prompt, timestamp: Date.now() }],
    }, { signal, reasoning: effort });
    signal.throwIfAborted();
    const text = reply.content.flatMap(block => block.type === "text" ? [block.text] : []).join("");
    if (reply.stopReason === "error" || reply.stopReason === "aborted" || !text) {
      console.error("AI の応答エラー:", model.id, reply.stopReason, describe(reply.errorMessage ?? ""));
      throw new AppError(502, /usage|limit|quota|429/i.test(reply.errorMessage ?? "") ? "AI の利用上限に達しています。時間をおいてもう一度お試しください。" : "AI から応答がありませんでした。もう一度お試しください。");
    }
    return text;
  }
  async login({ signal, onPage, askCallback }: LoginEvents) {
    await this.runtime.login(CODEX_PROVIDER, "oauth", {
      signal,
      prompt: async prompt => {
        if (prompt.type === "select") return (prompt.options.find(o => o.id === "browser") ?? prompt.options[0]).id;
        if (prompt.type !== "manual_code" && prompt.type !== "text") throw new Error("Unsupported credential prompt");
        return askCallback(prompt.signal);
      },
      notify: event => {
        if (event.type === "auth_url") onPage(event.url);
        else if (event.type === "device_code") onPage(event.verificationUri, event.userCode);
      },
    });
    this.retryAt = 0;
  }
  /** Lets a token refresh that is being written finish, so that the login is not lost. */
  async close() { await this.runtime.dispose(); }
}
