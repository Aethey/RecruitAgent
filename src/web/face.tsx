// A calm head drawn only with horizontal lines: the portrait on 今日 and マイ情報, and the interviewer in the practice room.
// A small sculpture is turned into depth maps, one per pose, and each line is lifted and thickened by what lies under it.
// The eyelids are closed, and the head really turns through the poses between two moods, so nothing is ever morphed.
import { useEffect, useRef } from "preact/hooks";

/** rest: three-quarter view. front: waiting. ask, listen and think follow what the interviewer is doing. */
export type Mood = "rest" | "front" | "ask" | "listen" | "think";
/** yaw, pitch and roll of the head, yaw of the shoulders */
type Pose = [number, number, number, number];
const REST: Pose = [0.55, 0.04, -0.03, 0.35], FRONT: Pose = [0, 0.02, 0, 0], LISTEN: Pose = [0.16, 0.1, 0.13, 0.06], THINK: Pose = [-0.42, -0.1, -0.06, -0.1];
/** Every turn runs along one path: think (-4) … front (0) … listen (4). */
const STEPS = 4;
const PLACE: Record<Exclude<Mood, "rest">, number> = { think: -STEPS, front: 0, ask: 0, listen: STEPS };

const W = 230, H = 250, LEFT = -1.5, RIGHT = 1.5, TOP = -1.15, BOTTOM = 2.1;
const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ───────────── The sculpture: a distance field, y down, face towards +z ─────────────

const join = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const carve = (a: number, b: number, k: number) => -join(-a, b, k);
const ball = (x: number, y: number, z: number, a: number, b: number, c: number) => {
  const k = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2), m = Math.sqrt((x / a / a) ** 2 + (y / b / b) ** 2 + (z / c / c) ** 2);
  return k * (k - 1) / (m || 1);
};
const bar = (x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) => {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az, h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.sqrt((px - dx * h) ** 2 + (py - dy * h) ** 2 + (pz - dz * h) ** 2) - r;
};
function head(x: number, y: number, z: number) {
  const s = Math.abs(x);
  let d = ball(x, y + 0.15, z + 0.08, 0.47, 0.54, 0.55); // skull
  d = join(d, ball(x, y - 0.24, z - 0.12, 0.36, 0.46, 0.36), 0.2); // face
  d = join(d, ball(x, y - 0.6, z - 0.3, 0.15, 0.115, 0.13), 0.16); // chin
  d = join(d, bar(s, y, z, 0.33, 0.34, 0, 0.1, 0.6, 0.24, 0.07), 0.14); // jaw
  d = join(d, ball(s - 0.25, y - 0.2, z - 0.32, 0.12, 0.08, 0.1), 0.12); // cheekbones
  d = carve(d, ball(s - 0.185, y - 0.02, z - 0.6, 0.15, 0.1, 0.19), 0.07); // brows
  d = join(d, ball(s - 0.18, y - 0.035, z - 0.385, 0.105, 0.062, 0.075), 0.025); // closed lids
  d = join(d, bar(x, y, z, 0, -0.1, 0.475, 0, 0.2, 0.625, 0.036), 0.065); // nose
  d = join(d, ball(s - 0.045, y - 0.225, z - 0.555, 0.05, 0.036, 0.05), 0.04);
  const mouth = y + 1.1 * x * x; // the corners sit a little higher: a hint of a smile
  d = join(d, ball(x, mouth - 0.37, z - 0.485, 0.13, 0.03, 0.06), 0.025);
  d = join(d, ball(x, mouth - 0.438, z - 0.475, 0.1, 0.036, 0.065), 0.02);
  return join(d, ball(s - 0.455, y - 0.08, z + 0.06, 0.05, 0.14, 0.09), 0.04); // ears
}
function body(x: number, y: number, z: number) {
  const s = Math.abs(x);
  let d = bar(x, y, z, 0, 0.4, -0.14, 0, 0.9, -0.24, 0.215);
  d = join(d, ball(x, y - 1.46, z + 0.24, 1, 0.56, 0.4), 0.3);
  d = join(d, ball(s - 0.86, y - 1.42, z + 0.24, 0.32, 0.4, 0.32), 0.25);
  return join(d, bar(s, y, z, 0.09, 1.05, 0.1, 0.46, 1, 0.02, 0.02), 0.12);
}
const maps = new Map<string, Float32Array | Promise<Float32Array>>();
let bench: Promise<unknown> = Promise.resolve();
/** Sculpts one pose in short slices, so typing and scrolling never wait for it. Each pose is made once. */
function sculpt(pose: Pose): Float32Array | Promise<Float32Array> {
  const key = pose.join();
  const known = maps.get(key);
  if (known) return known;
  const work = bench.then(async () => {
    const out = new Float32Array(W * H);
    const [yaw, pitch, roll, turn] = pose;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), cb = Math.cos(turn), sb = Math.sin(turn);
    let since = performance.now();
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const x = LEFT + (RIGHT - LEFT) * i / (W - 1), y = TOP + (BOTTOM - TOP) * j / (H - 1), ry = y - 0.5;
        const hx = x * cr - ry * sr, hy = x * sr + ry * cr;
        let z = 1.1;
        for (let step = 0; step < 90 && z > -0.75; step++) {
          const a = hx * cy - z * sy, c = hx * sy + z * cy;
          const skull = y < 1.15 ? head(a, hy * cp - c * sp + 0.5, hy * sp + c * cp) : 9;
          const d = y > -0.1 ? join(skull, body(x * cb - z * sb, y, x * sb + z * cb), 0.07) : skull;
          if (d < 0.004) break;
          z -= Math.max(d * 0.8, 0.003);
        }
        out[j * W + i] = z > -0.75 ? z + 0.75 : 0;
      }
      if (performance.now() - since > 7) { await new Promise((next) => setTimeout(next)); since = performance.now(); }
    }
    maps.set(key, out);
    return out;
  });
  bench = work;
  maps.set(key, work);
  return work;
}
const between = (a: Pose, b: Pose, t: number) => a.map((v, i) => +(v + (b[i]! - v) * t).toFixed(4)) as Pose;
const poseAt = (step: number): Pose => step < 0 ? between(FRONT, THINK, -step / STEPS) : between(FRONT, LISTEN, step / STEPS);

