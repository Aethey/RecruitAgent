// Server state, AI status and running tasks, in one place shared by every page.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "preact/hooks";
import type { AiStatus, State, TaskInput, TaskName, TaskResults, TaskView } from "../shared/model.ts";
import { api, ApiError, type Mutation } from "./api.ts";

export type TaskEntry<K extends TaskName = TaskName> = {
  key: string; name: K; input: TaskInput<K>; id?: string; startedAt: number;
  status: "running" | "done" | "failed"; cancelled?: boolean; error?: string; result?: TaskResults[K];
};
type Store = {
  state: State | null; loadError: string; ai: AiStatus | null;
  tasks: Record<string, TaskEntry>;
  toast: { text: string; tone: "info" | "error"; id: number } | null;
  dialog: "capture" | "manual" | "connect" | "voice" | null;
};
let store: Store = { state: null, loadError: "", ai: null, tasks: {}, toast: null, dialog: null };
const listeners = new Set<() => void>();
function set(patch: Partial<Store>) {
  store = { ...store, ...patch };
  for (const listener of listeners) listener();
}
export function useStore(): Store {
  const [, update] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const listener = () => update(undefined as never);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return store;
}
/** Pages render only after the state has loaded. */
export const useAppState = (): State => useStore().state!;

export const message = (error: unknown) => error instanceof Error ? error.message : "処理に失敗しました。";
let toastId = 0;
export function notify(text: string, tone: "info" | "error" = "info") {
  const id = ++toastId;
  set({ toast: { text, tone, id } });
  setTimeout(() => { if (store.toast?.id === id) set({ toast: null }); }, tone === "error" ? 8_000 : 3_000);
}
export const openDialog = (dialog: Store["dialog"]) => set({ dialog });

// Requests that answer with the whole state run one at a time, so an older answer never replaces a newer one.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}
export const mutate = (call: () => Promise<Mutation>): Promise<Mutation> =>
  inOrder(async () => { const result = await call(); set({ state: result.state }); return result; });
export const refresh = () => inOrder(async () => { set({ state: (await api.state()).state, loadError: "" }); });

let asked = 0;
export async function loadAi(call: () => Promise<AiStatus> = api.ai) {
  const turn = ++asked;
  // After a change of AI, a slow answer about the previous one must not replace the new one.
  try { const ai = await call(); if (turn === asked) set({ ai }); } catch { /* The next AI request reports the problem. */ }
}
export async function load() {
  try { await refresh(); } catch (error) { set({ loadError: message(error) }); return; }
  void loadAi();
  try { for (const task of (await api.tasks()).tasks) if (task.status === "running") void resume(task); } catch { /* optional */ }
}

// ───────────── Tasks ─────────────

/** What a task is about: two runs with the same key show in the same place. */
export function taskKey<K extends TaskName>(name: K, input: TaskInput<K>): string {
  const i = input as Record<string, unknown>;
  const subject = i.interviewId ?? i.practiceId ?? (name === "draftAnswer" ? i.question : i.applicationId) ?? "";
  return [name, subject, i.turn ?? ""].join("|");
}
function setTask(key: string, patch: Partial<TaskEntry> | null) {
  const tasks = { ...store.tasks };
  if (patch === null) delete tasks[key];
  else if (tasks[key]) tasks[key] = { ...tasks[key], ...patch };
  set({ tasks });
}
export const clearTask = (key: string) => setTask(key, null);

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Follows a task that is already running on the server; survives sleep and short outages. */
async function follow(id: string): Promise<unknown> {
  for (let failures = 0; ;) {
    let task: TaskView;
    try { ({ task } = await api.task(id)); failures = 0; }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0 || ++failures > 5) throw error;
      await wait(2_000);
      continue;
    }
    if (task.status === "done") return task.result;
    if (task.status !== "running") throw new ApiError(422, task.error ?? "中止しました。");
  }
}
async function settle(key: string, startedAt: number, work: Promise<unknown>): Promise<unknown> {
  const current = () => store.tasks[key]?.startedAt === startedAt;
  try {
    const result = await work;
    await refresh().catch(() => undefined);
    if (current()) setTask(key, { status: "done", result: result as never });
    return result;
  } catch (error) {
    if (current()) setTask(key, store.tasks[key]!.cancelled ? null : { status: "failed", error: message(error) });
    if (error instanceof ApiError && error.status !== 0) void loadAi();
    return undefined;
  }
}
function resume(task: TaskView) {
  const key = taskKey(task.name, task.input as never);
  const startedAt = new Date(task.startedAt).getTime() || Date.now();
  set({ tasks: { ...store.tasks, [key]: { key, name: task.name, input: task.input as never, id: task.id, startedAt, status: "running" } } });
  return settle(key, startedAt, follow(task.id));
}
/** Starts a task and resolves with its result, or undefined when it failed or was cancelled (shown by TaskStatus). */
export async function startTask<K extends TaskName>(name: K, input: TaskInput<K>): Promise<TaskResults[K] | undefined> {
  if (store.ai && !store.ai.connected) { openDialog("connect"); return undefined; }
  const key = taskKey(name, input);
  if (store.tasks[key]?.status === "running") return undefined;
  const startedAt = Date.now();
  set({ tasks: { ...store.tasks, [key]: { key, name, input: input as never, startedAt, status: "running" } } });
  const work = async () => {
    const { task } = await api.startTask(name, input);
    setTask(key, { id: task.id });
    if (store.tasks[key]?.cancelled) void stopOnServer(task.id);
    return follow(task.id);
  };
  return await settle(key, startedAt, work()) as TaskResults[K] | undefined;
}
async function stopOnServer(id: string) {
  await api.cancelTask(id).catch(() => notify("中止できませんでした。処理が終わるまでお待ちください。", "error"));
}
export function cancelTask(key: string) {
  const entry = store.tasks[key];
  if (!entry) return;
  setTask(key, { cancelled: true });
  if (entry.id) void stopOnServer(entry.id);
}
export function useTask<K extends TaskName>(name: K, input: TaskInput<K>): TaskEntry<K> | undefined {
  return useStore().tasks[taskKey(name, input)] as TaskEntry<K> | undefined;
}

/** Busy flag and error for one save button. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async <T>(job: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError("");
    try { return await job(); } catch (reason) { setError(message(reason)); return undefined; } finally { setBusy(false); }
  };
  return { busy, error, run };
}
/** One-click changes such as the stage menu: failures go to the toast. */
export async function quick(call: () => Promise<Mutation>, done = ""): Promise<Mutation | undefined> {
  try { const result = await mutate(call); if (done) notify(done); return result; }
  catch (error) { notify(message(error), "error"); return undefined; }
}
/** `quick` for adding something: a second press while the first is being saved does nothing. */
export function useOnce() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const once: typeof quick = async (call, done) => {
    if (running.current) return undefined;
    running.current = true; setBusy(true);
    try { return await quick(call, done); } finally { running.current = false; setBusy(false); }
  };
  return { busy, once };
}
/** The current time, renewed every minute and when the window comes back. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 60_000);
    addEventListener("focus", tick);
    return () => { clearInterval(timer); removeEventListener("focus", tick); };
  }, []);
  return now;
}
