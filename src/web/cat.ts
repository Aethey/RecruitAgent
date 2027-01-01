// The cat of the voice lines. A seed chooses its form; the mood and the voice only move it.
// Everything is drawn into the given context. Nothing here reads the page, the clock or a random source.

export type Mood = "rest" | "ask" | "listen" | "think";
export const POSES = ["sit", "side", "loaf", "curl", "stretch", "walk"] as const;
export type Pose = (typeof POSES)[number];
/** swell: layers like a tide. silk: threads that follow the body. strings: taut lines across it. */
export type Line = "swell" | "silk" | "strings";
/** pool: the body sinks deep into the ripples. flow: its lines stream away behind it. echo: they spread far to both sides. */
export type Melt = "pool" | "flow" | "echo";

export interface Form { pose: Pose; line: Line; melt: Melt; hue: number; flip: boolean; head: number; girth: number; ear: number; tail: number; tailLow: boolean; count: number; phase: number }
export interface Scene {
  width: number; height: number;
  /** Seconds, only ever increasing. */
  time: number;
  /** How far each mood is reached, 0 to 1, eased by the caller. All zero is rest. */
  ask: number; listen: number; think: number;
  /** Loudness 0 to 1, that many seconds ago. */
  voice: (ago: number) => number;
  form: Form;
  /** Centre and floor as parts of the canvas, and the part of its width and height the cat may fill. */
  x?: number; floor?: number; room?: number; tall?: number;
  /** A low strip: the ripples run from edge to edge. */
  wide?: boolean;
  /** マイ情報: one entry for each card, in order from the top. */
  bands?: Band[];
  /** y of each band's middle, and where its guide line to the label ends. */
  anchors?: number[]; guide?: number;
}
/** lit: confirmed. open: the card shown now. flash: just confirmed, 1 falling to 0. */
export interface Band { lit: number; open: number; flash: number }

