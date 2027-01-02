// The whole data model, shared by the server and the browser.
// State schemas describe data/v2.json. `AiOutput` schemas describe what the model must return.
import { z } from "zod";

const id = z.string().min(1).max(80);
const line = z.string().max(500).default("");
const lines = z.array(z.string().max(2_000)).max(60).default([]);
/** ISO timestamp, set by the server. */
const at = z.string().max(40);
/** Local date "2027-01-15" or local date-time "2027-01-15T14:00"; empty when unknown. */
const localDate = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default("");
const localDateTime = z.string().regex(/^(\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?)?$/).default("");

export const COACH_LANGUAGES = { ja: "日本語", zh: "中文" } as const;
export type CoachLanguage = keyof typeof COACH_LANGUAGES;

// ───────────── AI outputs that are also stored ─────────────

export const MATCH = { strong: "強い", partial: "一部", gap: "不足", unknown: "要確認" } as const;
export const VERDICT = { apply: "応募を勧める", consider: "条件しだい", skip: "見送りを勧める" } as const;

export const JobAnalysis = z.object({
  verdict: z.enum(["apply", "consider", "skip"]),
  /** One or two sentences: why. */
  reason: z.string().max(600),
  requirements: z.array(z.object({
    text: z.string().max(400),
    level: z.enum(["must", "want"]),
    match: z.enum(["strong", "partial", "gap", "unknown"]),
    /** What in the résumé or experience cards supports it; empty for a gap. */
    evidence: z.string().max(600),
    /** How to talk about it honestly. */
    advice: z.string().max(600),
  })).max(20),
  /** The three points to lead with for this company. */
  appeal: z.array(z.string().max(400)).max(5),
  concerns: z.array(z.object({ concern: z.string().max(400), response: z.string().max(600) })).max(6),
  /** Conditions in the posting compared with the user's own. */
  conditions: z.array(z.string().max(400)).max(8),
  questionsToAsk: z.array(z.string().max(300)).max(8),
});
export type JobAnalysis = z.infer<typeof JobAnalysis>;

export const JobDocuments = z.object({
  /** 志望動機, ready to paste. */
  motivation: z.string().max(4_000),
  /** 職務要約 rewritten for this posting. */
  summary: z.string().max(4_000),
  /** Short message for an application form or a scout reply. */
  message: z.string().max(3_000),
  resumeEdits: z.array(z.object({
    section: z.string().max(200),
    before: z.string().max(1_500),
    after: z.string().max(1_500),
    reason: z.string().max(500),
  })).max(10),
  /** Facts the user must confirm before sending. */
  toConfirm: z.array(z.string().max(300)).max(8),
});
export type JobDocuments = z.infer<typeof JobDocuments>;

export const InterviewPrep = z.object({
  /** What this stage decides, and how to approach it. */
  focus: z.string().max(800),
  /** About one minute when spoken. */
  introduction: z.string().max(2_000),
  questions: z.array(z.object({
    question: z.string().max(400),
    why: z.string().max(400),
    points: z.array(z.string().max(300)).max(5),
  })).max(12),
  questionsToAsk: z.array(z.string().max(300)).max(8),
  checklist: z.array(z.string().max(300)).max(8),
});
export type InterviewPrep = z.infer<typeof InterviewPrep>;

export const RATINGS = { good: "できている", fair: "あと一歩", poor: "直したい" } as const;
const rating = z.enum(["good", "fair", "poor"]);
export const Scores = z.object({
  conclusion: rating, // 結論が先にあるか
  specificity: rating, // 自分の行動と結果が具体的か
  length: rating, // 長さ
  japanese: rating, // 日本語の自然さ
});
export type Scores = z.infer<typeof Scores>;
export const Feedback = z.object({
  /** The single most useful change, one sentence. */
  headline: z.string().max(400),
  scores: Scores,
  good: z.array(z.string().max(400)).max(3),
  improve: z.array(z.string().max(500)).max(3),
  /** Unnatural or overly long phrases and their replacements. */
  phrases: z.array(z.object({ before: z.string().max(300), after: z.string().max(300) })).max(5),
  /** The same facts, said better. Always Japanese. */
  improved: z.string().max(3_000),
  followUp: z.string().max(400),
});
export type Feedback = z.infer<typeof Feedback>;

