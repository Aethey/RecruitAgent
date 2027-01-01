import assert from "node:assert/strict";
import { test } from "node:test";
import { Application, Interview, type State } from "../src/shared/model.ts";
import { dailyQuestion, todayItems } from "../src/web/today.ts";
import { demoState, emptyState } from "./fixtures.ts";

const now = new Date(2027, 0, 15, 10, 0);
const at = now.toISOString();
const app = (value: object) => Application.parse({ id: "a", company: "架空株式会社", createdAt: at, updatedAt: at, ...value });
const interview = (value: object) => Interview.parse({ id: "i", kind: "first", ...value });
const state = (...applications: Application[]): State => ({ ...emptyState(), applications });

test("明日の面接は、期限切れの用事より先に出す", () => {
  const items = todayItems(state(
    app({ id: "a", stage: "interviewing", interviews: [interview({ at: "2027-01-16T10:00" })] }),
    app({ id: "b", nextAction: { text: "返信する", due: "2027-01-10" } }),
  ), now);
  assert.deepEqual(items.map(i => i.kind), ["interview", "action"]);
  assert.equal(items[0].action, "面接の準備をする"); assert.equal(items[1].when, "5日超過");
});
test("終わった面接は、記録するまで振り返りを促す", () => {
  const past = { at: "2027-01-14T10:00" };
  assert.equal(todayItems(state(app({ stage: "interviewing", interviews: [interview(past)] })), now)[0].kind, "debrief");
  const written = interview({ ...past, status: "done", debrief: { asked: [], notes: "記録", at } });
  assert.equal(todayItems(state(app({ stage: "interviewing", interviews: [written] })), now).length, 0);
});
test("書類選考は10日で確認を促し、終了した応募は出さない", () => {
  const waiting = (appliedOn: string) => todayItems(state(app({ stage: "applied", appliedOn })), now).map(i => i.kind);
  assert.deepEqual(waiting("2027-01-06"), []); assert.deepEqual(waiting("2027-01-05"), ["followup"]);
  assert.deepEqual(todayItems(state(app({ stage: "closed", nextAction: { text: "返信", due: "2027-01-10" }, interviews: [interview({ at: "2027-01-16T10:00" })] })), now), []);
});
test("今日の1問は、練習していない下書きから選び、同じ日に繰り返さない", () => {
  const s: State = { ...demoState(), practices: [] }, first = dailyQuestion(s, now)!;
  assert.equal(first.answer.status, "draft"); assert.equal(first.doneToday, false);
  s.practices.push({ id: "p", mode: "single", title: "", answerId: first.answer.id, plannedTurns: 1, turns: [{ question: "q", answer: "a", seconds: 10 }], createdAt: at, updatedAt: at });
  const next = dailyQuestion(s, now)!;
  assert.notEqual(next.answer.id, first.answer.id); assert.equal(next.doneToday, true);
});
