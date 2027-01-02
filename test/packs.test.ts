// Fictional content only.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { gzipSync } from "node:zlib";
import { z } from "zod";
import { ChosenAI } from "../src/server/ai/choice.ts";
import { createApp } from "../src/server/http.ts";
import { Store } from "../src/server/store.ts";
import { Answer, PackFile, type State } from "../src/shared/model.ts";
import { PACK_EXAMPLE, PACK_PROMPT } from "../src/shared/pack-prompt.ts";
import { chooseQuestions, wasPractised } from "../src/shared/packs.ts";
import { demoState, emptyState, FakeAI, resume } from "./fixtures.ts";

const file = (extra: object = {}) => ({ format: "recruit-agent-pack", version: 1, title: "架空の一次面接", ...extra });
const q = (question: string, extra: object = {}) => ({ category: "technical", question, ...extra });

async function start(t: TestContext, initial: State = emptyState()) {
  const dir = await mkdtemp(join(tmpdir(), "recruitagent-packs-")), path = join(dir, "v2.json"), store = new Store(path), ai = new FakeAI();
  await store.replace(initial);
  const app = createApp({ store, ai: new ChosenAI({ codex: ai, claude: new FakeAI(0, "claude") }, initial.settings), publicDir: resolve("public") });
  await new Promise<void>(done => app.server.listen(0, "127.0.0.1", done));
  const base = `http://localhost:${(app.server.address() as AddressInfo).port}`;
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });
  async function send(method: string, route: string, body?: string | Uint8Array<ArrayBuffer>, status = 200, type = "application/json") {
    const response = await fetch(base + route, { method, headers: body === undefined ? {} : { "Content-Type": type }, body });
    const data = await response.json() as any;
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  const call = (method: string, route: string, body?: unknown, status = 200) => send(method, route, body === undefined ? undefined : JSON.stringify(body), status);
  const task = async (name: string, input: unknown) => { const { task } = await call("POST", `/api/tasks/${name}`, input); return (await call("GET", `/api/tasks/${task.id}`)).task; };
  return { store, ai, path, send, call, task };
}

test("練習パックは、確かめてから取り込み、下書きと未確認で入る", async t => {
  const { call, store } = await start(t);
  const pack = { ...PACK_EXAMPLE, answers: PACK_EXAMPLE.answers.map(a => ({ ...a, status: "ready" })), experiences: PACK_EXAMPLE.experiences.map(e => ({ ...e, missing: [], confirmed: true })) };
  const { preview } = await call("POST", "/api/packs/preview", pack);
  assert.deepEqual([preview.title, preview.answers.length, preview.experiences.length, preview.coachNotesUsed, preview.sameTitle], [PACK_EXAMPLE.title, 2, 1, true, false]);
  assert.deepEqual(store.snapshot(), emptyState(), "確かめるだけでは保存しない");

  const { state, id } = await call("POST", "/api/packs", pack);
  assert.ok(state.answers.every((a: Answer) => a.status === "draft")); assert.equal(state.experiences[0].confirmed, false);
  assert.equal(state.answers[0].script, PACK_EXAMPLE.answers[0].script); assert.equal(state.answers[1].targetSeconds, 30);
  assert.equal(state.profile.coachNotes, PACK_EXAMPLE.coachNotes);
  assert.deepEqual(state.packs.map((p: any) => [p.id, p.answerIds.length, p.experienceIds.length]), [[id, 2, 1]]);
  assert.equal((await call("PATCH", `/api/packs/${id}`, { title: " 新しい名前 " })).state.packs[0].title, "新しい名前");
  await call("PATCH", `/api/packs/${id}`, { title: " " }, 400);
});

test("必須でない項目は省ける", async t => {
  const { call } = await start(t);
  const { state } = await call("POST", "/api/packs", file({ answers: [q("架空の質問")] }));
  const { category, points, script, note, targetSeconds } = state.answers[0];
  assert.deepEqual({ category, points, script, note, targetSeconds }, { category: "technical", points: [], script: "", note: "", targetSeconds: 60 });
  assert.equal((await call("POST", "/api/packs", file())).state.packs.length, 2);
});