export const MockReport = z.object({
  /** How the interviewer would likely judge, and why. */
  overall: z.string().max(1_200),
  strengths: z.array(z.string().max(400)).max(4),
  priorities: z.array(z.object({ issue: z.string().max(400), practice: z.string().max(400) })).max(3),
  turns: z.array(z.object({
    comment: z.string().max(600),
    improved: z.string().max(3_000),
    /** null for the candidate's own questions; absent in older reports. */
    scores: Scores.nullable().optional(),
  })).max(12),
});
export type MockReport = z.infer<typeof MockReport>;

export const DebriefReport = z.object({
  summary: z.string().max(1_000),
  likelyConcerns: z.array(z.string().max(400)).max(5),
  /** Questions worth preparing better. Saved to the answer book on request. */
  toPrepare: z.array(z.object({ question: z.string().max(400), advice: z.string().max(600), improved: z.string().max(3_000) })).max(8),
  nextSteps: z.array(z.string().max(300)).max(5),
});
export type DebriefReport = z.infer<typeof DebriefReport>;

export const ResumeReview = z.object({
  overall: z.string().max(1_000),
  issues: z.array(z.object({
    priority: z.enum(["high", "medium", "low"]),
    section: z.string().max(200),
    issue: z.string().max(800),
    suggestion: z.string().max(1_500),
  })).max(15),
});
export type ResumeReview = z.infer<typeof ResumeReview>;

// ───────────── State ─────────────

export const Profile = z.object({
  name: line,
  /** One-line positioning. */
  headline: line,
  resumeFile: line,
  resumeText: z.string().max(60_000).default(""),
  resumeUpdatedAt: z.string().max(40).default(""),
  review: ResumeReview.extend({ at, resolved: z.array(z.number().int()).default([]) }).optional(),
  conditions: z.object({
    roles: line,
    salary: line,
    location: line,
    workStyle: line,
    startDate: line,
    other: z.string().max(3_000).default(""),
  }).prefault({}),
  /** 転職の軸, habits to correct, anything the AI should always know. */
  coachNotes: z.string().max(6_000).default(""),
});
export type Profile = z.infer<typeof Profile>;

export const EXPERIENCE_THEMES = ["成果", "技術的判断", "課題解決", "失敗・学び", "協働・調整", "リード", "主体性", "AI活用"] as const;
export const Experience = z.object({
  id,
  title: line,
  company: line,
  period: line,
  themes: z.array(z.string().max(40)).max(8).default([]),
  tech: z.array(z.string().max(60)).max(20).default([]),
  situation: z.string().max(4_000).default(""),
  action: z.string().max(4_000).default(""),
  result: z.string().max(4_000).default(""),
  /** The reasons behind the decisions: the usual target of technical follow-ups. */
  reasoning: z.string().max(4_000).default(""),
  /** Open questions only the user can answer. Interviewers will ask these. */
  missing: lines,
  /** The user has checked every fact on this card. Any later edit clears it. */
  confirmed: z.boolean().default(false),
  updatedAt: at,
});
export type Experience = z.infer<typeof Experience>;

export const ANSWER_CATEGORIES = { basic: "定番", career: "転職理由・キャリア", experience: "経験", technical: "技術", reverse: "逆質問", other: "その他" } as const;
export type AnswerCategory = keyof typeof ANSWER_CATEGORIES;
const answerCategory = z.enum(["basic", "career", "experience", "technical", "reverse", "other"]);
export const Answer = z.object({
  id,
  category: answerCategory,
  question: z.string().min(1).max(400),
  /** Short cues to glance at. */
  points: z.array(z.string().max(300)).max(8).default([]),
  script: z.string().max(6_000).default(""),
  note: z.string().max(3_000).default(""),
  /** draft = needs the user's own facts or wording; ready = can say it tomorrow. */
  status: z.enum(["draft", "ready"]).default("draft"),
  targetSeconds: z.number().int().min(10).max(600).default(60),
  updatedAt: at,
});
export type Answer = z.infer<typeof Answer>;

export const INTERVIEW_KINDS = { casual: "カジュアル面談", first: "一次面接", technical: "技術面接", second: "二次面接", final: "最終面接", offer: "オファー面談", other: "その他" } as const;
export type InterviewKind = keyof typeof INTERVIEW_KINDS;
const interviewKind = z.enum(["casual", "first", "technical", "second", "final", "offer", "other"]);
export const Interview = z.object({
  id,
  kind: interviewKind,
  at: localDateTime,
  minutes: z.number().int().min(5).max(600).default(60),
  place: line, // URL or address
  people: line, // interviewers
  status: z.enum(["planned", "done", "cancelled"]).default("planned"),
  result: z.enum(["waiting", "passed", "failed"]).default("waiting"),
  prep: InterviewPrep.extend({ at }).optional(),
  debrief: z.object({
    asked: z.array(z.object({ question: z.string().max(400), answer: z.string().max(3_000).default(""), feeling: z.enum(["good", "ok", "bad"]) })).max(30).default([]),
    notes: z.string().max(6_000).default(""),
    at: at.default(""), // set by the server
  }).optional(),
  debriefReport: DebriefReport.extend({ at }).optional(),
});
export type Interview = z.infer<typeof Interview>;

