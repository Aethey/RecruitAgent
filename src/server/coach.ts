// Runs the AI tasks: builds the request, checks the answer, saves what should be kept.
import { z } from "zod";
import {
  Answer, AnswerDraft, DebriefReport, Feedback, Intake, InterviewPrep, JobAnalysis, JobDocuments, MockQuestion, MockReport, ProfileDraft, REPLY_PURPOSES, ReplyDraft, ResumeReview, TaskInputs,
  type Application, type Interview, type IntakeProposal, type Practice, type State, type TaskName, type TaskResults, type TaskView,
} from "../shared/model.ts";
import { lengthRating, MOCK_SECONDS, practises, STARTER_QUESTIONS } from "../shared/learning.ts";
import type { ChosenAI } from "./ai/choice.ts";
import type { AI, Effort } from "./ai/types.ts";
import { AppError } from "./errors.ts";
import type { PostingReader } from "./posting.ts";
import { ask, systemPrompt } from "./prompts.ts";
import { findApplication, findInterview, findPractice, newId, timestamp } from "./records.ts";
import type { Store } from "./store.ts";
import type { Tasks } from "./tasks.ts";

/** The model's reply as `schema`. A reply that does not fit is sent back once with the reasons. */
export async function askJson<T extends z.ZodType>(ai: AI, schema: T, request: { system: string; prompt: string; effort: Effort; signal: AbortSignal }): Promise<z.infer<T>> {
  const contract = `出力の JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema, { io: "input" }))}`;
  let prompt = `${request.prompt}\n\n${contract}`;
  for (let attempt = 0; ; attempt++) {
    const raw = await ai.ask({ ...request, prompt });
    request.signal.throwIfAborted();
    let problem: string;
    try {
      const result = schema.safeParse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
      if (result.success) return result.data;
      problem = z.prettifyError(result.error).slice(0, 2_000);
    } catch { problem = "JSON として読み取れません。"; }
    if (attempt) throw new AppError(502, "AI の回答の形式が正しくありませんでした。もう一度お試しください。");
    prompt = `${request.prompt}\n\n${contract}\n\n前回の出力は次の理由で使えませんでした。直して全体を出力し直してください。\n${problem}\n\n前回の出力:\n${raw.slice(0, 20_000)}`;
  }
}

