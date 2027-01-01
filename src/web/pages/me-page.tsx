import { useRef, useState } from "preact/hooks";
import { COACH_LANGUAGES, type CoachLanguage } from "../../shared/model.ts";
import { api } from "../api.ts";
import { ConnectPanel } from "../connect.tsx";
import { formatStamp } from "../dates.ts";
import { useDraft } from "../drafts.ts";
import { Icon } from "../icons.tsx";
import { loadAi, mutate, notify, quick, useAction, useAppState, useStore, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { applyTheme, currentTheme, THEMES, type Theme } from "../theme.ts";
import { Advice, Choice, ErrorText, Mark, optionsOf, SaveBar, Section, SelectField, TextArea, TextField } from "../ui.tsx";

export function MePage() {
  return (
    <div class="page">
      <h1>マイ情報</h1>
      <ResumeSection /><ReviewSection /><ConditionsSection /><AiSection /><DisplaySection /><BackupSection />
    </div>
  );
}
function ResumeSection() {
  const { profile, experiences } = useAppState();
  const { busy, error, run } = useAction();
  const picker = useRef<HTMLInputElement>(null);
  const draft = useDraft("resume", { resumeText: profile.resumeText });
  const importing = useTask("importResume", {});
  const upload = (file: File | undefined) => file && run(async () => { await mutate(() => api.uploadResume(file)); draft.discard(); notify("読み込みました"); });
  const has = Boolean(profile.resumeText);
  return (
    <Section title="職務経歴書" note="相性の確認、書類、回答の下書きは、ここに書かれた事実をもとにします。">
      <div class="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer?.files[0]); }}>
        <p>{has ? <><strong>{profile.resumeFile || "貼り付けた文章"}</strong>{profile.resumeUpdatedAt && <span class="muted">　{formatStamp(profile.resumeUpdatedAt)}に更新</span>}</> : "ファイルをここに置くか、選んでください。Word、PDF、Markdown、テキストに対応しています。"}</p>
        <input ref={picker} type="file" class="visually-hidden" tabIndex={-1} aria-label="職務経歴書のファイル" accept=".docx,.pdf,.md,.txt" onChange={(e) => { void upload(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
        <button type="button" class={has ? "" : "primary"} disabled={busy} onClick={() => picker.current?.click()}>{busy ? "読み込んでいます" : has ? "新しい版に差し替える" : "ファイルを選ぶ"}</button>
      </div>
      <ErrorText text={error} />
      <details class="resume-text" open={!has || draft.dirty}><summary>{has ? "読み取った文章を確認・編集" : "文章を直接貼り付ける"}</summary>
        <TextArea label="職務経歴書の本文" rows={16} maxLength={60_000} value={draft.value.resumeText} onValue={(resumeText) => draft.patch({ resumeText })} />
      </details>
      <SaveBar draft={draft} save={(changed) => mutate(() => api.saveProfile(changed))} />
      {has && experiences.length === 0 && <><TaskStatus entry={importing} />{!importing && <div class="next-step"><p>職務経歴書から、面接で使う経験カードを作れます。</p><AiButton name="importResume" input={{}} primary>経験カードを作る</AiButton></div>}</>}
    </Section>
  );
}
const PRIORITY = { high: { label: "先に直す", tone: "bad", icon: "alert" }, medium: { label: "直すとよい", tone: "warn", icon: "partial" }, low: { label: "余裕があれば", tone: undefined, icon: undefined } } as const;
function ReviewSection() {
  const { profile } = useAppState();
  const task = useTask("reviewResume", {});
  const review = profile.review;
  if (!profile.resumeText) return null;
  const order = review?.issues.map((issue, index) => ({ issue, index, done: review.resolved.includes(index) })).sort((a, b) => Number(a.done) - Number(b.done) || ["high", "medium", "low"].indexOf(a.issue.priority) - ["high", "medium", "low"].indexOf(b.issue.priority)) ?? [];
  const toggle = (index: number, done: boolean) => quick(() => api.resolveReview(done ? [...review!.resolved, index] : review!.resolved.filter((n) => n !== index)));
  return (
    <Section title="職務経歴書の添削" note={review ? `${formatStamp(review.at)}時点。残り${order.filter((o) => !o.done).length}件` : undefined}>
      <TaskStatus entry={task} />
      {review && <>
        <p><Advice text={review.overall} /></p>
        <ul class="issues">{order.map(({ issue, index, done }) => <li key={index} class={done ? "done" : ""}>
          <input type="checkbox" id={`issue-${index}`} checked={done} onChange={(e) => void toggle(index, e.currentTarget.checked)} />
          <div><label for={`issue-${index}`}><span class="issue-head"><Mark name={PRIORITY[issue.priority].icon} tone={PRIORITY[issue.priority].tone} label={PRIORITY[issue.priority].label} /><span class="muted">{issue.section}</span></span><strong><Advice text={issue.issue} /></strong></label>{!done && <p><Advice text={issue.suggestion} /></p>}</div>
        </li>)}</ul>
      </>}
      {task?.status !== "running" && <div class="actions"><AiButton name="reviewResume" input={{}}>{review ? "もう一度添削する" : "添削を受ける"}</AiButton></div>}
    </Section>
  );
}
function ConditionsSection() {
  const { profile } = useAppState();
  const { name, headline, conditions, coachNotes } = profile;
  const draft = useDraft("profile", { name, headline, conditions, coachNotes });
  const v = draft.value;
  const condition = (patch: Partial<typeof conditions>) => draft.patch({ conditions: { ...v.conditions, ...patch } });
  return <>
    <Section title="希望条件" note="求人ごとの違いを確認するときに使います。">
      <div class="field-row"><TextField label="名前" value={v.name} onValue={(next) => draft.patch({ name: next })} /><TextField label="強みを一言で" value={v.headline} onValue={(next) => draft.patch({ headline: next })} /></div>
      <div class="field-row"><TextField label="職種・役割" value={v.conditions.roles} onValue={(roles) => condition({ roles })} /><TextField label="年収" value={v.conditions.salary} onValue={(salary) => condition({ salary })} /></div>
      <div class="field-row"><TextField label="勤務地" value={v.conditions.location} onValue={(location) => condition({ location })} /><TextField label="働き方" value={v.conditions.workStyle} onValue={(workStyle) => condition({ workStyle })} /></div>
      <TextField label="入社できる時期" value={v.conditions.startDate} onValue={(startDate) => condition({ startDate })} />
      <TextArea label="そのほかの条件" rows={2} maxLength={3_000} value={v.conditions.other} onValue={(other) => condition({ other })} />
    </Section>
    <Section title="AIに伝えておくこと" note="転職の軸、直したい癖、避けたい話題など。すべての助言に反映します。">
      <div class="bare-label"><TextArea label="AIに伝えておくこと" placeholder="例：背景説明が長くなりやすい。結論を先に言えているか必ず見てほしい" rows={5} maxLength={6_000} value={v.coachNotes} onValue={(next) => draft.patch({ coachNotes: next })} /></div>
    </Section>
    <SaveBar draft={draft} save={(changed) => mutate(() => api.saveProfile(changed))} />
  </>;
}
function AiSection() {
  const { settings } = useAppState();
  const { ai } = useStore();
  return (
    <Section title="AI" id="ai">
      {ai === null ? <p class="muted">接続を確認しています。<button type="button" class="quiet" onClick={() => void loadAi()}>もう一度確認</button></p> : !ai.connected ? <ConnectPanel /> : <>
        <Mark name="check" tone="good" label="接続済み" />
        {ai.models.length > 0 ? <SelectField label="モデル" value={settings.model || ai.model} options={ai.models.map((m) => ({ value: m.id, label: m.name }))} onValue={(model) => void quick(() => api.saveSettings({ model }), "モデルを変更しました").then(() => loadAi())} />
          : <p>モデルの一覧を取得できませんでした。</p>}
        <div class="actions"><button type="button" class="quiet" onClick={() => void loadAi(api.refreshAi)}>モデルの一覧を更新</button></div>
      </>}
    </Section>
  );
}
function DisplaySection() {
  const { settings } = useAppState();
  const [theme, setTheme] = useState<Theme>(currentTheme);
  return (
    <Section title="言語と表示">
      <Choice legend="助言の言語" value={settings.coachLanguage} options={optionsOf(COACH_LANGUAGES) as { value: CoachLanguage; label: string }[]} onValue={(coachLanguage) => void quick(() => api.saveSettings({ coachLanguage }), "助言の言語を変更しました")} />
      <p class="note">面接で話す文章と、送る文章は常に日本語です。</p>
      <Choice legend="画面の明るさ" value={theme} options={optionsOf(THEMES) as { value: Theme; label: string }[]} onValue={(next) => { setTheme(next); applyTheme(next); }} />
    </Section>
  );
}
function BackupSection() {
  const [file, setFile] = useState<File | null>(null);
  const { busy, error, run } = useAction();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <Section title="バックアップ" note="データはこのMacに保存されています。">
      <div class="actions">
        <a class="button" href={api.backupUrl} download>バックアップを保存</a>
        <input ref={picker} type="file" class="visually-hidden" tabIndex={-1} aria-label="バックアップのファイル" accept=".json,application/json" onChange={(e) => { setFile(e.currentTarget.files?.[0] ?? null); e.currentTarget.value = ""; }} />
        {!file && <button type="button" class="quiet" onClick={() => picker.current?.click()}><Icon name="paste" size={18} />バックアップから復元</button>}
      </div>
      {file && <div class="confirm"><span>今のデータをすべて「{file.name}」の内容に置き換えます。</span><button type="button" class="danger" disabled={busy} onClick={() => void run(async () => { await mutate(() => api.restore(file)); setFile(null); notify("復元しました"); })}>{busy ? "復元しています" : "復元する"}</button><button type="button" class="quiet" onClick={() => setFile(null)}>やめる</button></div>}
      <ErrorText text={error} />
    </Section>
  );
}