/** Order matters: it is the pipeline. */
export const STAGES = { interested: "検討中", applied: "書類選考", interviewing: "面接中", offer: "内定", closed: "終了" } as const;
export type Stage = keyof typeof STAGES;
export const CLOSED_REASONS = { rejected: "不採用", declined: "辞退", skipped: "見送り", accepted: "入社決定" } as const;
export const MAX_NOTES = 20_000;
export const Application = z.object({
  id,
  company: z.string().min(1).max(200),
  role: line,
  stage: z.enum(["interested", "applied", "interviewing", "offer", "closed"]).default("interested"),
  closedReason: z.enum(["rejected", "declined", "skipped", "accepted"]).optional(),
  /** Findy, doda, agent name, referral… */
  channel: line,
  url: z.string().max(2_000).default(""),
  salary: line,
  location: line,
  posting: z.string().max(60_000).default(""),
  /** When the documents were sent. */
  appliedOn: localDate,
  nextAction: z.object({ text: line, due: localDate }).prefault({}),
  notes: z.string().max(MAX_NOTES).default(""),
  analysis: JobAnalysis.extend({ at }).optional(),
  documents: JobDocuments.extend({ at }).optional(),
  interviews: z.array(Interview).max(20).default([]),
  /** Newest last. */
  log: z.array(z.object({ at, text: z.string().max(600) })).max(300).default([]),
  createdAt: at,
  updatedAt: at,
});
export type Application = z.infer<typeof Application>;

export const Turn = z.object({
  question: z.string().max(400),
  answer: z.string().max(10_000).default(""),
  /** Speaking time; 0 when typed. */
  seconds: z.number().min(0).max(3_600).default(0),
  /** The notes were opened while answering, so this was not recalled from memory. */
  peeked: z.boolean().default(false),
  /** When it was answered, set by the server; empty in older records. */
  at: at.default(""),
  feedback: Feedback.optional(),
});
export type Turn = z.infer<typeof Turn>;
/** Answers to one question in one record. */
export const MAX_ATTEMPTS = 30;
export const Practice = z.object({
  id,
  mode: z.enum(["single", "mock"]),
  title: line,
  applicationId: id.optional(),
  interviewId: id.optional(),
  answerId: id.optional(),
  interviewKind: interviewKind.optional(),
  /** Mock interviews only: how many questions in total. */
  plannedTurns: z.number().int().min(1).max(10).default(1),
  /** Mock interviews from a practice pack: the questions to ask, in order, chosen at the start. Empty when the interviewer asks freely. */
  questions: z.array(z.string().max(400)).max(10).default([]),
  /** single: one turn per attempt at the same question. mock: one turn per question. */
  turns: z.array(Turn).max(MAX_ATTEMPTS).default([]),
  report: MockReport.extend({ at }).optional(),
  createdAt: at,
  updatedAt: at,
});
export type Practice = z.infer<typeof Practice>;

/** Which AI on this computer does the work. */
export const AI_PROVIDERS = { codex: "ChatGPT / Codex", claude: "Claude Code" } as const;
export type AiProvider = keyof typeof AI_PROVIDERS;

export const Settings = z.object({
  /** Language of advice. Anything to be said or sent is always Japanese. */
  coachLanguage: z.enum(["ja", "zh"]).default("ja"),
  provider: z.enum(["codex", "claude"]).default("codex"),
  /** The model used with Codex. Kept apart, so that switching back finds it again. */
  model: z.string().max(150).default(""),
  claudeModel: z.string().max(150).default(""),
  /** The practice pack that questions come from; "" for all questions. */
  practicePackId: z.string().max(80).default(""),
});
export type Settings = z.infer<typeof Settings>;

