import { useState } from "preact/hooks";
import type { Application } from "../../shared/model.ts";
import { api } from "../api.ts";
import { formatStamp } from "../dates.ts";
import { useDraft } from "../drafts.ts";
import { mutate, startTask, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { Advice, ConfirmButton, CopyButton, Empty, SaveBar, Section, TextArea, ToConfirm } from "../ui.tsx";

const TEXTS = { motivation: "志望動機", summary: "職務要約", message: "応募メッセージ" } as const;
type Texts = Record<keyof typeof TEXTS, string>;

export function DocumentsTab({ application: a }: { application: Application }) {
  const [request, setRequest] = useState("");
  const input = { applicationId: a.id, request };
  const task = useTask("documents", input);
  const running = task?.status === "running";
  const docs = a.documents;
  if (!docs) return <>
    <TaskStatus entry={task} />
    {!running && <Empty>
      <p>この求人に合わせて、志望動機、職務要約、応募メッセージと、職務経歴書の直し方を用意します。</p>
      {a.posting ? <AiButton name="documents" input={input} primary>応募書類を作る</AiButton>
        : <><p>先に求人票の本文が必要です。</p><a class="button primary" href={`#/applications/${encodeURIComponent(a.id)}/posting`}>求人票を貼り付ける</a></>}
    </Empty>}
  </>;
  return <>
    <TaskStatus entry={task} />
    <ToConfirm items={docs.toConfirm} scope={`documents:${a.id}:${docs.at}`} />
    <Editor key={docs.at} application={a} locked={running} />
    {docs.resumeEdits.length > 0 && <Section title="職務経歴書の直し方" note="この応募に送る版だけに反映してください。">
      <ol class="edits">{docs.resumeEdits.map((edit, i) => <li key={i}>
        <h3>{edit.section}</h3>
        <div class="before-after">
          <div><span class="inline-label">今の文</span><p>{edit.before || "（追加）"}</p></div>
          <div class="after"><span class="inline-label">直した文</span><p>{edit.after}</p><CopyButton text={edit.after} /></div>
        </div>
        <p class="muted"><Advice text={edit.reason} /></p>
      </li>)}</ol>
    </Section>}
    <Section title="作り直す" note={`${formatStamp(docs.at)}に作成`}>
      <TextArea label="直してほしい点（任意）" placeholder="例：志望動機を短く。AI活用の経験を前に出す" rows={2} maxLength={1_000} value={request} onValue={setRequest} />
      {running ? null : <ConfirmButton harmless label="作り直す" question="今の文面は新しいものに置き換わります。" confirm="作り直す" onConfirm={() => startTask("documents", input)} />}
    </Section>
  </>;
}
function Editor({ application: a, locked }: { application: Application; /** New texts are being written and will replace these. */ locked: boolean }) {
  const docs = a.documents!;
  const draft = useDraft<Texts>(`documents:${a.id}:${docs.at}`, { motivation: docs.motivation, summary: docs.summary, message: docs.message });
  const save = (changed: Partial<Texts>) => mutate(() => api.saveApplication(a.id, { documents: { ...docs, ...changed } }));
  return <>
    {(Object.keys(TEXTS) as (keyof Texts)[]).map((name) => <Section key={name} title={TEXTS[name]} note={`${draft.value[name].length}文字`} actions={<CopyButton text={draft.value[name]} />}>
      <div class="bare-label"><TextArea label={TEXTS[name]} rows={name === "message" ? 5 : 7} maxLength={name === "message" ? 3_000 : 4_000} readOnly={locked} value={draft.value[name]} onValue={(text) => draft.patch({ [name]: text })} /></div>
    </Section>)}
    <SaveBar draft={draft} save={save} />
  </>;
}
