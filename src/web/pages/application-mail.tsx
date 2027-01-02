import { useState } from "preact/hooks";
import { REPLY_PURPOSES, type Application, type ReplyDraft, type ReplyPurpose } from "../../shared/model.ts";
import { readLocal, useDraft, writeLocal } from "../drafts.ts";
import { useEffect } from "preact/hooks";
import { clearTask, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { Choice, CopyButton, optionsOf, Section, TextArea, TextField, ToConfirm } from "../ui.tsx";

const suggested = (a: Application): ReplyPurpose => a.stage === "interested" ? "scout" : a.stage === "offer" ? "negotiate" : a.stage === "applied" ? "followup" : a.interviews.some((i) => i.status === "done") ? "thanks" : "schedule";

export function MailTab({ application: a, purpose }: { application: Application; purpose: string }) {
  const draft = useDraft(`mail:${a.id}`, { purpose: "", received: "", points: "" });
  const v = draft.value;
  const chosen = (v.purpose || (purpose in REPLY_PURPOSES ? purpose : suggested(a))) as ReplyPurpose;
  const input = { applicationId: a.id, purpose: chosen, received: v.received, points: v.points };
  const task = useTask("reply", input);
  // A finished draft is kept in this browser until the next one replaces it.
  const resultKey = `draft:reply:${a.id}`;
  const [result, setResult] = useState(() => readLocal<ReplyDraft>(resultKey));
  const update = (next: ReplyDraft | undefined) => { setResult(next); writeLocal(resultKey, next); };
  useEffect(() => { if (task?.status === "done" && task.result) { update(task.result); clearTask(task.key); } }, [task?.status]);
  return <>
    <Section title="メールの内容">
      <Choice legend="用件" value={chosen} options={optionsOf(REPLY_PURPOSES) as { value: ReplyPurpose; label: string }[]} onValue={(next) => draft.patch({ purpose: next })} />
      <TextArea label="届いたメール（あれば）" placeholder="返信するメールの本文を貼り付ける" rows={4} maxLength={10_000} value={v.received} onValue={(received) => draft.patch({ received })} />
      <TextArea label="伝えたいこと（任意）" placeholder={chosen === "schedule" ? "例：15日午後か17日終日が可能" : chosen === "decline" ? "例：他社に決めたため。お礼を丁寧に" : "例：要点を短く"} rows={2} maxLength={2_000} value={v.points} onValue={(points) => draft.patch({ points })} />
      <TaskStatus entry={task} />
      {task?.status !== "running" && <div class="actions"><AiButton name="reply" input={input} primary={!result}>{result ? "書き直す" : "下書きを作る"}</AiButton></div>}
    </Section>
    {result && <Section title="下書き" note="ここからは送信されません。コピーしてメールに貼り付けてください。" actions={<CopyButton text={result.body} label="本文をコピー" />}>
      <ToConfirm items={result.toConfirm} scope={`mail:${a.id}`} />
      <div class="with-button"><TextField label="件名" value={result.subject} onValue={(subject) => update({ ...result, subject })} /><CopyButton text={result.subject} /></div>
      <TextArea label="本文" rows={12} value={result.body} onValue={(body) => update({ ...result, body })} />
      <button type="button" class="quiet" onClick={() => update(undefined)}>下書きを消す</button>
    </Section>}
  </>;
}
