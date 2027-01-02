// Browser speech: reading questions aloud, turning speech into text, and keeping one recording in memory.
import type { CodexVoice, ReadingRate } from "../shared/voice.ts";
import { api, type VoiceStatus } from "./api.ts";
import { readLocal, writeLocal } from "./drafts.ts";
import type { Playback } from "./player.tsx";

const LANG = "ja-JP";

// ───────────── The microphone's level ─────────────

const levelListeners = new Set<(level: number) => void>();
const announceLevel = (level: number) => { for (const listener of levelListeners) listener(level); };
/** Loudness from 0 to 1 while an answer is recorded, and 0 when the microphone is released. */
export function onLevel(listener: (level: number) => void) { levelListeners.add(listener); return () => { levelListeners.delete(listener); }; }

// ───────────── Reading aloud ─────────────

const synth = typeof speechSynthesis === "undefined" ? null : speechSynthesis;
export const readAloudOn = () => readLocal<boolean>("read-aloud") ?? true;
export const setReadAloud = (on: boolean) => { writeLocal("read-aloud", on); };

/** How texts are read. Kept in this browser, because the computer's voices belong to it. */
export type VoiceSettings = {
  /** system without an id: the best one this computer has. */
  voice: { kind: "codex"; id: CodexVoice } | { kind: "system"; id: string };
  rate: ReadingRate;
};
export const DEFAULT_VOICE: VoiceSettings = { voice: { kind: "codex", id: "himari" }, rate: "normal" };
export const voiceSettings = (): VoiceSettings => ({ ...DEFAULT_VOICE, ...readLocal<Partial<VoiceSettings>>("reading-voice") });
export const saveVoice = (next: VoiceSettings) => writeLocal("reading-voice", next);
let codex: Promise<VoiceStatus> | null = null;
/** Whether Codex's voices can be used. Asked once; `again` after the user has changed something. */
export function codexReady(again = false): Promise<VoiceStatus> {
  if (again) codex = null;
  return codex ??= api.voice().catch(() => { codex = null; return { available: false }; });
}
const japaneseVoices = () => synth?.getVoices().filter((voice) => voice.lang.replace("_", "-") === LANG) ?? [];
/** Browsers fill their list a moment after the page opens. */
async function voicesReady(): Promise<void> {
  if (!synth || synth.getVoices().length) return;
  await new Promise<void>((done) => {
    synth.addEventListener("voiceschanged", () => done(), { once: true });
    setTimeout(done, 800);
  });
}
/** The Japanese voices of this browser, best first. */
export async function voiceChoices(): Promise<{ id: string; label: string; remote: boolean }[]> {
  await voicesReady();
  const voices = [...new Map(japaneseVoices().sort(byQuality).map((voice) => [voice.voiceURI, voice])).values()];
  return voices.map((voice) => {
    const name = voice.name.replace(/\s*[（(].*$/, ""), better = HIGH_QUALITY.test(`${voice.name} ${voice.voiceURI}`);
    return { id: voice.voiceURI, label: `${name}${better ? "（高品質）" : ""}`, remote: !voice.localService };
  });
}
const HIGH_QUALITY = /enhanced|premium|拡張|プレミアム|siri/i;
const byQuality = (a: SpeechSynthesisVoice, b: SpeechSynthesisVoice) => {
  const score = (voice: SpeechSynthesisVoice) =>
    (voice.localService ? 10 : 0) + (HIGH_QUALITY.test(`${voice.name} ${voice.voiceURI}`) ? 5 : 0) + (/kyoko|o-ren|otoya|hattori/i.test(voice.name) ? 2 : 0);
  return score(b) - score(a);
};
const SPEED: Record<ReadingRate, number> = { slow: 0.85, normal: 1, fast: 1.25 };
/** The computer's own voice. Resolves when it can be heard. */
export async function speakWithSystem(text: string, signal: AbortSignal): Promise<Playback> {
  await voicesReady();
  signal.throwIfAborted();
  const voices = japaneseVoices().sort(byQuality), { voice: chosen, rate } = voiceSettings();
  if (!synth || !voices.length) throw new Error("no Japanese voice");
  synth.cancel(); synth.resume();
  const utterance = new SpeechSynthesisUtterance(text);
  // A chosen voice can be missing after a browser or system change.
  utterance.lang = LANG; utterance.voice = voices.find((item) => item.voiceURI === chosen.id) ?? voices[0]!; utterance.rate = SPEED[rate];
  let finished!: () => void;
  const done = new Promise<void>((resolve) => { finished = resolve; });
  // cancel() does not clear a pause, and a paused browser would stay silent next time.
  const stop = () => { synth.cancel(); synth.resume(); finished(); };
  await new Promise<void>((heard, failed) => {
    utterance.onstart = () => heard();
    utterance.onend = () => finished();
    utterance.onerror = ({ error }) => { failed(new DOMException(error, error === "not-allowed" ? "NotAllowedError" : "AbortError")); finished(); };
    signal.addEventListener("abort", () => { stop(); failed(new DOMException("stopped", "AbortError")); }, { once: true });
    synth.speak(utterance);
  });
  return { pause: () => synth.pause(), resume: () => synth.resume(), stop, done };
}

// ───────────── Speech to text ─────────────

type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type LocalOptions = { langs: string[]; processLocally: boolean };
type RecognitionClass = {
  new(): Recognition;
  available?: (options: LocalOptions) => Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  install?: (options: LocalOptions) => Promise<boolean>;
};
const scope = globalThis as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
const Recognizer = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;

/** local: stays on this Mac. downloadable: could, after an install. remote: the browser sends audio to its vendor. */
export type SpeechSupport = "local" | "downloadable" | "remote" | "none";
const localOptions: LocalOptions = { langs: [LANG], processLocally: true };
export async function speechSupport(): Promise<SpeechSupport> {
  if (!Recognizer || !navigator.mediaDevices) return "none";
  try {
    const status = await Recognizer.available?.(localOptions);
    if (status === "available") return "local";
    if ((status === "downloadable" || status === "downloading") && Recognizer.install) return "downloadable";
  } catch { /* older browsers */ }
  return "remote";
}
export const installLocalSpeech = async () => { try { return await Recognizer?.install?.(localOptions) ?? false; } catch { return false; } };
export const remoteAllowed = () => readLocal<boolean>("speech-remote-ok") ?? false;
export const allowRemote = () => writeLocal("speech-remote-ok", true);

const ERRORS: Record<string, string> = {
  "not-allowed": "マイクの使用が許可されていません。ブラウザのアドレスバーから許可してください。",
  "service-not-allowed": "このブラウザでは音声認識を使えません。文字で入力してください。",
  "audio-capture": "マイクが見つかりません。接続を確認してください。",
  "network": "音声認識サービスにつながりません。文字で入力するか、少し待ってからもう一度試してください。",
  "language-not-supported": "このブラウザは日本語の音声認識に対応していません。文字で入力してください。",
};

export type Recording = { text: string; seconds: number; audio: Blob | null; /** What had been said after the first ten seconds. */ opening: string };
export const OPENING_SECONDS = 10;
type Handlers = { onText: (settled: string, interim: string) => void; onLevel: (level: number) => void; onFail: (message: string) => void };

/** One spoken answer. The browser may end recognition at any pause; it is restarted and nothing already heard is lost. */
export class AnswerRecorder {
  #recognition: Recognition | null = null;
  #stream: MediaStream | null = null;
  #recorder: MediaRecorder | null = null;
  #audio: AudioContext | null = null;
  #meter = 0;
  #chunks: Blob[] = [];
  #settled = "";
  #session = { final: "", interim: "" };
  #active = false;
  #disposed = false;
  #quickEnds = 0;
  #startedAt = 0;
  #sessionAt = 0;
  #opening = "";
  #openingTimer = 0;
  #ended: (() => void) | null = null;
  #fatal = "";

  constructor(readonly handlers: Handlers, readonly local: boolean) {}
  get seconds() { return this.#startedAt ? (performance.now() - this.#startedAt) / 1000 : 0; }
  #text() { return this.#settled + this.#session.final; }

  async start(): Promise<void> {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (error) { throw new Error(ERRORS[(error as DOMException).name === "NotFoundError" ? "audio-capture" : "not-allowed"]); }
    if (this.#disposed) { stream.getTracks().forEach((track) => track.stop()); return; }
    this.#stream = stream;
    this.#record(stream);
    this.#watchLevel(stream);
    this.#active = true;
    this.#startedAt = performance.now();
    this.#openingTimer = window.setTimeout(() => { this.#opening = this.#text() + this.#session.interim; }, OPENING_SECONDS * 1000);
    try { this.#listen(); } catch { this.dispose(); throw new Error(ERRORS["service-not-allowed"]); }
  }
  #record(stream: MediaStream) {
    if (typeof MediaRecorder === "undefined") return;
    try {
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => { if (event.data.size) this.#chunks.push(event.data); };
      recorder.start(1_000);
      this.#recorder = recorder;
    } catch { /* playback is optional */ }
  }
  #watchLevel(stream: MediaStream) {
    try {
      const audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      this.#audio = audio;
      this.#meter = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = Math.min(1, Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) * 6);
        this.handlers.onLevel(level);
        announceLevel(level);
      }, 80);
    } catch { /* the meter is optional */ }
  }
  #listen() {
    const recognition = new Recognizer!();
    recognition.lang = LANG;
    recognition.continuous = true;
    recognition.interimResults = true;
    if (this.local) recognition.processLocally = true;
    this.#session = { final: "", interim: "" };
    this.#sessionAt = performance.now();
    recognition.onresult = (event) => {
      let final = "", interim = "";
      for (const result of Array.from(event.results)) if (result.isFinal) final += result[0].transcript; else interim += result[0].transcript;
      this.#session = { final, interim };
      this.#quickEnds = 0;
      this.handlers.onText(this.#text(), interim);
    };
    recognition.onerror = ({ error }) => { if (ERRORS[error]) this.#fatal = ERRORS[error]; };
    recognition.onend = () => {
      // Words that were still provisional when the session ended are kept as they are.
      this.#settled += this.#session.final + this.#session.interim;
      this.#session = { final: "", interim: "" };
      this.#recognition = null;
      if (this.#disposed) return;
      this.handlers.onText(this.#settled, "");
      if (!this.#active) { this.#ended?.(); return; }
      this.#quickEnds = performance.now() - this.#sessionAt < 1_000 ? this.#quickEnds + 1 : 0;
      if (this.#fatal || this.#quickEnds > 4) { this.handlers.onFail(this.#fatal || ERRORS["network"]!); return; }
      setTimeout(() => {
        if (!this.#active || this.#disposed) return;
        try { this.#listen(); } catch { this.handlers.onFail(ERRORS["service-not-allowed"]!); }
      }, this.#quickEnds * 200);
    };
    recognition.start();
    this.#recognition = recognition;
  }
  async stop(): Promise<Recording> {
    const seconds = this.seconds;
    this.#active = false;
    clearTimeout(this.#openingTimer);
    if (this.#recognition) await new Promise<void>((done) => {
      this.#ended = done;
      setTimeout(done, 2_000);
      this.#recognition!.stop();
    });
    const text = this.#text() + this.#session.interim;
    const audio = await this.#finishAudio();
    this.dispose();
    return { text, seconds, audio, opening: this.#opening || text };
  }
  #finishAudio(): Promise<Blob | null> {
    const recorder = this.#recorder;
    if (!recorder || recorder.state === "inactive") return Promise.resolve(null);
    return new Promise((done) => {
      recorder.onstop = () => done(this.#chunks.length ? new Blob(this.#chunks, { type: recorder.mimeType }) : null);
      recorder.stop();
    });
  }
  /** Releases the microphone. Safe to call at any time. */
  dispose() {
    this.#disposed = true;
    this.#active = false;
    clearTimeout(this.#openingTimer);
    clearInterval(this.#meter);
    if (this.#audio) announceLevel(0);
    this.#recognition?.abort();
    if (this.#recorder?.state === "recording") this.#recorder.stop();
    this.#stream?.getTracks().forEach((track) => track.stop());
    void this.#audio?.close().catch(() => undefined);
    this.#recognition = this.#recorder = this.#stream = this.#audio = null;
  }
}
