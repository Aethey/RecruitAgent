import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { ClaudeCodeAI } from "../src/server/ai/claude-code.ts";

async function start(t: TestContext, mode: string, model = "") {
  const dir = await mkdtemp(join(tmpdir(), "recruitagent-claude-test-")), log = join(dir, "log");
  Object.assign(process.env, { CLAUDE_PATH: resolve("test/fake-claude.mjs"), FAKE_CLAUDE_LOG: log, FAKE_CLAUDE: mode, CLAUDECODE: "1" });
  const ai = new ClaudeCodeAI(model);
  t.after(async () => { await ai.close(); delete process.env.CLAUDE_PATH; delete process.env.CLAUDECODE; await rm(dir, { recursive: true, force: true }); });
  const ask = (signal: AbortSignal = new AbortController().signal) => ai.ask({ system: "助言者", prompt: "佐藤 健の経歴", effort: "low", signal });
  return { ai, ask, log: async () => (await readFile(log, "utf8")).trim().split("\n").map(line => JSON.parse(line) as { args: string[]; input: string; cwd: string; nested: string | null }) };
}

test("Claude Codeには文章だけを書かせ、個人の内容を引数に出さない", async t => {
  const { ai, ask, log } = await start(t, "in", "opus");
  const status = await ai.status();
  assert.equal(status.connected, true); assert.equal(status.destination, "Anthropic"); assert.equal(status.model, "opus");
  assert.equal(await ask(), '{"ok":true}');
  const call = (await log()).at(-1)!, after = (name: string) => call.args[call.args.indexOf(name) + 1];
  assert.equal(call.input, "佐藤 健の経歴"); assert.ok(!call.args.join(" ").includes("佐藤"));
  assert.equal(after("--tools"), ""); assert.equal(after("--disallowedTools"), "mcp__*"); assert.equal(after("--model"), "opus");
  for (const option of ["--strict-mcp-config", "--safe-mode", "--no-session-persistence"]) assert.ok(call.args.includes(option), option);
  assert.match(call.cwd, /recruitagent-claude-/); assert.equal(call.nested, null);
});
test("Claude Codeの設定が別の会社を指すときは、送信先を示し、モデルは設定に任せる", async t => {
  const { ai, ask, log } = await start(t, "elsewhere", "opus");
  const status = await ai.status();
  assert.equal(status.destination, "api.example.com"); assert.deepEqual(status.models.map(m => m.id), [""]);
  await ask();
  assert.ok(!(await log()).at(-1)!.args.includes("--model"));
});
test("Claude Codeが使えないときは、次にすることを伝える", async t => {
  const out = await start(t, "out");
  const status = await out.ai.status();
  assert.equal(status.connected, false); assert.match(status.reason!, /claude auth login/);
  await assert.rejects(out.ask(), /claude auth login/);
  process.env.FAKE_CLAUDE = "in";
  assert.equal((await out.ai.refresh()).connected, true, "サインインしたあとは確かめ直せる");
  process.env.FAKE_CLAUDE = "limit"; await assert.rejects(out.ask(), /利用上限/);
  process.env.FAKE_CLAUDE = "old"; await assert.rejects(out.ask(), /claude update/);
});
test("中止すると、Claude Codeも止まる", async t => {
  const { ai, ask } = await start(t, "slow"), controller = new AbortController();
  await ai.status();
  setTimeout(() => controller.abort(new Error("stopped")), 300);
  await assert.rejects(ask(controller.signal), /stopped/);
});