type P = [number, number];
type Rgb = [number, number, number];
const TAU = Math.PI * 2;
const clamp = (x: number, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const blend = (a: Rgb, b: Rgb, k: number): Rgb => [mix(a[0], b[0], clamp(k)), mix(a[1], b[1], clamp(k)), mix(a[2], b[2], clamp(k))];
const ink = (c: Rgb, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

const CREAM: Rgb = [255, 236, 224], ORANGE: Rgb = [255, 131, 80], DARK: Rgb = [74, 24, 36], DIM: Rgb = [132, 78, 92], PEACH: Rgb = [255, 204, 176];
/** Top, middle and floor of the body. All warm and all light enough to look awake on the wine ground. */
const HUES: [Rgb, Rgb, Rgb][] = [
  [[255, 208, 178], [242, 142, 112], [172, 68, 80]],
  [[255, 217, 176], [246, 164, 106], [190, 84, 72]],
  [[255, 199, 186], [230, 122, 124], [150, 58, 88]],
  [[255, 224, 200], [244, 164, 138], [186, 84, 100]],
];

/** Small seeded generator (mulberry32). */
function dice(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The same text always gives the same seed, for example an interview's id. */
export function seedOf(text: string): number { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; }
/** A form for a seed. `avoid` is the pose shown last, which is then not chosen. */
export function formOf(seed: number, avoid?: Pose): Form {
  const roll = dice(seed), pick = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!, span = (a: number, b: number) => mix(a, b, roll());
  const pose = pick(POSES.filter((p) => p !== avoid)), line = pick<Line>(FIGURES[pose].lines), melt = pick<Melt>(["pool", "flow", "echo"]);
  return { pose, line, melt, hue: Math.floor(roll() * HUES.length), flip: roll() < 0.5, head: span(0.94, 1.08), girth: span(0.93, 1.08), ear: span(0.9, 1.15), tail: span(0.88, 1.12), tailLow: FIGURES[pose].low && roll() < 0.45, count: Math.round(span(0, 4)), phase: span(0, TAU) };
}
/** マイ情報 always shows this one, so that confirming a card never changes the cat. */
export const STEADY: Form = { pose: "sit", line: "swell", melt: "pool", hue: 0, flip: false, head: 1, girth: 1, ear: 1, tail: 1, tailLow: false, count: 2, phase: 0 };

interface Figure {
  /** The body between two lines that run the same way; threads are laid between them. Facing left, floor at 0. */
  back: P[]; front: P[];
  head: P; look: "front" | "side"; size: number; lean: number;
  tail: P; rise: number; reach: number; low: boolean;
  limbs: { from: P; to: P; width: number; far?: boolean }[];
  /** Left, right and height of everything, tail included. */
  box: [number, number, number];
  lines: readonly Line[];
}
const FIGURES: Record<Pose, Figure> = {
  sit: { back: [[0.8, -5.3], [1.5, -4.2], [2.15, -2.8], [2.6, -1.5], [2.6, -0.5], [2.35, 0.1]], front: [[-0.8, -5.3], [-1.45, -4.2], [-1.85, -2.8], [-2.1, -1.5], [-2.1, -0.5], [-2, 0.1]], head: [0, -6.1], look: "front", size: 0.9, lean: 0, tail: [2.2, -0.55], rise: 0.1, reach: 5.6, low: true, limbs: [], box: [-2.8, 5.3, 8.9], lines: ["swell", "silk", "strings"] },
  side: { back: [[0.75, -5.5], [1.35, -4.5], [2.1, -3.1], [2.65, -1.7], [2.65, -0.6], [2.1, 0.1]], front: [[-0.75, -5], [-1.25, -4], [-1.35, -2.8], [-1.35, -1.6], [-1.5, -0.6], [-1.9, 0.1]], head: [-0.25, -6], look: "side", size: 0.92, lean: 0.04, tail: [2.2, -0.5], rise: 0.1, reach: 5.5, low: true, limbs: [], box: [-3, 5.3, 8.8], lines: ["swell", "silk", "strings"] },
  loaf: { back: [[-1.5, -3.5], [0, -3.75], [1.7, -3.7], [3.1, -3], [3.9, -1.6], [3.8, 0.1]], front: [[-3.1, -2.6], [-3.35, -1.7], [-3.3, -0.9], [-2.9, -0.3], [-2.2, 0], [-1.2, 0.1]], head: [-1.75, -3.6], look: "front", size: 0.92, lean: -0.03, tail: [3.5, -0.75], rise: 0.5, reach: 4.4, low: false, limbs: [], box: [-4.5, 6.5, 6.9], lines: ["swell", "strings", "swell"] },
  curl: { back: [[-3.5, -0.7], [-3, -2.1], [-1.4, -3.2], [0.7, -3.5], [2.6, -2.8], [3.6, -1.5], [3.6, -0.2]], front: [[-3.5, -0.7], [-3.3, -0.25], [-2.6, 0], [-1.2, 0.1], [0, 0.1], [0.9, 0.1], [1.6, 0.1]], head: [-1.75, -1.75], look: "front", size: 0.9, lean: -0.2, tail: [3.3, -0.7], rise: 0.45, reach: 3.9, low: false, limbs: [], box: [-4.4, 6, 5], lines: ["silk", "swell", "silk"] },
  stretch: { back: [[-2.1, -2.2], [-0.9, -2.05], [0.7, -2.75], [2.1, -3.9], [3.3, -4.15], [4.05, -3.2], [4.1, -1.6], [3.95, 0.1]], front: [[-2.5, -0.75], [-1.3, -0.7], [0, -1.05], [1.1, -1.75], [2, -2.15], [2.55, -1.75], [2.75, -0.9], [2.75, 0.1]], head: [-2.9, -2.55], look: "side", size: 0.88, lean: 0.1, tail: [3.65, -3.85], rise: 0.9, reach: 4.4, low: false, limbs: [{ from: [-2, -1.25], to: [-5.1, -0.1], width: 0.62 }, { from: [2.4, -2.4], to: [1.9, 0.1], width: 0.66, far: true }], box: [-5.7, 6.2, 8.2], lines: ["silk", "swell", "silk"] },
  walk: { back: [[-2.3, -4.55], [-1.3, -3.95], [0.2, -3.75], [1.8, -3.95], [3, -3.7], [3.5, -2.7], [3.7, -1.4], [3.95, 0.1]], front: [[-3, -3.5], [-2.3, -2.5], [-0.9, -1.95], [0.8, -2], [1.9, -2.1], [2.35, -1.6], [2.65, -0.8], [2.85, 0.1]], head: [-3.15, -4.75], look: "side", size: 0.88, lean: -0.02, tail: [3.1, -3.45], rise: 0.9, reach: 4.7, low: false, limbs: [{ from: [-2.15, -3], to: [-3, 0.1], width: 0.64 }, { from: [-1.7, -2.6], to: [-0.95, 0.1], width: 0.6, far: true }, { from: [2.3, -2.6], to: [1.35, 0.1], width: 0.66, far: true }], box: [-5.9, 6, 8.2], lines: ["silk", "swell", "silk"] },
};
const FACE: P[] = [[0, -1.5], [0.95, -1.42], [1.72, -0.85], [2, 0], [1.72, 0.8], [0.95, 1.32], [0, 1.42], [-0.95, 1.32], [-1.72, 0.8], [-2, 0], [-1.72, -0.85], [-0.95, -1.42]];
const PROFILE: P[] = [[0.35, -1.48], [-0.4, -1.42], [-1, -1.1], [-1.46, -0.62], [-1.62, -0.14], [-1.77, 0.16], [-1.75, 0.46], [-1.48, 0.86], [-0.8, 1.28], [0.3, 1.4], [1.25, 0.95], [1.62, 0.1], [1.35, -0.85]];
const EAR: P[] = [[-0.78, 0.55], [-0.62, -0.2], [-0.3, -0.95], [0.02, -1.42], [0.2, -1.42], [0.5, -0.85], [0.78, -0.1], [0.9, 0.6], [0, 0.85]];

/** A soft curve through points (Catmull-Rom). */
function curve(points: P[], steps: number, closed = false): P[] {
  const out: P[] = [], n = points.length, at = (i: number): P => closed ? points[(i + n) % n]! : points[clamp(i, 0, n - 1)]!;
  const parts = closed ? n : n - 1;
  for (let i = 0; i < parts; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let k = 0; k < steps; k++) { const t = k / steps, t2 = t * t, t3 = t2 * t, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3); out.push([f(0), f(1)]); }
  }
  if (!closed) out.push(at(n - 1));
  return out;
}
/** Shapes never change, so their curves are made once. */
const SHAPES = new Map<Pose, { back: P[]; front: P[] }>();
function shapeOf(pose: Pose) { let s = SHAPES.get(pose); if (!s) { const f = FIGURES[pose], even = (p: P[]) => { const c = curve(p, 12); return Array.from({ length: 41 }, (_, i) => c[Math.round(i / 40 * (c.length - 1))]!); }; s = { back: even(f.back), front: even(f.front) }; SHAPES.set(pose, s); } return s; }
const FACE_CURVE = curve(FACE, 5, true), PROFILE_CURVE = curve(PROFILE, 5, true), EAR_CURVE = curve(EAR, 4, true);

export function drawCat(g: CanvasRenderingContext2D, scene: Scene): void {
  const { width: W, height: H, time: t, ask, listen, think, voice, form, bands } = scene, figure = FIGURES[form.pose], shape = shapeOf(form.pose);
  const [low, widest, tallness] = figure.box, high = widest + (form.tailLow ? 2.9 : 0), floor = H * (scene.floor ?? 0.94), size = Math.min(H * (scene.tall ?? 0.84) / tallness, W * (scene.room ?? 0.84) / (high - low));
  const side = form.flip ? -1 : 1, middle = W * (scene.x ?? 0.5) - side * size * (bands ? 0 : (low + high) / 2), rest = clamp(1 - ask - listen - think);
  const [top, mid, deep] = HUES[form.hue]!, loud = voice(0.05) * listen, breath = Math.sin(t * 1.05 + form.phase) * 0.012;
  const thin = clamp(size / 42, 0.5, 1.15);
  /** Near the floor everything starts to sway like a reflection, more when the voice is louder. */
  const sink = -Math.min(...figure.back.map((q) => q[1])) * (form.melt === "pool" ? 0.95 : 0.8);
  const at = (x: number, y: number): P => {
    const under = clamp(1 + y / 2.4) ** 2, wave = Math.sin(y * 3.1 + t * 1.3 + form.phase) * (0.07 + 0.14 * voice((1 - under) * 0.3) * listen + 0.05 * ask) * under;
    return [middle + side * size * (x * form.girth * (1 - breath * 0.6) + wave), floor + size * y * (1 + breath)];
  };
  const trace = (points: P[], close = false, go = false) => { if (!go) g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (close) g.closePath(); };
  const draw = (points: P[], wide: number, style: string | CanvasGradient) => { trace(points); g.lineWidth = wide; g.strokeStyle = style; g.stroke(); };
  g.lineCap = g.lineJoin = "round";

  // Where everything is
  const back = shape.back.map(([x, y]) => at(x, y)), front = shape.front.map(([x, y]) => at(x, y)), body = [...back, ...[...front].reverse()];
  const tilt = figure.lean + listen * 0.13 - think * 0.11 + Math.sin(t * 0.5 + form.phase) * 0.015, headSize = form.head * figure.size;
  const neck: P = [figure.head[0], figure.head[1] + 1.2], nod = Math.sin(t * 2) * 0.04 * ask - loud * 0.07 - think * 0.08;
  const onHead = (x: number, y: number): P => { const a = x * headSize, b = y * headSize - 1.2, c = Math.cos(tilt), s = Math.sin(tilt); return [middle + side * size * ((neck[0] * form.girth) + a * c - b * s), floor + size * (neck[1] + nod + a * s + b * c) * (1 + breath)]; };
  const face = (figure.look === "side" ? PROFILE_CURVE : FACE_CURVE).map(([x, y]) => onHead(x, y));
  const flick = Math.max(0, Math.sin(t * 0.8 + form.phase)) ** 40 * 0.16;
  const ear = (x: number, y: number, turn: number, scale: number, tall: number) => EAR_CURVE.map(([a, b]) => { const p = a * scale * (turn < 0 ? -1 : 1), q = b * scale * tall, c = Math.cos(turn), s = Math.sin(turn); return onHead(x + p * c - q * s, y + p * s + q * c); });
  const up = form.ear * (1 + listen * 0.24 + loud * 0.07), out = think * 0.62;
  const ears = figure.look === "side" ? [ear(-0.35, -1.2, -0.08 - listen * 0.06, 0.82, up), ear(0.62, -1.16, 0.14 + out - listen * 0.16 + flick, 0.94, up)] : [ear(-1.12, -1.02, -0.3 + listen * 0.16 - flick, 0.94, up), ear(1.12, -1.02, 0.3 + out - listen * 0.16, 0.94, up)];

  // Tail: its direction bends along its length, so every change of mood is one smooth movement.
  const tail = bands ? climb(scene, at(figure.tail[0], figure.tail[1]), size) : tailOf();
  function tailOf(): P[] {
    const points: P[] = [], steps = 46, length = figure.reach * form.tail * (form.tailLow ? mix(1, 0.82, rest) : 1) * (1 - 0.06 * think); let x = figure.tail[0], y = figure.tail[1];
    for (let i = 0; i <= steps; i++) {
      const s = i / steps, sway = Math.sin(t * 0.75 + form.phase + s * 2) * 0.12 * s;
      const calm = form.tailLow ? figure.rise * (1 - s) + 0.03 + 2.1 * ease(0.45, 1, s) : mix(figure.rise, 1.75, ease(0, 0.42, s)) - 1.5 * ease(0.55, 1, s);
      const ears = mix(figure.rise, 1.62, ease(0, 0.4, s)) + Math.sin(s * 7 - t * 4) * voice(0.1 + (1 - s) * 0.1) * 0.55 * s;
      const asks = mix(figure.rise, 1.2, ease(0, 0.3, s)) + Math.sin(s * 7.5 - t * 2.3) * 0.68 * ease(0.1, 0.6, s);
      const thinks = mix(figure.rise, 1.15, ease(0.08, 0.4, s)) + 4.1 * ease(0.34, 1.05, s) + Math.sin(t * 0.6) * 0.18;
      const turn = calm * rest + asks * ask + ears * listen + thinks * think + sway;
      points.push([middle + side * size * (x * form.girth), floor + size * Math.min(y, -0.16)]);
      x += Math.cos(turn) * length / steps; y -= Math.sin(turn) * length / steps;
    }
    return points;
  }
  const outline = ink(blend(top, CREAM, 0.6), 0.95), rim = 2 * thin;
  /** The tail is a thin silk ribbon: solid at the root, loose threads at the tip. */
  function silkTail(path: P[]) {
    const n = path.length - 1, wide = (s: number) => size * (0.34 - 0.06 * s) * Math.sqrt(1 - 0.99 * ease(0.6, 1, s)), normal = path.map((_, i): P => { const a = path[Math.max(0, i - 1)]!, b = path[Math.min(n, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    const along = (v: number) => path.map(([x, y], i): P => { const w = wide(i / n) * v; return [x + normal[i]![0] * w, y + normal[i]![1] * w]; });
    const end = path[n]!, start = path[0]!, f = g.createLinearGradient(start[0], start[1], end[0], end[1]); f.addColorStop(0, ink(mid)); f.addColorStop(0.55, ink(blend(mid, top, 0.6), 0.95)); f.addColorStop(1, ink(top, 0.55));
    const l = along(-1), q = along(1); trace([...l, ...q.reverse()], true); g.fillStyle = f; g.fill();
    for (const v of [-1, -0.6, -0.2, 0.2, 0.6, 1]) { const thread = along(v), cut = Math.round(n * (1 - 0.1 * Math.abs(Math.sin(v * 4 + form.phase)))); draw(thread.slice(0, cut + 1), (Math.abs(v) === 1 ? 1.9 : 1.3) * thin, ink(blend(top, CREAM, 0.6), Math.abs(v) === 1 ? 0.95 : 0.6)); }
  }
  // Limbs are soft shapes of the same coat.
  const limb = (from: P, to: P, width: number): P[] => {
    const a = at(...from), b = at(...to), c: P = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.05 * side, (a[1] + b[1]) / 2], path = curve([a, c, b], 7), n = path.length - 1, l: P[] = [], q: P[] = [];
    path.forEach(([x, y], i) => { const d = path[Math.min(n, i + 1)]!, e = path[Math.max(0, i - 1)]!, m = Math.hypot(d[0] - e[0], d[1] - e[1]) || 1, w = size * width * mix(0.72, 0.46, i / n); l.push([x - (d[1] - e[1]) / m * w, y + (d[0] - e[0]) / m * w]); q.push([x + (d[1] - e[1]) / m * w, y - (d[0] - e[0]) / m * w]); });
    return [...l, ...q.reverse()];
  };
  const near = figure.limbs.filter((l) => !l.far).map((l) => limb(l.from, l.to, l.width)), far = figure.limbs.filter((l) => l.far).map((l) => limb(l.from, l.to, l.width));
  // All parts turn the same way, so together they make one shape and one outline.
  const parts = [...ears, face, body, ...near].map((q) => q.reduce((sum, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]!; return sum + x * v - u * y; }, 0) < 0 ? [...q].reverse() : q);
  const whole = () => { g.beginPath(); for (const q of parts) { trace(q, true, true); } };
  const crown = Math.min(...face.map((q) => q[1])), tall = floor - crown;
  const coat = g.createLinearGradient(0, crown, 0, floor); coat.addColorStop(0, ink(blend(top, CREAM, 0.12))); coat.addColorStop(0.22, ink(top)); coat.addColorStop(0.6, ink(mid)); coat.addColorStop(1, ink(deep));
  for (const q of far) { trace(q, true); g.fillStyle = ink(blend(deep, mid, 0.25)); g.fill(); }
  if (!bands) silkTail(tail);
  whole(); g.lineWidth = rim * 2; g.strokeStyle = outline; g.stroke(); g.fillStyle = coat; g.fill();

  // One row of the picture: how wide the cat is at this height.
  const width = (y: number): P | null => { let lo = Infinity, hi = -Infinity; for (const q of parts) for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i]!, b = q[j]!; if ((a[1] > y) !== (b[1] > y)) { const x = a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); if (x < lo) lo = x; if (x > hi) hi = x; } } return hi > lo ? [lo, hi] : null; };
  const swell = form.line === "swell", count = swell ? 10 + Math.round(form.count / 2) : form.line === "strings" ? 17 + form.count : 12, rows: { y: number; d: number; lo: number; hi: number }[] = [];
  for (let i = 0; i < count; i++) { const d = (i + 1.4) / (count + 0.6), y = crown + tall * d, w = width(y); if (w) rows.push({ y, d, lo: w[0], hi: w[1] }); }
  const shore = floor - shoreOf(size, H);
  /** A line through the body at this row. Low rows run on past the body and become ripples. */
  const row = ({ y, d, lo, hi }: { y: number; d: number; lo: number; hi: number }, i: number, shift = 0): P[] => {
    const wide = hi - lo, loose = ease(0.28, 0.92, d), reach = size * loose * (form.melt === "echo" ? 3.9 : form.melt === "flow" ? 2.6 : 2.5), lee = form.melt === "flow" ? side * size * loose * 2.2 : 0;
    const spare = W * mix((1 - (scene.room ?? 0.84)) / 2, 0.01, ease(shore, floor, y)), x0 = Math.min(lo, Math.max(bands ? 4 : spare, lo - reach + Math.min(0, lee))), x1 = Math.max(hi, Math.min(W - (bands ? 4 : spare), hi + reach + Math.max(0, lee))), v = voice((1 - d) * 0.5) * listen, points: P[] = [];
    for (let k = 0; k <= 40; k++) {
      const x = mix(x0, x1, k / 40), u = (x - lo) / wide, arc = u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0, free = mix(0.25, 1, loose);
      const sway = Math.sin(x / size * 1.25 + i * 1.7 + t * 0.35 + form.phase) * 0.06 * free + Math.sin(x / size * 2.4 - t * 3.6 + i * 0.5) * v * 0.2 * free + Math.sin(x / size * 1.7 + t * 2.6 - i * 0.5) * ask * 0.12 * free + Math.sin(x / size * 1.3 * (i % 2 ? 1 : -1) + t * 0.7) * think * 0.13 * free;
      points.push([x, Math.min(H - 1, y + shift + size * (sway - arc * (swell ? 0.16 + v * 0.3 : -0.14 + v * 0.1)))]);
    }
    return points;
  };
  const strand = (points: P[], wide: number, c: Rgb, alpha: number) => { const a = points[0]![0], b = points[40]![0], f = g.createLinearGradient(a, 0, b, 0); f.addColorStop(0, ink(c, 0)); f.addColorStop(0.24, ink(c, alpha)); f.addColorStop(0.76, ink(c, alpha)); f.addColorStop(1, ink(c, 0)); trace(points); g.lineWidth = wide; g.strokeStyle = f; g.stroke(); };
  const inside = (c: () => void) => { g.save(); whole(); g.clip(); c(); g.restore(); };
  if (swell) inside(() => rows.forEach((w, i) => {
    if (w.d < 0.34) return; const points = row(w, i), c = blend(blend(top, mid, w.d * 1.7 - 0.35), deep, w.d * 2 - 1.05), f = g.createLinearGradient(0, w.y - size * 0.5, 0, w.y + size * 1.7);
    f.addColorStop(0, ink(blend(c, top, 0.4))); f.addColorStop(1, ink(blend(c, deep, 0.3))); trace(points); g.lineTo(points[40]![0], floor + size); g.lineTo(points[0]![0], floor + size); g.closePath(); g.fillStyle = f; g.fill();
  }));
  // The coat thins out toward the ground. From there on the cat is only lines.
  const from = floor - size * sink, fade = g.createLinearGradient(0, from, 0, floor - size * 0.1); fade.addColorStop(0, "rgba(0,0,0,0)"); fade.addColorStop(0.35, "rgba(0,0,0,.16)"); fade.addColorStop(0.72, "rgba(0,0,0,.58)"); fade.addColorStop(1, "rgba(0,0,0,1)");
  g.globalCompositeOperation = "destination-out"; g.fillStyle = fade; g.fillRect(0, from, W, H); g.globalCompositeOperation = "source-over";

  if (bands) rings(scene, tail, size, g);
  const tint = (d: number): Rgb => blend(blend(blend(mid, top, 0.1), CREAM, ease(0.24, 0.5, d)), blend(PEACH, ORANGE, listen * 0.8), ease(0.55, 1, d));
  const lay = () => rows.forEach((w, i) => {
    if (form.line === "strings") { const swing = size * (0.055 + 0.03 * Math.sin(t * 0.6 + i) + listen * voice((1 - w.d) * 0.5) * 0.2 + ask * 0.12 * (0.5 + 0.5 * Math.sin(t * 2.4 - i * 0.7))), a = row(w, i), n = a.length - 1; trace([...a.map(([x, y], k): P => [x, y - swing * Math.sin(Math.PI * k / n)]), ...a.map(([x, y], k): P => [x, y + swing * Math.sin(Math.PI * k / n)]).reverse()], true); g.fillStyle = ink(CREAM, 0.16); g.fill(); }
    strand(row(w, i), (form.line === "silk" ? 1.5 : 2.1) * thin, tint(w.d), form.line === "silk" ? 0.6 : 0.9);
    if (swell) for (const m of [1, 2]) strand(row(w, i, m * tall / count * 0.28), 1.1 * thin, tint(w.d), 0.42 - m * 0.1);
  });
  // High rows stay inside the cat; low rows are free.
  const all = rows.slice(); const highRows = all.filter((w) => w.d < 0.56), lowRows = all.filter((w) => w.d >= 0.56);
  const only = (list: typeof rows, go: () => void) => { rows.length = 0; rows.push(...list); go(); };
  if (form.line !== "silk") inside(() => only(highRows, lay));
  only(lowRows, lay);
  if (form.line === "silk") {
    const n = 13 + form.count * 2, upright = figure.limbs.length === 0 && form.pose !== "curl" && form.pose !== "loaf";
    for (let j = 0; j <= n; j++) {
      const v = j / n, thread = back.map(([x, y], i): P => { const f = front[i]!, s = i / 40, w = Math.sin(s * 9 - t * 1.6 + v * 3) * size * (0.015 + 0.09 * voice((1 - s) * 0.4) * listen + 0.05 * ask) * Math.sin(Math.PI * s); return [mix(x, f[0], v) + w, mix(y, f[1], v) + w * 0.4]; });
      // Threads of an upright cat turn into the floor lines instead of stopping.
      if (upright) { const lastOne = thread[34]!; thread.length = 35; const away = v < 0.5 ? side : -side, reach = size * (0.4 + 4.6 * Math.abs(v - 0.5)), down = floor - size * 0.12 - lastOne[1] - size * 0.5 * Math.abs(v - 0.5); for (let k = 1; k <= 12; k++) { const q = k / 12; thread.push([lastOne[0] + away * reach * (1 - Math.cos(q * Math.PI / 2)), lastOne[1] + down * Math.sin(q * Math.PI / 2) + Math.sin(k * 0.8 - t * 2) * size * 0.03 * q]); } }
      const a = thread[0]!, b = thread[thread.length - 1]!, f = g.createLinearGradient(0, Math.min(a[1], b[1]), 0, Math.max(a[1], b[1]) + 1), c = blend(blend(CREAM, top, 0.3), ORANGE, listen * 0.25), strength = 0.6 + 0.3 * Math.abs(Math.sin(v * 5 + form.phase)); f.addColorStop(0, ink(c, upright ? 0.25 : strength)); f.addColorStop(0.2, ink(c, strength)); f.addColorStop(0.7, ink(c, strength)); f.addColorStop(1, ink(c, upright ? 0 : 0.06)); draw(thread, 1.7 * thin, f);
    }
  }

  // The head lies in front of the body.
  {
    const shine = g.createLinearGradient(0, onHead(0, -1.5)[1], 0, onHead(0, 1.7)[1]); shine.addColorStop(0, ink(blend(top, CREAM, 0.15))); shine.addColorStop(1, ink(blend(top, mid, 0.3)));
    for (const q of [...ears, face]) { trace(q, true); g.fillStyle = shine; g.fill(); }
    g.save(); g.beginPath(); for (const q of parts.slice(0, 3)) trace(q, true, true); g.clip();
    { const n = form.line === "swell" ? 6 : 9; for (let i = 0; i < n; i++) { const y = -1.15 + 2.5 * i / (n - 1); draw(Array.from({ length: 25 }, (_, k): P => { const u = k / 12 - 1, q = onHead(u * 2.2, y); return [q[0], q[1] + size * (0.16 * (1 - u * u) * (y < 0 ? -1 : 1) + Math.sin(u * 4 + i * 1.3 + t * 0.35) * 0.04 + Math.sin(u * 7 - t * 3.6) * loud * 0.05)]; }), 1.7 * thin, ink(mid, 0.72)); } }
    g.restore();
  }

  // Around the face the lines go quiet.
  { const c = onHead(figure.look === "side" ? -0.9 : 0, 0.1), q = size * headSize * 1.55, calm = g.createRadialGradient(c[0], c[1], 0, c[0], c[1], q); calm.addColorStop(0, ink(top)); calm.addColorStop(0.5, ink(top, 0.85)); calm.addColorStop(1, ink(top, 0)); g.save(); trace(face, true); g.clip(); g.fillStyle = calm; g.fillRect(c[0] - q, c[1] - q, q * 2, q * 2); g.restore(); }
  // A soft line under the chin, and a hint inside the ears.
  const chin = face.filter((q) => q[1] > onHead(0, 0.55)[1]); if (chin.length > 2) draw(chin.sort((a, b) => a[0] - b[0]), rim, outline);
  for (const e of ears) { const c = e.reduce((a, q): P => [a[0] + q[0] / e.length, a[1] + q[1] / e.length], [0, 0] as P); trace(e.map(([x, y]): P => [c[0] + (x - c[0]) * 0.42, c[1] + (y - c[1]) * 0.5 - size * 0.04]), true); g.fillStyle = ink(mid, 0.4); g.fill(); }
  const dark = ink(DARK, 0.92), stroke = Math.max(1.5, size * 0.062), dot = (x: number, y: number, r: number) => { const p = onHead(x, y); g.beginPath(); g.ellipse(p[0], p[1], size * r * 1.25, size * r, tilt * side, 0, TAU); g.fill(); };
  // Always closed and always smiling: a cat who closes its eyes near you trusts you.
  const lid = (x: number, y: number, w: number) => { const bend = (rest * 0.2 + ask * 0.17 - listen * 0.24 + think * 0.14), points: P[] = []; for (let i = 0; i <= 10; i++) { const u = i / 5 - 1; points.push(onHead(x + u * w, y + bend * (1 - u * u) - bend * 0.5)); } draw(points, stroke, dark); };
  const gaze = -think * 0.1;
  if (figure.look === "front") {
    lid(-0.86 + gaze, -0.02 + gaze, 0.34); lid(0.86 + gaze, -0.02 + gaze, 0.34);
    g.fillStyle = ink([168, 62, 70]); dot(0, 0.5, 0.075);
  } else {
    lid(-0.92 + gaze * 0.6, -0.1 + gaze, 0.3); g.fillStyle = ink([168, 62, 70]); dot(-1.7, 0.22, 0.085);
  }
  // Whiskers are the finest voice lines.
  const whisker = (s: number, x: number, y: number, reach: number, lift: number) => draw(Array.from({ length: 9 }, (_, i): P => { const u = i / 8; return onHead(x + s * reach * u, y + lift * u * u + Math.sin(u * 8 - t * 6) * loud * 0.07 * u); }), 1.5 * thin, ink(CREAM, 0.75));
  if (figure.look === "front") for (const s of [-1, 1]) for (const [y, l] of [[0.34, -0.16], [0.62, 0.06]] as const) whisker(s, s * 1.3, y, 1.5, l);
  if (figure.look === "side") for (const [y, l] of [[0.42, 0.05], [0.64, 0.3]] as const) whisker(-1, -1.35, y, 1.5, l);

  ripples(g, scene, floor, size, middle + side * size * (figure.head[0] * 0.4 + (bands ? 0 : 0.4)), mid, thin);
}