// ───────────── The drawing ─────────────

const CLEAR = [255, 211, 194], SURE = [255, 228, 215], FAINT = [176, 104, 114], NOW = [255, 122, 69];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
const DX = 3;

type Props = {
  mood?: Mood;
  /** マイ情報: one band per card, top to bottom. true is clear, false still faint. */
  bands?: boolean[];
  /** The band that is open now. */
  current?: number;
  /** Place of the head in the box: x and y of the brow, and head size, as parts of the width and height. */
  place?: { x: number; y: number; size: number };
  class?: string;
};
export function Face({ mood = "rest", bands, current = -1, place = { x: 0.5, y: 0.42, size: 0.46 }, class: name = "" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ mood, bands, current, place, wake: () => {} });
  Object.assign(now.current, { mood, bands, current, place });
  useEffect(() => now.current.wake(), [mood, current, bands?.map(Number).join("")]);

  useEffect(() => {
    const canvas = ref.current!, context = canvas.getContext("2d");
    if (!context) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0, scale = 1, cx = 0, cy = 0, gap = 8, rows = 0, columns = 0;
    let depth: Float32Array | null = null, lift = new Float32Array(0), weight = new Float32Array(0);
    let at = now.current.mood === "rest" ? 0 : PLACE[now.current.mood], drawnAt = NaN, appear = 0, ripple = 0;
    let lit: number[] = [], flash: number[] = [], was: boolean[] = [];
    let frame = 0, visible = false, last = 0, closed = false;

    /** The pose between two steps of the path; null until both are sculpted. */
    const pose = (): Float32Array | null => {
      if (now.current.mood === "rest") { const map = sculpt(REST); if (map instanceof Float32Array) return map; void map.then(wake); return null; }
      const low = Math.floor(at), t = at - low;
      const a = sculpt(poseAt(low)), b = t > 0.001 ? sculpt(poseAt(low + 1)) : a;
      if (!(a instanceof Float32Array) || !(b instanceof Float32Array)) { void Promise.all([a, b]).then(wake); return null; }
      if (a === b) return a;
      const out = new Float32Array(a.length);
      for (let i = 0; i < out.length; i++) out[i] = a[i]! * (1 - t) + b[i]! * t;
      return out;
    };
    const sample = (map: Float32Array, u: number, v: number) => {
      const a = clamp((u - LEFT) / (RIGHT - LEFT) * (W - 1), 0, W - 1.001), b = (v - TOP) / (BOTTOM - TOP) * (H - 1);
      if (b < 0 || b >= H - 1) return 0;
      const i = a | 0, j = b | 0, f = a - i, g = b - j, p = j * W + i;
      return (map[p]! * (1 - f) + map[p + 1]! * f) * (1 - g) + (map[p + W]! * (1 - f) + map[p + W + 1]! * f) * g;
    };
    const shape = (map: Float32Array) => {
      const e = 0.022, rise = 0.26;
      for (let n = 0; n < rows; n++) for (let i = 0; i < columns; i++) {
        const u = (i * DX - cx) / scale, v = (n * gap - cy) / scale, k = n * columns + i, d = sample(map, u, v);
        if (d <= 0) { lift[k] = weight[k] = 0; continue; }
        const gx = (sample(map, u + e, v) - sample(map, u - e, v)) / (2 * e), gy = (sample(map, u, v + e) - sample(map, u, v - e)) / (2 * e);
        const light = clamp((gx * 0.55 + gy * 0.5 + 0.66) / Math.sqrt(gx * gx + gy * gy + 1) / 1.02) ** 1.5;
        lift[k] = -Math.max(0, d - 0.55) * scale * rise;
        // Where the lift squeezes lines together they get thinner, so the forehead keeps its lines.
        const room = clamp(1 - Math.max(0, gy) * rise * 1.25, 0.34, 1);
        weight[k] = 0.3 + light * gap * 0.82 * room * (0.22 + 0.78 * smooth(0.62, 1.12, d + Math.max(0, v - 0.9) * 1.2));
      }
    };
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      width = box.width; height = box.height;
      if (!width || !height) return;
      const ratio = Math.min(devicePixelRatio, 2), { x, y, size } = now.current.place, count = now.current.bands?.length ?? 0;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      // A wide strip shows the face from brow to chin; otherwise the head must fit the width.
      const strip = width / height > 1.9;
      scale = strip ? height * 0.92 : Math.min(height * size, width * 0.72);
      cx = width * (strip ? 0.5 : x); cy = height * (strip ? 0.44 : y);
      gap = clamp(scale / 48, 4, 8.5);
      if (count) { const band = height / count; gap = band / Math.max(2, Math.round(band / gap)); }
      rows = Math.ceil((height + scale * 0.2) / gap) + 1; columns = Math.ceil(width / DX) + 1;
      lift = new Float32Array(rows * columns); weight = new Float32Array(rows * columns);
      drawnAt = NaN;
    };
    const draw = (time: number) => {
      const { bands: list, current: open } = now.current;
      context.clearRect(0, 0, width, height);
      const over: number[] = [], under: number[] = [];
      for (let n = 0; n < rows; n++) {
        const y = n * gap;
        let color = CLEAR, strength = appear, ground = 0.35 + gap * 0.065, excite = 0;
        if (list) {
          const band = Math.min(list.length - 1, Math.floor((y + 0.01) / height * list.length));
          const sure = lit[band] ?? 0, working = band >= 0 && band === open;
          excite = flash[band] ?? 0;
          color = mix(mix(working ? NOW : FAINT, SURE, sure), NOW, excite * 0.6);
          strength *= list.length ? 0.5 + 0.5 * Math.max(sure, working ? 0.7 : 0) : 0.5;
          const edge = list.length > 0 && (n === 0 || Math.floor((y - gap + 0.01) / height * list.length) !== band);
          // Very thin bands would fill the page with rules: then only the open one reaches past the figure.
          ground = edge && (working || height / list.length > 14) ? working ? 2 : 1 + sure * 0.5 : 0;
        }
        context.fillStyle = `rgb(${color.map(Math.round).join(" ")})`;
        let start = 0, before = 0;
        const flush = () => {
          if (over.length > 2) {
            context.beginPath(); context.moveTo(start, over[0]!);
            for (let i = 1; i < over.length; i++) context.lineTo(start + i * DX, over[i]!);
            for (let i = under.length - 1; i >= 0; i--) context.lineTo(start + i * DX, under[i]!);
            context.fill();
          }
          over.length = under.length = 0;
        };
        for (let i = 0; i < columns; i++) {
          const k = n * columns + i, x = i * DX, solid = weight[k]! > 0 && depth;
          const w = solid ? weight[k]! * strength : ground;
          if (w < 0.04) { flush(); continue; }
          let dy = solid ? lift[k]! * smooth(0, 1, appear) : 0;
          if (!list && !solid) dy += Math.sin(x * 0.011 + y * 0.021 + time * 0.45) * 1.5;
          if (ripple > 0.01) { const r = Math.hypot(x - cx, y - cy - scale * 0.42) / scale; dy += ripple * Math.sin(r * 26 - time * 4.2) * 1.5 * Math.exp(-r * 1.6) * smooth(0.14, 0.42, r); }
          if (excite > 0.01) dy += Math.sin(x * 0.05 - time * 9) * excite * 3;
          // A real step in depth, such as jaw over neck, ends the line instead of smearing it.
          if (over.length && Math.abs(dy - before) > 4.5) flush();
          if (!over.length) start = x;
          before = dy;
          over.push(y + dy - w / 2); under.push(y + dy + w / 2);
        }
        flush();
      }
    };
    /** Moves everything one step nearer to what the app says. */
    const settle = (step: number) => {
      const { mood: state, bands: list } = now.current, ease = 1 - 0.9 ** step;
      if (state !== "rest" && depth) {
        const left = PLACE[state] - at, previous = at;
        at = Math.abs(left) < 0.02 || still.matches ? PLACE[state] : at + clamp(left * ease, -0.22 * step, 0.22 * step);
        if (!pose()) at = previous; // the next pose is still being made: wait here
      } else if (state !== "rest") at = PLACE[state];
      const key = state === "rest" ? 99 : at;
      if (key !== drawnAt) { const map = pose(); if (map) { depth = map; drawnAt = key; shape(map); } }
      if (depth) appear = still.matches ? 1 : Math.min(1, appear + 0.045 * step);
      ripple = still.matches ? 0 : ripple + ((state === "ask" ? 1 : 0) - ripple) * ease;
      if (list) {
        list.forEach((on, i) => {
          if (on && was[i] === false) flash[i] = still.matches ? 0 : 1;
          flash[i] = (flash[i] ?? 0) * 0.95 ** step;
          lit[i] = still.matches || lit[i] === undefined ? Number(on) : lit[i]! + (Number(on) - lit[i]!) * ease;
        });
        was = [...list];
      }
    };
    const tick = (stamp: number) => {
      frame = 0;
      if (closed || !visible || !width || document.hidden) return;
      if (still.matches) { settle(1); draw(0); return; }
      if (stamp - last >= 31) { settle(Math.min(3, (stamp - last) / 33)); last = stamp; draw(stamp / 1000); }
      frame = requestAnimationFrame(tick);
    };
    const wake = () => { if (!frame && !closed) frame = requestAnimationFrame(tick); };
    now.current.wake = wake;
    const size = new ResizeObserver(() => { resize(); wake(); });
    size.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => { visible = entry!.isIntersecting; if (visible) wake(); });
    seen.observe(canvas);
    document.addEventListener("visibilitychange", wake);
    still.addEventListener("change", wake);
    return () => {
      closed = true; cancelAnimationFrame(frame); size.disconnect(); seen.disconnect();
      document.removeEventListener("visibilitychange", wake); still.removeEventListener("change", wake);
      now.current.wake = () => {};
    };
  }, [bands?.length]);
  return <canvas ref={ref} class={`face ${name}`} aria-hidden="true" />;
}
