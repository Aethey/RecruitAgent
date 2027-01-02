// Finds a command line tool. An app started by double click does not get the PATH of the terminal.
import { access, constants } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export async function findCommand(name: string, preferred?: string): Promise<string | undefined> {
  const folders = [...(process.env.PATH ?? "").split(delimiter).filter(Boolean), "/opt/homebrew/bin", "/usr/local/bin", join(homedir(), ".local/bin"), join(homedir(), ".npm-global/bin")];
  for (const path of [preferred, ...folders.map(folder => join(folder, name))]) {
    if (path && await access(path, constants.X_OK).then(() => true, () => false)) return path;
  }
  return undefined;
}
