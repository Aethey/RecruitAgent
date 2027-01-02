// The voices of Codex that were tried with Japanese, and the rules for reading a text with them.

/** Height as measured on one sentence. */
export const CODEX_VOICES = { himari: "Himari（高め）", juniper: "Juniper（高め）", sol: "Sol（中くらい）", cove: "Cove（低め）", rindo: "Rindo（低め）", miko: "Miko（低め）" } as const;
export type CodexVoice = keyof typeof CODEX_VOICES;
export const READING_RATES = { slow: "ゆっくり", normal: "標準", fast: "速い" } as const;
export type ReadingRate = keyof typeof READING_RATES;
/** Longer texts are read by the computer's own voice. */
export const MAX_READING = 1_500;

const plain = (text: string) => text.normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "");
const pairs = (text: string) => Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2));
/** Whether what was said is the text that was asked for. The voice comes from a conversation model, which could also answer or shorten; spelling may differ a little. */
export function readFaithfully(text: string, said: string): boolean {
  const wanted = pairs(plain(text)), heard = pairs(plain(said)), left = new Map<string, number>();
  if (!wanted.length) return true;
  for (const pair of heard) left.set(pair, (left.get(pair) ?? 0) + 1);
  const shared = wanted.filter((pair) => { const n = left.get(pair) ?? 0; if (n) left.set(pair, n - 1); return n > 0; }).length;
  return 2 * shared / (wanted.length + heard.length) >= 0.8;
}
export const readToEnd = (text: string, said: string): boolean => plain(said).endsWith(plain(text).slice(-3)) && readFaithfully(text, said);
