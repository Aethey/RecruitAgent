import assert from "node:assert/strict";
import { test } from "node:test";
import { firstAttempts, lengthRating, memoryOf, practicePlan, progressOf } from "../src/shared/learning.ts";
import { Answer, Application, type Feedback, Practice, type State } from "../src/shared/model.ts";
import { emptyState } from "./fixtures.ts";

const now = new Date(2027, 0, 20, 21, 0);
const day = (n: number, hour = 20) => new Date(2027, 0, 20 + n, hour).toISOString();
type Rating = Feedback["scores"]["conclusion"];
const turn = (n: number, conclusion: Rating, extra = {}, hour = 20) => ({
  question: "q", answer: `${n}日の回答`, seconds: 50, at: day(n, hour), ...extra,
  feedback: { headline: "", scores: { conclusion, specificity: "fair", length: "good", japanese: "good" }, good: [], improve: [], phrases: [], improved: "", followUp: "" },
});
const answer = (id: string, category = "basic") => Answer.parse({ id, category, question: id, updatedAt: day(-30) });
const practice = (answerId: string, turns: object[]) => Practice.parse({ id: `p-${answerId}`, mode: "single", answerId, turns, createdAt: day(-30), updatedAt: day(0) });
const state = (answers: Answer[], practices: Practice[], interviewAt?: string): State => ({
  ...emptyState(), answers, practices,
  applications: interviewAt ? [Application.parse({ id: "a", company: "架空", stage: "interviewing", interviews: [{ id: "i", kind: "first", at: interviewAt }], createdAt: day(-9), updatedAt: day(-9) })] : [],
});

test("その日の最初の回答だけを、覚えているかの判断に使う", () => {
  const p = practice("q", [turn(-2, "poor", {}, 20), turn(-2, "good", {}, 21), turn(0, "fair")]);
  assert.deepEqual(firstAttempts([p], "q").map(a => a.turn.feedback!.scores.conclusion), ["poor", "fair"]);
});
test("できるほど間隔が延び、別の日に3回で定着し、詰まると一段だけ戻る", () => {
  const q = answer("q"), memory = (...turns: object[]) => memoryOf(q, state([q], [practice("q", turns)]), now);
  assert.equal(memoryOf(q, state([q], []), now).status, "new");
  assert.equal(memory(turn(0, "good")).overdue, -2);
  const settled = memory(turn(-6, "good"), turn(-4, "good"), turn(0, "good"));
  assert.deepEqual([settled.status, settled.streak, settled.overdue], ["settled", 3, -7]);
  const slipped = memory(turn(-6, "good"), turn(-4, "good"), turn(-1, "good"), turn(0, "poor"));
  assert.deepEqual([slipped.status, slipped.streak, slipped.overdue], ["learning", 2, -1]);
  assert.equal(memory(turn(0, "good", { peeked: true })).streak, 0, "要点を見た回答は、思い出せた回数に入れない");
});
test("面接が近いと、本番までの日数に合わせて間隔を縮める", () => {
  const q = answer("q"), p = practice("q", [turn(-6, "good"), turn(-4, "good"), turn(0, "good")]);
  const wait = (at: string) => -memoryOf(q, state([q], [p], at), now).overdue;
  assert.equal(wait("2027-01-30T10:00"), 3); assert.equal(wait("2027-01-22T10:00"), 1); assert.equal(wait("2027-04-30T10:00"), 7);
});
test("今日の練習は3問までで、復習を新しい質問より先に出す", () => {
  const answers = ["new1", "due", "waiting", "new2", "new3"].map(id => answer(id));
  const practices = [practice("due", [turn(-3, "poor")]), practice("waiting", [turn(-1, "good")])];
  const plan = practicePlan(state([...answers, answer("ask", "reverse")], practices), now);
  assert.deepEqual(plan.items.map(i => [i.answer.id, i.reason]), [["due", "review"], ["new1", "new"], ["new2", "new"]]);
  const later = practicePlan(state(answers, [practice("due", [turn(0, "good")]), practice("waiting", [turn(-1, "good")])]), now);
  assert.equal(later.doneToday, 1); assert.equal(later.items.length, 2);
});
test("進歩は、同じ質問の初回と最新を、助けを借りる前の回答で比べる", () => {
  const s = state([answer("a"), answer("b"), answer("c")], [
    practice("a", [turn(-5, "poor"), turn(-5, "good", {}, 21), turn(0, "good")]), practice("b", [turn(0, "good")]),
    practice("c", [turn(-5, "fair"), turn(0, "good", { peeked: true })]),
  ]);
  const progress = progressOf(s, now);
  assert.deepEqual(progress.comparisons.map(c => c.answer.id), ["a"]);
  assert.deepEqual(progress.dimensions[0], { key: "conclusion", before: 0, now: 1 });
});
test("長さは計測値で決め、文字入力は字数から見積もる", () => {
  assert.deepEqual([48, 80, 22].map(seconds => lengthRating("回答", seconds, 60)), ["good", "fair", "poor"]);
  assert.equal(lengthRating("あ".repeat(300), 0, 60), "good"); assert.equal(lengthRating("あ".repeat(100), 0, 60), "poor");
});
