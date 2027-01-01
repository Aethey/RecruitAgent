// What to do next, decided from the data alone. Pure: (state, now) in, plain values out.
import { INTERVIEW_KINDS, type Answer, type Application, type Interview, type State } from "../shared/model.ts";
import { addDays, daysFrom, formatDate, localDay, relativeDay, toDate } from "./dates.ts";
import { isPast, isPractised, isUpcoming, needsDebrief, nextInterview } from "./pipeline.ts";

export type TodayItem = {
  id: string;
  kind: "interview" | "debrief" | "action" | "followup" | "decide" | "resume";
  /** Higher comes first. */
  rank: number;
  /** Short time label: 今日, あと3日, 2日超過 */
  when: string;
  late: boolean;
  title: string;
  detail: string;
  /** Label and target of the one button. */
  action: string;
  href: string;
};
export const WAITING_DAYS = 10;
const DEBRIEF_WINDOW = 30;

const applicationHref = (a: Application, rest = "") => `#/applications/${encodeURIComponent(a.id)}${rest}`;

function interviewItem(a: Application, interview: Interview, state: State, now: Date): TodayItem {
  const date = toDate(interview.at);
  const days = date ? daysFrom(now, date) : null;
  const practised = isPractised(interview, state.practices);
  const near = days !== null && days <= 1 ? 100 : days !== null && days <= 3 ? 85 : days !== null && days <= 7 ? 62 : 42;
  const ready = Boolean(interview.prep) && practised;
  const page = applicationHref(a, `/interviews/${encodeURIComponent(interview.id)}`);
  const next = !interview.prep
    ? { detail: "準備シートがまだありません。想定質問と自己紹介を先に用意します。", action: "面接の準備をする", href: page }
    : !practised
      ? { detail: "準備シートはできています。声に出す練習がまだです。", action: "模擬面接を始める", href: `#/practice?interview=${encodeURIComponent(interview.id)}` }
      : { detail: "準備も練習も済んでいます。直前に準備シートを見直しましょう。", action: "準備シートを見る", href: page };
  return {
    id: `interview:${interview.id}`, kind: "interview", late: false,
    // A prepared interview only needs the top place when it is today or tomorrow.
    rank: ready && near < 100 ? near - 30 : near,
    when: days === null ? "日程未定" : relativeDay(days),
    title: `${a.company} ${INTERVIEW_KINDS[interview.kind]}${interview.at ? ` ${formatDate(interview.at)}` : ""}`,
    ...next,
  };
}

/** Everything worth doing, most important first. */
export function todayItems(state: State, now: Date): TodayItem[] {
  const items: TodayItem[] = [];
  const review = state.profile.review;
  const urgent = review?.issues.filter((issue, index) => issue.priority === "high" && !review.resolved.includes(index)).length ?? 0;
  if (urgent) items.push({
    // Below anything with a date: it improves every later application, but nobody is waiting for it.
    id: "resume", kind: "resume", late: false, rank: 43, when: "応募前に",
    title: "職務経歴書を直す", detail: `先に直したい指摘が${urgent}件残っています。`, action: "指摘を見る", href: "#/me",
  });
  for (const a of state.applications) {
    for (const interview of a.interviews) {
      const date = toDate(interview.at);
      if (needsDebrief(interview, now) && (!date || daysFrom(now, date) >= -DEBRIEF_WINDOW)) {
        const days = date ? daysFrom(now, date) : 0;
        items.push({
          id: `debrief:${interview.id}`, kind: "debrief", late: false, rank: days >= -3 ? 90 : 58,
          when: date ? relativeDay(days) : "終了",
          title: `${a.company} ${INTERVIEW_KINDS[interview.kind]}の振り返り`,
          detail: "聞かれた質問を覚えているうちに残しておくと、次の面接の準備に使えます。",
          action: "振り返りを書く", href: applicationHref(a, `/interviews/${encodeURIComponent(interview.id)}?do=debrief`),
        });
      }
    }
    if (a.stage === "closed") continue;
    for (const interview of a.interviews) if (isUpcoming(interview, now)) items.push(interviewItem(a, interview, state, now));

    const due = a.nextAction.text ? toDate(a.nextAction.due) : null;
    const dueIn = due ? daysFrom(now, due) : null;
    if (a.nextAction.text && (dueIn === null || dueIn <= 3)) items.push({
      id: `action:${a.id}`, kind: "action", late: dueIn !== null && dueIn < 0,
      rank: dueIn === null ? 30 : dueIn < 0 ? 82 : dueIn === 0 ? 80 : 48,
      when: dueIn === null ? "期限なし" : dueIn < 0 ? `${-dueIn}日超過` : relativeDay(dueIn),
      title: a.nextAction.text, detail: [a.company, a.role].filter(Boolean).join("　"),
      action: "開く", href: applicationHref(a),
    });
    if (a.nextAction.text) continue; // The user already decided what comes next here.

    const sent = a.stage === "applied" ? toDate(a.appliedOn) : null;
    if (sent && !a.interviews.some((i) => isUpcoming(i, now)) && daysFrom(now, sent) <= -WAITING_DAYS) items.push({
      id: `followup:${a.id}`, kind: "followup", late: false, rank: 55,
      when: `${-daysFrom(now, sent)}日経過`,
      title: `${a.company}に選考状況を確認する`,
      detail: `${formatDate(a.appliedOn)}の応募から返事がありません。短い確認メールを送って問題ない時期です。`,
      action: "確認メールを作る", href: applicationHref(a, "/mail?purpose=followup"),
    });
    if (a.stage === "interested") {
      const age = -daysFrom(now, new Date(a.createdAt));
      items.push({
        id: `decide:${a.id}`, kind: "decide", late: false, rank: age >= 3 ? 50 : 44,
        when: age <= 0 ? "今日追加" : `検討${age}日`,
        title: `${a.company}に応募するか決める`,
        detail: a.analysis ? a.analysis.reason : "求人との相性をまだ確認していません。",
        action: a.analysis ? "相性を見て決める" : "相性を確認する", href: applicationHref(a, "/fit"),
      });
    }
  }
  return items.sort((x, y) => y.rank - x.rank || x.id.localeCompare(y.id));
}

