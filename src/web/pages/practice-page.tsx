import { useEffect, useState } from "preact/hooks";
import { ANSWER_CATEGORIES, INTERVIEW_KINDS, type InterviewKind, type Practice } from "../../shared/model.ts";
import { api } from "../api.ts";
import { formatDate, formatStamp } from "../dates.ts";
import { Companion, useNewForm } from "../companion.tsx";
import { Icon } from "../icons.tsx";
import { Progress, TodaySet } from "../learning.tsx";
import { PackChoice } from "../packs.tsx";
import { askable, chosenPack, packAnswers } from "../../shared/packs.ts";
import { isUpcoming } from "../pipeline.ts";
import { go } from "../route.ts";
import { mutate, useAction, useAppState, useNow } from "../store.ts";
import { Choice, ErrorText, optionsOf, Section, SelectField, TextField } from "../ui.tsx";

export function PracticePage({ query }: { query: URLSearchParams }) {
  const state = useAppState();
  const now = useNow();
  const form = useNewForm();
  const preset = query.get("interview") ?? "";
  const history = state.practices.filter((p) => p.turns.some((t) => t.answer)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  useEffect(() => { if (query.get("to") === "progress") setTimeout(() => document.getElementById("progress")?.scrollIntoView(), 60); }, []);
  return (
    <div class="practice">
      <div class={preset ? "hero practice-hero mock-first" : "hero practice-hero"}>
        <Companion form={form} />
        <div class="hero-text">
          <h1 class="display">{preset ? "模擬面接" : "練習"}</h1>
          {preset ? <Mock preset={preset} /> : <><div class="pack-choice"><PackChoice /></div><TodaySet primary /></>}
          <p class="method-link"><a class="text-link" href="#/practice/method">この練習のしくみ</a><a class="text-link" href="#/practice/packs">練習パック{state.packs.length ? "の管理" : "を取り込む"}</a></p>
        </div>
      </div>
      <div class="page">
        {preset && <Section title="今日の練習"><TodaySet /></Section>}
        {!preset && <Section title="模擬面接" note="面接官が一問ずつ尋ね、答えに応じて掘り下げます。講評は最後にまとめて出ます。"><Mock preset="" /></Section>}
        <Progress />
        <Single />
        {history.length > 0 && <History items={history} key={now.getDate()} />}
      </div>
    </div>
  );
}
function Single() {
  const state = useAppState();
  const now = useNow();
  const [custom, setCustom] = useState("");
  const [source, setSource] = useState("answers");
  const preps = state.applications.flatMap((a) => a.interviews.filter((i) => i.prep && isUpcoming(i, now)).map((i) => ({ a, i })));
  const pack = chosenPack(state), answers = (pack ? packAnswers(state, pack) : state.answers).filter((a) => a.category !== "reverse");
  const prep = preps.find(({ i }) => i.id === source);
  const start = (params: Record<string, string>) => `#/practice/start?${new URLSearchParams(params)}`;
  return (
    <Section title="自分で選んで練習">
      {(answers.length > 0 || preps.length > 0) && <details class="picker"><summary>質問を選ぶ</summary>
        {preps.length > 0 && <SelectField label="質問の出どころ" value={source} onValue={setSource} options={[{ value: "answers", label: pack ? pack.title : "回答帳" }, ...preps.map(({ a, i }) => ({ value: i.id, label: `${a.company} ${INTERVIEW_KINDS[i.kind]}の想定質問` }))]} />}
        <ul class="question-list">{prep
          ? prep.i.prep!.questions.map((q, n) => <li key={n}><a href={start({ q: q.question, application: prep.a.id, interview: prep.i.id })}>{q.question}</a></li>)
          : answers.map((a) => <li key={a.id}><a href={start({ answer: a.id })}>{a.question}<span class="muted">{ANSWER_CATEGORIES[a.category]}</span></a></li>)}</ul>
      </details>}
      <form class="with-button" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) go(start({ q: custom.trim() })); }}>
        <TextField label="質問を自分で書く" maxLength={400} placeholder="例：チームで意見が割れたとき、どうしましたか" value={custom} onValue={setCustom} />
        <button type="submit" disabled={!custom.trim()}>練習する</button>
      </form>
    </Section>
  );
}
function Mock({ preset }: { preset: string }) {
  const state = useAppState();
  const now = useNow();
  const { busy, error, run } = useAction();
  // An interview asked for by name is offered even when it is over, so practising again stays with the same company.
  const upcoming = state.applications.flatMap((a) => a.interviews.filter((i) => i.id === preset || a.stage !== "closed" && isUpcoming(i, now)).map((i) => ({ a, i, value: `interview:${i.id}` }))).sort((x, y) => (x.i.at || "9").localeCompare(y.i.at || "9"));
  const others = state.applications.filter((a) => a.stage !== "closed" && !upcoming.some((u) => u.a.id === a.id)).map((a) => ({ a, value: `application:${a.id}` }));
  const [target, setTarget] = useState(upcoming.some((u) => u.i.id === preset) ? `interview:${preset}` : upcoming[0]?.value ?? "");
  const [kind, setKind] = useState<InterviewKind>("first");
  const [turns, setTurns] = useState("5");
  const chosen = upcoming.find((u) => u.value === target);
  const company = chosen?.a ?? others.find((o) => o.value === target)?.a;
  const pack = chosenPack(state), able = pack && askable(packAnswers(state, pack));
  const most = able ? able.questions.length + able.closing.length : Infinity;
  const packHint = !pack ? "練習パックを選ぶと、その中の質問だけを尋ねます。" : !most ? "このパックには、面接で出せる質問がありません。" : `このパックの質問だけを尋ねます。答えに応じた掘り下げはありません。${most < Number(turns) ? `全部で${most}問です。` : ""}`;
  const start = () => run(async () => {
    const actual = chosen?.i.kind ?? kind;
    const { id, state: next } = await mutate(() => api.createPractice({
      mode: "mock", title: `${company ? `${company.company} ` : ""}${INTERVIEW_KINDS[actual]}${pack ? `（${pack.title}）` : ""}`.slice(0, 500), plannedTurns: Number(turns), packId: pack?.id,
      applicationId: company?.id, interviewId: chosen?.i.id, interviewKind: actual,
    }));
    go(`#/practice/${encodeURIComponent(id ?? next.practices.at(-1)!.id)}`);
  });
  return (
    <div class="mock-form">
      <SelectField label="相手" value={target} onValue={setTarget} options={[
        ...upcoming.map(({ a, i, value }) => ({ value, label: `${a.company} ${INTERVIEW_KINDS[i.kind]}${i.at ? ` ${formatDate(i.at)}` : ""}` })),
        ...others.map(({ a, value }) => ({ value, label: a.company })), { value: "", label: "会社を決めずに練習する" }]} />
      {!chosen && <SelectField label="面接の種類" value={kind} onValue={(next) => setKind(next as InterviewKind)} options={optionsOf(INTERVIEW_KINDS)} />}
      <PackChoice all="すべて（面接官が自由に尋ねる）" hint={packHint} />
      <Choice legend="質問の数" value={turns} onValue={setTurns} options={[{ value: "3", label: "3問（約5分）" }, { value: "5", label: "5問（約10分）" }, { value: "8", label: "8問（約15分）" }]} />
      <ErrorText text={error} />
      <div class="actions"><button type="button" class={preset ? "primary big" : "big"} disabled={busy || !most} onClick={() => void start()}><Icon name="practice" />{busy ? "準備しています" : "面接を始める"}</button></div>
    </div>
  );
}
function History({ items }: { items: Practice[] }) {
  const [all, setAll] = useState(false);
  return (
    <Section title="これまでの練習">
      <ul class="history">{(all ? items : items.slice(0, 8)).map((p) => <li key={p.id}><a href={`#/practice/${encodeURIComponent(p.id)}`}>
        <span class="muted">{formatStamp(p.updatedAt)}</span><span>{p.title}</span>
        <span class="muted">{p.mode === "mock" ? p.report ? "模擬面接・講評あり" : "模擬面接・途中" : `${p.turns.length}回`}</span>
      </a></li>)}</ul>
      {items.length > 8 && !all && <button type="button" class="quiet" onClick={() => setAll(true)}>すべて表示</button>}
    </Section>
  );
}