test("形式が違うときは、項目を示して何も書き込まない", async t => {
  const { send, call, path } = await start(t, demoState());
  const before = await readFile(path, "utf8");
  const cases: [unknown, RegExp][] = [
    [{ ...file(), format: "other" }, /format：.*recruit-agent-pack/], [{ ...file(), version: 2 }, /version：1 /], [{ ...file(), title: undefined }, /title：必須/], [{ ...file(), title: " " }, /title：空に/],
    [file({ answers: [q("よい質問"), { question: "分類がない" }] }), /answers\[1\]\.category（2番目）：必須/],
    [file({ answers: [q("質問", { category: "tech" })] }), /answers\[0\]\.category（1番目）：.*"basic".*のどれか/],
    [file({ answers: [q("あ".repeat(401))] }), /answers\[0\]\.question（1番目）：400文字まで/],
    [file({ answers: [q("質問", { points: Array(9).fill("要点") })] }), /points（1番目）：8件まで/],
    [file({ answers: [q("質問", { targetSeconds: 5 })] }), /targetSeconds（1番目）：10以上/], [file({ answers: [q("質問", { targetSeconds: "60" })] }), /targetSeconds（1番目）：数値で/],
    [file({ answers: [q("質問", { script: null })] }), /script（1番目）：文字列で/],
    [file({ experiences: [{ tech: ["あ".repeat(61)] }] }), /experiences\[0\]\.tech\[0\]（1番目）：60文字まで/],
    [file({ coachNotes: "あ".repeat(6001) }), /coachNotes：6000文字まで/], [[], /ファイル全体：オブジェクトで/],
  ];
  for (const [value, expected] of cases) for (const route of ["/api/packs/preview", "/api/packs"]) assert.match((await call("POST", route, value, 400)).error, expected);
  assert.match((await send("POST", "/api/packs", "```json\n{}\n```", 400)).error, /JSONとして読み取れません/);
  assert.equal(await readFile(path, "utf8"), before);
});

test("登録済みの質問と経験は書き換えず、パックに入れるだけにする", async t => {
  const initial = demoState(), { call, store } = await start(t, initial);
  const pack = file({
    answers: [q("自己紹介をお願いします。", { script: "上書きされては困る" }), q("架空の新しい質問"), q(" 架空の新しい質問 ", { script: "二つ目" })],
    experiences: [{ title: initial.experiences[0].title, action: "上書きされては困る" }, { action: "題名なし" }, { action: "題名なしの二つ目" }], coachNotes: "置き換えないメモ",
  });
  const { preview } = await call("POST", "/api/packs/preview", pack);
  assert.deepEqual(preview.answers.map((a: any) => a.existing), [true, false]); assert.deepEqual(preview.experiences.map((e: any) => e.existing), [true, false, false]);
  assert.equal(preview.repeated, 1); assert.equal(preview.coachNotesUsed, false); assert.equal(preview.coachNotes, "置き換えないメモ");
  const { id } = await call("POST", "/api/packs", pack), after = store.snapshot();
  assert.deepEqual(after.answers.slice(0, initial.answers.length), initial.answers); assert.deepEqual(after.experiences.slice(0, initial.experiences.length), initial.experiences);
  assert.equal(after.profile.coachNotes, initial.profile.coachNotes); assert.equal(after.answers.length, initial.answers.length + 1);
  assert.ok(after.packs[0].answerIds.includes("ans-intro"));
  await call("DELETE", `/api/packs/${id}`);
  const left = store.snapshot();
  assert.deepEqual([left.answers, left.experiences, left.packs], [initial.answers, initial.experiences, []], "元からあったものは消さない");
});

test("削除で消えるのは、そのパックが加え、直しておらず、ほかのパックにないものだけ", async t => {
  const { call, store } = await start(t);
  const first = await call("POST", "/api/packs", file({ answers: ["そのまま", "共有", "直した"].map(x => q(x)), experiences: [{ title: "そのままの経験" }, { title: "確認した経験" }] }));
  const second = await call("POST", "/api/packs", file({ title: "別のパック", answers: [q("共有")] }));
  const find = (question: string) => store.snapshot().answers.find(a => a.question === question)!;
  await new Promise(done => setTimeout(done, 5));
  await call("PATCH", `/api/answers/${find("直した").id}`, { script: "自分の言葉" });
  await call("PATCH", `/api/experiences/${store.snapshot().experiences[1].id}`, { confirmed: true });
  await call("PATCH", "/api/settings", { practicePackId: first.id });
  const practice = await call("POST", "/api/practices", { mode: "single", title: "そのまま", answerId: find("そのまま").id });
  await call("POST", `/api/practices/${practice.id}/turns`, { question: "そのまま", answer: "架空の回答" });
  const { state } = await call("DELETE", `/api/packs/${first.id}`);
  assert.deepEqual(state.answers.map((a: Answer) => a.question), ["共有", "直した"]); assert.deepEqual(state.experiences.map((e: any) => e.title), ["確認した経験"]);
  assert.equal(state.practices[0].turns[0].answer, "架空の回答"); assert.equal(state.settings.practicePackId, "");
  assert.deepEqual(state.packs.map((p: any) => p.id), [second.id]);
  await call("DELETE", `/api/packs/${first.id}`, undefined, 404);

  const again = (await call("POST", "/api/packs", file({ answers: [q("そのまま")] }))).state as State;
  assert.ok(wasPractised(again.practices, again.answers.find(a => a.question === "そのまま")!), "同じ質問が戻れば、前の練習も数える");
  assert.deepEqual((await call("DELETE", `/api/answers/${find("共有").id}`)).state.packs[0].answerIds, [], "一問だけ消すと、パックからも外れる");
});

