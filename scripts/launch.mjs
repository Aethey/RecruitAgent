// Double-click start: install what is missing, build, serve, open the browser.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig, openBrowser, root, serverPort } from "./runtime.mjs";

function run(command, args, env = process.env) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit", env, shell: process.platform === "win32" && command === "npm" });
    const forward = signal => child.kill(signal);
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, forward);
    child.on("error", fail);
    child.on("exit", code => {
      for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.off(signal, forward);
      code ? fail(new Error(`${command} が終了しました（${code}）。上のメッセージを確認してください。`)) : done();
    });
  });
}
async function alreadyRunning(url) {
  try { return (await (await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1_500) })).json()).app === "recruit-agent"; }
  catch { return false; }
}
function dependenciesInstalled() {
  const { dependencies, devDependencies } = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  return Object.entries({ ...dependencies, ...devDependencies }).every(([name, version]) => {
    const file = resolve(root, "node_modules", name, "package.json");
    return existsSync(file) && JSON.parse(readFileSync(file, "utf8")).version === version;
  });
}
try {
  loadConfig();
  const url = `http://localhost:${serverPort()}`;
  if (await alreadyRunning(url)) {
    console.log(`すでに起動しています: ${url}`);
    openBrowser(url);
  } else {
    if (!dependenciesInstalled()) await run("npm", ["ci", "--ignore-scripts"]);
    await run(process.execPath, ["scripts/build-web.mjs"]);
    await run(process.execPath, ["--import", "tsx", "src/server/main.ts"], { ...process.env, OPEN_BROWSER: process.env.OPEN_BROWSER ?? "1" });
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
