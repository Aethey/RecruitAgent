import { useState } from "preact/hooks";
import { EXPERIENCE_THEMES, type Experience } from "../../shared/model.ts";
import { api } from "../api.ts";
import { readLocal, useDraft, writeLocal } from "../drafts.ts";
import { Icon } from "../icons.tsx";
import { go } from "../route.ts";
import { mutate, quick, useAction } from "../store.ts";
import { Advice, ConfirmButton, ErrorText, SaveBar, SelectField, TextArea, TextField } from "../ui.tsx";

export const PARTS = { situation: "状況", action: "自分がしたこと", result: "結果", reasoning: "判断の理由" } as const;
type Part = keyof typeof PARTS;
/** A first guess at where the missing fact belongs; the user can change it. */
const guessPart = (text: string): Part => /なぜ|理由|判断|比較|選ん|選定|为什么|理由/.test(text) ? "reasoning" : /数値|結果|効果|改善|何%|削減|短縮|成果|数字/.test(text) ? "result" : /人数|期間|規模|体制|いつ|何人/.test(text) ? "situation" : "action";

export function ExperienceEditor({ experience: e }: { experience: Experience }) {
  const { title, company, period, situation, action, result, reasoning } = e;
  const draft = useDraft(`experience:${e.id}`, { title, company, period, situation, action, result, reasoning, themes: e.themes, tech: e.tech.join("、") });
  const v = draft.value;
  const themes = [...new Set<string>([...EXPERIENCE_THEMES, ...v.themes])];
  const save = ({ tech, ...rest }: Partial<typeof v>) => mutate(() => api.saveExperience(e.id, { ...rest, ...(tech !== undefined && { tech: tech.split(/[、,\n]/).map((t) => t.trim()).filter(Boolean).slice(0, 20) }) }));
  return (
    <div class="editor">
      {e.missing.length > 0 && <section class="missing">
        <h2><Icon name="alert" size={18} />あなたにしか分からないこと</h2>
        <p>面接で聞かれやすい点です。一言ずつで十分です。</p>
        <ul>{e.missing.map((text) => <Missing key={text} experience={e} text={text} onAdded={(part, fact) => {
          // An unsaved edit of the same field would otherwise overwrite the new fact.
          if (part in draft.changed) draft.patch({ [part]: join(draft.value[part], fact) });
        }} />)}</ul>
      </section>}
      <TextField label="経験の名前" value={v.title} onValue={(next) => draft.patch({ title: next })} />
      <div class="field-row"><TextField label="会社・プロジェクト" value={v.company} onValue={(next) => draft.patch({ company: next })} /><TextField label="期間" value={v.period} onValue={(next) => draft.patch({ period: next })} /></div>
      {(Object.keys(PARTS) as Part[]).map((part) => <TextArea key={part} label={PARTS[part]} hint={part === "reasoning" ? "技術面接で深掘りされやすいところです。" : undefined} rows={2} maxLength={4_000} value={v[part]} onValue={(next) => draft.patch({ [part]: next })} />)}
      <fieldset class="choice"><legend>どんな質問に使えるか</legend><div class="choice-options">{themes.map((theme) => <label key={theme}><input type="checkbox" checked={v.themes.includes(theme)} disabled={!v.themes.includes(theme) && v.themes.length >= 8} onChange={(event) => draft.patch({ themes: event.currentTarget.checked ? [...v.themes, theme] : v.themes.filter((t) => t !== theme) })} /><span>{theme}</span></label>)}</div></fieldset>
      <TextField label="使った技術" hint="「、」で区切ります。" value={v.tech} onValue={(next) => draft.patch({ tech: next })} />
      <SaveBar draft={draft} save={save} />
      <p class="note">{e.confirmed ? "確認済みです。直すと、もう一度確認が必要になります。" : <>直したあと、<a href={`#/me?card=${encodeURIComponent(e.id)}`}>マイ情報で内容を確認</a>できます。</>}</p>
      <ConfirmButton label="この経験を削除" question="元に戻せません。" confirm="削除する" onConfirm={async () => { if (await quick(() => api.deleteExperience(e.id), "削除しました")) { draft.discard(); go("#/answers/experiences"); } }} />
    </div>
  );
}
const join = (...texts: string[]) => texts.filter(Boolean).join("\n");
/** The same, where the editor and its unsaved edit are not on the page. */
const addToDraft = (e: Experience) => (part: Part, fact: string) => {
  const key = `draft:experience:${e.id}`, draft = readLocal<Partial<Record<Part, string>>>(key);
  if (draft?.[part] !== undefined) writeLocal(key, { ...draft, [part]: join(draft[part], fact) });
};
/** An open question: answered onto the card, or set aside by the user. */
export function Missing({ experience: e, text, onAdded = addToDraft(e) }: { experience: Experience; text: string; onAdded?: (part: Part, fact: string) => void }) {
  const draft = useDraft(`missing:${e.id}:${text}`, { value: "", part: guessPart(text) as Part });
  const { busy, error, run } = useAction();
  const { value, part } = draft.value;
  const [open, setOpen] = useState(Boolean(value));
  const missing = e.missing.filter((item) => item !== text);
  const add = () => run(async () => {
    await mutate(() => api.saveExperience(e.id, { [part]: join(e[part], value.trim()), missing }));
    onAdded(part, value.trim());
    draft.discard();
  });
  return (
    <li>
      <p class="strong"><Advice text={text} /></p>
      {open ? <form onSubmit={(event) => { event.preventDefault(); void add(); }}>
        <div class="bare-label"><TextArea label={text} placeholder="覚えている範囲で" rows={2} maxLength={2_000} value={value} onValue={(next) => draft.patch({ value: next })} /></div>
        <div class="missing-foot"><SelectField label="書き足す場所" value={part} options={Object.entries(PARTS).map(([key, label]) => ({ value: key, label }))} onValue={(next) => draft.patch({ part: next as Part })} /><button type="submit" class="primary" disabled={!value.trim() || busy}>書き足す</button></div>
        <ErrorText text={error} />
      </form> : <div class="actions"><button type="button" onClick={() => setOpen(true)}>答える</button><button type="button" class="quiet" onClick={() => void quick(() => api.saveExperience(e.id, { missing }), "外しました")}>不要</button></div>}
    </li>
  );
}
