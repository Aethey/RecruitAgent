// Reading with a Codex voice. The sound is taken in as it arrives and played from memory, so it can be paused, and heard again without using the plan's voice time.
import { readFaithfully, readToEnd, type CodexVoice, type ReadingRate } from "../shared/voice.ts";
import { api } from "./api.ts";
import type { Playback } from "./player.tsx";
import { playBlob } from "./playback.ts";

const SILENCE = 0.004, KEPT = 80;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const within = <T,>(work: Promise<T>, ms: number): Promise<T> => Promise.race([work, wait(ms).then(() => { throw new Error("timeout"); })]);

// ───────────── What has been read before ─────────────

async function cacheKey(text: string, voice: CodexVoice, rate: ReadingRate): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return `/read-aloud/${voice}/${rate}/${[...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
const store = () => caches.open("read-aloud-1");
async function keep(key: string, sound: Blob) {
  try {
    const cache = await store();
    await cache.put(key, new Response(sound));
    for (const old of (await cache.keys()).slice(0, -KEPT)) await cache.delete(old);
  } catch { /* storage is full or blocked */ }
}
/** 16-bit mono at half the rate: small, and every browser can play it. */
function wav(blocks: Float32Array[], rate: number): Blob {
  const length = blocks.reduce((sum, block) => sum + block.length / 2, 0), view = new DataView(new ArrayBuffer(44 + length * 2));
  const word = (at: number, text: string) => { for (let i = 0; i < 4; i++) view.setUint8(at + i, text.charCodeAt(i)); };
  word(0, "RIFF"); view.setUint32(4, 36 + length * 2, true); word(8, "WAVE"); word(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate / 2, true); view.setUint32(28, rate, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, "data"); view.setUint32(40, length * 2, true);
  let at = 44;
  for (const block of blocks) for (let i = 0; i < block.length; i += 2, at += 2) view.setInt16(at, Math.max(-1, Math.min(1, (block[i]! + block[i + 1]!) / 2)) * 32_767, true);
  return new Blob([view], { type: "audio/wav" });
}

// ───────────── The connection ─────────────

type Connection = {
  say(text: string): void;
  onBlock: (block: Float32Array) => void;
  onEvent: (event: { type: string; item?: { text?: string } }) => void;
  onLost: () => void;
  rate: number; close(): void;
};
async function connect(voice: CodexVoice, rate: ReadingRate): Promise<Connection> {
  const audio = new AudioContext(), peer = new RTCPeerConnection(), events = peer.createDataChannel("oai-events");
  let id = "", closed = false;
  const close = () => {
    if (closed) return;
    closed = true; peer.close(); void audio.close();
    if (id) void api.closeVoice(id).catch(() => undefined);
  };
  const connection: Connection = {
    say: (text) => events.send(JSON.stringify({ type: "session.context.append", content: [{ type: "input_text", text: `次の文章をそのまま読み上げてください：\n${text}` }] })),
    onBlock: () => {}, onEvent: () => {}, onLost: () => {}, rate: audio.sampleRate, close,
  };
  try {
    void audio.resume();
    await within(audio.audioWorklet.addModule("/capture-worklet.js"), 5_000);
    // Without a click on the page yet, browsers keep sound off.
    if (audio.state !== "running") await wait(300);
    if (audio.state !== "running") throw new DOMException("No sound before the first click", "NotAllowedError");
    // The session expects a microphone. It gets silence; the real one is never opened here.
    // It has to be running silence: the voice only speaks while sound keeps coming in.
    const silence = audio.createMediaStreamDestination(), nothing = audio.createGain(), tone = audio.createConstantSource();
    nothing.gain.value = 0; tone.connect(nothing).connect(silence); tone.start();
    peer.addTrack(silence.stream.getAudioTracks()[0]!, silence.stream);
    peer.ontrack = ({ track }) => {
      const stream = new MediaStream([track]), pump = new Audio(), capture = new AudioWorkletNode(audio, "capture", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      // Chrome lets a remote sound into Web Audio only while an element plays it too.
      pump.srcObject = stream; pump.muted = true; void pump.play().catch(() => undefined);
      audio.createMediaStreamSource(stream).connect(capture);
      capture.port.onmessage = ({ data }) => connection.onBlock(data as Float32Array);
    };
    events.onmessage = ({ data }) => { try { connection.onEvent(JSON.parse(data as string)); } catch { /* not for us */ } };
    peer.onconnectionstatechange = () => { if (peer.connectionState === "failed" || peer.connectionState === "disconnected") connection.onLost(); };
    const open = new Promise<void>((done) => { events.onopen = () => done(); });
    await peer.setLocalDescription(await peer.createOffer());
    if (peer.iceGatheringState !== "complete") await Promise.race([new Promise<void>((done) => { peer.onicegatheringstatechange = () => { if (peer.iceGatheringState === "complete") done(); }; }), wait(1_500)]);
    const answer = await api.openVoice({ sdp: peer.localDescription!.sdp, voice, rate });
    ({ id } = answer);
    if (closed) { void api.closeVoice(id).catch(() => undefined); throw new Error("closed"); }
    await peer.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    await within(open, 10_000);
    return connection;
  } catch (error) { close(); throw error; }
}

let ready: { key: string; connection: Promise<Connection>; timer: number } | null = null;
/** Connects ahead of time, while the next question is still being written. */
export function prepareCodexVoice(voice: CodexVoice, rate: ReadingRate) {
  const key = `${voice}/${rate}`;
  if (ready?.key === key) return;
  dropPrepared();
  const connection = connect(voice, rate);
  connection.catch(() => { if (ready?.connection === connection) { clearTimeout(ready.timer); ready = null; } });
  ready = { key, connection, timer: window.setTimeout(dropPrepared, 90_000) };
}
export function dropPrepared() {
  if (!ready) return;
  clearTimeout(ready.timer);
  void ready.connection.then((connection) => connection.close(), () => undefined);
  ready = null;
}
function take(voice: CodexVoice, rate: ReadingRate): Promise<Connection> {
  if (ready?.key === `${voice}/${rate}`) {
    const { connection, timer } = ready;
    clearTimeout(timer); ready = null;
    return connection.catch(() => connect(voice, rate));
  }
  dropPrepared();
  return connect(voice, rate);
}

// ───────────── Reading ─────────────

/** Resolves when the voice can be heard. */
export async function readWithCodex(text: string, voice: CodexVoice, rate: ReadingRate, signal: AbortSignal): Promise<Playback> {
  const key = await cacheKey(text, voice, rate);
  const known = await store().then((cache) => cache.match(key)).catch(() => undefined);
  signal.throwIfAborted();
  if (known) { dropPrepared(); return playBlob(await known.blob()); }

  const connection = await take(voice, rate);
  if (signal.aborted) { connection.close(); signal.throwIfAborted(); }
  const out = new AudioContext({ sampleRate: connection.rate });
  const blocks: Float32Array[] = [], silentEnd = Math.ceil(1.1 * connection.rate / 2048);
  let said = "", turnOver = false, silent = 0, next = 0, ended = false, drained = 0, before: Float32Array | null = null;
  let heard!: () => void, failed!: (error: Error) => void, finished!: () => void;
  const started = new Promise<void>((done, fail) => { heard = done; failed = fail; });
  const done = new Promise<void>((resolve) => { finished = resolve; });
  const release = () => { clearInterval(drained); connection.close(); if (out.state !== "closed") void out.close(); finished(); };
  /** Everything has arrived; what is still queued plays on. */
  const complete = () => {
    if (ended) return;
    ended = true; connection.close(); clearTimeout(limit);
    const spoken = blocks.slice(0, blocks.length - silent + 2);
    if (readFaithfully(text, said)) void keep(key, wav(spoken, connection.rate));
    // While paused the clock stands still, so this waits for as long as the user does.
    drained = window.setInterval(() => { if (out.currentTime >= next) release(); }, 100);
  };
  const limit = setTimeout(() => { if (blocks.length) complete(); else failed(new Error("no sound")); }, 20_000 + text.length * 400);
  const late = setTimeout(() => { if (!blocks.length) failed(new Error("no sound")); }, 12_000);
  const queue = (block: Float32Array) => {
    blocks.push(block);
    const buffer = out.createBuffer(1, block.length, connection.rate), source = out.createBufferSource();
    buffer.copyToChannel(block as Float32Array<ArrayBuffer>, 0);
    source.buffer = buffer; source.connect(out.destination);
    next = Math.max(next, out.currentTime + 0.12);
    source.start(next); next += buffer.duration;
  };
  connection.onBlock = (block) => {
    if (ended) return;
    const loud = Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / block.length) > SILENCE;
    if (!blocks.length) {
      if (!loud) { before = block; return; }
      if (before) queue(before);
      heard();
    }
    queue(block);
    silent = loud ? 0 : silent + 1;
    // The end of a turn is sometimes announced late or not at all.
    if (silent >= (turnOver || readToEnd(text, said) ? silentEnd : 3 * silentEnd)) complete();
  };
  connection.onEvent = (event) => {
    if (event.type === "output_transcript.added") said += event.item?.text ?? "";
    else if (event.type === "turn.done") turnOver = true;
  };
  connection.onLost = () => { if (blocks.length) complete(); else failed(new Error("lost")); };
  const abort = () => failed(new DOMException("stopped", "AbortError"));
  signal.addEventListener("abort", abort, { once: true });
  try { connection.say(text); await started; }
  catch (error) { ended = true; clearTimeout(limit); release(); throw error; }
  finally { clearTimeout(late); signal.removeEventListener("abort", abort); }
  return {
    pause: () => void out.suspend(), resume: () => void out.resume(), done,
    stop: () => { ended = true; clearTimeout(limit); release(); },
  };
}
