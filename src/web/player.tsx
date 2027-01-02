// Everything that makes a sound goes through here: one thing at a time, with a bar that stays on every page until it ends or is closed.
import { useEffect, useReducer } from "preact/hooks";
import { MAX_READING } from "../shared/voice.ts";
import { dropPrepared, prepareCodexVoice, readWithCodex } from "./codex-voice.ts";
import { Icon } from "./icons.tsx";
import { playBlob } from "./playback.ts";
import { codexReady, readAloudOn, speakWithSystem, voiceSettings } from "./speech.ts";
import { notify } from "./store.ts";

export type Playback = { pause(): void; resume(): void; stop(): void; /** Resolves at the end, or when stopped. */ done: Promise<void> };
/** question: the interviewer speaks. */
export type Sound = { title: string; text: string; kind: "question" | "text" | "recording" };
export type Playing = Sound & { status: "preparing" | "playing" | "paused" };

let current: { sound: Playing; abort: AbortController; playback?: Playback } | null = null;
const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };
const setStatus = (status: Playing["status"]) => { if (current) { current.sound = { ...current.sound, status }; changed(); } };

export function usePlayer(): Playing | null {
  const [, update] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { const listener = () => update(undefined as never); listeners.add(listener); return () => { listeners.delete(listener); }; }, []);
  return current?.sound ?? null;
}
async function play(sound: Sound, open: (signal: AbortSignal) => Promise<Playback>) {
  closePlayer();
  const mine = current = { sound: { ...sound, status: "preparing" }, abort: new AbortController() } as NonNullable<typeof current>;
  changed();
  try {
    const playback = await open(mine.abort.signal);
    if (current !== mine) { playback.stop(); return; }
    mine.playback = playback; setStatus("playing");
    await playback.done;
  } catch (error) {
    // Before the first click a browser refuses sound; the text is on the page and can be played by hand.
    if (current === mine && !(error instanceof DOMException && error.name === "NotAllowedError")) notify("再生できませんでした。", "error");
  }
  if (current === mine) { current = null; changed(); }
}
export function closePlayer() {
  const old = current;
  current = null;
  old?.abort.abort(); old?.playback?.stop();
  if (old) changed();
}
export function pausePlayer() { if (current?.sound.status === "playing") { current.playback!.pause(); setStatus("paused"); } }
export function resumePlayer() { if (current?.sound.status === "paused") { current.playback!.resume(); setStatus("playing"); } }

let told = false;
/** Reads a text with the chosen voice. When Codex cannot be reached, the computer's own voice takes over. */
export const readAloud = (text: string, title: string, kind: "question" | "text" = "text") => play({ title, text, kind }, async (signal) => {
  const { voice, rate } = voiceSettings();
  if (voice.kind === "codex" && text.length <= MAX_READING && (await codexReady()).available) {
    signal.throwIfAborted();
    try { return await readWithCodex(text, voice.id, rate, signal); }
    catch (error) {
      if (signal.aborted || error instanceof DOMException && error.name === "NotAllowedError") throw error;
      if (!told) { told = true; notify("Codexの声につながらないため、パソコンの声で読みます。"); }
    }
  }
  return speakWithSystem(text, signal);
});
export const playRecording = (blob: Blob, text: string) => play({ title: "あなたの録音", text, kind: "recording" }, () => playBlob(blob));
/** Called while a question is being written, so that it is heard without a wait. */
export async function prepareVoice() {
  const { voice, rate } = voiceSettings();
  if (readAloudOn() && voice.kind === "codex" && (await codexReady()).available) prepareCodexVoice(voice.id, rate);
}
/** Before the microphone opens: nothing may play into it. */
export function silence() { closePlayer(); dropPrepared(); }

export function PlayerBar() {
  const sound = usePlayer();
  if (!sound) return null;
  const { status, title, text } = sound;
  return (
    <section class="player" aria-label="再生中の音声">
      {status === "preparing" ? <span class="player-wait" aria-hidden="true" />
        : <button type="button" class="player-main" aria-label={status === "playing" ? "一時停止" : "続きから再生"} onClick={status === "playing" ? pausePlayer : resumePlayer}><Icon name={status === "playing" ? "pause" : "play"} /></button>}
      <div class="player-text"><p class="player-title" role="status">{title}<span>{status === "preparing" ? "声を準備しています" : status === "playing" ? "再生中" : "一時停止中"}</span></p><p class="player-words">{text}</p></div>
      <button type="button" class="icon-button" aria-label="再生をやめて閉じる" onClick={closePlayer}><Icon name="close" /></button>
    </section>
  );
}
