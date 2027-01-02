import { randomUUID } from "node:crypto";
import type { LoginView } from "../../shared/model.ts";
import { AppError, describe } from "../errors.ts";
import type { AI } from "./types.ts";

/** One login at a time. Tokens never leave the AI client. */
export class Login {
  private view?: LoginView;
  private controller?: AbortController;
  private answerWith?: (value: string) => void;
  constructor(private ai: Pick<AI, "login">) {}

  start(): LoginView {
    if (this.view?.status === "pending") return this.view;
    const view: LoginView = { id: randomUUID(), status: "pending", needsCallback: false };
    const controller = new AbortController();
    this.view = view; this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 15 * 60_000);
    void this.ai.login({
      signal: controller.signal,
      onPage: (url, code) => { view.url = url; view.code = code; },
      askCallback: signal => new Promise((resolve, reject) => {
        view.needsCallback = true;
        const stop = () => { view.needsCallback = false; reject(new Error("Login step ended")); };
        for (const s of [signal, controller.signal]) { if (s?.aborted) return stop(); s?.addEventListener("abort", stop, { once: true }); }
        this.answerWith = value => { view.needsCallback = false; resolve(value); };
      }),
    }).then(() => { view.status = "done"; }, error => {
      view.status = controller.signal.aborted ? "cancelled" : "error";
      view.message = controller.signal.aborted ? "接続を中止しました。" : "接続できませんでした。もう一度お試しください。";
      if (!controller.signal.aborted) console.error("ログインエラー:", describe(error));
    }).finally(() => { clearTimeout(timer); this.answerWith = undefined; });
    return view;
  }
  get(id: string): LoginView {
    if (this.view?.id !== id) throw new AppError(404, "接続の手続きが見つかりません。最初からやり直してください。");
    return this.view;
  }
  answer(id: string, value: string) {
    const view = this.get(id);
    if (!this.answerWith || !view.needsCallback) throw new AppError(409, "この手続きはすでに終わっています。");
    this.answerWith(value.trim());
    return view;
  }
  cancel(id: string) { const view = this.get(id); this.controller?.abort(); return view; }
  stop() { this.controller?.abort(); }
}
