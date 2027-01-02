import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { z } from "zod";
import { Answer, Application, Experience, Inputs, MAX_ATTEMPTS, type State } from "../shared/model.ts";
import { chooseQuestions, packAnswers } from "../shared/packs.ts";
import { CODEX_VOICES, READING_RATES, type CodexVoice, type ReadingRate } from "../shared/voice.ts";
import { Login } from "./ai/login.ts";
import type { ChosenAI } from "./ai/choice.ts";
import type { Voice } from "./ai/codex-voice.ts";
import { Coach } from "./coach.ts";
import { AppError, describe } from "./errors.ts";
import { readPosting, type PostingReader } from "./posting.ts";
import { addInterview, addLog, applyIntake, checkConfirmed, findApplication, findInterview, findPack, findPractice, localDay, moveStage, newId, sent, timestamp, withDebriefTime } from "./records.ts";
import { importPack, previewPack, readPack, removePack } from "./packs.ts";
import { resumeText } from "./resume.ts";
import { Store } from "./store.ts";
import { Tasks } from "./tasks.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const MAX_JSON = 1_000_000, MAX_FILE = 50_000_000;

type Context = { request: IncomingMessage; params: string[] };
type Handler = (context: Context) => unknown;
class Binary { constructor(readonly data: Buffer, readonly filename: string) {} }

