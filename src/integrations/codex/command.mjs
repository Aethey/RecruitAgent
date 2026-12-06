import { existsSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, win32 } from 'node:path';

export function codexCommand() {
  const executable = process.env.CODEX_BIN?.trim() || 'codex';
  if (process.platform !== 'win32') return { executable, prefix: [] };

  const extension = extname(executable).toLowerCase();
  if (extension === '.js' || extension === '.mjs') return { executable: process.execPath, prefix: [executable] };

  // An npm-installed CLI on Windows exposes a .cmd shim. Run its Node entry point directly.
  if (/^codex(?:\.cmd)?$/i.test(basename(executable))) {
    const directories = dirname(executable) === '.' ? (process.env.PATH ?? '').split(win32.delimiter).filter(isAbsolute) : [dirname(executable)];
    for (const directory of directories) {
      const binary = win32.join(directory, 'codex.exe');
      if (!extension && existsSync(binary)) return { executable: binary, prefix: [] };
      const entry = win32.join(directory, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
      if (existsSync(win32.join(directory, 'codex.cmd')) && existsSync(entry)) return { executable: process.execPath, prefix: [entry] };
    }
  }
  return { executable, prefix: [] };
}
