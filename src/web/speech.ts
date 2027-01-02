// Browser speech: reading questions aloud, turning speech into text, and keeping one recording in memory.
import { readLocal, writeLocal } from "./drafts.ts";

const LANG = "ja-JP";

// ───────────── The microphone's level ─────────────

const levelListeners = new Set<(level: number) => void>();
const announceLevel = (level: number) => { for (const listener of levelListeners) listener(level); };
/** Loudness from 0 to 1 while an answer is recorded, and 0 when the microphone is released. */
export function onLevel(listener: (level: number) => void) { levelListeners.add(listener); return () => { levelListeners.delete(listener); }; }

// ───────────── Reading aloud ─────────────

const synth = typeof speechSynthesis === "undefined" ? null : speechSynthesis;
export const canRead = Boolean(synth);
export const readAloudOn = () => canRead && (readLocal<boolean>("read-aloud") ?? true);
export const setReadAloud = (on: boolean) => { writeLocal("read-aloud", on); if (!on) stopReading(); };

/** How questions are read. Kept in this browser, because the voices belong to it. */
export type VoiceSettings = { /** Empty: chosen automatically. */ voice: string; rate: number; pitch: number };
export const DEFAULT_VOICE: VoiceSettings = { voice: "", rate: 1, pitch: 1 };
export const voiceSettings = (): VoiceSettings => ({ ...DEFAULT_VOICE, ...readLocal<Partial<VoiceSettings>>("voice") });
export const saveVoice = (next: VoiceSettings) => writeLocal("voice", next);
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
let reading = 0;
const readingListeners = new Set<(on: boolean) => void>();
const announce = (on: boolean) => { for (const listener of readingListeners) listener(on); };
/** Tells when a voice can really be heard, so the interviewer never pretends to speak. */
export function onReading(listener: (on: boolean) => void) { readingListeners.add(listener); return () => { readingListeners.delete(listener); }; }
export async function readAloud(text: string): Promise<void> {
  if (!synth) return;
  const turn = ++reading;
  synth.cancel();
  await voicesReady();
  if (turn !== reading) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LANG;
  const { voice: chosen, rate, pitch } = voiceSettings(), voices = japaneseVoices().sort(byQuality);
  // A chosen voice can be missing after a browser or system change.
  const voice = voices.find((item) => item.voiceURI === chosen) ?? voices[0];
  utterance.rate = rate; utterance.pitch = pitch;
  if (voice) utterance.voice = voice;
  await new Promise<void>((done) => {
    utterance.onstart = () => { if (turn === reading) announce(true); };
    utterance.onend = utterance.onerror = () => { if (turn === reading) announce(false); done(); };
    synth.speak(utterance);
  });
}
export function stopReading() { reading++; synth?.cancel(); announce(false); }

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

export type Recording = { text: string; seconds: number; audioUrl: string; /** What had been said after the first ten seconds. */ opening: string };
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
    const audioUrl = await this.#finishAudio();
    this.dispose();
    return { text, seconds, audioUrl, opening: this.#opening || text };
  }
  #finishAudio(): Promise<string> {
    const recorder = this.#recorder;
    if (!recorder || recorder.state === "inactive") return Promise.resolve("");
    return new Promise((done) => {
      recorder.onstop = () => done(this.#chunks.length ? URL.createObjectURL(new Blob(this.#chunks, { type: recorder.mimeType })) : "");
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
