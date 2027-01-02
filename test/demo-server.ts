// The app with fictional data and a scripted AI. Nothing is kept after it stops.
//   VOICE=1 also uses the real voices of Codex, which count towards the plan.
//   npm run demo                 DEMO=empty npm run demo   (a new user, AI not connected)
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ChosenAI } from "../src/server/ai/choice.ts";
import { CodexVoices } from "../src/server/ai/codex-voice.ts";
import { createApp } from "../src/server/http.ts";
import { Store } from "../src/server/store.ts";
import { demoState, emptyState, FakeAI } from "./fixtures.ts";

const empty = process.env.DEMO === "empty", port = Number(process.env.PORT ?? 3100);
const dir = await mkdtemp(join(tmpdir(), "recruitagent-demo-"));
await writeFile(join(dir, "v2.json"), JSON.stringify(empty ? emptyState() : demoState()));
const store = new Store(join(dir, "v2.json"));
await store.load();
const ai = new FakeAI(Number(process.env.DELAY ?? 2_500));
ai.connected = !empty;
const claude = new FakeAI(Number(process.env.DELAY ?? 2_500), "claude");
const app = createApp({ store, ai: new ChosenAI({ codex: ai, claude }, store.snapshot().settings), publicDir: resolve(import.meta.dirname, "../public"), ...(process.env.VOICE && { voice: new CodexVoices() }) });
app.server.listen(port, "127.0.0.1", () => console.log(`Demo → http://localhost:${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void app.close().then(() => rm(dir, { recursive: true, force: true })).then(() => process.exit(0)));