/** A set of questions and experience cards that came in one file. The items themselves live in the answer book and may be in several packs. */
export const Pack = z.object({
  id,
  title: z.string().trim().min(1).max(500),
  /** Also the `updatedAt` of everything it brought in, until the user changes it. */
  importedAt: at,
  answerIds: z.array(id).max(300).default([]),
  experienceIds: z.array(id).max(100).default([]),
  /** Those of the above that did not exist before this pack. */
  addedIds: z.array(id).max(400).default([]),
});
export type Pack = z.infer<typeof Pack>;

export const State = z.object({
  version: z.literal(2),
  profile: Profile.prefault({}),
  experiences: z.array(Experience).max(100).default([]),
  answers: z.array(Answer).max(300).default([]),
  applications: z.array(Application).max(500).default([]),
  practices: z.array(Practice).max(2_000).default([]),
  packs: z.array(Pack).max(200).default([]),
  settings: Settings.prefault({}),
});
export type State = z.infer<typeof State>;

// ───────────── Practice pack files ─────────────

/** The file any agent can write from the copied prompt. Status and confirmation are never read from it: only the user decides those. */
export const PackFile = z.object({
  format: z.literal("recruit-agent-pack"),
  version: z.literal(1),
  title: Pack.shape.title,
  answers: z.array(Answer.omit({ id: true, status: true, updatedAt: true }).extend({ question: z.string().trim().min(1).max(400) })).max(300).default([]),
  experiences: z.array(Experience.omit({ id: true, confirmed: true, updatedAt: true }).extend({ title: z.string().trim().max(500).default("") })).max(100).default([]),
  coachNotes: Profile.shape.coachNotes,
});
export type PackFile = z.infer<typeof PackFile>;
/** What an import would do. `existing` items are kept as they are and only join the pack. */
export type PackPreview = {
  title: string;
  /** A pack with this title is already there. */
  sameTitle: boolean;
  answers: { category: AnswerCategory; question: string; existing: boolean }[];
  experiences: { title: string; company: string; missing: number; existing: boolean }[];
  /** Items left out because the file has the same question or title twice. */
  repeated: number;
  coachNotes: string;
  /** False when the user has already written notes, which are never replaced. */
  coachNotesUsed: boolean;
};

// ───────────── AI outputs that are only proposals ─────────────

export const ReplyDraft = z.object({ subject: z.string().max(300), body: z.string().max(5_000), toConfirm: z.array(z.string().max(300)).max(6) });
export type ReplyDraft = z.infer<typeof ReplyDraft>;
export const REPLY_PURPOSES = { schedule: "日程調整", thanks: "面接のお礼", followup: "選考状況の確認", scout: "スカウトへの返信", decline: "辞退", negotiate: "条件の相談", other: "その他" } as const;
export type ReplyPurpose = keyof typeof REPLY_PURPOSES;

/** What a pasted posting, scout message or mail turned out to be. */
export const Intake = z.object({
  kind: z.enum(["posting", "message", "unknown"]),
  /** One sentence describing what was read. */
  summary: z.string().max(500),
  company: z.string().max(200),
  role: z.string().max(300),
  channel: z.string().max(100),
  salary: z.string().max(300),
  location: z.string().max(300),
  /** id of an existing application, or "" for a new company. */
  applicationId: z.string().max(80),
  /** Stage the application should be in after this message; "" to leave it. */
  stage: z.enum(["", "interested", "applied", "interviewing", "offer", "closed"]),
  closedReason: z.enum(["", "rejected", "declined", "skipped", "accepted"]),
  interview: z.object({
    kind: interviewKind,
    /** "2027-01-15T14:00", or "" when the message does not fix a time. */
    at: z.string().max(20),
    /** 0 when the message does not say. */
    minutes: z.number(),
    place: z.string().max(500),
    people: z.string().max(300),
  }).nullable(),
  nextAction: z.object({ text: z.string().max(300), due: z.string().max(20) }),
});
export type Intake = z.infer<typeof Intake>;
/** `Intake` plus the text it came from, returned for confirmation before anything is saved. */
export type IntakeProposal = Intake & { posting: string; url: string };

export const MockQuestion = z.object({ question: z.string().max(400) });
export const AnswerDraft = z.object({ points: z.array(z.string().max(300)).max(6), script: z.string().max(4_000), toConfirm: z.array(z.string().max(300)).max(6) });
export type AnswerDraft = z.infer<typeof AnswerDraft>;
export const ProfileDraft = z.object({
  name: z.string().max(100),
  headline: z.string().max(400),
  experiences: z.array(Experience.omit({ id: true, confirmed: true, updatedAt: true })).max(12),
});
export type ProfileDraft = z.infer<typeof ProfileDraft>;

