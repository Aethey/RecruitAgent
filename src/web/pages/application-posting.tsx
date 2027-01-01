import type { Application } from "../../shared/model.ts";
import { api } from "../api.ts";
import { CHANNELS } from "../capture.tsx";
import { formatStamp } from "../dates.ts";
import { useDraft } from "../drafts.ts";
import { go } from "../route.ts";
import { mutate, quick } from "../store.ts";
import { ConfirmButton, SaveBar, Section, TextArea, TextField } from "../ui.tsx";

export function PostingTab({ application: a }: { application: Application }) {
  const { company, role, channel, url, salary, location, appliedOn, posting, notes } = a;
  const draft = useDraft(`application:${a.id}`, { company, role, channel, url, salary, location, appliedOn, posting, notes });
  const v = draft.value;
  const remove = async () => { if (await quick(() => api.deleteApplication(a.id), "削除しました")) go("#/applications"); };
  return <>
    <Section title="メモ"><div class="bare-label"><TextArea label="メモ" rows={5} maxLength={20_000} placeholder="エージェントから聞いたこと、気になる点など" value={v.notes} onValue={(next) => draft.patch({ notes: next })} /></div></Section>
    <Section title="求人票"><div class="bare-label"><TextArea label="求人票" rows={12} maxLength={60_000} placeholder="求人票の本文を貼り付ける" value={v.posting} onValue={(next) => draft.patch({ posting: next })} /></div></Section>
    <Section title="基本情報">
      <div class="field-row"><TextField label="会社名" maxLength={200} value={v.company} onValue={(next) => draft.patch({ company: next })} /><TextField label="職種" value={v.role} onValue={(next) => draft.patch({ role: next })} /></div>
      <div class="field-row"><TextField label="応募経路" list={CHANNELS} value={v.channel} onValue={(next) => draft.patch({ channel: next })} /><TextField label="応募日" type="date" value={v.appliedOn} onValue={(next) => draft.patch({ appliedOn: next })} /></div>
      <div class="field-row"><TextField label="年収" value={v.salary} onValue={(next) => draft.patch({ salary: next })} /><TextField label="勤務地" value={v.location} onValue={(next) => draft.patch({ location: next })} /></div>
      <TextField label="求人のURL" type="url" value={v.url} onValue={(next) => draft.patch({ url: next })} />
    </Section>
    <SaveBar draft={draft} save={(changed) => mutate(() => api.saveApplication(a.id, changed))} />
    {a.log.length > 0 && <Section title="経過"><ol class="log">{[...a.log].reverse().map((entry, i) => <li key={i}><time>{formatStamp(entry.at)}</time><span>{entry.text}</span></li>)}</ol></Section>}
    <Section title="削除" note="一覧に残したい場合は、段階を「終了」にしてください。"><ConfirmButton label="この応募先を削除" question="書類や面接の記録もすべて消えます。" confirm="削除する" onConfirm={remove} /></Section>
  </>;
}