/** How far the ripples reach up from the floor. */
const shoreOf = (size: number, height: number) => Math.min(size * 1.15, height * 0.2) * 0.62;
/** The floor of the picture: lines that carry the voice from the time line up into the cat. */
function ripples(g: CanvasRenderingContext2D, scene: Scene, floor: number, size: number, cx: number, colour: Rgb, thin: number) {
  const { width: W, height: H, time: t, ask, listen, think, voice, form } = scene, n = 6, deep = Math.min(size * 1.15, H * 0.2), down = Math.max(0, H - floor - 3);
  for (let i = 0; i < n; i++) {
    const d = i / (n - 1), y0 = floor - shoreOf(size, H) * (1 - d) + Math.min(down, deep * 0.38) * d, half = scene.wide ? W * 0.5 : Math.min(W * 0.5, size * 8) * (0.62 + 0.38 * d), points: P[] = [], loud = voice((n - 1 - i) * 0.07) * listen;
    for (let k = 0; k <= 72; k++) {
      const u = k / 36 - 1, hush = Math.cos(u * Math.PI / 2) ** 1.5, x = cx + u * half;
      const calm = Math.sin(u * 7 + i * 1.4 + t * 0.5 + form.phase) * 0.05, heard = Math.sin(u * 17 + i * 0.55 - t * 3.4) * loud * 0.3;
      const said = Math.sin(u * 11 + t * 3 + i * 0.35) * 0.17 * ask * (u < 0.25 ? 1 : ease(0.9, 0.25, u)), thought = Math.sin(u * 5 * (i % 2 ? 1 : -1) + t * 0.6) * 0.07 * think;
      points.push([x, Math.min(H - 1, y0 + size * (calm * (1 - listen * 0.5) + heard + said + thought) * hush)]);
    }
    const line = g.createLinearGradient(cx - half, 0, cx + half, 0), c = blend(blend(colour, PEACH, 0.5), ORANGE, listen * (0.35 + 0.5 * loud));
    line.addColorStop(0, ink(c, 0)); line.addColorStop(0.25, ink(c, 0.75)); line.addColorStop(0.75, ink(c, 0.75)); line.addColorStop(1, ink(c, 0));
    g.beginPath(); points.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineWidth = (1.5 + d * 0.9) * thin; g.strokeStyle = line; g.stroke();
  }
}

