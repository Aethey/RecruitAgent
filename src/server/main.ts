import { createServer } from "node:net";
import { resolve } from "node:path";
import { loadConfig, openBrowser, root, serverPort } from "../../scripts/runtime.mjs";
import { ChosenAI } from "./ai/choice.ts";
import { ClaudeCodeAI } from "./ai/claude-code.ts";
import { CodexAI } from "./ai/codex.ts";
import { CodexVoices } from "./ai/codex-voice.ts";
import { createApp } from "./http.ts";
import { Store } from "./store.ts";

loadConfig();
const port = serverPort(), dataDir = resolve(root, process.env.DATA_DIR ?? "data");
// 1.0 kept its records in state.json. 2.0 never touches that file.
const store = new Store(resolve(dataDir, "v2.json"));
await store.load();
const { settings } = store.snapshot();
const ai = new ChosenAI({ codex: await CodexAI.create(dataDir, settings.model), claude: new ClaudeCodeAI() }, settings);
const app = createApp({ store, ai, publicDir: resolve(root, "public"), voice: new CodexVoices() });
app.server.on("error", error => {
  console.error("code" in error && error.code === "EADDRINUSE" ? `ポート ${port} は使用中です。` : error);
  process.exit(1);
});
// Browsers may try ::1 first for "localhost". If another app has this port there, its page would open instead of ours.
await new Promise<void>(done => {
  const probe = createServer().once("error", error => {
    if ("code" in error && error.code === "EADDRINUSE") { console.error(`ポート ${port} は使用中です。`); process.exit(1); }
    done();
  }).listen({ port, host: "::1", ipv6Only: true }, () => probe.close(() => done()));
});
app.server.listen(port, "127.0.0.1", () => {
  const url = `http://localhost:${port}`;
  console.log(`RecruitAgent → ${url}（終了: Ctrl+C）`);
  if (process.env.OPEN_BROWSER === "1") openBrowser(url);
});
let closing = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => {
  if (closing) return;
  closing = true;
  void app.close().finally(() => process.exit(0));
});
