// Practice pack files: checks one, says what it would do, and does it.
import type { z } from "zod";
import { Answer, Experience, PackFile, type PackPreview, type State } from "../shared/model.ts";
import { leavesWith } from "../shared/packs.ts";
import { AppError } from "./errors.ts";
import { findPack, newId, timestamp } from "./records.ts";

const TYPES: Record<string, string> = { string: "文字列", number: "数値", int: "整数", array: "配列", object: "オブジェクト" };
/** `answers[2].category（3番目）：…` */
function explain(issue: z.core.$ZodIssue, file: unknown): string {
  const path = issue.path.reduce<string>((text, key) => typeof key === "number" ? `${text}[${key}]` : text ? `${text}.${String(key)}` : String(key), "");
  const index = issue.path.find(key => typeof key === "number");
  const value = issue.path.reduce<unknown>((at, key) => (at as Record<PropertyKey, unknown> | undefined)?.[key], file);
  const unit = issue.code === "too_big" || issue.code === "too_small" ? { string: "文字", array: "件" }[issue.origin as string] ?? "" : "";
  const reason = value === undefined ? "必須の項目がありません"
    : issue.code === "invalid_type" ? `${TYPES[issue.expected] ?? issue.expected}で書いてください`
    : issue.code === "invalid_value" ? `${issue.values.map(v => JSON.stringify(v)).join("、")} のどれかにしてください`.replace(/^("[^"]*"|\d+) のどれか/, "$1 ")
    : issue.code === "too_big" ? `${issue.maximum}${unit}までです`
    : issue.code === "too_small" ? value === "" || unit === "文字" ? "空にできません" : `${issue.minimum}${unit}以上にしてください`
    : "形式が正しくありません";
  return `${path || "ファイル全体"}${index === undefined ? "" : `（${index + 1}番目）`}：${reason}`;
}
/** The checked file, or an error that names the fields to correct. */
export function readPack(data: Buffer): PackFile {
  let value: unknown;
  try { value = JSON.parse(data.toString("utf8").replace(/^\uFEFF/, "")); }
  catch { throw new AppError(400, "JSONとして読み取れません。ファイルの中身が { で始まり } で終わる JSON だけになっているか、確かめてください。"); }
  const parsed = PackFile.safeParse(value);
  if (parsed.success) return parsed.data;
  const { issues } = parsed.error, shown = issues.slice(0, 5).map(issue => explain(issue, value));
  throw new AppError(400, `取り込めない項目があります。\n${shown.join("\n")}${issues.length > shown.length ? `\nほか${issues.length - shown.length}件` : ""}`);
}

const key = (text: string) => text.trim();
/** Pairs each item of the file with the one that is already there. Repeats within the file are dropped. An item without a name matches nothing. */
function match<T, E extends { id: string }>(items: T[], name: (item: T) => string, stored: E[], storedName: (item: E) => string) {
  const known = new Map<string, E>(), seen = new Set<string>();
  for (const item of stored) if (key(storedName(item)) && !known.has(key(storedName(item)))) known.set(key(storedName(item)), item);
  return items.filter(item => { const k = key(name(item)); if (k && seen.has(k)) return false; seen.add(k); return true; })
    .map(item => ({ item, existing: known.get(key(name(item))) }));
}
function plan(state: State, file: PackFile) {
  const answers = match(file.answers, a => a.question, state.answers, a => a.question);
  const experiences = match(file.experiences, e => e.title, state.experiences, e => e.title);
  return { answers, experiences, coachNotesUsed: Boolean(file.coachNotes.trim()) && !state.profile.coachNotes.trim() };
}
export function previewPack(state: State, file: PackFile): PackPreview {
  const { answers, experiences, coachNotesUsed } = plan(state, file);
  return {
    title: file.title, sameTitle: state.packs.some(p => p.title === file.title),
    answers: answers.map(({ item, existing }) => ({ category: item.category, question: item.question, existing: Boolean(existing) })),
    experiences: experiences.map(({ item, existing }) => ({ title: item.title, company: item.company, missing: item.missing.length, existing: Boolean(existing) })),
    repeated: file.answers.length + file.experiences.length - answers.length - experiences.length,
    coachNotes: file.coachNotes, coachNotesUsed,
  };
}
/** Adds what is new as drafts. What the user already has is never changed; it only joins the pack. */
export function importPack(state: State, file: PackFile): string {
  const { answers, experiences, coachNotesUsed } = plan(state, file), now = timestamp(), addedIds: string[] = [];
  const room = (count: number, max: number, what: string) => { if (count > max) throw new AppError(400, `${what}は${max}件までです。使わないものを消してから、もう一度取り込んでください。`); };
  room(state.answers.length + answers.filter(a => !a.existing).length, 300, "回答帳の質問");
  room(state.experiences.length + experiences.filter(e => !e.existing).length, 100, "経験カード");
  room(state.packs.length + 1, 200, "練習パック");
  const add = <T extends { id: string }>(list: T[], item: T) => { list.push(item); addedIds.push(item.id); return item.id; };
  const answerIds = answers.map(({ item, existing }) => existing?.id ?? add(state.answers, Answer.parse({ ...item, id: newId(), status: "draft", updatedAt: now })));
  const experienceIds = experiences.map(({ item, existing }) => existing?.id ?? add(state.experiences, Experience.parse({ ...item, id: newId(), confirmed: false, updatedAt: now })));
  if (coachNotesUsed) state.profile.coachNotes = file.coachNotes;
  const id = newId();
  state.packs.push({ id, title: file.title, importedAt: now, answerIds, experienceIds, addedIds });
  return id;
}
export function removePack(state: State, id: string) {
  const pack = findPack(state, id), gone = leavesWith(state, pack), ids = new Set([...gone.answers, ...gone.experiences].map(item => item.id));
  // The records stay. Known by their question from now on, they count again if the same question comes back.
  for (const practice of state.practices) if (practice.answerId && ids.has(practice.answerId)) delete practice.answerId;
  state.answers = state.answers.filter(a => !ids.has(a.id));
  state.experiences = state.experiences.filter(e => !ids.has(e.id));
  state.packs = state.packs.filter(p => p.id !== id);
  if (state.settings.practicePackId === id) state.settings.practicePackId = "";
}
