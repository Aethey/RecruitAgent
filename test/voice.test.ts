import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { CodexVoices } from "../src/server/ai/codex-voice.ts";
import { readFaithfully, readToEnd } from "../src/shared/voice.ts";

async function start(t: TestContext, account: string) {
  const dir = await mkdtemp(join(tmpdir(), "recruitagent-voice-test-")), log = join(dir, "log");
  Object.assign(process.env, { CODEX_PATH: resolve("test/fake-codex.mjs"), FAKE_CODEX_LOG: log, FAKE_CODEX_ACCOUNT: account, OPENAI_API_KEY: "must-not-be-used" });
  const voices = new CodexVoices();
  t.after(async () => { await voices.close(); delete process.env.OPENAI_API_KEY; await rm(dir, { recursive: true, force: true }); });
  return { voices, log: async () => (await readFile(log, "utf8")).trim().split("\n").map(line => JSON.parse(line) as any) };
}

test("Codexの声は読むだけで、作業は断り、APIキーを使わない", async t => {
  const { voices, log } = await start(t, "chatgpt");
  assert.deepEqual(await voices.status(), { available: true });
  assert.deepEqual(await voices.open("offer", "himari", "slow"), { id: "thread-1", sdp: "answer" });
  await voices.end("thread-1");
  const lines = await log(), sent = (method: string) => lines.find(line => line.method === method);
  assert.equal(lines[0].key, null);
  assert.equal(sent("thread/start").params.sandbox, "read-only"); assert.equal(sent("thread/start").params.ephemeral, true);
  assert.match(sent("thread/realtime/start").params.prompt, /一字一句変えずに/); assert.match(sent("thread/realtime/start").params.prompt, /ゆっくり/);
  assert.equal(lines.find(line => line.id === 900).error.message, "declined");
  assert.equal(sent("turn/interrupt").params.turnId, "turn-1"); assert.ok(sent("thread/realtime/stop"));
});
test("サインインしていないときは理由を伝え、つながらないときも止まらない", async t => {
  const out = await start(t, "apiKey");
  const status = await out.voices.status();
  assert.equal(status.available, false); assert.match(status.reason!, /codex login/);
  process.env.FAKE_CODEX_ACCOUNT = "chatgpt";
  await assert.rejects(out.voices.open("offer", "miko", "normal"), /つながりませんでした/);
  assert.equal((await out.voices.open("offer", "sol", "normal")).sdp, "answer", "失敗のあとも使える");
});
test("文章と違うことを話した音声は、次のために残さない", () => {
  const text = "なぜ段階的な移行を選んだのですか。ほかの方法と比べた理由も教えてください。";
  assert.ok(readFaithfully(text, "なぜ段階的な移行を選んだのですか？他の方法と比べた理由も教えてください"));
  assert.ok(!readFaithfully(text, "段階的な移行を選んだのは、リリースを止めないためです。"));
  assert.ok(!readFaithfully(text, "なぜ段階的な移行を選んだのですか。"));
  assert.ok(readToEnd(text, text)); assert.ok(!readToEnd(text, text.slice(0, -5)));
});
