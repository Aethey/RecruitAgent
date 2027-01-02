// Rules for changing the records, independent of HTTP and AI.
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { CLOSED_REASONS, INTERVIEW_KINDS, Inputs, MAX_NOTES, STAGES, type Application, type Experience, type Interview, type State } from "../shared/model.ts";
import { AppError } from "./errors.ts";

export const newId = () => randomUUID();
export const timestamp = () => new Date().toISOString();
export function localDay(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function found<T>(value: T | undefined, what: string): T {
  if (!value) throw new AppError(404, `${what}が見つかりません。`);
  return value;
}
export const findApplication = (state: State, id: string) => found(state.applications.find(a => a.id === id), "応募先");
export const findInterview = (app: Application, id: string) => found(app.interviews.find(i => i.id === id), "面接");
export const findPractice = (state: State, id: string) => found(state.practices.find(p => p.id === id), "練習の記録");
export const findPack = (state: State, id: string) => found(state.packs.find(p => p.id === id), "練習パック");

/**
 * Only the fields that were actually sent. Zod fills defaults even for absent
 * optional fields, and those must not overwrite what is stored.
 */
export function sent<K extends keyof typeof Inputs>(name: K, body: unknown): z.output<(typeof Inputs)[K]> {
  const value = Inputs[name].parse(body) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(value).filter(([key]) => Object.hasOwn(body as object, key))) as z.output<(typeof Inputs)[K]>;
}

/** A card with an open question cannot be confirmed: the answer belongs on the card first. */
export function checkConfirmed(card: Experience) {
  if (card.confirmed && card.missing.length) throw new AppError(400, "未確認の点に答えてから、確認済みにしてください。");
}

export function addLog(app: Application, text: string) {
  app.log.push({ at: timestamp(), text });
  if (app.log.length > 300) app.log.shift();
}
export function moveStage(app: Application, stage: Application["stage"], reason?: Application["closedReason"]) {
  if (stage !== app.stage) {
    addLog(app, `${STAGES[app.stage]} → ${STAGES[stage]}${stage === "closed" && reason ? `（${CLOSED_REASONS[reason]}）` : ""}`);
    app.stage = stage;
    if (stage === "applied") app.appliedOn ||= localDay();
    // A finished application has nothing left to do.
    if (stage === "closed") app.nextAction = { text: "", due: "" };
  }
  if (stage === "closed") app.closedReason = reason ?? app.closedReason; else delete app.closedReason;
}
export function addInterview(app: Application, input: z.output<typeof Inputs.interview>): Interview {
  const interview: Interview = {
    kind: "first", at: "", minutes: 60, place: "", people: "", status: "planned", result: "waiting", ...withDebriefTime(input), id: newId(),
  };
  app.interviews.push(interview);
  addLog(app, `${INTERVIEW_KINDS[interview.kind]}を登録${interview.at ? `（${interview.at.replace("T", " ")}）` : ""}`);
  // A casual talk often comes before applying, so it does not move the stage.
  if (interview.kind !== "casual" && (app.stage === "interested" || app.stage === "applied")) moveStage(app, interview.kind === "offer" ? "offer" : "interviewing");
  return interview;
}
export function withDebriefTime<T extends z.output<typeof Inputs.interview>>(input: T): T {
  return input.debrief ? { ...input, debrief: { ...input.debrief, at: timestamp() } } : input;
}

/** Adds received text below the notes. What is already there is never cut; only the new text is. */
function addNote(notes: string, heading: string, text: string): string {
  const before = `${notes}${notes ? "\n\n" : ""}${heading}`, cut = "\n（長いため以下省略）", room = MAX_NOTES - before.length;
  if (text.length <= room) return before + text;
  if (room < 500) throw new AppError(400, "この応募先のメモがいっぱいです。古いメモを整理してから、もう一度登録してください。");
  return before + text.slice(0, room - cut.length) + cut;
}

export function applyIntake(state: State, input: z.output<typeof Inputs.intake>): string {
  const isPosting = input.kind !== "message", now = timestamp();
  let app: Application;
  if (input.applicationId) app = findApplication(state, input.applicationId);
  else {
    if (!input.company.trim()) throw new AppError(400, "会社名を入力してください。");
    app = {
      id: newId(), company: input.company.trim(), role: "", stage: "interested", channel: "", url: "", salary: "", location: "", posting: "", appliedOn: "",
      nextAction: { text: "", due: "" }, notes: "", interviews: [], log: [], createdAt: now, updatedAt: now,
    };
    state.applications.push(app);
    addLog(app, "登録");
  }
  app.role ||= input.role; app.channel ||= input.channel; app.salary ||= input.salary; app.location ||= input.location; app.url ||= input.url;
  if (input.posting) {
    if (isPosting && !app.posting) app.posting = input.posting;
    else app.notes = addNote(app.notes, `【${localDay()} ${input.summary || "受信"}】\n`, input.posting);
  }
  if (input.stage && input.stage !== app.stage) moveStage(app, input.stage, input.closedReason || undefined);
  if (input.interview) {
    const { kind, at, minutes, place, people } = input.interview;
    // A later mail about the same interview completes it instead of adding another.
    const planned = app.interviews.find(i => i.kind === kind && i.status === "planned");
    if (planned) Object.assign(planned, { at: at || planned.at, minutes: minutes || planned.minutes, place: place || planned.place, people: people || planned.people });
    else addInterview(app, { kind, at, minutes: minutes || 60, place, people });
  }
  if (input.nextAction.text && app.stage !== "closed") app.nextAction = input.nextAction;
  app.updatedAt = now;
  return app.id;
}
