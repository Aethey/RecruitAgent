// What the practice records say, in words first: today's short set, how well each answer has stayed, and what has changed.
import { useState } from "preact/hooks";
import { type Answer } from "../shared/model.ts";
import { DAILY_QUESTIONS, DIMENSIONS, memoryOf, mockResults, practicePlan, progressOf, SETTLED, type Attempt, type Dimension, type Memory, type MockResult, type PlanItem } from "../shared/learning.ts";
import { chosenPack, packAnswers } from "../shared/packs.ts";
import { daysFrom, duration, formatDate, localDay } from "./dates.ts";
import { Icon } from "./icons.tsx";
import { PackNote } from "./packs.tsx";
import { useAppState, useNow } from "./store.ts";
import { Prose, ReadButton } from "./ui.tsx";

const short = (date: Date) => formatDate(localDay(date));
export const practiceHref = (answer: Answer) => `#/practice/start?answer=${encodeURIComponent(answer.id)}`;
/** はじめて, 昨日の復習, 4日ぶりの復習 */
export function why({ memory: { last } }: PlanItem, now: Date): string {
  const days = last ? -daysFrom(now, last) : 0;
  return !last ? "はじめて" : days <= 1 ? "昨日の復習" : `${days}日ぶりの復習`;
}
/** Only from the chosen practice pack, unless `everything` is asked for. */
export function usePlan(everything = false) {
  const all = useAppState(), now = useNow(), pack = everything ? undefined : chosenPack(all);
  const state = pack ? { ...all, answers: packAnswers(all, pack) } : all;
  const plan = practicePlan(state, now), total = plan.doneToday + plan.items.length;
  const later = state.answers.filter((a) => a.category !== "reverse").map((a) => memoryOf(a, state, now).due).filter((due): due is Date => Boolean(due && daysFrom(now, due) > 0));
  return { ...plan, now, total, next: later.sort((a, b) => a.getTime() - b.getTime())[0] ?? null };
}
/** One piece of line per question: a wave once answered, straight while it waits. */
export function SetLine({ done, total }: { done: number; total: number }) {
  return <span class="set-line" aria-hidden="true">{Array.from({ length: total }, (_, i) => <svg key={i} class={i < done ? "done" : ""} viewBox="0 0 90 16" preserveAspectRatio="none"><path d={i < done ? "M0 8Q7.500 0 15 8T30 8T45 8T60 8T75 8T90 8" : "M0 8H90"} /></svg>)}</span>;
}
export function TodaySet({ primary, skipFirst }: { primary?: boolean; /** The first question is already shown above. */ skipFirst?: boolean }) {
  const { items, doneToday, waiting, total, next, now } = usePlan();
  if (!total) return primary ? <p>{next ? `今日の復習はありません。次は${short(next)}に戻ってきます。` : "出題できる質問がありません。"}</p> : <PackNote />;
  const rest = skipFirst ? items.slice(1) : items;
  return (
    <div class="today-set">
      <p class="set-head"><strong>{items.length ? `今日の${total}問` : "今日の練習はここまで"}</strong><SetLine done={Math.min(doneToday, DAILY_QUESTIONS)} total={Math.min(total, DAILY_QUESTIONS)} /><span>{doneToday} / {total}</span></p>
      {!items.length && <p>{next ? `次は${short(next)}に、答えた質問が戻ってきます。` : "おつかれさまでした。"}</p>}
      {rest.length > 0 && <ol class="set-list">{rest.map((item, i) => <li key={item.answer.id}>
        <span class="set-why">{why(item, now)}</span>
        <a href={practiceHref(item.answer)} class={primary && i === 0 ? "set-next" : ""}>{item.answer.question}</a>
      </li>)}</ol>}
      {primary && items[0] && <a class="button primary big" href={practiceHref(items[0].answer)}><Icon name="practice" />{doneToday ? "続きを練習する" : "練習を始める"}</a>}
      {waiting > 0 && <p class="note">ほかにも復習できる質問が{waiting}問あります。明日以降に少しずつ出てきます。</p>}
      {!primary && <PackNote />}
    </div>
  );
}

// ───────────── How well one answer has stayed ─────────────

export const STATUS = { new: "未練習", learning: "練習中", settled: "定着" } as const;
const nextWords = (m: Memory) => !m.due ? "" : m.overdue >= 0 ? "復習できます" : `次は${short(m.due)}`;
/** Three strokes, one for each separate day it was recalled. */
export function MemoryMark({ memory: m, next = true }: { memory: Memory; next?: boolean }) {
  return (
    <span class={`memory ${m.status}`}>
      <svg viewBox="0 0 42 12" width="42" height="12" aria-hidden="true">{Array.from({ length: SETTLED }, (_, i) => <path key={i} class={i < m.streak ? "on" : ""} d={i < m.streak ? `M${i * 15} 6q3-8 6 0t6 0` : `M${i * 15} 6h12`} />)}</svg>
      {[STATUS[m.status], next && nextWords(m)].filter(Boolean).join("・")}
    </span>
  );
}
export function MemoryNote({ answer }: { answer: Answer }) {
  const state = useAppState(), now = useNow();
  if (answer.category === "reverse") return null;
  const m = memoryOf(answer, state, now), left = SETTLED - m.streak;
  return <div class="memory-note"><MemoryMark memory={m} /><p class="note">{m.status === "new" ? "一度答えると、次に練習する日が決まります。" : m.status === "settled" ? "別の日に何度も、見ないで答えられています。" : `別の日にあと${left}回、見ないでうまく答えられたら定着です。`}</p></div>;
}

