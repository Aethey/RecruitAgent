// The time of one answer as a line. The wave is the microphone's own level, sample by sample; without a recording the line stays straight.
import { useEffect, useRef } from "preact/hooks";
import { clock, duration } from "./dates.ts";
import { OPENING_SECONDS } from "./speech.ts";

/** Seconds since the start, and loudness from 0 to 1. */
export type Sample = [at: number, level: number];
const STRANDS = 9;

export function VoiceLine({ seconds, target, samples, count }: { seconds: number; target: number; samples: Sample[]; /** Redraws when a sample arrives. */ count: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scale = Math.max(target, seconds * 1.06);
  const draw = () => {
    const canvas = ref.current, context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const { width, height } = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio, 2);
    if (!width) return;
    if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const middle = height / 2, end = Math.min(1, seconds / scale) * width;
    context.fillStyle = "#ffeae0";
    context.fillRect(end, middle - 0.75, width - end, 1.5);
    if (!seconds) return;
    const over = target / scale * width;
    context.strokeStyle = "#ff8350"; context.lineWidth = 3; context.lineJoin = "round";
    if (samples.length < 2) { context.beginPath(); context.moveTo(0, middle); context.lineTo(end, middle); context.stroke(); }
    else {
      // Loudness at each place on the line, slightly smoothed so that single samples do not spike.
      const levels: number[] = [];
      for (let x = 0, i = 0; x <= end; x += 3) {
        const at = x / width * scale;
        while (i < samples.length - 2 && samples[i + 1]![0] < at) i++;
        const [t0, a] = samples[i]!, [t1, b] = samples[i + 1]!;
        levels.push(a + (b - a) * Math.max(0, Math.min(1, (at - t0) / (t1 - t0 || 1))));
      }
      const smooth = levels.map((_, i) => { let sum = 0, n = 0; for (let k = Math.max(0, i - 3); k <= Math.min(levels.length - 1, i + 3); k++) { sum += levels[k]!; n++; } return sum / n; });
      for (let s = 0; s < STRANDS; s++) {
        const from = (s - (STRANDS - 1) / 2) / ((STRANDS - 1) / 2), near = 1 - Math.abs(from);
        context.globalAlpha = 0.55 + near * 0.45; context.lineWidth = 1.3 + near * 1.9;
        context.beginPath();
        smooth.forEach((level, i) => {
          const x = i * 3, loud = Math.min(1, level * 1.5);
          const y = middle + from * (2 + loud * height * 0.3) + Math.sin(x * 0.055 + from * 0.9) * loud * height * 0.19;
          if (i) context.lineTo(x, y); else context.moveTo(x, y);
        });
        context.stroke();
      }
      context.globalAlpha = 1;
    }
    if (seconds > target) { context.fillStyle = "#ffeae0"; context.fillRect(over - 1, 0, 2, height); }
    context.fillStyle = "#ff8350";
    context.beginPath(); context.arc(Math.min(end, width - 8), middle, 8, 0, Math.PI * 2); context.fill();
  };
  useEffect(draw, [seconds, target, count]);
  useEffect(() => { const size = new ResizeObserver(() => latest.current()); size.observe(ref.current!); return () => size.disconnect(); }, []);
  const latest = useRef(draw);
  latest.current = draw;
  const at = (value: number) => `${Math.min(100, value / scale * 100)}%`;
  return (
    <div class="voice" role="img" aria-label={seconds ? `${duration(seconds)}。目安は${duration(target)}` : `目安は${duration(target)}`}>
      <canvas ref={ref} />
      <span class="voice-opening" style={{ left: at(OPENING_SECONDS) }}>結論まで</span>
      <span class="voice-target" style={{ left: at(target) }}>目安 {clock(target)}</span>
    </div>
  );
}