// ───────────── AI tasks ─────────────

/** Input of POST /api/tasks/:name. Results marked "saved" are written to the state by the server. */
export const TaskInputs = {
  /** → IntakeProposal (not saved; confirm with POST /api/intake) */
  intake: z.object({ text: z.string().min(1).max(60_000) }),
  /** → JobAnalysis, saved to application.analysis */
  analyze: z.object({ applicationId: id }),
  /** → JobDocuments, saved to application.documents */
  documents: z.object({ applicationId: id, request: z.string().max(1_000).default("") }),
  /** → InterviewPrep, saved to interview.prep */
  prep: z.object({ applicationId: id, interviewId: id }),
  /** → ReplyDraft (not saved) */
  reply: z.object({ applicationId: id, purpose: z.enum(["schedule", "thanks", "followup", "scout", "decline", "negotiate", "other"]), received: z.string().max(10_000).default(""), points: z.string().max(2_000).default("") }),
  /** → DebriefReport, saved to interview.debriefReport (needs interview.debrief) */
  debrief: z.object({ applicationId: id, interviewId: id }),
  /** → Feedback, saved to practice.turns[turn].feedback */
  feedback: z.object({ practiceId: id, turn: z.number().int().min(0).max(MAX_ATTEMPTS - 1) }),
  /** → { question }, saved as a new turn. Also used for the first question. */
  mockNext: z.object({ practiceId: id }),
  /** → MockReport, saved to practice.report */
  mockReport: z.object({ practiceId: id }),
  /** → AnswerDraft (not saved) */
  draftAnswer: z.object({ question: z.string().min(1).max(400), applicationId: id.optional(), notes: z.string().max(4_000).default("") }),
  /** → ResumeReview, saved to profile.review */
  reviewResume: z.object({}),
  /** → ProfileDraft; its experiences are appended to the state, name/headline only fill blanks */
  importResume: z.object({}),
} as const;
export type TaskName = keyof typeof TaskInputs;
export type TaskInput<K extends TaskName> = z.input<(typeof TaskInputs)[K]>;
export type TaskResults = {
  intake: IntakeProposal;
  analyze: JobAnalysis;
  documents: JobDocuments;
  prep: InterviewPrep;
  reply: ReplyDraft;
  debrief: DebriefReport;
  feedback: Feedback;
  mockNext: { question: string };
  mockReport: MockReport;
  draftAnswer: AnswerDraft;
  reviewResume: ResumeReview;
  importResume: ProfileDraft;
};
export type TaskView = { id: string; name: TaskName; input: unknown; status: "running" | "done" | "failed" | "cancelled"; startedAt: string; result?: unknown; error?: string };

// ───────────── API ─────────────

/** Fields the browser may send. Everything not listed is set by the server. */
export const Inputs = {
  profile: Profile.omit({ review: true, resumeUpdatedAt: true }).partial(),
  settings: Settings.partial(),
  experience: Experience.omit({ id: true, updatedAt: true }).partial(),
  answer: Answer.omit({ id: true, updatedAt: true }).partial(),
  application: Application.omit({ id: true, createdAt: true, updatedAt: true, log: true, interviews: true, analysis: true }).partial(),
  interview: Interview.omit({ id: true, prep: true, debriefReport: true }).partial(),
  practice: Practice.pick({ mode: true, title: true, applicationId: true, interviewId: true, answerId: true, interviewKind: true, plannedTurns: true }).extend({ /** Mock interviews only: ask questions from this pack and nothing else. */ packId: id.optional() }),
  pack: Pack.pick({ title: true }),
  /** Adds a turn (question + answer), or fills the last unanswered mock question. */
  turn: Turn.omit({ feedback: true, at: true }),
  /** Confirmed intake. applicationId "" creates a new application. */
  intake: Intake.extend({ posting: z.string().max(60_000).default(""), url: z.string().max(2_000).default("") }),
} as const;

export type AiStatus = {
  provider: AiProvider; connected: boolean; model: string; models: { id: string; name: string }[]; catalog: "ready" | "disconnected" | "unavailable";
  /** Why it is not connected, and what the user can do. */
  reason?: string;
  /** Who receives what is sent, when the user's own settings decide that. */
  destination?: string;
};
export type LoginView = { id: string; status: "pending" | "done" | "error" | "cancelled"; url?: string; code?: string; needsCallback: boolean; message?: string };
