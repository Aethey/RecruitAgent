#!/usr/bin/env node
// Stands in for the `claude` command: answers as FAKE_CLAUDE says, and writes down what it was told.
import { appendFileSync } from "node:fs";
import { text } from "node:stream/consumers";
const args = process.argv.slice(2), mode = process.env.FAKE_CLAUDE;
const input = await text(process.stdin);
appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify({ args, input, cwd: process.cwd(), nested: process.env.CLAUDECODE ?? null })}\n`);
if (args[0] === "auth") {
  if (args.includes("--text")) console.log(mode === "elsewhere" ? "Auth token: ANTHROPIC_AUTH_TOKEN\nAnthropic base URL: https://api.example.com/anthropic" : "Login method: Claude account");
  else console.log(JSON.stringify({ loggedIn: mode !== "out", authMethod: "claude.ai", apiProvider: "firstParty" }));
  process.exit(mode === "out" ? 1 : 0);
}
if (mode === "slow") setInterval(() => {}, 1_000);
else if (mode === "old") { console.error("error: unknown option '--safe-mode'"); process.exit(1); }
else if (mode === "limit") { console.log(JSON.stringify({ is_error: true, subtype: "success", api_error_status: 429, result: "You've hit your limit" })); process.exit(1); }
else console.log(JSON.stringify({ is_error: false, subtype: "success", result: "{\"ok\":true}" }));