// ───────────── What has changed ─────────────

function Words({ label, attempt, longest }: { label: string; attempt: Attempt; longest: number }) {
  const { turn, at } = attempt;
  return (
    <div>
      <h4>{label}<span>{short(at)}</span></h4>
      <p class="then-time">{turn.seconds ? duration(turn.seconds) : "文字で入力"}</p>
      {turn.seconds > 0 && <span class="then-line" aria-hidden="true"><i style={{ width: `${turn.seconds / longest * 100}%` }} /></span>}
      <Prose text={turn.answer} lang="ja" />
      <ReadButton text={turn.answer} label="読み上げて聞く" title={`${label}の回答`} />
    </div>
  );
}
/** Questions differ from one mock interview to the next, so the counts are given as they are, without a score. */
function Mocks({ results }: { results: MockResult[] }) {
  const first = results[0], latest = results.at(-1)!;
  if (!first) return null;
  return <div>
    <h3>模擬面接<span class="note">AIの評価。「よい」だった回答の数</span></h3>
    {results.length === 1 ? <p>もう一度模擬面接をすると、{short(first.at)}の結果と比べられます。</p> : <>
      <p class="note">質問は毎回違うので、目安として見てください。</p>
      <ul class="dimensions">{(Object.keys(DIMENSIONS) as Dimension[]).map((key) => <li key={key}>
        <strong>{DIMENSIONS[key]}</strong>
        <span>{short(first.at)} {first.good[key]} / {first.answers}問 → {short(latest.at)} {latest.good[key]} / {latest.answers}問</span>
        <span class="dimension-lines" aria-hidden="true"><i style={{ width: `${first.good[key] / first.answers * 100}%` }} /><i style={{ width: `${latest.good[key] / latest.answers * 100}%` }} /></span>
      </li>)}</ul>
    </>}
  </div>;
}
export function Progress() {
  const state = useAppState(), now = useNow();
  const { counts, comparisons, dimensions } = progressOf(state, now);
  const { next } = usePlan(true);
  const [chosen, setChosen] = useState("");
  const shown = comparisons.find((c) => c.answer.id === chosen) ?? comparisons[0];
  const all = counts.new + counts.learning + counts.settled, mocks = mockResults(state.practices);
  if (!all) return mocks.length ? <section class="progress-page" id="progress" aria-labelledby="progress-title"><h2 id="progress-title" class="display">はじめと、いま</h2><div class="progress-facts"><Mocks results={mocks} /></div></section> : null;
  return (
    <section class="progress-page" id="progress" aria-labelledby="progress-title">
      <h2 id="progress-title" class="display">はじめと、いま</h2>
      {shown ? <>
        {comparisons.length > 1 && <div class="chips" role="group" aria-label="比べる質問">{comparisons.slice(0, 8).map((c) => <button type="button" key={c.answer.id} aria-pressed={c === shown} onClick={() => setChosen(c.answer.id)}>{c.answer.question}</button>)}</div>}
        {comparisons.length === 1 && <p class="lead">{shown.answer.question}</p>}
        <div class="then-now">
          <Words label="はじめ" attempt={shown.first} longest={Math.max(shown.first.turn.seconds, shown.latest.turn.seconds)} />
          <Words label="いま" attempt={shown.latest} longest={Math.max(shown.first.turn.seconds, shown.latest.turn.seconds)} />
        </div>
      </> : <p class="lead">同じ質問に別の日にもう一度答えると、最初の回答と最新の回答をここで並べて比べられます。{next ? `いちばん早い復習は${short(next)}です。` : counts.new === all ? "今日答えると、明日から比べられます。" : "今日の復習から比べられます。"}</p>}
      <div class="progress-facts">
        {shown && <div>
          <h3>「よい」と評価された質問<span class="note">AIの評価。{comparisons.length}問で、はじめと今を比較</span></h3>
          <ul class="dimensions">{dimensions.map((d) => <li key={d.key}>
            <strong>{DIMENSIONS[d.key]}</strong>
            <span>{d.before}問 → {d.now}問（{comparisons.length}問中）{d.now < d.before && <em>下がっています</em>}</span>
            <span class="dimension-lines" aria-hidden="true"><i style={{ width: `${d.before / comparisons.length * 100}%` }} /><i style={{ width: `${d.now / comparisons.length * 100}%` }} /></span>
          </li>)}</ul>
        </div>}
        <Mocks results={mocks} />
        <div>
          <h3>覚え具合<span class="note">別の日に3回、見ないで答えられたら定着</span></h3>
          <dl class="counts">{(["new", "learning", "settled"] as const).map((key) => <div key={key} class={key}><dt>{STATUS[key]}</dt><dd>{counts[key]}<span>問</span></dd></div>)}</dl>
        </div>
      </div>
    </section>
  );
}
