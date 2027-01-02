import type { AiStatus } from "../../shared/model.ts";

export type Effort = "low" | "medium" | "high";
export type LoginEvents = {
  signal: AbortSignal;
  /** The page to open, and a device code when the provider uses one. */
  onPage(url: string, code?: string): void;
  /** Resolves with the callback URL if the user has to paste it. */
  askCallback(signal?: AbortSignal): Promise<string>;
};
export interface AI {
  status(): Promise<AiStatus>;
  refresh(): Promise<AiStatus>;
  setModel(id: string): void;
  ask(request: { system: string; prompt: string; effort: Effort; signal: AbortSignal }): Promise<string>;
  login(events: LoginEvents): Promise<void>;
  close(): Promise<void>;
}
