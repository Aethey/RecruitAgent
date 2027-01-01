// マイ情報: the tail of the cat has one stripe for every experience card. Confirming a card lights its stripe.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Experience } from "../../shared/model.ts";
import { api } from "../api.ts";
import { STEADY } from "../cat.ts";
import { Companion } from "../companion.tsx";
import { Icon } from "../icons.tsx";
import { mutate, notify, useAction, useAppState, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { ErrorText, SelectField } from "../ui.tsx";
import { Missing, PARTS } from "./experience-editor.tsx";

/** More stripes than this cannot carry a readable name each. */
const NAMED = 22;
const word = (e: Experience) => e.confirmed ? "確認済み" : e.missing.length ? `要確認 ${e.missing.length}` : "未確認";

export function ExperienceCards({ card }: { card: string }) {
  const { profile, experiences } = useAppState();
  const importing = useTask("importResume", {});
  // The first card is the lowest stripe, so the tail fills from its root up.
  const cards = [...experiences].reverse();
  const open = (after = "") => { const from = experiences.findIndex((e) => e.id === after); return [...experiences.slice(from + 1), ...experiences.slice(0, from + 1)].find((e) => !e.confirmed)?.id ?? ""; };
  const [chosen, setChosen] = useState(() => card || open());
  const current = experiences.find((e) => e.id === chosen) ?? experiences[0];
  const done = experiences.filter((e) => e.confirmed).length;
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) title.current?.focus({ preventScroll: true }); }, [current?.id]);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const select = (id: string) => { clearTimeout(timer.current); moved.current = false; setChosen(id); };
  const step = (by: number) => { const at = experiences.findIndex((e) => e.id === current!.id); select(experiences[(at + by + experiences.length) % experiences.length]!.id); };
  const confirmed = (id: string) => {
    // Time to see the stripe light up before the next card opens.
    timer.current = window.setTimeout(() => { const next = open(id); if (next && next !== id) { moved.current = true; setChosen(next); } }, 1_100);
  };
  return (
    <section class="confirming" aria-label="経験カードの確認">
      <div class={cards.length && cards.length <= NAMED ? cards.length <= 9 ? "figure roomy" : "figure" : "figure unnamed"}>
        <Companion form={STEADY} bands={cards.map((e) => e.confirmed)} current={cards.findIndex((e) => e.id === current?.id)} named={cards.length <= NAMED} />
        {cards.length > 0 && cards.length <= NAMED && <ol class="bands">{cards.map((e) => <li key={e.id} class={e.confirmed ? "sure" : ""}>
          <button type="button" aria-pressed={e.id === current?.id} onClick={() => select(e.id)}><span>{e.title || "無題"}</span><small>{word(e)}</small></button>
        </li>)}</ol>}
      </div>
      <div class="card">
        <header><h1>{profile.name ? <><span class="visually-hidden">マイ情報　</span>{profile.name}</> : "マイ情報"}</h1>{experiences.length > 0 && <p class="tally"><span>確認済み</span> {done} / {experiences.length}</p>}</header>
        {current ? <>
          <div class={cards.length > NAMED ? "card-nav" : "card-nav narrow"}>
            <SelectField label="経験カード" value={current.id} options={experiences.map((e, i) => ({ value: e.id, label: `${i + 1}. ${e.title || "無題"}（${word(e)}）` }))} onValue={select} />
            {experiences.length > 1 && <><button type="button" class="icon-button" aria-label="前のカード" onClick={() => step(-1)}><Icon name="back" /></button><button type="button" class="icon-button" aria-label="次のカード" onClick={() => step(1)}><Icon name="chevron" /></button></>}
          </div>
          <Card key={current.id} experience={current} heading={title} onConfirmed={() => confirmed(current.id)} last={done === experiences.length} />
        </> : <div class="card-empty">
          <h2 class="display">しっぽは、<span class="nowrap">これから伸びます</span></h2>
          <p>経験カードを一枚確かめるごとに、しっぽの縞が一本明るくなります。</p>
          <TaskStatus entry={importing} />
          {!importing && (profile.resumeText
            ? <><p>職務経歴書から、面接で使う経験カードを作れます。</p><AiButton name="importResume" input={{}} primary>経験カードを作る</AiButton></>
            : <a class="button primary big" href="#/me" onClick={(e) => { e.preventDefault(); document.getElementById("resume")?.scrollIntoView(); }}>職務経歴書を読み込む</a>)}
        </div>}
      </div>
    </section>
  );
}
function Card({ experience: e, heading, onConfirmed, last }: { experience: Experience; heading: { current: HTMLHeadingElement | null }; onConfirmed: () => void; last: boolean }) {
  const { busy, error, run } = useAction();
  const confirm = () => run(async () => { await mutate(() => api.saveExperience(e.id, { confirmed: true })); notify("確認済みにしました"); onConfirmed(); });
  const facts = [e.company, e.period].filter(Boolean), edit = `#/answers/experiences/${encodeURIComponent(e.id)}`;
  const parts = (Object.keys(PARTS) as (keyof typeof PARTS)[]).filter((part) => e[part]);
  return (
    <article class="card-body">
      <h2 class="display" ref={heading} tabIndex={-1}>{e.title || "無題"}</h2>
      {facts.length > 0 && <p class="facts">{facts.map((f) => <span key={f}>{f}</span>)}</p>}
      <dl>{parts.map((part) => <div key={part}><dt>{PARTS[part]}</dt><dd>{e[part]}</dd></div>)}{e.tech.length > 0 && <div><dt>使った技術</dt><dd>{e.tech.join("、")}</dd></div>}</dl>
      {!parts.length && <p class="muted">まだ内容がありません。</p>}
      {e.missing.length > 0 && <div class="missing"><h3>要確認</h3><ul>{e.missing.map((text) => <Missing key={text} experience={e} text={text} />)}</ul></div>}
      <ErrorText text={error} />
      <div class="card-actions">
        {e.confirmed ? <p class="confirmed" role="status"><Icon name="check" />{last ? "すべて確認済みです" : "確認済み"}</p>
          : <button type="button" class="primary big" disabled={busy || e.missing.length > 0 || !parts.length} aria-describedby={e.missing.length ? `why-${e.id}` : undefined} onClick={() => void confirm()}>{busy ? "保存しています" : "この内容で正しい"}</button>}
        <a class="text-link" href={edit}>直す</a>
      </div>
      {!e.confirmed && e.missing.length > 0 && <p class="note" id={`why-${e.id}`}>要確認に答えるか「不要」にすると、確認できます。</p>}
    </article>
  );
}
