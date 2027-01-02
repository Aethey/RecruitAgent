// One answer, spoken or typed. Both ways end in the same editable text.
import { useEffect, useRef, useState } from "preact/hooks";
import { speakingSeconds } from "../shared/learning.ts";
import { clock, duration } from "./dates.ts";
import { readLocal, writeLocal } from "./drafts.ts";
import { Icon } from "./icons.tsx";
import { allowRemote, AnswerRecorder, installLocalSpeech, remoteAllowed, speechSupport, stopReading, type SpeechSupport } from "./speech.ts";
import { ErrorText, message } from "./ui.tsx";
import { VoiceLine, type Sample } from "./voice.tsx";

type Saved = { text: string; seconds: number };
type Props = {
  /** Unsent text survives a reload under this name. */
  draftKey: string;
  target: number;
  submitLabel: string;
  /** Rejects when sending failed; the text is then kept. */
  onSubmit: (text: string, seconds: number) => Promise<unknown>;
  onRecording?: (recording: boolean) => void;
  /** Shown before the answer starts, such as 質問しています. */
  status?: string;
};
function cue(seconds: number, target: number): string {
  if (seconds < 10) return "まず結論を一文で";
  if (seconds < target * 0.75) return "理由と、自分がしたこと";
  if (seconds <= target) return "結果を言って、まとめる";
  return "目安を過ぎました。結論に戻って締めましょう";
}

