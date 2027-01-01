// The practice method: recall aloud without notes, fix one thing, come back after a gap.
// Everything is derived from the practice records, so nothing extra has to be kept in step.
import type { Answer, Feedback, Interview, Practice, State, Turn } from "./model.ts";

const DAY = 86_400_000;
/** Days until the next try, by how many times in a row it went well on separate days. */
export const GAPS = [1, 2, 4, 7, 14] as const;
/** Recalled well on this many separate days: 定着. */
export const SETTLED = 3;
/** Questions suggested per day: about five minutes, so that it can be kept up. */
export const DAILY_QUESTIONS = 3;
export const DIMENSIONS = { conclusion: "結論が先", specificity: "具体的", length: "長さ", japanese: "話し方" } as const;
export type Dimension = keyof typeof DIMENSIONS;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
/** Whole calendar days from a to b; rounding absorbs daylight saving. */
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Measured, not judged: the model rates the same length differently from one time to the next. 300 characters take about a minute. */
export function lengthRating(answer: string, seconds: number, target: number): Feedback["scores"]["length"] {
  const ratio = (seconds || answer.replace(/\s/g, "").length / 5) / target;
  return ratio >= 0.7 && ratio <= 1.2 ? "good" : ratio >= 0.5 && ratio <= 1.5 ? "fair" : "poor";
}

export type Attempt = { practiceId: string; turn: Turn; index: number; at: Date };
/**
 * The first answer of each day, oldest first. Later tries on the same day follow
 * feedback and a sample answer, so they show what was just read, not what stayed.
 */
export function firstAttempts(practices: Practice[], answerId: string): Attempt[] {
  const all = practices.filter((p) => p.mode === "single" && p.answerId === answerId)
    .flatMap((p) => p.turns.map((turn, index) => ({ practiceId: p.id, turn, index, at: new Date(turn.at || p.createdAt) })))
    .filter((a) => a.turn.answer && !Number.isNaN(a.at.getTime()))
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.index - b.index);
  return all.filter((a, i) => i === 0 || daysBetween(all[i - 1].at, a.at) > 0);
}
export const wentWell = (turn: Turn) => {
  const s = turn.feedback?.scores;
  return !turn.peeked && !!s && s.conclusion === "good" && Object.values(s).every((rating) => rating !== "poor");
};

/** Days to the nearest planned interview, or null. */
export function daysToInterview(state: State, now: Date): number | null {
  const days = state.applications.filter((a) => a.stage !== "closed")
    .flatMap((a) => a.interviews.filter((i: Interview) => i.status === "planned" && i.at))
    .map((i) => new Date(i.at.length === 10 ? `${i.at}T00:00` : i.at))
    .filter((date) => date >= startOfDay(now)).map((date) => daysBetween(now, date));
  return days.length ? Math.min(...days) : null;
}

export type Memory = {
  status: "new" | "learning" | "settled";
  /** Good recalls in a row, each on its own day. */
  streak: number;
  /** Separate days on which it was answered. */
  days: number;
  last: Date | null;
  /** Day to try again; null before the first try. */
  due: Date | null;
  /** Whole days past the due day; negative while waiting. */
  overdue: number;
};
export function memoryOf(answer: Answer, state: State, now: Date, interviewIn = daysToInterview(state, now)): Memory {
  const attempts = firstAttempts(state.practices, answer.id), last = attempts.at(-1)?.at ?? null;
  // One slip costs one step: the earlier practice is not lost.
  const streak = attempts.reduce((n, a) => wentWell(a.turn) ? n + 1 : Math.max(0, Math.min(n, SETTLED) - 1), 0);
  if (!last) return { status: "new", streak: 0, days: 0, last, due: null, overdue: 0 };
  const slipped = !wentWell(attempts.at(-1)!.turn);
  const step = slipped ? 1 : GAPS[Math.min(streak, GAPS.length - 1)];
  // With a date to aim at, the useful gap is about a third of the time that remains.
  const fromLast = interviewIn === null ? null : interviewIn + daysBetween(last, now);
  const due = addDays(last, fromLast === null ? step : Math.min(step, Math.max(1, Math.round(fromLast * 0.3))));
  return { status: streak >= SETTLED ? "settled" : "learning", streak, days: attempts.length, last, due, overdue: daysBetween(due, now) };
}

export type PlanItem = { answer: Answer; memory: Memory; reason: "review" | "new" };
export type Plan = { items: PlanItem[]; doneToday: number; /** Due beyond today's suggestion. */ waiting: number };
const CATEGORY_ORDER: Answer["category"][] = ["basic", "career", "experience", "technical", "other"];
/** Today's few questions: what is due first, then something new. Reverse questions are asked, not recalled. */
export function practicePlan(state: State, now: Date): Plan {
  const interviewIn = daysToInterview(state, now);
  const all = state.answers.filter((a) => a.category !== "reverse").map((answer) => ({ answer, memory: memoryOf(answer, state, now, interviewIn) }));
  const doneToday = all.filter(({ memory }) => memory.last && daysBetween(memory.last, now) === 0).length;
  const due = all.filter(({ memory }) => memory.due && memory.overdue >= 0)
    .sort((a, b) => a.memory.streak - b.memory.streak || b.memory.overdue - a.memory.overdue);
  const fresh = all.filter(({ memory }) => memory.status === "new")
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.answer.category) - CATEGORY_ORDER.indexOf(b.answer.category));
  const room = Math.max(0, DAILY_QUESTIONS - doneToday);
  const items = [...due.map((x) => ({ ...x, reason: "review" as const })), ...fresh.map((x) => ({ ...x, reason: "new" as const }))].slice(0, room);
  return { items, doneToday, waiting: due.length - items.filter((i) => i.reason === "review").length };
}

export type Comparison = { answer: Answer; first: Attempt; latest: Attempt; days: number };
export type Progress = {
  counts: Record<Memory["status"], number>;
  /** Questions answered on two or more days, most recently practised first. */
  comparisons: Comparison[];
  /** Over those questions: how many were good at the first try and are good now. */
  dimensions: { key: Dimension; before: number; now: number }[];
};
/** Compares like with like: the same questions, first answer of the day, before any help. */
export function progressOf(state: State, now: Date): Progress {
  const interviewIn = daysToInterview(state, now), counts = { new: 0, learning: 0, settled: 0 }, comparisons: Comparison[] = [];
  for (const answer of state.answers) {
    if (answer.category === "reverse") continue;
    counts[memoryOf(answer, state, now, interviewIn).status]++;
    const rated = firstAttempts(state.practices, answer.id).filter((a) => a.turn.feedback && !a.turn.peeked);
    if (rated.length >= 2) comparisons.push({ answer, first: rated[0], latest: rated.at(-1)!, days: rated.length });
  }
  comparisons.sort((a, b) => b.latest.at.getTime() - a.latest.at.getTime());
  const good = (turn: Turn, key: keyof Feedback["scores"]) => turn.feedback?.scores[key] === "good";
  return { counts, comparisons, dimensions: (Object.keys(DIMENSIONS) as Dimension[]).map((key) => ({
    key, before: comparisons.filter((c) => good(c.first.turn, key)).length, now: comparisons.filter((c) => good(c.latest.turn, key)).length,
  })) };
}
