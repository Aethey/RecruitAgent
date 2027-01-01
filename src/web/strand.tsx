// The line language: every company is one line, and its shape says where the application stands. The words beside it always say the same.
import { INTERVIEW_KINDS, STAGES, type Application } from "../shared/model.ts";
import { daysFrom, relativeDay, toDate } from "./dates.ts";
import { needsDebrief, nextInterview, stageLabel } from "./pipeline.ts";

/** wave: an interview is coming. echo: one is over, its notes are not written. ticks: one per waiting day. dots: undecided. */
export type Shape = "wave" | "echo" | "ticks" | "dots" | "offer" | "line" | "ended";
export type Signal = { shape: Shape; text: string; days: number };

export function signalOf(a: Application, now: Date): Signal {
  const say = (shape: Shape, detail = "", days = 0): Signal => ({ shape, days, text: [STAGES[a.stage], detail].filter(Boolean).join("・") });
  if (a.stage === "closed") return { shape: "ended", text: stageLabel(a), days: 0 };
  const next = nextInterview(a, now);
  if (next) { const date = toDate(next.at); return say("wave", `${INTERVIEW_KINDS[next.kind]} ${date ? relativeDay(daysFrom(now, date)) : "日程未定"}`); }
  const open = a.interviews.find((i) => needsDebrief(i, now));
  if (open) return say("echo", `${INTERVIEW_KINDS[open.kind]}の振り返り待ち`);
  if (a.stage === "offer") return say("offer");
  if (a.stage === "interested") return say("dots");
  const sent = a.stage === "applied" ? toDate(a.appliedOn) : null;
  if (sent) { const days = Math.max(0, -daysFrom(now, sent)); return say("ticks", days ? `${days}日目` : "今日応募", days); }
  const last = [...a.interviews].filter((i) => i.status === "done").sort((x, y) => y.at.localeCompare(x.at))[0];
  return say("line", last ? { waiting: "結果待ち", passed: `${INTERVIEW_KINDS[last.kind]}を通過`, failed: "不通過" }[last.result] : "");
}
const curve = (height: (x: number) => number) => Array.from({ length: 151 }, (_, i) => `${i ? "L" : "M"}${i * 4} ${(12 + height(i * 4)).toFixed(1)}`).join("");
const WAVE = curve((x) => Math.sin(x / 600 * Math.PI * 9) * 5.5);
const ECHO = curve((x) => Math.sin((x - 330) / 9.5) * 9 * Math.exp(-(((x - 330) / 62) ** 2)));
export function Strand({ signal: { shape, days } }: { signal: Signal }) {
  if (shape === "ticks") return <span class="strand ticks" aria-hidden="true">{Array.from({ length: Math.min(days, 30) }, (_, i) => <i key={i} />)}</span>;
  return (
    <svg class={`strand ${shape}`} viewBox="0 0 600 24" preserveAspectRatio="none" aria-hidden="true">
      {shape === "offer" && <path d="M0 7H600" />}
      <path d={shape === "wave" ? WAVE : shape === "echo" ? ECHO : shape === "offer" ? "M0 17H600" : shape === "ended" ? "M0 12H90" : "M0 12H600"} />
    </svg>
  );
}
/** The line that runs from the main button towards the face. */
const FLOW = curve((x) => Math.sin((x - 90) / 62) * 9 * Math.min(1, Math.max(0, (x - 90) / 260)));
export const Flow = () => <svg class="flow" viewBox="0 0 600 24" preserveAspectRatio="none" aria-hidden="true"><path d={FLOW} /></svg>;