test("パックを選んだ模擬面接は、その中の質問だけを出す", async t => {
  const { call, task, ai, store } = await start(t, { ...emptyState(), profile: { ...emptyState().profile, resumeText: resume } });
  const inPack = ["架空の質問A", "架空の質問B"];
  await call("POST", "/api/answers", { question: "パックにない質問" });
  const { id: packId } = await call("POST", "/api/packs", file({ answers: [...inPack.map(x => q(x)), q("御社の開発体制を教えてください。", { category: "reverse" })] }));
  const { id, state } = await call("POST", "/api/practices", { mode: "mock", title: "架空", plannedTurns: 5, packId });
  assert.equal(state.practices[0].plannedTurns, 2, "足りない分をほかから補わない");
  await call("DELETE", `/api/packs/${packId}`);
  const asked: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { question } = (await task("mockNext", { practiceId: id })).result; asked.push(question);
    await call("POST", `/api/practices/${id}/turns`, { question, answer: "架空の回答" });
  }
  assert.deepEqual(asked.sort(), inPack, "始めたあとにパックを消しても続けられる"); assert.equal(ai.requests.length, 0);
  await call("POST", "/api/tasks/mockNext", { practiceId: id }, 409);
  assert.equal((await task("mockReport", { practiceId: id })).status, "done");
  const empty = await call("POST", "/api/packs", file({ title: "質問なし" }));
  await call("POST", "/api/practices", { mode: "mock", title: "架空", plannedTurns: 3, packId: empty.id }, 400);
  await call("POST", "/api/practices", { mode: "mock", title: "架空", plannedTurns: 3, packId: "none" }, 404);
  assert.equal(store.snapshot().practices.length, 1);
});
test("模擬面接は自己紹介で始まり、長いときは逆質問で終わる", () => {
  const answers = [["reverse", "最後に質問はありますか。"], ["technical", "技術1"], ["technical", "技術2"], ["career", "転職理由"], ["other", "その他"], ["basic", "自己紹介をお願いします。"]]
    .map(([category, question], i) => Answer.parse({ id: String(i), category, question, updatedAt: "" }));
  for (let i = 0; i < 30; i++) {
    const long = chooseQuestions(answers, 5), short = chooseQuestions(answers, 3);
    assert.equal(new Set(long).size, 5); assert.equal(long[0], "自己紹介をお願いします。"); assert.equal(long[4], "最後に質問はありますか。");
    assert.equal(short.length, 3); assert.equal(short[0], "自己紹介をお願いします。"); assert.ok(!short.includes("最後に質問はありますか。"));
  }
});

test("前の版の記録とバックアップを、そのまま読み込める", async t => {
  const { send, call, store } = await start(t);
  const old = JSON.parse(JSON.stringify(demoState()));
  delete old.packs; delete old.settings.practicePackId; for (const p of old.practices) delete p.questions;
  const dir = await mkdtemp(join(tmpdir(), "recruitagent-old-")); t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "v2.json"), JSON.stringify(old));
  const loaded = new Store(join(dir, "v2.json")); await loaded.load();
  for (const state of [loaded.snapshot(), (await send("POST", "/api/restore", new Uint8Array(gzipSync(JSON.stringify(old))), 200, "application/gzip")).state as State]) {
    assert.deepEqual(state.packs, []); assert.equal(state.settings.practicePackId, ""); assert.deepEqual(state.practices[0].questions, []);
    assert.deepEqual(state.answers, old.answers); assert.deepEqual(state.experiences, old.experiences);
  }
  await call("POST", "/api/packs", file({ answers: [q("架空の質問")] }));
  assert.equal(Store.check(JSON.parse(JSON.stringify(store.snapshot()))).packs.length, 1);
});

test("コピーするプロンプトは、実際の形式と上限に一致する", () => {
  const schema = z.toJSONSchema(PackFile, { io: "input" }) as any, line = (name: string, from = 0) => { const at = PACK_PROMPT.indexOf(`\n- ${name}`, from); assert.ok(at > 0, name); return PACK_PROMPT.slice(at + 1, PACK_PROMPT.indexOf("\n", at + 1)); };
  const check = (properties: any, from: number) => {
    for (const [name, p] of Object.entries<any>(properties)) for (const limit of [p.maxLength, p.maxItems, p.items?.maxLength, name === "targetSeconds" && p.maximum]) if (limit) assert.match(line(name, from), new RegExp(`${limit}(字|件|個|の整数)`), name);
  };
  check(schema.properties, PACK_PROMPT.indexOf("最上位の項目"));
  check(schema.properties.answers.items.properties, PACK_PROMPT.indexOf("answers の各項目"));
  check(schema.properties.experiences.items.properties, PACK_PROMPT.indexOf("experiences の各項目"));
  assert.ok(PackFile.parse(PACK_EXAMPLE));
  assert.deepEqual(JSON.parse(PACK_PROMPT.slice(PACK_PROMPT.indexOf("{\n"), PACK_PROMPT.lastIndexOf("\n}") + 2)), PACK_EXAMPLE);
});
