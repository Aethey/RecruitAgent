// Typed client for the local server. Every mutation answers with the whole new state.
import type { z } from "zod";
import type { AiStatus, Inputs, LoginView, State, TaskInput, TaskName, TaskResults, TaskView } from "../shared/model.ts";

type In<K extends keyof typeof Inputs> = z.input<(typeof Inputs)[K]>;
export type Mutation = { state: State; id?: string };

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      // Chrome queues a cancel behind a long poll of the same URL unless the cache is bypassed.
      cache: "no-store",
      headers: body === undefined || body instanceof Blob ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, "アプリのサーバーに接続できません。start.command で起動し直してください。"); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error ?? "処理に失敗しました。");
  return data as T;
}
const p = encodeURIComponent;

export const api = {
  state: () => request<{ state: State }>("GET", "/api/state"),

  saveProfile: (value: In<"profile">) => request<Mutation>("PATCH", "/api/profile", value),
  /** .docx, .pdf, .md or .txt. Extracts the text on this computer; no AI involved. */
  uploadResume: (file: File) => request<Mutation>("POST", "/api/profile/resume", file, { "X-Filename": p(file.name) }),
  /** Indexes of profile.review.issues that have been dealt with. */
  resolveReview: (resolved: number[]) => request<Mutation>("PUT", "/api/profile/review/resolved", { resolved }),
  saveSettings: (value: In<"settings">) => request<Mutation>("PATCH", "/api/settings", value),

  createExperience: (value: In<"experience">) => request<Mutation>("POST", "/api/experiences", value),
  saveExperience: (id: string, value: In<"experience">) => request<Mutation>("PATCH", `/api/experiences/${p(id)}`, value),
  deleteExperience: (id: string) => request<Mutation>("DELETE", `/api/experiences/${p(id)}`),

  createAnswer: (value: In<"answer">) => request<Mutation>("POST", "/api/answers", value),
  saveAnswer: (id: string, value: In<"answer">) => request<Mutation>("PATCH", `/api/answers/${p(id)}`, value),
  deleteAnswer: (id: string) => request<Mutation>("DELETE", `/api/answers/${p(id)}`),

  /** Saves a confirmed IntakeProposal: creates or updates an application, and adds its interview. */
  confirmIntake: (value: In<"intake">) => request<Mutation>("POST", "/api/intake", value),
  createApplication: (value: In<"application">) => request<Mutation>("POST", "/api/applications", value),
  saveApplication: (id: string, value: In<"application">) => request<Mutation>("PATCH", `/api/applications/${p(id)}`, value),
  deleteApplication: (id: string) => request<Mutation>("DELETE", `/api/applications/${p(id)}`),
  createInterview: (applicationId: string, value: In<"interview">) => request<Mutation>("POST", `/api/applications/${p(applicationId)}/interviews`, value),
  saveInterview: (applicationId: string, id: string, value: In<"interview">) => request<Mutation>("PATCH", `/api/applications/${p(applicationId)}/interviews/${p(id)}`, value),
  deleteInterview: (applicationId: string, id: string) => request<Mutation>("DELETE", `/api/applications/${p(applicationId)}/interviews/${p(id)}`),

  createPractice: (value: In<"practice">) => request<Mutation>("POST", "/api/practices", value),
  /** Mock: fills the last unanswered question. Single: adds an attempt. */
  addTurn: (practiceId: string, value: In<"turn">) => request<Mutation>("POST", `/api/practices/${p(practiceId)}/turns`, value),
  deletePractice: (id: string) => request<Mutation>("DELETE", `/api/practices/${p(id)}`),

  /** Recent tasks, newest first, so a reload can pick up what is still running. */
  tasks: () => request<{ tasks: TaskView[] }>("GET", "/api/tasks"),
  startTask: <K extends TaskName>(name: K, input: TaskInput<K>) => request<{ task: TaskView }>("POST", `/api/tasks/${name}`, input),
  /** Long poll: answers when the task ends, or after about 20 seconds. Includes the new state once it is done. */
  task: (id: string) => request<{ task: TaskView; state?: State }>("GET", `/api/tasks/${p(id)}`),
  cancelTask: (id: string) => request<{ task: TaskView }>("DELETE", `/api/tasks/${p(id)}`),

  ai: () => request<AiStatus>("GET", "/api/ai"),
  refreshAi: () => request<AiStatus>("POST", "/api/ai/refresh"),
  startLogin: () => request<LoginView>("POST", "/api/ai/login"),
  login: (id: string) => request<LoginView>("GET", `/api/ai/login/${p(id)}`),
  answerLogin: (id: string, value: string) => request<LoginView>("POST", `/api/ai/login/${p(id)}`, { value }),
  cancelLogin: (id: string) => request<LoginView>("DELETE", `/api/ai/login/${p(id)}`),

  backupUrl: "/api/backup",
  /** Replaces everything. The server keeps the replaced file next to the data. */
  restore: (file: File) => request<Mutation>("POST", "/api/restore", file),
};

/** Runs a task to its end. Navigation does not stop it: saved results are in the state either way. */
export async function runTask<K extends TaskName>(name: K, input: TaskInput<K>, onState: (state: State) => void, onStart: (task: TaskView) => void = () => {}): Promise<TaskResults[K]> {
  const { task } = await api.startTask(name, input);
  onStart(task);
  for (;;) {
    const update = await api.task(task.id);
    if (update.state) onState(update.state);
    if (update.task.status === "done") return update.task.result as TaskResults[K];
    if (update.task.status !== "running") throw new ApiError(422, update.task.error ?? "中止しました。");
  }
}