/** マイ情報: the tail runs along the floor and then climbs past every card. */
function climb(scene: Scene, from: P, size: number): P[] {
  const { width: W, time: t } = scene, anchors = scene.anchors!, n = anchors.length, top = anchors[0]! - Math.min(8, n > 1 ? (anchors[1]! - anchors[0]!) * 0.3 : 8), x1 = W * 0.47, points: P[] = [], corner = Math.min(size * 0.5, scene.height * 0.03);
  const ground = scene.height - Math.min(size * 0.42, W * 0.026) - 1;
  for (let i = 0; i <= 14; i++) { const a = i / 14; points.push([mix(from[0], x1 - corner, a), mix(Math.min(from[1], ground), ground, ease(0, 1, a))]); }
  for (let i = 1; i <= 10; i++) { const a = i / 10 * Math.PI / 2; points.push([x1 - corner + Math.sin(a) * corner, ground - (1 - Math.cos(a)) * corner]); }
  const y1 = ground - corner, steps = Math.max(40, n * 6);
  for (let i = 1; i <= steps; i++) { const s = i / steps; points.push([x1 + Math.sin(s * 6.5 + t * 0.35) * W * 0.02 * ease(0, 0.25, s) * ease(1.15, 0.8, s), mix(y1, top, s)]); }
  return points;
}
function rings(scene: Scene, path: P[], size: number, g: CanvasRenderingContext2D) {
  const anchors = scene.anchors!, bands = scene.bands!, n = anchors.length, step = n > 1 ? anchors[1]! - anchors[0]! : scene.height * 0.5, w = Math.min(size * 0.42, scene.width * 0.026), [, warm, deep] = HUES[scene.form.hue]!, mid = blend(warm, deep, 0.25);
  const count = path.length - 1, normal = path.map((_, i): P => { const a = path[Math.max(0, i - 1)]!, b = path[Math.min(count, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  const wide = (i: number) => w * Math.sqrt(1 - 0.97 * clamp((i - count + 2.5) / 2.5) ** 2), edge = (v: number): P[] => path.map(([x, y], i) => [x + normal[i]![0] * wide(i) * v, y + normal[i]![1] * wide(i) * v]);
  const coat = (c: Rgb, alpha: number) => { const f = g.createLinearGradient(path[0]![0], 0, path[14]![0], 0); f.addColorStop(0, ink(c, 0)); f.addColorStop(1, ink(c, alpha)); return f; };
  const trace = (points: P[], move = true) => { if (move) g.beginPath(); points.forEach(([x, y], i) => i || !move ? g.lineTo(x, y) : g.moveTo(x, y)); };
  trace(edge(-1)); trace(edge(1).reverse(), false); g.closePath(); g.fillStyle = coat(mid, 1); g.fill();
  // Each card is one stripe: plum while it waits, light and a little fuller once it is confirmed.
  for (let i = 0; i < n; i++) {
    const b = bands[i]!, y = anchors[i]!, half = step * 0.35, c = blend(blend(blend(DIM, blend(PEACH, CREAM, 0.6), b.lit), ORANGE, b.open * (1 - b.flash)), CREAM, b.flash), full = w * (1 + 0.16 * b.lit + 0.1 * b.open + 0.3 * b.flash), find = (yy: number) => { let j = 25; while (j < count && path[j]![1] > yy) j++; const p = path[j]!, q = path[j - 1]!, f = clamp((yy - q[1]) / (p[1] - q[1] || 1)); return [mix(q[0], p[0], f), wide(j - 1 + f) / w] as const; }, spot = (yy: number) => find(yy)[0];
    const l: P[] = [], q: P[] = []; for (let k = 0; k <= 10; k++) { const u = k / 5 - 1, yy = Math.min(path[25]![1], Math.max(path[count]![1], y + u * half)), [x, near] = find(yy), h = Math.max(w * 0.98, full * (1 - 0.14 * u * u)) * near; l.push([x - h, yy]); q.push([x + h, yy]); }
    const bow = Math.min(half * 0.45, w * 0.3); g.beginPath(); l.forEach(([x, yy], k) => k ? g.lineTo(x, yy) : g.moveTo(x, yy)); g.quadraticCurveTo((l[10]![0] + q[10]![0]) / 2, l[10]![1] + bow, q[10]![0], q[10]![1]); for (let k = 9; k >= 0; k--) g.lineTo(q[k]![0], q[k]![1]); g.quadraticCurveTo((l[0]![0] + q[0]![0]) / 2, l[0]![1] + bow, l[0]![0], l[0]![1]); g.closePath(); g.fillStyle = ink(c); g.fill();
    if (scene.guide) { const x = spot(y) + full + 9; g.beginPath(); g.moveTo(x, y); g.lineTo(scene.guide, y); g.lineWidth = 1.5; g.strokeStyle = ink(c, 0.8); g.stroke(); }
  }
  // The threads run through all stripes, so it stays one tail.
  for (const v of [-0.6, -0.2, 0.2, 0.6]) { trace(edge(v)); g.lineWidth = Math.min(1.2, w * 0.1); g.strokeStyle = coat(blend(mid, CREAM, 0.35), 0.5); g.stroke(); }
  for (const v of [-1, 1]) { trace(edge(v)); g.lineWidth = Math.min(1.8, w * 0.16); g.strokeStyle = coat(blend(PEACH, CREAM, 0.4), 0.85); g.stroke(); }
}
