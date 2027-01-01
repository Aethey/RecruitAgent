// Right after an interview: tap what was asked and how it went; details are optional.
import { useState } from "preact/hooks";
import type { Application, Interview } from "../../shared/model.ts";
import { api } from "../api.ts";
import { useDraft } from "../drafts.ts";
import { Icon } from "../icons.tsx";
import { mutate, quick, startTask, useAction, useAppState, useTask } from "../store.ts";
import { TaskStatus } from "../task.tsx";
import { Advice, Bullets, Choice, ErrorText, Prose, TextArea, TextField } from "../ui.tsx";

type Asked = NonNullable<Interview["debrief"]>["asked"][number];
const FEELINGS: { value: Asked["feeling"]; label: string }[] = [{ value: "good", label: "答えられた" }, { value: "ok", label: "まあまあ" }, { value: "bad", label: "詰まった" }];

export function Debrief({ application: a, interview: i, open }: { application: Application; interview: Interview; open: boolean }) {
  const [editing, setEditing] = useState(open);
  const input = { applicationId: a.id, interviewId: i.id };
  const task = useTask("debrief", input);
  const report = i.debriefReport;
  return (
    <section class="block">
      <div class="sheet-head"><h3 class="block-title">振り返り</h3>{i.debrief && !editing && <button type="button" class="quiet" onClick={() => setEditing(true)}>記録を直す</button>}</div>
      {editing ? <DebriefForm application={a} interview={i} onDone={() => setEditing(false)} /> : <>
        <TaskStatus entry={task} />
        {report ? <Report application={a} interview={i} /> : task?.status !== "running" && <>
          <ul class="bullets">{i.debrief?.asked.map((q, n) => <li key={n}>{q.question}<span class="muted">　{FEELINGS.find((f) => f.value === q.feeling)?.label}</span></li>)}</ul>
          <div class="actions"><button type="button" class="primary" onClick={() => void startTask("debrief", input)}>振り返りをまとめる</button></div>
        </>}
      </>}
    </section>
  );
}
function DebriefForm({ application: a, interview: i, onDone }: { application: Application; interview: Interview; onDone: () => void }) {
  const draft = useDraft(`debrief:${i.id}`, { asked: i.debrief?.asked ?? [], notes: i.debrief?.notes ?? "" });
  const [custom, setCustom] = useState("");
  const { busy, error, run } = useAction();
  const { asked, notes } = draft.value;
  const suggestions = (i.prep?.questions ?? []).map((q) => q.question).filter((q) => !asked.some((item) => item.question === q));
  const add = (question: string) => draft.patch({ asked: [...asked, { question, answer: "", feeling: "ok" }] });
  const change = (index: number, patch: Partial<Asked>) => draft.patch({ asked: asked.map((item, n) => n === index ? { ...item, ...patch } : item) });
  const addCustom = () => { if (custom.trim()) { add(custom.trim()); setCustom(""); } };
  const save = (analyze: boolean) => run(async () => {
    const all = custom.trim() ? [...asked, { question: custom.trim(), answer: "", feeling: "ok" as const }] : asked;
    await mutate(() => api.saveInterview(a.id, i.id, { debrief: { asked: all, notes }, status: "done" }));
    draft.discard(); setCustom(""); onDone();
    if (analyze) void startTask("debrief", { applicationId: a.id, interviewId: i.id });
  });
  const empty = asked.length === 0 && !notes.trim() && !custom.trim();
  return (
    <div class="debrief-form">
      <p>聞かれた質問と手応えだけで十分です。答えた内容は、覚えている範囲で。</p>
      <ol class="asked">{asked.map((item, n) => <li key={n}>
        <div class="asked-head"><strong>{item.question}</strong><button type="button" class="icon-button" aria-label={`「${item.question}」を外す`} onClick={() => draft.patch({ asked: asked.filter((_, m) => m !== n) })}><Icon name="close" size={18} /></button></div>
        <Choice legend="手応え" hideLegend value={item.feeling} options={FEELINGS} onValue={(feeling) => change(n, { feeling })} />
        <div class="bare-label"><TextArea label="どう答えたか" placeholder="どう答えたか（任意）" rows={2} maxLength={3_000} value={item.answer} onValue={(answer) => change(n, { answer })} /></div>
      </li>)}</ol>
      <form class="with-button" onSubmit={(e) => { e.preventDefault(); addCustom(); }}><TextField label="聞かれた質問を追加" maxLength={400} value={custom} onValue={setCustom} /><button type="submit" disabled={!custom.trim() || asked.length >= 30}>追加</button></form>
      {suggestions.length > 0 && <details class="suggestions" open={asked.length === 0}><summary>準備した質問から選ぶ</summary><ul>{suggestions.map((q) => <li key={q}><button type="button" class="quiet" onClick={() => add(q)}><Icon name="plus" size={18} />{q}</button></li>)}</ul></details>}
      <TextArea label="そのほか気づいたこと" placeholder="雰囲気、相手の反応、言われたこと" rows={3} maxLength={6_000} value={notes} onValue={(next) => draft.patch({ notes: next })} />
      <ErrorText text={error} />
      <div class="actions"><button type="button" class="primary" disabled={busy || empty} onClick={() => void save(true)}>{busy ? "保存しています" : "保存して次への対策を見る"}</button><button type="button" disabled={busy || empty} onClick={() => void save(false)}>保存だけする</button>{i.debrief && <button type="button" class="quiet" onClick={() => { draft.discard(); onDone(); }}>やめる</button>}</div>
    </div>
  );
}
function Report({ application: a, interview: i }: { application: Application; interview: Interview }) {
  const report = i.debriefReport!;
  const { answers } = useAppState();
  return <>
    <p class="lead"><Advice text={report.summary} /></p>
    {report.likelyConcerns.length > 0 && <div class="sheet-part"><h3>相手が気にしていそうな点</h3><Bullets items={report.likelyConcerns} /></div>}
    {report.toPrepare.length > 0 && <div class="sheet-part"><h3>次までに直す回答</h3><ol class="questions">{report.toPrepare.map((q, n) => {
      const exists = answers.some((answer) => answer.question === q.question);
      return <li key={n}><details open={n === 0}><summary><span>{q.question}</span></summary>
        <p><Advice text={q.advice} /></p>
        {q.improved && <Prose text={q.improved} lang="ja" />}
        <div class="actions">
          <a class="button" href={`#/practice/start?${new URLSearchParams({ q: q.question, application: a.id, interview: i.id })}`}><Icon name="practice" size={18} />練習する</a>
          <button type="button" class="quiet" disabled={exists} onClick={() => void quick(() => api.createAnswer({ question: q.question, script: q.improved, note: q.advice, category: "other" }), "回答帳に追加しました")}>{exists ? "回答帳にあります" : "回答帳に追加"}</button>
        </div>
      </details></li>;
    })}</ol></div>}
    {report.nextSteps.length > 0 && <div class="sheet-part"><h3>次にすること</h3><Bullets items={report.nextSteps} /></div>}
    <p><a class="text-link" href={`#/applications/${encodeURIComponent(a.id)}/mail?purpose=thanks`}>面接のお礼メールを作る</a></p>
  </>;
}