const CATEGORY_ORDER: Answer["category"][] = ["basic", "career", "experience", "technical", "other"];
export type DailyQuestion = { answer: Answer; lastDay: string; doneToday: boolean };

/** One question a day: never practised first, then the longest ago; drafts and standard questions win ties. */
export function dailyQuestion(state: State, now: Date): DailyQuestion | null {
  const last = new Map<string, string>();
  for (const practice of state.practices) {
    if (!practice.answerId || !practice.turns.some((turn) => turn.answer)) continue;
    const day = localDay(new Date(practice.updatedAt));
    if (day > (last.get(practice.answerId) ?? "")) last.set(practice.answerId, day);
  }
  const today = localDay(now);
  const doneToday = [...last.values()].includes(today);
  const order = (answer: Answer) => [
    last.get(answer.id) ?? "", answer.status === "draft" ? "0" : "1", String(CATEGORY_ORDER.indexOf(answer.category)),
  ].join("|");
  const answer = state.answers
    .filter((a) => a.category !== "reverse" && last.get(a.id) !== today)
    .sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0))[0];
  return answer ? { answer, lastDay: last.get(answer.id) ?? "", doneToday } : null;
}

export type HorizonDay = { date: Date; day: string; interviews: number; dues: number };
/** The next two weeks, one entry per day. */
export function horizon(state: State, now: Date, length = 14): HorizonDay[] {
  const open = state.applications.filter((a) => a.stage !== "closed");
  return Array.from({ length }, (_, index) => {
    const date = addDays(now, index);
    const day = localDay(date);
    return {
      date, day,
      interviews: open.flatMap((a) => a.interviews).filter((i) => i.status === "planned" && i.at.startsWith(day) && !isPast(i, now)).length,
      dues: open.filter((a) => a.nextAction.text && a.nextAction.due === day).length,
    };
  });
}
export type Upcoming = { application: Application; interview: Interview };
export const upcomingInterviews = (state: State, now: Date): Upcoming[] => state.applications
  .filter((a) => a.stage !== "closed")
  .flatMap((application) => { const interview = nextInterview(application, now); return interview?.at ? [{ application, interview }] : []; })
  .sort((a, b) => a.interview.at.localeCompare(b.interview.at));

export type SetupStep = { id: "ai" | "resume" | "posting"; done: boolean };
export const setupSteps = (state: State, connected: boolean): SetupStep[] => [
  { id: "ai", done: connected },
  { id: "resume", done: Boolean(state.profile.resumeText) },
  { id: "posting", done: state.applications.length > 0 },
];
