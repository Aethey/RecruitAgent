// The time ruler: speaking time on one scale, with the first ten seconds marked as the place for the conclusion.
import { duration } from "./dates.ts";
import { OPENING_SECONDS } from "./speech.ts";

export const scaleFor = (target: number, longest: number) => Math.max(target * 1.4, longest * 1.08, 20);

export function Ruler({ seconds, target, scale = scaleFor(target, seconds), labels = true }: { seconds: number; target: number; scale?: number; labels?: boolean }) {
  const at = (value: number) => `${Math.min(100, value / scale * 100)}%`;
  const over = seconds > target;
  return (
    <div class={labels ? "ruler" : "ruler slim"} role="img" aria-label={seconds ? `${duration(seconds)}。目安は${duration(target)}` : `目安は${duration(target)}`}>
      {labels && <div class="ruler-labels" aria-hidden="true">
        <span style={{ left: 0 }}>結論</span>
        <span class="ruler-target" style={{ left: at(target) }}>目安 {duration(target)}</span>
      </div>}
      <div class="ruler-track">
        <div class="ruler-opening" style={{ width: at(OPENING_SECONDS) }} />
        <div class="ruler-fill" style={{ width: at(Math.min(seconds, target)) }} />
        {over && <div class="ruler-over" style={{ left: at(target), width: `calc(${at(seconds)} - ${at(target)})` }} />}
        <i class="ruler-goal" style={{ left: at(target) }} />
      </div>
    </div>
  );
}
