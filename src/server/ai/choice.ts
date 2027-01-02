import type { AiProvider, Settings } from "../../shared/model.ts";
import type { AI, LoginEvents } from "./types.ts";

/** The AI chosen in the settings. Nothing is ever sent to the other one. */
export class ChosenAI {
  #provider: AiProvider = "codex";
  constructor(private clients: Record<AiProvider, AI>, settings: Settings) { this.use(settings); }
  use({ provider, model, claudeModel }: Settings) {
    this.#provider = provider;
    this.clients.codex.setModel(model); this.clients.claude.setModel(claudeModel);
  }
  /** For one request, which stays with this AI even if the choice changes before the answer. */
  get current(): AI { return this.clients[this.#provider]; }
  status() { return this.current.status(); }
  refresh() { return this.current.refresh(); }
  login(events: LoginEvents) { return this.current.login(events); }
  async close() { await Promise.all(Object.values(this.clients).map(client => client.close())); }
}
