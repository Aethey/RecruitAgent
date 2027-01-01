// AI work in progress: what is being made, for how long, and how to stop or retry it.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { TaskInput, TaskName } from "../shared/model.ts";
import { duration } from "./dates.ts";
import { Icon } from "./icons.tsx";
import { cancelTask, clearTask, openDialog, startTask, useStore, type TaskEntry } from "./store.ts";

const LABELS: Record<TaskName, string> = {
  intake: "内容を読み取っています",
  analyze: "求人とあなたの経験を照らし合わせています",
  documents: "この求人に合わせて応募書類を書いています",
  prep: "想定質問と自己紹介を準備しています",
  reply: "返信の下書きを書いています",
  debrief: "面接の内容を整理しています",
  feedback: "回答を読んでいます",
  mockNext: "面接官が次の質問を考えています",
  mockReport: "面接全体の講評をまとめています",
  draftAnswer: "回答の下書きを書いています",
  reviewResume: "職務経歴書を読んでいます",
  importResume: "職務経歴書から経験カードを作っています",
};
export function TaskStatus({ entry, note }: { entry: TaskEntry<TaskName> | undefined; note?: string }) {
  const [, tick] = useState(0);
  const running = entry?.status === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick((n) => n + 1), 1_000);
    return () => clearInterval(timer);
  }, [running]);
  if (!entry || entry.status === "done") return null;
  if (entry.status === "failed") return (
    <div class="task failed" role="alert">
      <p><Icon name="alert" size={18} />{entry.error}</p>
      <div class="actions">
        <button type="button" onClick={() => void startTask(entry.name, entry.input as never)}>もう一度試す</button>
        <button type="button" class="quiet" onClick={() => clearTask(entry.key)}>閉じる</button>
      </div>
    </div>
  );
  return (
    <div class="task">
      <div class="task-line" aria-hidden="true" />
      <p role="status">{entry.cancelled ? "中止しています" : LABELS[entry.name]}</p>
      <span class="time" aria-hidden="true">{duration(Math.max(0, (Date.now() - entry.startedAt) / 1000))}</span>
      <button type="button" class="quiet" disabled={entry.cancelled} onClick={() => cancelTask(entry.key)}>中止</button>
      <p class="note">{note ?? "10秒から1分ほどかかります。ほかのページへ移っても続きます。"}</p>
    </div>
  );
}
export function AiButton<K extends TaskName>({ name, input, children, primary, disabled, before }: { name: K; input: TaskInput<K>; children: ComponentChildren; primary?: boolean; disabled?: boolean; before?: () => Promise<boolean> | boolean }) {
  const { ai } = useStore();
  const start = async () => {
    if (ai && !ai.connected) { openDialog("connect"); return; }
    if (before && !await before()) return;
    void startTask(name, input);
  };
  return <button type="button" class={primary ? "primary" : ""} disabled={disabled} onClick={start}>{children}</button>;
}
