import { randomUUID } from "node:crypto";
import type { TaskName, TaskView } from "../shared/model.ts";
import { AppError, describe } from "./errors.ts";

type Entry = { view: TaskView; controller: AbortController; finished: Promise<void> };

/** AI work in progress. Results are kept in memory; anything lasting is saved by the work itself. */
export class Tasks {
  private entries: Entry[] = [];
  constructor(private limit = 4, private timeoutMs = 5 * 60_000) {}

  start(name: TaskName, input: unknown, work: (signal: AbortSignal) => Promise<unknown>): TaskView {
    const key = JSON.stringify(input);
    // A double click or a reloaded page joins the running task.
    const same = this.entries.find(e => e.view.status === "running" && e.view.name === name && JSON.stringify(e.view.input) === key);
    if (same) return same.view;
    if (this.entries.filter(e => e.view.status === "running").length >= this.limit) throw new AppError(429, "ほかの AI 処理が終わるまでお待ちください。");
    const controller = new AbortController();
    const view: TaskView = { id: randomUUID(), name, input, status: "running", startedAt: new Date().toISOString() };
    const timer = setTimeout(() => controller.abort(new AppError(504, "時間がかかりすぎたため中止しました。もう一度お試しください。")), this.timeoutMs);
    const finished = work(controller.signal).then(result => { view.result = result; view.status = "done"; }, error => {
      const reason = controller.signal.aborted ? controller.signal.reason : error;
      const cancelled = controller.signal.aborted && !(reason instanceof AppError);
      view.status = cancelled ? "cancelled" : "failed";
      view.error = cancelled ? "中止しました。" : reason instanceof AppError ? reason.message : "処理に失敗しました。もう一度お試しください。";
      if (!cancelled) console.error(`${name} に失敗:`, describe(error));
    }).finally(() => clearTimeout(timer));
    this.entries.unshift({ view, controller, finished });
    this.entries = this.entries.filter((e, index) => index < 50 || e.view.status === "running");
    return view;
  }
  list(): TaskView[] { return this.entries.map(e => e.view); }
  private entry(id: string) {
    const entry = this.entries.find(e => e.view.id === id);
    if (!entry) throw new AppError(404, "処理が見つかりません。アプリが再起動された可能性があります。");
    return entry;
  }
  async wait(id: string, ms: number): Promise<TaskView> {
    const entry = this.entry(id);
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([entry.finished, new Promise(resolve => { timer = setTimeout(resolve, ms); })]);
    clearTimeout(timer);
    return entry.view;
  }
  async cancel(id: string): Promise<TaskView> {
    const entry = this.entry(id);
    entry.controller.abort(); await entry.finished;
    return entry.view;
  }
  /** Ends everything that is running, and waits until nothing can be saved any more. */
  async stop() { for (const e of this.entries) e.controller.abort(); await Promise.all(this.entries.map(e => e.finished)); }
}