const date = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
const dateTime = (value: string) => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value.slice(0, 16)) ? value.slice(0, 16) : "";
/** A result made from text that has been replaced since would look current but be wrong. */
function unchanged(now: string, then: string) {
  if (now !== then) throw new AppError(409, "作成中に元の文章が変わりました。もう一度お試しください。");
}
/** Stops waiting at once; what was being read is dropped when it arrives. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    work.then(resolve, reject);
  });
}
const answered = (practice: Practice) => practice.turns.filter(t => t.answer);

export class Coach {
  constructor(private store: Store, private ai: ChosenAI, private tasks: Tasks, private readPosting: PostingReader) {}

  /** Checks the request at once, then works in the background. */
  start(name: string, body: unknown): TaskView {
    if (!Object.hasOwn(TaskInputs, name)) throw new AppError(404, "この処理はありません。");
    const key = name as TaskName, input = TaskInputs[key].parse(body ?? {});
    const run = this.work[key] as (input: unknown, state: State) => (signal: AbortSignal) => Promise<unknown>;
    return this.tasks.start(key, input, run(input, this.store.snapshot()));
  }

  private ask<T extends z.ZodType>(state: State, schema: T, prompt: string, effort: Effort, signal: AbortSignal) {
    return askJson(this.ai.current, schema, { system: systemPrompt(state.settings.coachLanguage), prompt, effort, signal });
  }

  private work: { [K in TaskName]: (input: z.output<(typeof TaskInputs)[K]>, state: State) => (signal: AbortSignal) => Promise<TaskResults[K]> } = {
    intake: ({ text }, state) => async signal => {
      const trimmed = text.trim(), url = /https?:\/\/[^\s<>"'）)」]+/.exec(trimmed)?.[0] ?? "";
      // A link with at most a short note is a page to read; a mail that contains links is not.
      const onlyLink = !!url && trimmed.replace(url, "").trim().length < 80;
      const content = onlyLink ? `${trimmed}\n\n${await untilAborted(this.readPosting(url), signal)}` : trimmed;
      signal.throwIfAborted();
      const open = state.applications.map(({ id, company, role, stage }) => ({ id, company, role, stage }));
      const result = await this.ask(state, Intake, ask.intake(content, onlyLink ? url : "", open), "low", signal);
      const known = open.some(a => a.id === result.applicationId);
      return {
        ...result, applicationId: known ? result.applicationId : "",
        interview: result.interview && { ...result.interview, at: dateTime(result.interview.at), minutes: result.interview.minutes > 0 ? Math.min(600, Math.max(5, Math.round(result.interview.minutes))) : 0 },
        nextAction: { text: result.nextAction.text, due: date(result.nextAction.due) },
        posting: content, url: onlyLink ? url : "",
      } satisfies IntakeProposal;
    },
    analyze: ({ applicationId }, state) => {
      const app = this.withPosting(state, applicationId);
      return async signal => {
        const result = await this.ask(state, JobAnalysis, ask.analyze(state, app), "medium", signal);
        await this.onApplication(applicationId, a => { unchanged(a.posting, app.posting); a.analysis = { ...result, at: timestamp() }; });
        return result;
      };
    },
    documents: ({ applicationId, request }, state) => {
      const app = this.withPosting(state, applicationId);
      return async signal => {
        const result = await this.ask(state, JobDocuments, ask.documents(state, app, request), "medium", signal);
        await this.onApplication(applicationId, a => { unchanged(a.posting, app.posting); a.documents = { ...result, at: timestamp() }; });
        return result;
      };
    },
    prep: ({ applicationId, interviewId }, state) => {
      const app = findApplication(state, applicationId), interview = findInterview(app, interviewId);
      this.requireResume(state);
      return async signal => {
        const result = await this.ask(state, InterviewPrep, ask.prep(state, app, interview), "medium", signal);
        await this.onInterview(applicationId, interviewId, i => { i.prep = { ...result, at: timestamp() }; });
        return result;
      };
    },
    reply: ({ applicationId, purpose, received, points }, state) => {
      const app = findApplication(state, applicationId);
      return signal => this.ask(state, ReplyDraft, ask.reply(state, app, REPLY_PURPOSES[purpose], received, points), "low", signal);
    },
    debrief: ({ applicationId, interviewId }, state) => {
      const app = findApplication(state, applicationId), interview = findInterview(app, interviewId);
      if (!interview.debrief?.asked.length && !interview.debrief?.notes) throw new AppError(400, "先に、聞かれたことや感想を記録してください。");
      return async signal => {
        const result = await this.ask(state, DebriefReport, ask.debrief(state, app, interview), "medium", signal);
        await this.onInterview(applicationId, interviewId, i => { i.debriefReport = { ...result, at: timestamp() }; });
        return result;
      };
    },
    feedback: ({ practiceId, turn }, state) => {
      const practice = findPractice(state, practiceId), item = practice.turns[turn];
      if (!item?.answer) throw new AppError(400, "先に回答してください。");
      const target = state.answers.find(a => practises(practice, a))?.targetSeconds ?? 60;
      const previous = practice.turns.slice(0, turn).flatMap(t => t.feedback && t.question === item.question ? [t.feedback.headline] : []).slice(-3);
      const app = state.applications.find(a => a.id === practice.applicationId);
      return async signal => {
        const judged = await this.ask(state, Feedback, ask.feedback(state, item.question, item.answer, item.seconds, target, previous, app), "medium", signal);
        const result = { ...judged, scores: { ...judged.scores, length: lengthRating(item.answer, item.seconds, target) } };
        await this.onPractice(practiceId, p => { if (p.turns[turn]) p.turns[turn].feedback = result; });
        return result;
      };
    },
    mockNext: ({ practiceId }, state) => {
      const practice = findPractice(state, practiceId), { app, interview } = this.context(state, practice);
      const open = practice.turns.find(t => !t.answer);
      if (!open && practice.turns.length >= practice.plannedTurns) throw new AppError(409, "予定した質問はすべて終わっています。");
      return async signal => {
        if (open) return { question: open.question };
        // A pack decides its questions at the start, so there is nothing to ask the AI and nothing from outside the pack.
        const { question } = practice.questions.length ? { question: practice.questions[practice.turns.length] } : await this.ask(state, MockQuestion, ask.mockNext(state, practice.interviewKind ?? interview?.kind ?? "first", practice.turns, practice.plannedTurns, app, interview), "low", signal);
        await this.onPractice(practiceId, p => { p.turns.push({ question, answer: "", seconds: 0, peeked: false, at: "" }); });
        return { question };
      };
    },
    mockReport: ({ practiceId }, state) => {
      const practice = findPractice(state, practiceId), { app, interview } = this.context(state, practice), turns = answered(practice);
      if (!turns.length) throw new AppError(400, "回答した質問がありません。");
      return async signal => {
        const result = await this.ask(state, MockReport, ask.mockReport(state, practice.interviewKind ?? interview?.kind ?? "first", turns, app), "medium", signal);
        const rated = result.turns.slice(0, turns.length).map((t, i) => t.scores ? { ...t, scores: { ...t.scores, length: lengthRating(turns[i].answer, turns[i].seconds, MOCK_SECONDS) } } : t);
        const report = { ...result, turns: rated };
        // Comments are shown next to their question, so drop an unanswered last one.
        await this.onPractice(practiceId, p => { p.turns = answered(p); p.report = { ...report, at: timestamp() }; });
        return report;
      };
    },
    draftAnswer: ({ question, applicationId, notes }, state) => {
      this.requireResume(state);
      const app = applicationId ? findApplication(state, applicationId) : undefined;
      return signal => this.ask(state, AnswerDraft, ask.draftAnswer(state, question, notes, app), "medium", signal);
    },
    reviewResume: (_input, state) => {
      this.requireResume(state);
      return async signal => {
        const result = await this.ask(state, ResumeReview, ask.reviewResume(state), "high", signal);
        signal.throwIfAborted();
        await this.store.update(s => { unchanged(s.profile.resumeText, state.profile.resumeText); s.profile.review = { ...result, at: timestamp(), resolved: [] }; });
        return result;
      };
    },
    importResume: (_input, state) => {
      this.requireResume(state);
      return async signal => {
        const result = await this.ask(state, ProfileDraft, ask.importResume(state), "medium", signal);
        signal.throwIfAborted();
        await this.store.update(s => {
          unchanged(s.profile.resumeText, state.profile.resumeText);
          s.profile.name ||= result.name; s.profile.headline ||= result.headline;
          const titles = new Set(s.experiences.map(e => e.title));
          for (const e of result.experiences) if (!titles.has(e.title)) s.experiences.push({ ...e, id: newId(), confirmed: false, updatedAt: timestamp() });
          // Without questions there is nothing to practise, so a new answer book starts with the usual ones.
          if (!s.answers.length) for (const starter of STARTER_QUESTIONS) s.answers.push(Answer.parse({ ...starter, id: newId(), updatedAt: timestamp() }));
        });
        return result;
      };
    },
  };

  private requireResume(state: State) {
    if (!state.profile.resumeText) throw new AppError(400, "先に「マイ情報」で職務経歴書を登録してください。");
  }
  private withPosting(state: State, id: string): Application {
    this.requireResume(state);
    const app = findApplication(state, id);
    if (app.posting.trim().length < 50) throw new AppError(400, "先に求人票の本文を登録してください。");
    return app;
  }
  private context(state: State, practice: Practice) {
    if (practice.mode !== "mock") throw new AppError(400, "模擬面接の記録ではありません。");
    this.requireResume(state);
    const app = state.applications.find(a => a.id === practice.applicationId);
    return { app, interview: app?.interviews.find(i => i.id === practice.interviewId) };
  }
  private onApplication(id: string, change: (app: Application) => void) {
    return this.store.update(s => { const app = findApplication(s, id); change(app); app.updatedAt = timestamp(); });
  }
  private onInterview(appId: string, id: string, change: (interview: Interview) => void) {
    return this.onApplication(appId, app => change(findInterview(app, id)));
  }
  private onPractice(id: string, change: (practice: Practice) => void) {
    return this.store.update(s => { const practice = findPractice(s, id); change(practice); practice.updatedAt = timestamp(); });
  }
}
