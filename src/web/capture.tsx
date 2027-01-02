// Quick capture: paste anything, check what was read, save. Manual entry needs no AI.
import { useEffect, useState } from "preact/hooks";
import { INTERVIEW_KINDS, type Interview, type IntakeProposal } from "../shared/model.ts";
import { api } from "./api.ts";
import { readLocal, useDraft, writeLocal } from "./drafts.ts";
import { parseStage, stageLabel, STAGE_OPTIONS } from "./pipeline.ts";
import { go } from "./route.ts";
import { clearTask, mutate, notify, openDialog, startTask, useAction, useAppState, useTask } from "./store.ts";
import { AiButton, TaskStatus } from "./task.tsx";
import { Dialog, ErrorText, ExternalLink, optionsOf, SelectField, TextArea, TextField } from "./ui.tsx";

const DRAFT = "draft:capture";
const INTAKE = { text: "" };
export const CHANNELS = ["Findy", "doda", "ビズリーチ", "LinkedIn", "Green", "Wantedly", "転職エージェント", "企業サイト", "知人の紹介"];
const close = () => openDialog(null);

/** The box itself; used on 今日 and in the dialog. */
export function CaptureBox({ compact }: { compact?: boolean }) {
  const [text, setText] = useState(() => readLocal<string>(DRAFT) ?? "");
  const update = (value: string) => { setText(value); writeLocal(DRAFT, value || undefined); };
  const submit = () => { openDialog("capture"); return true; };
  return (
    <div class="capture-box">
      <TextArea label="求人のURL・求人票・スカウト・面接の案内メール" placeholder="ここに貼り付ける" rows={compact ? 3 : 8} maxLength={60_000} value={text} onValue={update} />
      <div class="actions">
        <AiButton name="intake" input={{ text: text.trim() }} primary={!compact} disabled={!text.trim()} before={submit}>読み取る</AiButton>
        <button type="button" class="quiet" onClick={() => openDialog("manual")}>自分で入力する</button>
      </div>
    </div>
  );
}
export function CaptureDialog() {
  const task = useTask("intake", INTAKE);
  if (task?.status === "done" && task.result) return <Confirm key={task.startedAt} name={`intake:${task.startedAt}`} proposal={task.result} onDone={() => {
    clearTask(task.key);
    // Something else may have been pasted while this one was being read.
    if (readLocal<string>(DRAFT)?.trim() === task.input.text) writeLocal(DRAFT, undefined);
    close();
  }} onBack={() => clearTask(task.key)} />;
  return (
    <Dialog title="貼り付けて登録" onClose={close}>
      <TaskStatus entry={task} note="閉じても読み取りは続きます。終わったら内容を確認してから登録します。" />
      {task?.status !== "running" && <CaptureBox />}
    </Dialog>
  );
}