async function read(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    if ((length += chunk.length) > limit) throw new AppError(413, "データが大きすぎます。");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function json(request: IncomingMessage): Promise<unknown> {
  // Browsers cannot send this type across sites without a preflight, which is never granted.
  if (!/^application\/json\b/i.test(request.headers["content-type"] ?? "")) throw new AppError(415, "JSON で送信してください。");
  let value: unknown;
  try { value = JSON.parse((await read(request, MAX_JSON)).toString("utf8")); } catch (error) { if (error instanceof AppError) throw error; throw new AppError(400, "送信内容を読み取れません。"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AppError(400, "送信内容を読み取れません。");
  return value;
}

/** Without Codex the browser reads with the computer's own voices. */
const NO_VOICE: Voice = { status: async () => ({ available: false }), open: async () => { throw new AppError(503, "Codexの声は使えません。"); }, end: async () => {}, close: async () => {} };
const VoiceOffer = z.object({ sdp: z.string().min(1).max(20_000), voice: z.enum(Object.keys(CODEX_VOICES) as [CodexVoice]), rate: z.enum(Object.keys(READING_RATES) as [ReadingRate]) });

export function createApp({ store, ai, publicDir, reader = readPosting, voice = NO_VOICE }: { store: Store; ai: ChosenAI; publicDir: string; reader?: PostingReader; voice?: Voice }) {
  const tasks = new Tasks(), login = new Login(ai), coach = new Coach(store, ai, tasks, reader);

  /** Applies a change and answers with the new state. */
  async function change(edit: (state: State) => string | void) {
    const id = await store.update(edit);
    return { state: store.snapshot(), ...(id ? { id } : {}) };
  }
  function remove<K extends "experiences" | "answers" | "applications" | "practices">(list: K, id: string) {
    return change(state => {
      const items = state[list] as { id: string }[], index = items.findIndex(item => item.id === id);
      if (index === -1) throw new AppError(404, "すでに削除されています。");
      items.splice(index, 1);
      if (list === "answers" || list === "experiences") for (const pack of state.packs) {
        for (const key of ["answerIds", "experienceIds", "addedIds"] as const) pack[key] = pack[key].filter(other => other !== id);
      }
    });
  }
  function edit<T extends { id: string; updatedAt: string }>(items: T[], id: string, value: Partial<T>) {
    const item = items.find(i => i.id === id);
    if (!item) throw new AppError(404, "対象が見つかりません。");
    return Object.assign(item, value, { updatedAt: timestamp() });
  }

  const routes: [method: string, pattern: RegExp, handler: Handler][] = [
    ["GET", /^\/api\/health$/, () => ({ app: "recruit-agent" })],
    ["GET", /^\/api\/state$/, () => ({ state: store.snapshot() })],

    ["PATCH", /^\/api\/profile$/, async ({ request }) => {
      const value = sent("profile", await json(request));
      return change(s => { Object.assign(s.profile, value, value.resumeText !== undefined && value.resumeText !== s.profile.resumeText ? { resumeUpdatedAt: timestamp() } : {}); });
    }],
    ["POST", /^\/api\/profile\/resume$/, async ({ request }) => {
      let filename = "";
      try { filename = decodeURIComponent(String(request.headers["x-filename"] ?? "")).slice(0, 300); } catch { /* Reported below. */ }
      if (!filename) throw new AppError(400, "ファイル名を確認できません。");
      const text = await resumeText(filename, await read(request, MAX_FILE));
      return change(s => { Object.assign(s.profile, { resumeFile: filename, resumeText: text, resumeUpdatedAt: timestamp() }); });
    }],
    ["PUT", /^\/api\/profile\/review\/resolved$/, async ({ request }) => {
      const { resolved } = z.object({ resolved: z.array(z.number().int().min(0).max(100)).max(100) }).parse(await json(request));
      return change(s => { if (!s.profile.review) throw new AppError(404, "確認結果がありません。"); s.profile.review.resolved = [...new Set(resolved)]; });
    }],
    ["PATCH", /^\/api\/settings$/, async ({ request }) => {
      const value = sent("settings", await json(request));
      const result = await change(s => { Object.assign(s.settings, value); });
      ai.use(result.state.settings);
      return result;
    }],

    ["POST", /^\/api\/experiences$/, async ({ request }) => {
      const value = sent("experience", await json(request));
      return change(s => { const item = Experience.parse({ ...value, id: newId(), updatedAt: timestamp() }); checkConfirmed(item); s.experiences.push(item); return item.id; });
    }],
    ["PATCH", /^\/api\/experiences\/([\w-]+)$/, async ({ request, params: [id] }) => { const value = sent("experience", await json(request)); return change(s => { checkConfirmed(edit(s.experiences, id, { confirmed: false, ...value })); }); }],
    ["DELETE", /^\/api\/experiences\/([\w-]+)$/, ({ params: [id] }) => remove("experiences", id)],

    ["POST", /^\/api\/answers$/, async ({ request }) => {
      const value = sent("answer", await json(request));
      return change(s => { const item = Answer.parse({ category: "other", ...value, id: newId(), updatedAt: timestamp() }); s.answers.push(item); return item.id; });
    }],
    ["PATCH", /^\/api\/answers\/([\w-]+)$/, async ({ request, params: [id] }) => { const value = sent("answer", await json(request)); return change(s => { edit(s.answers, id, value); }); }],
    ["DELETE", /^\/api\/answers\/([\w-]+)$/, ({ params: [id] }) => remove("answers", id)],

    ["POST", /^\/api\/intake$/, async ({ request }) => { const value = Inputs.intake.parse(await json(request)); return change(s => applyIntake(s, value)); }],
    ["POST", /^\/api\/applications$/, async ({ request }) => {
      const { stage = "interested", closedReason, ...value } = sent("application", await json(request));
      return change(s => {
        const app = Application.parse({ ...value, id: newId(), createdAt: timestamp(), updatedAt: timestamp() });
        addLog(app, "登録"); moveStage(app, stage, closedReason); s.applications.push(app); return app.id;
      });
    }],
    ["PATCH", /^\/api\/applications\/([\w-]+)$/, async ({ request, params: [id] }) => {
      const { stage, closedReason, ...value } = sent("application", await json(request));
      return change(s => {
        const app = findApplication(s, id);
        Object.assign(app, value, { updatedAt: timestamp() });
        if (stage || closedReason) moveStage(app, stage ?? app.stage, closedReason);
      });
    }],
    ["DELETE", /^\/api\/applications\/([\w-]+)$/, ({ params: [id] }) => remove("applications", id)],
    ["POST", /^\/api\/applications\/([\w-]+)\/interviews$/, async ({ request, params: [id] }) => {
      const value = sent("interview", await json(request));
      return change(s => { const app = findApplication(s, id); app.updatedAt = timestamp(); return addInterview(app, value).id; });
    }],
    ["PATCH", /^\/api\/applications\/([\w-]+)\/interviews\/([\w-]+)$/, async ({ request, params: [id, interviewId] }) => {
      const value = withDebriefTime(sent("interview", await json(request)));
      return change(s => { const app = findApplication(s, id); Object.assign(findInterview(app, interviewId), value); app.updatedAt = timestamp(); });
    }],
    ["DELETE", /^\/api\/applications\/([\w-]+)\/interviews\/([\w-]+)$/, ({ params: [id, interviewId] }) => change(s => {
      const app = findApplication(s, id); app.interviews.splice(app.interviews.indexOf(findInterview(app, interviewId)), 1); app.updatedAt = timestamp();
    })],

    ["POST", /^\/api\/practices$/, async ({ request }) => {
      const { packId, ...value } = Inputs.practice.parse(await json(request));
      return change(s => {
        const id = newId(), questions = value.mode === "mock" && packId ? chooseQuestions(packAnswers(s, findPack(s, packId)), value.plannedTurns) : [];
        if (value.mode === "mock" && packId && !questions.length) throw new AppError(400, "この練習パックには、面接で出せる質問がありません。");
        s.practices.push({ ...value, plannedTurns: questions.length || value.plannedTurns, questions, id, turns: [], createdAt: timestamp(), updatedAt: timestamp() });
        return id;
      });
    }],
    ["POST", /^\/api\/practices\/([\w-]+)\/turns$/, async ({ request, params: [id] }) => {
      const value = Inputs.turn.parse(await json(request));
      if (!value.answer.trim()) throw new AppError(400, "回答を入力してください。");
      return change(s => {
        const practice = findPractice(s, id), open = practice.turns.find(t => !t.answer);
        if (practice.mode === "mock") {
          if (!open) throw new AppError(409, "回答する質問がありません。");
          if (value.question !== open.question) throw new AppError(409, "この面接は別の画面で進んでいます。ページを読み直してください。");
          Object.assign(open, { answer: value.answer, seconds: value.seconds, at: timestamp() });
        } else {
          if (practice.turns.length >= MAX_ATTEMPTS) throw new AppError(409, `この練習は${MAX_ATTEMPTS}回に達しました。新しい練習を始めてください。`);
          practice.turns.push({ ...value, at: timestamp() });
        }
        practice.updatedAt = timestamp();
      });
    }],
    ["DELETE", /^\/api\/practices\/([\w-]+)$/, ({ params: [id] }) => remove("practices", id)],

    // The file goes through the same check twice: to show what it would do, and to do it.
    ["POST", /^\/api\/packs\/preview$/, async ({ request }) => ({ preview: previewPack(store.snapshot(), readPack(await read(request, MAX_FILE))) })],
    ["POST", /^\/api\/packs$/, async ({ request }) => { const file = readPack(await read(request, MAX_FILE)); return change(s => importPack(s, file)); }],
    ["PATCH", /^\/api\/packs\/([\w-]+)$/, async ({ request, params: [id] }) => { const { title } = Inputs.pack.parse(await json(request)); return change(s => { findPack(s, id).title = title; }); }],
    ["DELETE", /^\/api\/packs\/([\w-]+)$/, ({ params: [id] }) => change(s => { removePack(s, id); })],

    ["GET", /^\/api\/tasks$/, () => ({ tasks: tasks.list() })],
    ["POST", /^\/api\/tasks\/(\w+)$/, async ({ request, params: [name] }) => ({ task: coach.start(name, await json(request)) })],
    ["GET", /^\/api\/tasks\/([\w-]+)$/, async ({ params: [id] }) => { const task = await tasks.wait(id, 20_000); return { task, ...(task.status === "done" ? { state: store.snapshot() } : {}) }; }],
    ["DELETE", /^\/api\/tasks\/([\w-]+)$/, async ({ params: [id] }) => ({ task: await tasks.cancel(id) })],

    ["GET", /^\/api\/ai$/, () => ai.status()],
    ["POST", /^\/api\/ai\/refresh$/, () => ai.refresh()],
    ["POST", /^\/api\/ai\/login$/, () => login.start()],
    ["GET", /^\/api\/ai\/login\/([\w-]+)$/, ({ params: [id] }) => login.get(id)],
    ["POST", /^\/api\/ai\/login\/([\w-]+)$/, async ({ request, params: [id] }) => login.answer(id, z.object({ value: z.string().min(1).max(5_000) }).parse(await json(request)).value)],
    ["DELETE", /^\/api\/ai\/login\/([\w-]+)$/, ({ params: [id] }) => login.cancel(id)],

    ["GET", /^\/api\/voice$/, () => voice.status()],
    ["POST", /^\/api\/voice\/sessions$/, async ({ request }) => { const value = VoiceOffer.parse(await json(request)); return voice.open(value.sdp, value.voice, value.rate); }],
    ["DELETE", /^\/api\/voice\/sessions\/([\w-]+)$/, async ({ params: [id] }) => { await voice.end(id); return {}; }],

    ["GET", /^\/api\/backup$/, async () => new Binary(await promisify(gzip)(JSON.stringify(store.snapshot())), `recruitagent-${localDay()}.json.gz`)],
    ["POST", /^\/api\/restore$/, async ({ request }) => {
      const file = await read(request, MAX_FILE);
      let value: unknown;
      try { value = JSON.parse((file[0] === 0x1f ? await promisify(gunzip)(file, { maxOutputLength: 200_000_000 }) : file).toString("utf8")); }
      catch { throw new AppError(400, "バックアップを読み取れません。"); }
      const state = Store.check(value);
      // Work on the old records must not finish into the restored ones.
      await tasks.stop();
      await store.replace(state);
      ai.use(state.settings);
      return { state: store.snapshot() };
    }],
  ];

  async function serveFile(path: string, response: ServerResponse) {
    const file = resolve(publicDir, `.${path === "/" ? "/index.html" : path}`), type = TYPES[extname(file)];
    if (!file.startsWith(publicDir) || !type) throw new AppError(404, "ページがありません。");
    const data = await readFile(file).catch(() => { throw new AppError(404, "ページがありません。"); });
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" }).end(data);
  }
  async function handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader("Content-Security-Policy", CSP);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    try {
      // Only this computer, and only pages served from here.
      const host = request.headers.host ?? "", { origin } = request.headers, method = request.method ?? "GET";
      if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host)) throw new AppError(403, "このパソコンからだけ利用できます。");
      if ((origin && origin !== `http://${host}`) || (method !== "GET" && request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")) throw new AppError(403, "ほかのサイトからは利用できません。");
      const path = decodeURIComponent(new URL(request.url ?? "/", `http://${host}`).pathname);
      if (!path.startsWith("/api/")) { if (method !== "GET") throw new AppError(405, "この操作はできません。"); return await serveFile(path, response); }
      for (const [routeMethod, pattern, handler] of routes) {
        const match = routeMethod === method && pattern.exec(path);
        if (!match) continue;
        const result = await handler({ request, params: match.slice(1) });
        if (result instanceof Binary) response.writeHead(200, { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${result.filename}"`, "Cache-Control": "no-store" }).end(result.data);
        else response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(JSON.stringify(result));
        return;
      }
      throw new AppError(404, "この操作はありません。");
    } catch (error) {
      const known = error instanceof AppError ? error : error instanceof z.ZodError ? new AppError(400, `入力内容を確認してください（${error.issues[0]?.path.join(".") || "形式"}）。`) : error instanceof URIError ? new AppError(400, "URL を読み取れません。") : undefined;
      if (!known) console.error("エラー:", describe(error));
      if (response.headersSent) { response.end(); return; }
      response.writeHead(known?.status ?? 500, { "Content-Type": "application/json; charset=utf-8", Connection: "close" }).end(JSON.stringify({ error: known?.message ?? "処理に失敗しました。もう一度お試しください。" }));
    }
  }
  const server = createServer((request, response) => void handle(request, response));
  return {
    server,
    async close() {
      login.stop(); server.close(); server.closeAllConnections();
      await tasks.stop(); await store.flush(); await ai.close(); await voice.close();
    },
  };
}
