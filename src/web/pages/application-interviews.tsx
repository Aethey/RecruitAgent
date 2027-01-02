import { useState } from "preact/hooks";
import { INTERVIEW_KINDS, type Application, type Interview } from "../../shared/model.ts";
import { api } from "../api.ts";
import { DateTimeFields } from "../capture.tsx";
import { daysFrom, formatDate, relativeDay, toDate } from "../dates.ts";
import { useDraft } from "../drafts.ts";
import { downloadCalendar } from "../ics.ts";
import { Icon } from "../icons.tsx";
import { isPractised, isUpcoming, needsDebrief, nextInterview } from "../pipeline.ts";
import { go } from "../route.ts";
import { mutate, quick, useAction, useAppState, useNow, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { Advice, Bullets, Checklist, ConfirmButton, CopyButton, Empty, ErrorText, ExternalLink, optionsOf, Prose, SelectField, TextField } from "../ui.tsx";
import { Debrief } from "./interview-debrief.tsx";

const RESULTS = { waiting: "結果待ち", passed: "通過", failed: "不通過" };

export function InterviewsTab({ application: a, open, action }: { application: Application; open: string; action: string }) {
  const now = useNow();
  const [adding, setAdding] = useState(false);
  const sorted = [...a.interviews].sort((x, y) => (y.at || "9999").localeCompare(x.at || "9999"));
  const waiting = sorted.find((i) => needsDebrief(i, now));
  const selected = sorted.find((i) => i.id === open) ?? nextInterview(a, now) ?? waiting ?? sorted[0];
  const base = `#/applications/${encodeURIComponent(a.id)}/interviews`;
  if (adding) return <InterviewForm application={a} onClose={(id) => { setAdding(false); if (id) go(`${base}/${encodeURIComponent(id)}`); }} />;
  if (!selected) return <Empty><p>面接の予定はまだありません。</p><p>案内メールを「貼り付けて登録」に入れると、日時と場所を読み取れます。</p><button type="button" onClick={() => setAdding(true)}>自分で予定を入れる</button></Empty>;
  return <>
    <div class="interview-picker">
      {sorted.length > 1 && <ul>{sorted.map((i) => <li key={i.id}><a href={`${base}/${encodeURIComponent(i.id)}`} aria-current={i.id === selected.id ? "true" : undefined}>{INTERVIEW_KINDS[i.kind]}<span>{i.at ? formatDate(i.at.slice(0, 10)) : "日程未定"}</span></a></li>)}</ul>}
      <button type="button" class="quiet" onClick={() => setAdding(true)}><Icon name="plus" size={18} />面接を追加</button>
    </div>
    <InterviewDetail key={selected.id} application={a} interview={selected} now={now} debriefing={action === "debrief" && selected.id === open} />
  </>;
}

function InterviewDetail({ application: a, interview: i, now, debriefing }: { application: Application; interview: Interview; now: Date; debriefing: boolean }) {
  const { practices } = useAppState();
  const [editing, setEditing] = useState(false);
  const date = toDate(i.at);
  const upcoming = isUpcoming(i, now);
  const past = !upcoming && i.status !== "cancelled";
  const save = (patch: Parameters<typeof api.saveInterview>[2], text: string) => quick(() => api.saveInterview(a.id, i.id, patch), text);
  if (editing) return <InterviewForm application={a} interview={i} onClose={() => setEditing(false)} />;
  return (
    <article class="interview">
      <header class="interview-head">
        <div>
          <h2>{INTERVIEW_KINDS[i.kind]}</h2>
          <p class="interview-time">{i.at ? formatDate(i.at) : "日程未定"}{upcoming && date && <strong>{relativeDay(daysFrom(now, date))}</strong>}{i.status === "cancelled" && <strong>中止</strong>}</p>
          <p class="facts"><span>{i.minutes}分</span>{i.people && <span>{i.people}</span>}{i.place && <ExternalLink url={i.place}>{/^https?:/.test(i.place) ? "会議のリンク" : undefined}</ExternalLink>}</p>
        </div>
        <div class="actions">
          {upcoming && date && <button type="button" class="quiet" onClick={() => downloadCalendar(a, i)}><Icon name="calendar" size={18} />カレンダーに追加</button>}
          <button type="button" class="quiet" onClick={() => setEditing(true)}>編集</button>
          {upcoming && !i.at && <button type="button" class="quiet" onClick={() => void save({ status: "done" }, "終了にしました")}>終わった</button>}
          {past && <label class="inline-select">結果<select value={i.result} onChange={(e) => void save({ result: e.currentTarget.value as Interview["result"], status: "done" }, "結果を記録しました")}>{optionsOf(RESULTS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
        </div>
      </header>
      {past && <Debrief application={a} interview={i} open={debriefing || !i.debrief} />}
      {(upcoming || i.prep) && <Prep application={a} interview={i} folded={past} practised={isPractised(i, practices)} />}
    </article>
  );
}

function Prep({ application: a, interview: i, folded, practised }: { application: Application; interview: Interview; folded: boolean; practised: boolean }) {
  const input = { applicationId: a.id, interviewId: i.id };
  const task = useTask("prep", input);
  const { prep } = i;
  const mockHref = `#/practice?interview=${encodeURIComponent(i.id)}`;
  const question = (text: string) => `#/practice/start?${new URLSearchParams({ q: text, application: a.id, interview: i.id })}`;
  if (!prep) return <div class="block"><TaskStatus entry={task} />{task?.status !== "running" && <Empty>
    <p>この会社と面接の段階に合わせて、自己紹介、想定質問、逆質問をまとめます。</p>
    <div class="actions"><AiButton name="prep" input={input} primary>準備シートを作る</AiButton><a class="button" href={mockHref}>先に模擬面接をする</a></div>
  </Empty>}</div>;
  const sheet = <>
    <p class="lead"><Advice text={prep.focus} /></p>
    {!folded && <div class="actions"><a class={practised ? "button" : "button primary"} href={mockHref}><Icon name="practice" />{practised ? "もう一度模擬面接をする" : "模擬面接を始める"}</a></div>}
    <div class="sheet-part"><div class="sheet-head"><h3>自己紹介（約1分）</h3><CopyButton text={prep.introduction} /><a class="text-link" href={question("自己紹介をお願いします。")}>練習する</a></div><Prose text={prep.introduction} lang="ja" /></div>
    <div class="sheet-part"><h3>想定質問</h3>
      <ol class="questions">{prep.questions.map((q, n) => <li key={n}>
        <details><summary><span>{q.question}</span></summary>
          <p class="muted"><Advice text={q.why} /></p>{q.points.length > 0 && <Bullets items={q.points} />}
          <a class="button" href={question(q.question)}><Icon name="practice" size={18} />この質問を練習する</a>
        </details></li>)}</ol>
    </div>
    {prep.questionsToAsk.length > 0 && <div class="sheet-part"><h3>逆質問</h3><Bullets items={prep.questionsToAsk} /></div>}
    {prep.checklist.length > 0 && <div class="sheet-part"><h3>当日までの確認</h3><Checklist key={prep.at} class="checklist" items={prep.checklist} scope={`prep:${i.id}:${prep.at}`} /></div>}
  </>;
  return (
    <section class="block">
      {folded ? <details><summary><h3>準備シート</h3></summary>{sheet}</details> : <><h3 class="block-title">準備シート</h3><TaskStatus entry={task} />{sheet}
        {task?.status !== "running" && <p class="stamp"><AiButton name="prep" input={input}>準備シートを作り直す</AiButton></p>}</>}
    </section>
  );
}

function InterviewForm({ application: a, interview, onClose }: { application: Application; interview?: Interview; onClose: (id?: string) => void }) {
  const blank: Pick<Interview, "kind" | "at" | "minutes" | "place" | "people" | "status"> = { kind: a.interviews.length ? "second" : "first", at: "", minutes: 60, place: "", people: "", status: "planned" };
  const saved = interview ? { kind: interview.kind, at: interview.at, minutes: interview.minutes, place: interview.place, people: interview.people, status: interview.status } : blank;
  const draft = useDraft(`interview:${interview?.id ?? `new:${a.id}`}`, saved);
  const { busy, error, run } = useAction();
  const v = draft.value;
  const submit = () => run(async () => {
    const before = new Set(a.interviews.map((i) => i.id));
    const { id, state } = await mutate(() => interview ? api.saveInterview(a.id, interview.id, draft.changed) : api.createInterview(a.id, v));
    draft.discard();
    const created = state.applications.find((item) => item.id === a.id)?.interviews.find((i) => !before.has(i.id))?.id;
    onClose(interview ? undefined : created ?? id);
  });
  return (
    <form class="block form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h2>{interview ? "面接を編集" : "面接を追加"}</h2>
      <div class="field-row">
        <SelectField label="種類" value={v.kind} options={optionsOf(INTERVIEW_KINDS)} onValue={(kind) => draft.patch({ kind: kind as Interview["kind"] })} />
        <SelectField label="状態" value={v.status} options={[{ value: "planned", label: "予定" }, { value: "done", label: "終了" }, { value: "cancelled", label: "中止" }]} onValue={(status) => draft.patch({ status: status as Interview["status"] })} />
      </div>
      <div class="field-row three"><DateTimeFields value={v.at} onValue={(at) => draft.patch({ at })} />
        <SelectField label="長さ" value={String(v.minutes)} options={[...new Set([30, 45, 60, 90, 120, v.minutes])].sort((x, y) => x - y).map((m) => ({ value: String(m), label: `${m}分` }))} onValue={(m) => draft.patch({ minutes: Number(m) })} /></div>
      <TextField label="場所・会議のURL" value={v.place} onValue={(place) => draft.patch({ place })} />
      <TextField label="面接官" placeholder="例：開発部長、テックリード" value={v.people} onValue={(people) => draft.patch({ people })} />
      <ErrorText text={error} />
      <div class="actions"><button type="submit" class="primary" disabled={busy}>保存</button><button type="button" class="quiet" onClick={() => { draft.discard(); onClose(); }}>やめる</button>
        {interview && <ConfirmButton label="面接を削除" question="準備シートと振り返りも消えます。" confirm="削除する" onConfirm={async () => { if (await quick(() => api.deleteInterview(a.id, interview.id), "削除しました")) onClose(); }} />}</div>
    </form>
  );
}