export function Recorder({ draftKey, target, submitLabel, onSubmit, onRecording, status }: Props) {
  const storageKey = `draft:${draftKey}`;
  const [support, setSupport] = useState<SpeechSupport | null>(null);
  const [typing, setTyping] = useState(() => readLocal<boolean>("answer-by-typing") ?? false);
  const [phase, setPhase] = useState<"idle" | "consent" | "starting" | "recording" | "stopping" | "sending">("idle");
  const [answer, setAnswerState] = useState<Saved>(() => readLocal<Saved>(storageKey) ?? { text: "", seconds: 0 });
  const [live, setLive] = useState({ settled: "", interim: "" });
  const [opening, setOpening] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [elapsed, setElapsed] = useState(0);
  /** The microphone's level over time; empty for a typed answer. */
  const samples = useRef<Sample[]>([]);
  const [heard, setHeard] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<AnswerRecorder | null>(null);
  const url = useRef("");
  /** Changes whenever a start that is still waiting must not go on. */
  const attempt = useRef(0);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = transcript.current; if (box) box.scrollTop = box.scrollHeight; }, [live]);

  const setAnswer = (next: Saved) => { setAnswerState(next); writeLocal(storageKey, next.text ? next : undefined); };
  const setAudio = (next: string) => { if (url.current) URL.revokeObjectURL(url.current); url.current = next; setAudioUrl(next); };

  useEffect(() => { void speechSupport().then(setSupport); }, []);
  useEffect(() => {
    const release = () => { attempt.current++; recorder.current?.dispose(); recorder.current = null; };
    addEventListener("pagehide", release);
    return () => { removeEventListener("pagehide", release); release(); if (url.current) URL.revokeObjectURL(url.current); };
  }, []);
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = setInterval(() => setElapsed(recorder.current?.seconds ?? 0), 200);
    return () => clearInterval(timer);
  }, [phase]);

  const canSpeak = support !== null && support !== "none";
  const speakMode = canSpeak && !typing;
  const choose = (next: boolean) => {
    attempt.current++; recorder.current?.dispose(); recorder.current = null; // also while the browser is still asking for the microphone
    setTyping(next); writeLocal("answer-by-typing", next); setError(""); setPhase("idle");
  };

  const finish = async (problem = "") => {
    const current = recorder.current;
    if (!current) return;
    setPhase("stopping");
    const result = await current.stop();
    recorder.current = null;
    setPhase("idle");
    onRecording?.(false);
    // A retake that heard nothing leaves the earlier answer as it was.
    if (result.text.trim()) setAnswer({ text: result.text.trim(), seconds: Math.round(result.seconds) });
    setOpening(result.opening.trim());
    setAudio(result.audioUrl);
    if (problem) setError(problem);
    else if (!result.text.trim()) setError("声を聞き取れませんでした。マイクを確認してもう一度話すか、文字で入力してください。");
    else setTimeout(() => textRef.current?.focus({ preventScroll: true }));
  };
  const record = async (local: boolean) => {
    stopReading();
    setError(""); setLive({ settled: "", interim: "" }); setElapsed(0); setOpening(""); setAudio("");
    samples.current = []; setHeard(0);
    setPhase("starting");
    const next = new AnswerRecorder({
      onText: (settled, interim) => {
        setLive({ settled, interim });
        // Kept while speaking, so leaving the page does not lose what was said.
        const text = (settled + interim).trim();
        if (text) writeLocal(storageKey, { text, seconds: Math.round(next.seconds) } satisfies Saved);
      },
      onLevel: (level) => { samples.current.push([next.seconds, level]); setHeard(samples.current.length); },
      onFail: (text) => void finish(text),
    }, local);
    recorder.current = next;
    try {
      await next.start();
      if (recorder.current !== next) return;
      setPhase("recording");
      onRecording?.(true);
    } catch (reason) { next.dispose(); if (recorder.current !== next) return; recorder.current = null; setPhase("idle"); setError(message(reason)); }
  };
  const begin = () => {
    if (support === "local") void record(true);
    else if (support === "remote" && remoteAllowed() || support === "downloadable" && remoteAllowed()) void record(false);
    else setPhase("consent");
  };
  const install = async () => {
    setPhase("starting");
    const mine = ++attempt.current, installed = await installLocalSpeech();
    if (mine !== attempt.current) return;
    if (installed) { setSupport("local"); void record(true); }
    else { setPhase("consent"); setSupport("remote"); setError("音声認識を追加できませんでした。"); }
  };
  const send = async () => {
    setPhase("sending"); setError("");
    try { await onSubmit(answer.text.trim(), answer.seconds); setAnswer({ text: "", seconds: 0 }); setAudio(""); setOpening(""); samples.current = []; setHeard(0); }
    catch (reason) { setError(message(reason)); }
    finally { setPhase("idle"); }
  };

  const recording = phase === "recording" || phase === "stopping";
  const hasText = Boolean(answer.text.trim());
  const estimated = speakingSeconds(answer.text);
  const shown = recording ? elapsed : answer.seconds || (typing ? estimated : 0);

  return (
    <div class={recording ? "recorder is-recording" : "recorder"}>
      <div class="recorder-panel">
      {(recording || status && !answer.text && phase === "idle") && <p class="state" role="status">{recording ? "聞いています" : status}</p>}
      {phase === "consent" && <div class="consent" role="group" aria-label="音声認識の確認">
        <p><strong>{support === "downloadable" ? "このMacの中だけで音声認識できます。" : "声はブラウザの音声認識サービスに送られます。"}</strong></p>
        <p>{support === "downloadable"
          ? "日本語の認識データを最初に一度だけ追加します。追加しない場合、音声はブラウザの提供元のサーバーに送られて文字になります。"
          : "このブラウザでは、音声が提供元（ChromeならGoogle）のサーバーで文字に変換されます。送りたくない場合は文字で入力できます。"}</p>
        <div class="actions">
          {support === "downloadable" && <button type="button" class="primary" onClick={install}>追加して話す</button>}
          <button type="button" class={support === "downloadable" ? "" : "primary"} onClick={() => { allowRemote(); void record(false); }}>ブラウザのサービスを使う</button>
          <button type="button" class="quiet" onClick={() => choose(true)}>文字で入力する</button>
        </div>
      </div>}

      {recording && <div class="transcript" ref={transcript} aria-label="認識中の文章">
        {live.settled}<span class="interim">{live.interim}</span>
        {!live.settled && !live.interim && <span class="interim">話し始めると、ここに文字が出ます。</span>}
      </div>}

      {!recording && phase !== "consent" && (hasText || !speakMode) && support !== null && <div class="field">
        <label for={`${draftKey}-text`}>{answer.seconds ? "話した内容（聞き違いを直せます）" : "回答"}</label>
        <textarea id={`${draftKey}-text`} ref={textRef} rows={6} maxLength={10_000} value={answer.text} placeholder={speakMode ? "" : "話すつもりで、そのまま書いてください。"}
          onInput={(e) => setAnswer({ text: e.currentTarget.value, seconds: e.currentTarget.value ? answer.seconds : 0 })} />
      </div>}
      {!recording && opening && hasText && answer.seconds > 10 && <div class="opening">
        <h3>最初の10秒で話したこと</h3>
        <p>{opening}</p>
        <p class="note">ここだけ聞いて、結論が伝わりますか。</p>
      </div>}
      {!recording && audioUrl && <div class="playback">
        <audio controls src={audioUrl} aria-label="自分の回答を聞く" />
        <p class="note">録音は保存されず、このページを離れると消えます。</p>
      </div>}
      <ErrorText text={error} />

      {support === "none" && <p class="note">このブラウザは音声認識に対応していないため、文字で入力します。声で練習するにはChromeかSafariで開いてください。</p>}
      </div>
      <VoiceLine seconds={shown} target={target} samples={samples.current} count={heard} />
      <div class="recorder-foot">
        <div class="recorder-time">
          <span class="recorder-clock">{clock(shown)}</span>
          <span class="recorder-cue">
            {recording ? cue(elapsed, target)
              : answer.seconds ? (answer.seconds > target ? `目安より${duration(answer.seconds - target)}長い` : answer.seconds < target * 0.4 ? "目安よりかなり短い" : "目安の中に収まっています")
              : hasText ? "話したときのおおよその長さ" : "最初の10秒で結論を言う"}
          </span>
        </div>
        {phase !== "consent" && !recording && <div class="recorder-other">
          {speakMode && hasText && <button type="button" class="quiet" disabled={phase !== "idle"} onClick={begin}><Icon name="practice" size={18} />{phase === "starting" ? "マイクを準備しています" : "話し直す"}</button>}
          {canSpeak && !(speakMode && hasText) && <button type="button" class="quiet" disabled={phase === "sending"} onClick={() => choose(speakMode)}><Icon name={speakMode ? "keyboard" : "practice"} size={18} />{speakMode ? "文字で入力する" : "声で答える"}</button>}
        </div>}
        {phase !== "consent" && support !== null && <div class="recorder-main">
          {recording ? <button type="button" class="primary big stop" disabled={phase === "stopping"} onClick={() => void finish()}><Icon name="stop" />{phase === "stopping" ? "文字にしています" : "話し終える"}</button>
            : hasText || !speakMode ? <button type="button" class="primary big" disabled={phase !== "idle" || !hasText} onClick={send}>{phase === "sending" ? "送っています" : submitLabel}</button>
            : <button type="button" class="primary big" disabled={phase !== "idle"} onClick={begin}><Icon name="practice" />{phase === "starting" ? "マイクを準備しています" : "話し始める"}</button>}
        </div>}
      </div>
    </div>
  );
}
