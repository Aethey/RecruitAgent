import { useState } from "preact/hooks";
import { INTERVIEW_KINDS, type Application } from "../../shared/model.ts";
import { progressOf } from "../../shared/learning.ts";
import { CaptureBox } from "../capture.tsx";
import { clock, daysFrom, duration, formatDate, hasTime, relativeDay, toDate, weekday } from "../dates.ts";
import { Companion, useNewForm } from "../companion.tsx";
import { Icon } from "../icons.tsx";
import { practiceHref, SetLine, TodaySet, usePlan, why } from "../learning.tsx";
import { PackNote } from "../packs.tsx";
import { ACTIVE_STAGES, bySoonest } from "../pipeline.ts";
import { openDialog, useAppState, useNow, useStore } from "../store.ts";
import { Flow, signalOf, Strand } from "../strand.tsx";
import { horizon, setupSteps, todayItems, upcomingInterviews, type HorizonDay, type TodayItem } from "../today.ts";

const SHOWN = 6, LINES = 4;

export function TodayPage() {
  const state = useAppState();
  const { ai } = useStore();
  const now = useNow();
  const form = useNewForm();
  const [all, setAll] = useState(false);
  const steps = setupSteps(state, ai?.connected ?? true);
  const plan = usePlan();
  const items = todayItems(state, now);
  const upcoming = upcomingInterviews(state, now);
  const days = horizon(state, now);
  const empty = state.applications.length === 0;
  // Answers can be practised before the first posting arrives.
  const starting = empty && (!plan.total || steps.some((step) => step.id !== "posting" && !step.done));
  // Only something that matters within days takes the top; otherwise today's questions do.
  const top = items[0] && (items[0].rank >= 44 || !plan.items.length) ? items[0] : null;
  const rest = top ? items.slice(1) : items;
  const heading = `${now.getMonth() + 1}月${now.getDate()}日（${weekday(now)}）`;
  const cat = <Companion form={form} />;

  if (starting) return (
    <div class="today">
      <div class="hero first">{cat}
        <div class="hero-text"><h1 class="date">{heading}</h1><Setup steps={steps} /></div>
      </div>
    </div>
  );
  const active = ACTIVE_STAGES.flatMap((stage) => state.applications.filter((a) => a.stage === stage)).sort(bySoonest(now));
  const changed = progressOf(state, now).comparisons.length > 0;
  return (
    <div class="today">
      <div class="hero">{cat}
        <div class="hero-text">
          <h1 class="date">{heading}</h1>
          {top ? <Focus item={top} /> : plan.items[0] ? <FocusQuestion plan={plan} /> : <section class="focus"><h2 class="huge">急ぎの用事はありません</h2></section>}
          {active.length > 0 && <Companies list={active} now={now} />}
          {top && <section class="today-practice" aria-label="今日の練習"><TodaySet />{changed && <a class="text-link" href="#/practice?to=progress">はじめの回答と比べる</a>}</section>}
        </div>
      </div>
      <div class="today-more">
        {empty && <Setup steps={steps} compact />}
        {days.some((day) => day.interviews || day.dues) && <Horizon days={days} />}
        <div class="today-columns">
          <section>
            <h2>このあと</h2>
            {rest.length === 0 ? <p class="muted">ほかにすることはありません。</p> : <ul class="todo">
              {(all ? rest : rest.slice(0, SHOWN)).map((item) => <li key={item.id}>
                <a href={item.href}>
                  <span class={item.late ? "todo-when late" : "todo-when"}>{item.when}</span>
                  <span class="todo-text"><strong>{item.title}</strong><span>{item.detail}</span></span>
                  <span class="todo-action">{item.action}<Icon name="chevron" size={16} /></span>
                </a>
              </li>)}
            </ul>}
            {rest.length > SHOWN && !all && <button type="button" class="quiet" onClick={() => setAll(true)}>残り{rest.length - SHOWN}件も表示</button>}
          </section>
          <div class="today-side">
            {!top && plan.items[0] && <section><h2>今日の練習</h2><TodaySet skipFirst />{changed && <a class="text-link" href="#/practice?to=progress">はじめの回答と比べる</a>}</section>}
            {upcoming.length > 0 && <section>
              <h2>面接の予定</h2>
              <ul class="schedule">{upcoming.map(({ application, interview }) => <li key={interview.id}>
                <a href={`#/applications/${encodeURIComponent(application.id)}/interviews/${encodeURIComponent(interview.id)}`}>
                  <span class="schedule-date">{formatDate(interview.at)}</span>
                  <span>{application.company}　{INTERVIEW_KINDS[interview.kind]}</span>
                  <span class="muted">{relativeDay(daysFrom(now, toDate(interview.at)!))}</span>
                </a>
              </li>)}</ul>
            </section>}
            {!empty && <section><h2>貼り付けて登録</h2><CaptureBox compact /></section>}
          </div>
        </div>
        {!empty && steps.some((step) => !step.done) && <Setup steps={steps} compact />}
      </div>
    </div>
  );
}
function Focus({ item }: { item: TodayItem }) {
  const { applications } = useAppState();
  // An interview with a time is announced by that time, the rest by how near it is.
  const found = item.kind === "interview" || item.kind === "debrief" ? applications.flatMap((a) => a.interviews.map((i) => ({ a, i }))).find(({ i }) => item.id === `${item.kind}:${i.id}`) : undefined;
  const date = found && item.kind === "interview" && hasTime(found.i.at) ? toDate(found.i.at) : null;
  return (
    <section class="focus" aria-label="いちばん先にすること">
      <p class="huge">{item.when}{date && <> <span class="nowrap">{clock(date.getHours() * 60 + date.getMinutes())}</span></>}</p>
      <h2>{found ? <>{found.a.company}　<span class="nowrap">{INTERVIEW_KINDS[found.i.kind]}{item.kind === "debrief" && "の振り返り"}</span></> : item.title}</h2>
      <p>{found && date && daysFrom(new Date(), date) > 1 ? `${formatDate(found.i.at)}。` : ""}{item.detail}</p>
      <div class="focus-go"><a class="button primary big" href={item.href}>{item.action}</a><Flow /></div>
    </section>
  );
}
function FocusQuestion({ plan }: { plan: ReturnType<typeof usePlan> }) {
  const item = plan.items[0]!;
  return (
    <section class="focus" aria-label="いちばん先にすること">
      <p class="set-head"><strong>今日の{plan.total}問</strong><SetLine done={plan.doneToday} total={plan.total} /><span>{plan.doneToday} / {plan.total}</span></p>
      <h2 class={item.answer.question.length > 34 ? "asks long" : "asks"}>{item.answer.question}</h2>
      <p>{why(item, plan.now)}。{duration(item.answer.targetSeconds)}を目安に、見ないで答えてみましょう。</p>
      <div class="focus-go"><a class="button primary big" href={practiceHref(item.answer)}><Icon name="practice" />声に出して答える</a><Flow /></div>
      <PackNote />
    </section>
  );
}
/** Every open application as one line; the shape and the words both come from its real state. */
function Companies({ list, now }: { list: Application[]; now: Date }) {
  return (
    <section class="companies" aria-label="応募中の会社">
      <ul>{list.slice(0, LINES).map((a) => { const signal = signalOf(a, now); return <li key={a.id}>
        <a href={`#/applications/${encodeURIComponent(a.id)}`}><strong>{a.company}</strong><span>{signal.text}</span><Strand signal={signal} /></a>
      </li>; })}</ul>
      {list.length > LINES && <a class="text-link" href="#/applications">ほか{list.length - LINES}社も見る</a>}
    </section>
  );
}
function Horizon({ days }: { days: HorizonDay[] }) {
  const label = days.filter((d) => d.interviews || d.dues).map((d) => `${formatDate(d.day)} ${[d.interviews && `面接${d.interviews}件`, d.dues && `期限${d.dues}件`].filter(Boolean).join("、")}`).join("。");
  return (
    <section class="horizon-wrap">
      <h2>2週間</h2>
      <div class="horizon" role="img" aria-label={`2週間の予定。${label}`}>
        {days.map((day, index) => <div key={day.day} class={`day ${index === 0 ? "now" : ""} ${[0, 6].includes(day.date.getDay()) ? "off" : ""}`}>
          <span class="day-number">{day.date.getDate()}</span>
          <span class="day-name">{weekday(day.date)}</span>
          <span class="day-marks">{day.interviews > 0 && <i class="dot-interview" />}{day.dues > 0 && <i class="dot-due" />}</span>
        </div>)}
      </div>
      <p class="horizon-key" aria-hidden="true"><span><i class="dot-interview" />面接</span><span><i class="dot-due" />期限</span></p>
    </section>
  );
}
function Setup({ steps, compact }: { steps: { id: "ai" | "resume" | "posting"; done: boolean }[]; compact?: boolean }) {
  const next = steps.find((step) => !step.done)?.id;
  const TEXT = {
    ai: { title: "AIを接続する", body: "求人の読み取りや回答へのフィードバックに使います。1分ほどで終わります。" },
    resume: { title: "職務経歴書を読み込む", body: "WordかPDFのままで大丈夫です。相性の確認も書類の下書きも、ここに書かれた事実をもとにします。" },
    posting: { title: "気になる求人を1件貼り付ける", body: "URLでも本文でもかまいません。応募するかどうかの判断材料をまとめます。" },
  };
  const visible = compact ? steps.filter((step) => !step.done) : steps;
  return (
    <section class={compact ? "setup" : "setup full"}>
      <h2>{compact ? "次の準備" : <>最初に、<span class="nowrap">3つだけ。</span></>}</h2>
      <ol>{visible.map((step) => <li key={step.id} class={step.done ? "done" : step.id === next ? "next" : ""}>
        <span class="setup-state">{step.done && <Icon name="check" size={16} />}<span class="visually-hidden">{step.done ? "完了" : "未完了"}</span></span>
        <div>
          <h3>{TEXT[step.id].title}</h3>
          {!step.done && <p>{TEXT[step.id].body}</p>}
          {!step.done && (step.id === "ai" ? <button type="button" class={next === "ai" ? "primary" : ""} onClick={() => openDialog("connect")}>接続する</button>
            : step.id === "resume" ? <a class={next === "resume" ? "button primary" : "button"} href="#/me">ファイルを選ぶ</a>
            : next === "posting" ? <CaptureBox /> : <button type="button" onClick={() => openDialog("manual")}>自分で入力する</button>)}
        </div>
      </li>)}</ol>
    </section>
  );
}