function Confirm({ name, proposal, onDone, onBack }: { /** Corrections are kept under this name. */ name: string; proposal: IntakeProposal; onDone: () => void; onBack: () => void }) {
  const state = useAppState();
  const { value, patch, discard } = useDraft<IntakeProposal>(name, proposal);
  const { busy, error, run } = useAction();
  const existing = state.applications.find((a) => a.id === value.applicationId);
  const isNew = !existing;
  const interview = value.interview;
  const setInterview = (next: Partial<NonNullable<IntakeProposal["interview"]>>) => patch({ interview: { kind: "first", at: "", minutes: 60, place: "", people: "", ...interview, ...next } });
  const canAnalyze = Boolean(value.posting) && value.kind === "posting" && !existing?.analysis;

  const save = (analyze: boolean) => run(async () => {
    const before = new Set(state.applications.map((a) => a.id));
    const result = await mutate(() => api.confirmIntake({ ...value, applicationId: existing?.id ?? "" }));
    const id = result.id ?? existing?.id ?? result.state.applications.find((a) => !before.has(a.id))?.id;
    discard(); onDone();
    if (!id) return;
    notify(isNew ? `${value.company}を登録しました` : `${existing.company}を更新しました`);
    go(`#/applications/${encodeURIComponent(id)}${analyze ? "/fit" : interview ? "/interviews" : ""}`);
    if (analyze) void startTask("analyze", { applicationId: id });
  });
  const stageOptions = [...(existing ? [{ value: "", label: `変更しない（${stageLabel(existing)}）` }] : []), ...STAGE_OPTIONS];
  const stage = value.stage === "closed" ? `closed:${value.closedReason || "rejected"}` : value.stage || (isNew ? "interested" : "");

  return (
    <Dialog title="読み取った内容の確認" onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); void save(canAnalyze); }}>
        <p class="lead">{proposal.summary}</p>
        {proposal.kind === "unknown" && <p class="note">求人やメールとして読み取れませんでした。会社名を入れて登録するか、貼り直してください。</p>}
        <SelectField label="登録先" value={existing?.id ?? ""} onValue={(id) => patch({ applicationId: id })}
          options={[{ value: "", label: "新しい会社として登録" }, ...state.applications.map((a) => ({ value: a.id, label: [a.company, a.role].filter(Boolean).join("　") }))]} />
        {isNew && <div class="field-row">
          <TextField label="会社名" required maxLength={200} value={value.company} onValue={(company) => patch({ company })} />
          <TextField label="職種" maxLength={300} value={value.role} onValue={(role) => patch({ role })} />
        </div>}
        <div class="field-row">
          <SelectField label="選考の段階" value={stage} options={stageOptions} onValue={(next) => {
            const parsed = next ? parseStage(next) : { stage: "" as const, closedReason: undefined };
            patch({ stage: parsed.stage, closedReason: parsed.closedReason ?? "" });
          }} />
          {isNew && <TextField label="応募経路" list={CHANNELS} maxLength={100} value={value.channel} onValue={(channel) => patch({ channel })} />}
        </div>
        {isNew && (proposal.salary || proposal.location) && <div class="field-row">
          <TextField label="年収" maxLength={300} value={value.salary} onValue={(salary) => patch({ salary })} />
          <TextField label="勤務地" maxLength={300} value={value.location} onValue={(location) => patch({ location })} />
        </div>}
        {interview
          ? <fieldset class="group">
            <legend>面接</legend>
            <SelectField label="種類" value={interview.kind} options={optionsOf(INTERVIEW_KINDS)} onValue={(kind) => setInterview({ kind: kind as Interview["kind"] })} />
            <div class="field-row"><DateTimeFields value={interview.at} onValue={(at) => setInterview({ at })} /></div>
            <div class="field-row">
              <TextField label="場所・URL" value={interview.place} onValue={(place) => setInterview({ place })} />
              <TextField label="面接官" maxLength={300} value={interview.people} onValue={(people) => setInterview({ people })} />
            </div>
            <button type="button" class="quiet" onClick={() => patch({ interview: null })}>面接は登録しない</button>
          </fieldset>
          : <button type="button" class="quiet" onClick={() => setInterview({})}>面接の予定を加える</button>}
        <div class="field-row wide-first">
          <TextField label="次にすること" maxLength={300} value={value.nextAction.text} onValue={(text) => patch({ nextAction: { ...value.nextAction, text } })} />
          <TextField label="期限" type="date" value={value.nextAction.due} onValue={(due) => patch({ nextAction: { ...value.nextAction, due } })} />
        </div>
        {value.url && <p class="note">求人のURL <ExternalLink url={value.url} /></p>}
        <ErrorText text={error} />
        <div class="actions dialog-actions">
          <button type="submit" class="primary" disabled={busy || isNew && !value.company.trim()}>{busy ? "登録しています" : canAnalyze ? "登録して相性を見る" : "登録する"}</button>
          {canAnalyze && <button type="button" disabled={busy || isNew && !value.company.trim()} onClick={() => void save(false)}>登録だけする</button>}
          <button type="button" class="quiet" disabled={busy} onClick={() => { discard(); onBack(); }}>貼り直す</button>
        </div>
      </form>
    </Dialog>
  );
}

const split = (value: string): [string, string] => { const [date = "", time = ""] = value.split("T"); return [date, time]; };
/** Date and optional time as the stored "2027-01-15T14:00". */
export function DateTimeFields({ value, onValue }: { value: string; onValue: (value: string) => void }) {
  // Kept apart: while a date is being typed the browser reports it as empty, and the time must survive that.
  const [[date, time], setParts] = useState(() => split(value));
  const joined = (d: string, t: string) => d && t ? `${d}T${t}` : d;
  useEffect(() => { if (value !== joined(date, time)) setParts(split(value)); }, [value]);
  const change = (d: string, t: string) => { setParts([d, t]); onValue(joined(d, t)); };
  return <>
    <TextField label="日付" type="date" value={date} onValue={(next) => change(next, time)} />
    <TextField label="開始時刻" type="time" value={time} onValue={(next) => change(date, next)} />
  </>;
}

const BLANK = { company: "", role: "", channel: "", url: "", posting: "", stage: "interested" };
export function ManualDialog() {
  const draft = useDraft("manual-application", BLANK);
  const { busy, error, run } = useAction();
  const v = draft.value;
  const save = () => run(async () => {
    const { stage, ...fields } = v;
    const { id, state } = await mutate(() => api.createApplication({ ...fields, company: v.company.trim(), ...parseStage(stage) }));
    draft.discard();
    close();
    go(`#/applications/${encodeURIComponent(id ?? state.applications.at(-1)!.id)}`);
  });
  return (
    <Dialog title="応募先を自分で入力" onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="field-row">
          <TextField label="会社名" required maxLength={200} value={v.company} onValue={(company) => draft.patch({ company })} />
          <TextField label="職種" value={v.role} onValue={(role) => draft.patch({ role })} />
        </div>
        <div class="field-row">
          <SelectField label="選考の段階" value={v.stage} options={STAGE_OPTIONS} onValue={(stage) => draft.patch({ stage })} />
          <TextField label="応募経路" list={CHANNELS} value={v.channel} onValue={(channel) => draft.patch({ channel })} />
        </div>
        <TextField label="求人のURL" type="url" value={v.url} onValue={(url) => draft.patch({ url })} />
        <TextArea label="求人票" hint="貼っておくと、あとで相性の確認や書類作成に使えます。" rows={6} maxLength={60_000} value={v.posting} onValue={(posting) => draft.patch({ posting })} />
        <ErrorText text={error} />
        <div class="actions dialog-actions">
          <button type="submit" class="primary" disabled={busy || !v.company.trim()}>{busy ? "登録しています" : "登録する"}</button>
          <button type="button" class="quiet" onClick={() => openDialog("capture")}>貼り付けて読み取る</button>
        </div>
      </form>
    </Dialog>
  );
}
