// Practice packs: copy the prompt, import the file an agent wrote, and look after what was imported.
import { useRef, useState } from "preact/hooks";
import { ANSWER_CATEGORIES, type Pack, type PackPreview } from "../../shared/model.ts";
import { PACK_PROMPT } from "../../shared/pack-prompt.ts";
import { leavesWith, packAnswers, packExperiences, wasPractised } from "../../shared/packs.ts";
import { api } from "../api.ts";
import { formatStamp } from "../dates.ts";
import { Icon } from "../icons.tsx";
import { go } from "../route.ts";
import { mutate, notify, quick, useAction, useAppState } from "../store.ts";
import { ConfirmButton, CopyButton, Mark, Prose, Section, TextField } from "../ui.tsx";

export function PacksPage() {
  const { packs } = useAppState();
  return (
    <div class="page">
      <a class="back" href="#/practice"><Icon name="back" size={18} />練習</a>
      <h1 class="display">練習パック</h1>
      <p class="lead packs-lead">ほかの AI に作ってもらった質問と経験カードを、ファイルで取り込めます。練習するときに、どのパックから出題するかを選べます。</p>
      <Section title="1. AIに頼む" note="コピーして、使っている AI に貼り付けます。最後に、自分の材料や要望を書き足せます。">
        <div class="actions"><CopyButton text={PACK_PROMPT} label="プロンプトをコピー" /></div>
        <details class="more"><summary>プロンプトの内容を見る</summary><div class="pack-prompt" tabIndex={0} role="region" aria-label="プロンプトの内容"><Prose text={PACK_PROMPT} lang="ja" /></div></details>
      </Section>
      <Section title="2. 取り込む" note="取り込む前に、内容を確かめられます。"><Import /></Section>
      <Section title="取り込んだ練習パック">
        {packs.length ? <ul class="packs">{[...packs].reverse().map((pack) => <PackItem key={pack.id} pack={pack} />)}</ul> : <p class="muted">まだありません。</p>}
      </Section>
    </div>
  );
}

