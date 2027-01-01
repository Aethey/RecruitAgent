import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { State } from "../shared/model.ts";
import { AppError } from "./errors.ts";

/** One JSON file, validated, written atomically, one write at a time. */
export class Store {
  private state: State = State.parse({ version: 2 });
  private pending: Promise<unknown> = Promise.resolve();
  constructor(readonly path: string) {}

  async load() {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    let text: string;
    try { text = await readFile(this.path, "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
    try { this.state = State.parse(JSON.parse(text)); }
    catch (error) { throw new Error(`${this.path} を読み込めません。ファイルは変更していません。`, { cause: error }); }
  }
  snapshot(): State { return structuredClone(this.state); }
  /** `change` edits a copy; nothing is kept if it throws or leaves invalid data. */
  update<T>(change: (state: State) => T): Promise<T> {
    const next = this.pending.then(async () => {
      const draft = this.snapshot();
      const result = change(draft);
      await this.write(State.parse(draft));
      return result;
    });
    this.pending = next.catch(() => {});
    return next;
  }
  /** Replaces everything and keeps the previous file under a dated name. */
  replace(value: unknown): Promise<void> {
    const parsed = State.safeParse(value);
    if (!parsed.success) throw new AppError(400, "バックアップの形式が正しくありません。");
    const next = this.pending.then(async () => {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      await writeFile(this.path.replace(/\.json$/, "") + `.before-restore-${stamp}.json`, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      await this.write(parsed.data);
    });
    this.pending = next.catch(() => {});
    return next;
  }
  async flush() { await this.pending; }
  private async write(state: State) {
    const temp = `${this.path}.tmp`;
    await writeFile(temp, JSON.stringify(state, null, 2), { mode: 0o600 });
    await rename(temp, this.path);
    this.state = state;
  }
}
