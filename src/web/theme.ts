import { readLocal, writeLocal } from "./drafts.ts";
export const THEMES = { system: "Macの設定に合わせる", light: "ライト", dark: "ダーク" } as const;
export type Theme = keyof typeof THEMES;
export const currentTheme = (): Theme => { const saved = readLocal<Theme>("theme"); return saved && saved in THEMES ? saved : "system"; };
export function applyTheme(theme: Theme = currentTheme()) {
  writeLocal("theme", theme);
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