function Import() {
  /** The text that was checked is the text that is imported, even if the file changes meanwhile. */
  const [chosen, setChosen] = useState<{ name: string; file: Blob; preview: PackPreview } | null>(null);
  const { busy, error, run } = useAction();
  const picker = useRef<HTMLInputElement>(null);
  const choose = (file: File | undefined) => {
    if (!file || busy) return;
    setChosen(null);
    void run(async () => {
      const copy = new Blob([await file.arrayBuffer()]);
      setChosen({ name: file.name, file: copy, preview: (await api.previewPack(copy)).preview });
    });
  };
  const add = () => run(async () => { await mutate(() => api.importPack(chosen!.file)); setChosen(null); notify("取り込みました"); });
  return <>
    <div class="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer?.files[0]); }}>
      <p>{chosen ? <strong>{chosen.name}</strong> : "AI が作った .json ファイルをここに置くか、選んでください。"}</p>
      <input ref={picker} type="file" class="visually-hidden" tabIndex={-1} aria-label="練習パックのファイル" accept=".json,application/json" onChange={(e) => { choose(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
      <button type="button" class={chosen ? "" : "primary"} disabled={busy} onClick={() => picker.current?.click()}>{chosen ? "別のファイルを選ぶ" : "ファイルを選ぶ"}</button>
    </div>
    {error && <div class="error pack-error" role="alert"><Icon name="alert" size={18} /><div><p>{error}</p><p>何も取り込んでいません。</p></div></div>}
    {chosen && <Preview preview={chosen.preview} />}
    {chosen && <div class="actions"><button type="button" class="primary" disabled={busy} onClick={() => void add()}>{busy ? "取り込んでいます" : "取り込む"}</button><button type="button" class="quiet" disabled={busy} onClick={() => setChosen(null)}>やめる</button></div>}
  </>;
}
const Existing = () => <Mark name="check" label="登録済み" />;
function Preview({ preview: p }: { preview: PackPreview }) {
  const known = [...p.answers, ...p.experiences].filter((item) => item.existing).length;
  const count = (items: { existing: boolean }[], unit: string) => { const old = items.filter((i) => i.existing).length; return `${items.length}${unit}${old ? `（うち登録済み ${old}${unit}）` : ""}`; };
  return (
    <div class="pack-preview" role="region" aria-label="取り込む内容">
      <h3>{p.title}</h3>
      <dl class="pack-facts"><div><dt>質問</dt><dd>{count(p.answers, "問")}</dd></div><div><dt>経験カード</dt><dd>{count(p.experiences, "枚")}</dd></div></dl>
      {p.sameTitle && <p>同じ名前の練習パックがあります。取り込むと、別のパックとして加わります。</p>}
      {known > 0 && <p>登録済みのものは書き換えず、このパックにも入れます。</p>}
      {p.repeated > 0 && <p>ファイルの中で重複している{p.repeated}件は、最初の一つだけを取り込みます。</p>}
      <p class="note">新しい質問は「下書き」、新しい経験カードは「未確認」として入ります。</p>
      {p.answers.length > 0 && <details class="more"><summary>質問を見る</summary><ul class="pack-list">{p.answers.map((a, i) => <li key={i}><span>{a.question}<span class="muted">{ANSWER_CATEGORIES[a.category]}</span></span>{a.existing && <Existing />}</li>)}</ul></details>}
      {p.experiences.length > 0 && <details class="more"><summary>経験カードを見る</summary><ul class="pack-list">{p.experiences.map((e, i) => <li key={i}><span>{e.title || "無題"}<span class="muted">{[e.company, e.missing > 0 && `要確認 ${e.missing}`].filter(Boolean).join("・")}</span></span>{e.existing && <Existing />}</li>)}</ul></details>}
      {p.coachNotes.trim() && <div><h4>AIに伝えておくこと</h4><p class="note">{p.coachNotesUsed ? "「マイ情報」に入れます。" : "「マイ情報」にすでに書いてあるため、取り込みません。"}</p><Prose text={p.coachNotes} /></div>}
    </div>
  );
}

function PackItem({ pack }: { pack: Pack }) {
  const state = useAppState();
  const [name, setName] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const answers = packAnswers(state, pack), experiences = packExperiences(state, pack), gone = leavesWith(state, pack);
  const practised = answers.filter((a) => wasPractised(state.practices, a)).length;
  const leaving = [gone.answers.length && `質問${gone.answers.length}問`, gone.experiences.length && `経験カード${gone.experiences.length}枚`].filter(Boolean).join("と");
  const rename = () => run(async () => { await mutate(() => api.renamePack(pack.id, name!.trim())); setName(null); notify("名前を変えました"); });
  const practise = async () => { if (await quick(() => api.saveSettings({ practicePackId: pack.id }))) go("#/practice"); };
  return (
    <li>
      {name === null ? <h3>{pack.title}</h3> : <form class="with-button" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void rename(); }}>
        <TextField label="練習パックの名前" maxLength={500} value={name} onValue={setName} />
        <button type="submit" disabled={busy || !name.trim()}>保存</button><button type="button" class="quiet" onClick={() => setName(null)}>やめる</button>
      </form>}
      {error && <p class="error" role="alert">{error}</p>}
      <p class="facts"><span>{formatStamp(pack.importedAt)}に取り込み</span><span>{answers.length}問</span><span>練習済み {practised}問</span>{experiences.length > 0 && <span>経験カード {experiences.length}枚</span>}</p>
      {answers.length + experiences.length > 0 && <details class="more"><summary>中身を見る</summary>
        {answers.length > 0 && <><h4>質問</h4><ul class="pack-list">{answers.map((a) => <li key={a.id}><a href={`#/answers/${encodeURIComponent(a.id)}`}>{a.question}<span class="muted">{ANSWER_CATEGORIES[a.category]}</span></a>{wasPractised(state.practices, a) && <Mark name="check" label="練習済み" />}</li>)}</ul></>}
        {experiences.length > 0 && <><h4>経験カード</h4><ul class="pack-list">{experiences.map((e) => <li key={e.id}><a href={`#/answers/experiences/${encodeURIComponent(e.id)}`}>{e.title || "無題"}<span class="muted">{e.company}</span></a></li>)}</ul></>}
      </details>}
      <div class="actions">
        {answers.length > 0 && <button type="button" onClick={() => void practise()}><Icon name="practice" size={18} />このパックで練習する</button>}
        {name === null && <button type="button" class="quiet" onClick={() => setName(pack.title)}>名前を変える</button>}
        <ConfirmButton label="削除" confirm="削除する" question={`${leaving ? `このパックだけの${leaving}も消えます。もとからあったもの、自分で直したもの、ほかのパックにもあるもの、` : "質問と経験カード、"}練習の記録は残ります。`} onConfirm={() => quick(() => api.deletePack(pack.id), "削除しました")} />
      </div>
    </li>
  );
}
