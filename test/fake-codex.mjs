#!/usr/bin/env node
// Stands in for `codex app-server`: answers the calls the voice needs, and writes down everything it was told.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
const log = value => appendFileSync(process.env.FAKE_CODEX_LOG, `${JSON.stringify(value)}\n`);
const send = value => process.stdout.write(`${JSON.stringify(value)}\n`);
log({ args: process.argv.slice(2), key: process.env.OPENAI_API_KEY ?? null });
createInterface({ input: process.stdin }).on("line", line => {
  const { id, method, params, error } = JSON.parse(line);
  log({ id, method, params, error });
  if (id === undefined || !method) return;
  if (method === "account/read") send({ id, result: { account: process.env.FAKE_CODEX_ACCOUNT ? { type: process.env.FAKE_CODEX_ACCOUNT } : null } });
  else if (method === "thread/start") send({ id, result: { thread: { id: "thread-1" } } });
  else if (method === "thread/realtime/start") {
    if (params.voice === "miko") { send({ id, error: { message: "refused" } }); return; }
    send({ id, result: {} });
    send({ id: 900, method: "item/commandExecution/requestApproval", params: { threadId: "thread-1" } });
    send({ method: "turn/started", params: { threadId: "thread-1", turn: { id: "turn-1" } } });
    send({ method: "thread/realtime/sdp", params: { threadId: "thread-1", sdp: "answer" } });
  } else send({ id, result: {} });
});
