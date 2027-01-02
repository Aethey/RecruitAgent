// The cat beside the text: company on 今日 and 練習, the interviewer in the practice room, the counter of confirmed cards on マイ情報.
// cat.ts draws one moment; this file keeps the time, eases between moods and passes on the real microphone level.
import { useEffect, useRef, useState } from "preact/hooks";
import { drawCat, formOf, POSES, type Form, type Mood, type Pose, type Scene } from "./cat.ts";
import { readLocal, writeLocal } from "./drafts.ts";
import { onLevel } from "./speech.ts";

const LAST_POSE = "cat-pose";
/** A new form for every visit, never in the same pose twice in a row. It stays while the page is open. */
export function useNewForm(): Form {
  const [form] = useState(() => {
    const last = readLocal<Pose>(LAST_POSE);
    return formOf(Math.floor(Math.random() * 2 ** 32), POSES.find((pose) => pose === last));
  });
  useEffect(() => writeLocal(LAST_POSE, form.pose), [form]);
  return form;
}

type Place = Pick<Scene, "x" | "floor" | "tall" | "room" | "wide">;
/** In the practice room the cat keeps to the middle column; only its lowest ripples run under the text. */
const stagePlace = (width: number): Place => ({ floor: 0.93, tall: 0.78, room: width < 1000 ? 0.28 : 0.36 });
const BESIDE: Place = { x: 0.55, floor: 0.88, tall: 0.7, room: 0.84 }, STRIP: Place = { floor: 0.9, tall: 0.81, room: 0.9, wide: true };
/** From the top of the figure to the middle of a label's first line. */
const LABEL_MIDDLE = 18;
const HISTORY = 90;
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));

type Props = {
  form: Form;
  mood?: Mood;
  /** In the middle of the practice room instead of beside a text. */
  stage?: boolean;
  /** マイ情報: one stripe of the tail for every card, top to bottom. true is confirmed. */
  bands?: boolean[];
  /** The stripe of the card that is open now. */
  current?: number;
  /** Lines lead from the stripes to the names beside them. */
  named?: boolean;
  class?: string;
};
export function Companion({ form, mood = "rest", stage = false, bands = [], current = -1, named = false, class: name = "" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ form, mood, stage, bands, current, named, wake: () => {} });
  Object.assign(now.current, { form, mood, stage, bands, current, named });
  useEffect(() => now.current.wake(), [form, mood, stage, current, named, bands.map(Number).join("")]);

  useEffect(() => {
    const canvas = ref.current!, context = canvas.getContext("2d");
    if (!context) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const weight = { ask: 0, listen: 0, think: 0 }, past = new Float32Array(HISTORY);
    let width = 0, height = 0, time = 3, heard = 0, level = 0, first = true;
    let lit: number[] = [], open: number[] = [], flash: number[] = [], was: boolean[] = [];
    let frame = 0, last = 0, visible = false, closed = false;

    const voice = (ago: number) => { const at = clamp(ago * 60, 0, HISTORY - 2), i = Math.floor(at); return past[i]! + (past[i + 1]! - past[i]!) * (at - i); };
    const resize = () => {
      const box = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio, 2);
      width = box.width; height = box.height;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const draw = () => {
      const { form: cat, stage: middle, bands: list, named: names } = now.current, count = list.length, tall = height > 400;
      const place: Place = count ? { x: tall ? 0.215 : 0.24, floor: 0.95, tall: tall ? 0.47 : 0.62, room: 0.42 } : height < 260 ? STRIP : middle ? stagePlace(width) : BESIDE;
      const scene: Scene = { width, height, time, ...weight, voice, form: cat, ...place };
      if (count) {
        const labels = names && tall;
        scene.bands = list.map((_, i) => ({ lit: lit[i]!, open: open[i]!, flash: flash[i]! }));
        scene.anchors = list.map((_, i) => labels ? i * height / count + LABEL_MIDDLE : (i + 0.5) * height / count * 0.9);
        if (labels) scene.guide = width * 0.605;
      }
      context.clearRect(0, 0, width, height);
      drawCat(context, scene);
    };
    /** Moves everything one step nearer to what the app says; at once when nothing may move. */
    const step = (seconds: number) => {
      const { mood: state, bands: list, current: shown } = now.current, calm = still.matches, near = calm || first ? 1 : 1 - Math.exp(-seconds * 3.6);
      first = false;
      if (!calm) time += seconds;
      for (const key of ["ask", "listen", "think"] as const) weight[key] += (Number(state === key) - weight[key]) * near;
      level = calm ? 0 : level + (heard - level) * (1 - Math.exp(-seconds * (heard > level ? 16 : 7)));
      const moved = Math.max(1, Math.round(seconds * 60));
      past.copyWithin(moved, 0); past.fill(level, 0, moved);
      // A card that was added or removed shifts the others, so nothing may flash then.
      const same = was.length === list.length;
      list.forEach((on, i) => {
        flash[i] = same && on && !was[i] && !calm ? 1 : same ? flash[i]! * Math.exp(-seconds * 1.6) : 0;
        lit[i] = same ? lit[i]! + (Number(on) - lit[i]!) * near : Number(on);
        open[i] = same ? open[i]! + (Number(i === shown) - open[i]!) * near : Number(i === shown);
      });
      was = [...list];
    };
    const tick = (stamp: number) => {
      frame = 0;
      if (closed || !visible || !width || document.hidden) return;
      const passed = (stamp - last) / 1000;
      // At rest the movement is so slow that every second frame is enough.
      if (still.matches || now.current.mood !== "rest" || passed > 0.03) { step(Math.min(passed, 0.05)); last = stamp; draw(); }
      if (!still.matches) frame = requestAnimationFrame(tick);
    };
    const wake = () => { if (!frame && !closed) frame = requestAnimationFrame(tick); };
    now.current.wake = wake;
    const size = new ResizeObserver(() => { resize(); if (!first && width) draw(); wake(); });
    size.observe(canvas);
    const seen = new IntersectionObserver((entries) => { visible = entries.at(-1)!.isIntersecting; if (visible) wake(); });
    seen.observe(canvas);
    // The quiet noise of a room is not a voice.
    const silent = onLevel((value) => { heard = clamp((value - 0.05) * 1.5, 0, 1); });
    document.addEventListener("visibilitychange", wake);
    still.addEventListener("change", wake);
    return () => {
      closed = true; cancelAnimationFrame(frame); size.disconnect(); seen.disconnect(); silent();
      document.removeEventListener("visibilitychange", wake); still.removeEventListener("change", wake);
      now.current.wake = () => {};
    };
  }, []);
  return <canvas ref={ref} class={`companion ${name}`.trim()} aria-hidden="true" />;
}
