import { useState } from "preact/hooks";
import { ANSWER_CATEGORIES, type Answer, type AnswerCategory } from "../../shared/model.ts";
import { api } from "../api.ts";
import { speakingSeconds } from "../../shared/learning.ts";
import { duration } from "../dates.ts";
import { useDraft } from "../drafts.ts";
import { Icon } from "../icons.tsx";
import { MemoryNote } from "../learning.tsx";
import { go } from "../route.ts";
import { Ruler } from "../ruler.tsx";
import { clearTask, mutate, quick, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { Choice, ConfirmButton, CopyButton, optionsOf, Prose, SaveBar, SelectField, TextArea, ToConfirm } from "../ui.tsx";

/** One line per point while editing; blank lines are dropped only when saving. */
const toPoints = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 8);

export function AnswerEditor({ answer: a }: { answer: Answer }) {
  const { question, category, status, targetSeconds, script, note } = a;
  const draft = useDraft(`answer-edit:${a.id}`, { question, category, status, targetSeconds, script, note, points: a.points.join("\n") });
  const v = draft.value;
  const [hint, setHint] = useState("");
  const input = { question: v.question, notes: [v.points && `要点:\n${v.points}`, v.note && `メモ:\n${v.note}`, hint].filter(Boolean).join("\n\n").slice(0, 4_000) };
  const task = useTask("draftAnswer", input);
  const proposal = task?.status === "done" ? task.result : undefined;
  const estimated = speakingSeconds(v.script);
  const save = (changed: Partial<typeof v>) => {
    const { points, ...rest } = changed;
    return mutate(() => api.saveAnswer(a.id, { ...rest, ...(points !== undefined && { points: toPoints(points) }) }));
  };
  return (
    <div class="editor">
      <div class="editor-top">
        <TextArea label="質問" rows={1} maxLength={400} value={v.question} onValue={(next) => draft.patch({ question: next })} />
        <a class="button primary" href={`#/practice/start?answer=${encodeURIComponent(a.id)}`}><Icon name="practice" />練習する</a>
      </div>
      <MemoryNote answer={a} />
      <div class="field-row three">
        <SelectField label="分類" value={v.category} options={optionsOf(ANSWER_CATEGORIES)} onValue={(next) => draft.patch({ category: next as AnswerCategory })} />
        <SelectField label="目安の長さ" value={String(v.targetSeconds)} options={[...new Set([30, 45, 60, 90, 120, 180, v.targetSeconds])].sort((x, y) => x - y).map((s) => ({ value: String(s), label: duration(s) }))} onValue={(next) => draft.patch({ targetSeconds: Number(next) })} />
        <Choice legend="状態" value={v.status} options={[{ value: "draft", label: "下書き" }, { value: "ready", label: "準備済み" }]} onValue={(next) => draft.patch({ status: next })} />
      </div>
      <TextArea label="要点" hint="1行に1つ、8つまで。練習中に見返せます。" rows={3} value={v.points} onValue={(points) => draft.patch({ points })} />
      <TextArea label="台本" rows={5} maxLength={6_000} value={v.script} onValue={(next) => draft.patch({ script: next })} />
      {v.script && <div class="script-length"><p>話すと約{duration(estimated)}{estimated > v.targetSeconds && <span class="late">　目安より{duration(estimated - v.targetSeconds)}長い</span>}</p><Ruler seconds={estimated} target={v.targetSeconds} /></div>}
      <TextArea label="メモ" rows={1} maxLength={3_000} value={v.note} onValue={(next) => draft.patch({ note: next })} />
      <SaveBar draft={draft} save={save} />
      <section class="assist">
        <h3>AIの下書き</h3>
        {proposal ? <>
          <ToConfirm title="事実か確認すること" items={proposal.toConfirm} scope={`answer:${a.id}`} />
          <ul class="bullets" lang="ja">{proposal.points.map((point, i) => <li key={i}>{point}</li>)}</ul>
          <Prose text={proposal.script} lang="ja" />
          <p class="muted">話すと約{duration(speakingSeconds(proposal.script))}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => { draft.patch({ points: proposal.points.join("\n"), script: proposal.script }); clearTask(task!.key); scrollTo({ top: 0 }); }}>要点と台本に入れる</button>
            <CopyButton text={proposal.script} /><button type="button" class="quiet" onClick={() => clearTask(task!.key)}>使わない</button>
          </div>
          {v.script && <p class="note">今の要点と台本は置き換わります。保存するまでは取り消せます。</p>}
        </> : <>
          <TaskStatus entry={task} />
          {!task && <><TextArea label="入れたい内容（任意）" placeholder="例：技術選定で反対意見をまとめた話を使う" rows={2} maxLength={2_000} value={hint} onValue={setHint} /><div class="actions"><AiButton name="draftAnswer" input={input} disabled={!v.question.trim()}>下書きを作る</AiButton></div></>}
        </>}
      </section>
      <ConfirmButton label="この質問を削除" question="練習の記録は残ります。" confirm="削除する" onConfirm={async () => { if (await quick(() => api.deleteAnswer(a.id), "削除しました")) { draft.discard(); go("#/answers"); } }} />
    </div>
  );
}
