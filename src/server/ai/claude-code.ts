// Text models through the Claude Code that is installed on this computer, as the user has set it up.
// Signing in stays in Claude Code: this app neither offers it nor sees a credential.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AiStatus } from "../../shared/model.ts";
import { AppError, describe } from "../errors.ts";
import { findCommand } from "./command.ts";
import type { AI } from "./types.ts";

const MODELS = [{ id: "", name: "Claude Codeの設定どおり" }, { id: "opus", name: "Opus" }, { id: "sonnet", name: "Sonnet" }, { id: "haiku", name: "Haiku" }];
const SIGN_IN = "Claude Codeにサインインしていません。ターミナルで claude auth login を実行してください。";
const PROVIDERS: Record<string, string> = { bedrock: "Amazon Bedrock", vertex: "Google Cloud", foundry: "Microsoft Foundry" };
const FRESH = 30_000, CHECK_TIMEOUT = 10_000;
// It only writes text: no tools, no MCP servers, none of the user's hooks or memory, and no record of the conversation.
const ONLY_TEXT = ["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disallowedTools", "mcp__*", "--safe-mode", "--no-session-persistence"];

type Output = { code: number | null; stdout: string; stderr: string };
function run(path: string, args: string[], { cwd, input = "", signal }: { cwd: string; input?: string; signal: AbortSignal }): Promise<Output> {
  const env = { ...process.env };
  // Left over when the app is started from inside Claude Code. The second one would make it ignore the sign-in.
  for (const name of ["CLAUDECODE", "CLAUDE_CODE_SIMPLE"]) delete env[name];
  return new Promise((done, fail) => {
    signal.throwIfAborted();
    const child = spawn(path, args, { cwd, env, stdio: "pipe" });
    const stdout: Buffer[] = [], stderr: Buffer[] = [];
    let force: NodeJS.Timeout | undefined;
    const stop = () => { child.kill(); force = setTimeout(() => child.kill("SIGKILL"), 2_000); };
    const end = () => { clearTimeout(force); signal.removeEventListener("abort", stop); };
    signal.addEventListener("abort", stop, { once: true });
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.once("error", error => { end(); fail(error); });
    child.once("close", code => {
      end();
      if (signal.aborted) fail(signal.reason); else done({ code, stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8") });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
  });
}
function parse(text: string): Record<string, any> | undefined {
  try { const value: unknown = JSON.parse(text); return value && typeof value === "object" ? value : undefined; } catch { return undefined; }
}

export class ClaudeCodeAI implements AI {
  #folder: Promise<string> | undefined;
  #checked?: { at: number; status: Promise<AiStatus> };
  constructor(private preferred = "") {}

  setModel(id: string) { this.preferred = id; }
  /** Somewhere empty to run in, so that no project's settings or files are picked up. */
  #cwd() { return this.#folder ??= mkdtemp(join(tmpdir(), "recruitagent-claude-")); }

  async status(): Promise<AiStatus> {
    if (!this.#checked || Date.now() - this.#checked.at > FRESH) this.#checked = { at: Date.now(), status: this.#check() };
    const status = await this.#checked.status;
    return { ...status, model: status.models.some(m => m.id === this.preferred) ? this.preferred : "" };
  }
  refresh() { this.#checked = undefined; return this.status(); }

  async #check(): Promise<AiStatus> {
    const off = (reason: string): AiStatus => ({ provider: "claude", connected: false, model: "", models: [], catalog: "disconnected", reason });
    const path = await findCommand("claude", process.env.CLAUDE_PATH);
    if (!path) return off("Claude Codeが見つかりません。インストールしてから、もう一度確かめてください。");
    try {
      const options = { cwd: await this.#cwd(), signal: AbortSignal.timeout(CHECK_TIMEOUT) };
      // Only the text form names the server that the user's settings point to.
      const [json, text] = await Promise.all([run(path, ["auth", "status"], options), run(path, ["auth", "status", "--text"], options)]);
      const account = parse(json.stdout);
      if (!account) { console.error("Claude Code の状態:", describe(json.stderr)); return off("Claude Codeの状態を確かめられませんでした。Claude Codeを更新してみてください。"); }
      if (!account.loggedIn) return off(SIGN_IN);
      const server = /base URL:\s*(\S+)/i.exec(text.stdout)?.[1];
      const own = !server && account.apiProvider === "firstParty";
      const destination = server ? (URL.canParse(server) ? new URL(server).host : server) : own ? "Anthropic" : PROVIDERS[account.apiProvider] ?? String(account.apiProvider);
      // Elsewhere, what "Opus" stands for is up to the user's settings.
      return { provider: "claude", connected: true, model: "", models: own ? MODELS : MODELS.slice(0, 1), catalog: "ready", destination };
    } catch (error) {
      console.error("Claude Code の状態:", describe(error));
      return off("Claude Codeの状態を確かめられませんでした。");
    }
  }

  async ask({ system, prompt, effort, signal }: Parameters<AI["ask"]>[0]) {
    const { connected, model, reason } = await this.status();
    const path = await findCommand("claude", process.env.CLAUDE_PATH);
    if (!connected || !path) throw new AppError(401, reason ?? SIGN_IN);
    // The prompt holds personal records, so it goes through stdin: other programs can read arguments.
    const args = [...ONLY_TEXT, "--effort", effort, ...(model ? ["--model", model] : []), "--system-prompt", system];
    const { code, stdout, stderr } = await run(path, args, { cwd: await this.#cwd(), input: prompt, signal });
    const reply = parse(stdout), text: unknown = reply?.result;
    if (reply && !reply.is_error && typeof text === "string" && text) return text;

    const problem = typeof text === "string" && text ? text : stderr;
    console.error("Claude Code の応答エラー:", code, reply?.api_error_status ?? "", describe(problem));
    if (reply?.api_error_status === 401 || /not logged in|\/login/i.test(problem)) { this.#checked = undefined; throw new AppError(401, SIGN_IN); }
    if (reply?.api_error_status === 429 || /usage|limit|quota/i.test(problem)) throw new AppError(502, "AI の利用上限に達しています。時間をおいてもう一度お試しください。");
    if (/unknown option/i.test(problem)) throw new AppError(502, "Claude Codeが古いため使えません。ターミナルで claude update を実行してください。");
    throw new AppError(502, "AI から応答がありませんでした。もう一度お試しください。");
  }
  async login(): Promise<void> { throw new AppError(409, SIGN_IN); }
  async close() { if (this.#folder) await rm(await this.#folder, { recursive: true, force: true }); this.#folder = undefined; }
}
