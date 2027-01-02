import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { State } from "../shared/model.ts";
import { AppError } from "./errors.ts";

/** One JSON file, validated, written atomically, one write at a time. */
export class Store {
  private state: State = State.parse({ version: 2 });
  private pending: Promise<unknown> = Promise.resolve();
  /** When this process last read or wrote the file. */
  private seen = 0;
  constructor(readonly path: string) {}

  async load() {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    let text: string;
    try { text = await readFile(this.path, "utf8"); this.seen = await this.modified(); }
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
  /** The records in a backup file, or an error that changes nothing. */
  static check(value: unknown): State {
    const parsed = State.safeParse(value);
    if (!parsed.success) throw new AppError(400, "バックアップの形式が正しくありません。");
    return parsed.data;
  }
  /** Replaces everything and keeps the previous file under a dated name. */
  replace(value: State): Promise<void> {
    const next = this.pending.then(async () => {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      await writeFile(this.path.replace(/\.json$/, "") + `.before-restore-${stamp}.json`, JSON.stringify(this.state, null, 2), { mode: 0o600 });
      await this.write(State.parse(value));
    });
    this.pending = next.catch(() => {});
    return next;
  }
  async flush() { await this.pending; }
  private modified = () => stat(this.path).then(file => file.mtimeMs, () => 0);
  private async write(state: State) {
    // A second copy of the app on the same folder would otherwise undo what the first one saved.
    if (await this.modified() !== this.seen) throw new AppError(409, "記録のファイルがほかで変更されました。RecruitAgent を一度終了して、起動し直してください。");
    const temp = `${this.path}.tmp`;
    await writeFile(temp, JSON.stringify(state, null, 2), { mode: 0o600 });
    await rename(temp, this.path);
    this.seen = await this.modified();
    this.state = state;
  }
}
