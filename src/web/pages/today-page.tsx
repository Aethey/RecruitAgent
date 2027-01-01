import { useState } from "preact/hooks";
import { ANSWER_CATEGORIES } from "../../shared/model.ts";
import { CaptureBox } from "../capture.tsx";
import { daysFrom, duration, formatDate, relativeDay, toDate, weekday } from "../dates.ts";
import { Icon } from "../icons.tsx";
import { openDialog, useAppState, useNow, useStore } from "../store.ts";
import { dailyQuestion, horizon, setupSteps, todayItems, upcomingInterviews, type DailyQuestion, type HorizonDay, type TodayItem } from "../today.ts";
import { INTERVIEW_KINDS } from "../../shared/model.ts";

const SHOWN = 6;
const practiceHref = (daily: DailyQuestion) => `#/practice/start?answer=${encodeURIComponent(daily.answer.id)}`;

export function TodayPage() {
  const state = useAppState();
  const { ai } = useStore();
  const now = useNow();
  const [all, setAll] = useState(false);
  const steps = setupSteps(state, ai?.connected ?? true);
  const daily = dailyQuestion(state, now);
  const items = todayItems(state, now);
  const upcoming = upcomingInterviews(state, now);
  const days = horizon(state, now);
  const empty = state.applications.length === 0;
  // Answers can be practised before the first posting arrives.
  const starting = empty && (!daily || steps.some((step) => step.id !== "posting" && !step.done));
  // Only something that matters within days takes the top; otherwise today's question does.
  const top = items[0] && (items[0].rank >= 44 || !daily || daily.doneToday) ? items[0] : null;
  const rest = top ? items.slice(1) : items;
  const heading = `${now.getMonth() + 1}月${now.getDate()}日（${weekday(now)}）`;

  if (starting) return (
    <div class="page today">
      <h1>{heading}</h1>
      <Setup steps={steps} />
    </div>
  );
  return (
    <div class="page today">
      <h1>{heading}</h1>
      {top ? <Focus item={top} /> : daily ? <FocusQuestion daily={daily} /> : <p class="lead">急ぎの用事はありません。</p>}
      {days.some((day) => day.interviews || day.dues) && <Horizon days={days} />}
      {empty && <Setup steps={steps} compact />}
      <div class="today-columns">
        <div>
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
        </div>
        <div class="today-side">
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
          {top && daily && <section class="daily">
            <h2>{daily.doneToday ? "もう1問練習する" : "今日の1問"}</h2>
            <p class="daily-question">{daily.answer.question}</p>
            <p class="muted">{ANSWER_CATEGORIES[daily.answer.category]}・目安{duration(daily.answer.targetSeconds)}・{daily.lastDay ? `前回 ${formatDate(daily.lastDay)}` : "まだ練習していません"}</p>
            <a class="button" href={practiceHref(daily)}><Icon name="practice" />声に出して答える</a>
          </section>}
          {!empty && <section><h2>貼り付けて登録</h2><CaptureBox compact /></section>}
        </div>
      </div>
      {!empty && steps.some((step) => !step.done) && <Setup steps={steps} compact />}
    </div>
  );
}
function Focus({ item }: { item: TodayItem }) {
  return (
    <section class="focus" aria-label="いちばん先にすること">
      <p class="focus-when">{item.when}</p>
      <h2>{item.title}</h2>
      <p>{item.detail}</p>
      <a class="button" href={item.href}>{item.action}</a>
    </section>
  );
}
function FocusQuestion({ daily }: { daily: DailyQuestion }) {
  return (
    <section class="focus" aria-label="いちばん先にすること">
      <p class="focus-when">今日の1問</p>
      <h2>{daily.answer.question}</h2>
      <p>急ぎの用事はありません。{duration(daily.answer.targetSeconds)}を目安に、結論から話してみましょう。</p>
      <a class="button" href={practiceHref(daily)}><Icon name="practice" />声に出して答える</a>
    </section>
  );
}
function Horizon({ days }: { days: HorizonDay[] }) {
  const label = days.filter((d) => d.interviews || d.dues).map((d) => `${formatDate(d.day)} ${[d.interviews && `面接${d.interviews}件`, d.dues && `期限${d.dues}件`].filter(Boolean).join("、")}`).join("。");
  return (
    <div class="horizon-wrap">
      <div class="horizon" role="img" aria-label={`2週間の予定。${label}`}>
        {days.map((day, index) => <div key={day.day} class={`day ${index === 0 ? "now" : ""} ${[0, 6].includes(day.date.getDay()) ? "off" : ""}`}>
          <span class="day-marks">{day.interviews > 0 && <i class="dot-interview" />}{day.dues > 0 && <i class="dot-due" />}</span>
          <span class="day-number">{day.date.getDate()}</span>
          <span class="day-name">{weekday(day.date)}</span>
        </div>)}
      </div>
      <p class="horizon-key" aria-hidden="true"><span><i class="dot-interview" />面接</span><span><i class="dot-due" />期限</span></p>
    </div>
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
    <section class="setup">
      <h2>{compact ? "次の準備" : "最初に3つだけ用意します"}</h2>
      <ol>{visible.map((step) => <li key={step.id} class={step.done ? "done" : step.id === next ? "next" : ""}>
        <span class="setup-state">{step.done && <Icon name="check" />}<span class="visually-hidden">{step.done ? "完了" : "未完了"}</span></span>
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
