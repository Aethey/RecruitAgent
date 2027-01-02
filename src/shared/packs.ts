// Practice packs: which questions belong to one, and what it leaves behind.
import type { Answer, Experience, Pack, Practice, State } from "./model.ts";
import { practises } from "./learning.ts";

export const packAnswers = (state: State, pack: Pack): Answer[] => { const ids = new Set(pack.answerIds); return state.answers.filter((a) => ids.has(a.id)); };
export const packExperiences = (state: State, pack: Pack): Experience[] => { const ids = new Set(pack.experienceIds); return state.experiences.filter((e) => ids.has(e.id)); };
/** The pack chosen for practice, or undefined for all questions. */
export const chosenPack = (state: State): Pack | undefined => state.packs.find((p) => p.id === state.settings.practicePackId);
/** Answered at least once, on its own or in a mock interview. */
export const wasPractised = (practices: Practice[], answer: Answer): boolean =>
  practices.some((p) => p.mode === "single" ? practises(p, answer) && p.turns.some((t) => t.answer) : p.turns.some((t) => t.answer && t.question === answer.question));

/** What goes when the pack goes: brought in by it, untouched since, and in no other pack. */
export function leavesWith(state: State, pack: Pack): { answers: Answer[]; experiences: Experience[] } {
  const added = new Set(pack.addedIds), others = state.packs.filter((p) => p.id !== pack.id);
  const elsewhere = new Set(others.flatMap((p) => [...p.answerIds, ...p.experienceIds]));
  const goes = (item: { id: string; updatedAt: string }) => added.has(item.id) && item.updatedAt === pack.importedAt && !elsewhere.has(item.id);
  return { answers: state.answers.filter(goes), experiences: state.experiences.filter(goes) };
}

const ORDER: Answer["category"][] = ["basic", "career", "experience", "technical", "other", "reverse"];
/** 「最後に質問はありますか」. Other reverse questions are the candidate's own, so an interviewer cannot ask them. */
const invites = (a: Answer) => /質問|聞きたいこと/.test(a.question);
/** What an interviewer can ask from a pack. At most one closing question. */
export function askable(answers: Answer[]): { questions: Answer[]; closing: Answer[] } {
  return { questions: answers.filter((a) => a.category !== "reverse"), closing: answers.filter((a) => a.category === "reverse" && invites(a)).slice(0, 1) };
}
/** Questions for one mock interview: a different choice each time, in the order an interview usually takes. */
export function chooseQuestions(answers: Answer[], count: number, random: () => number = Math.random): string[] {
  const { questions, closing } = askable(answers);
  // As in a free interview, a short one has no closing question, unless there is nothing else to ask.
  const last = count >= 4 || questions.length < count ? closing : [];
  const introduces = (a: Answer) => a.question.includes("自己紹介");
  const mixed = questions.map((a) => ({ a, key: introduces(a) ? -1 : random() })).sort((x, y) => x.key - y.key).map(({ a }) => a);
  return [...mixed.slice(0, count - last.length).sort((x, y) => Number(introduces(y)) - Number(introduces(x)) || ORDER.indexOf(x.category) - ORDER.indexOf(y.category)), ...last].map((a) => a.question);
}
