// The interviewer's voice: Codex's natural ones, or what the computer has, with a sample after each change.
import { useEffect, useState } from "preact/hooks";
import { CODEX_VOICES, READING_RATES, type CodexVoice, type ReadingRate } from "../shared/voice.ts";
import { type VoiceStatus } from "./api.ts";
import { closePlayer, readAloud } from "./player.tsx";
import { codexReady, saveVoice, voiceChoices, voiceSettings, type VoiceSettings as Settings } from "./speech.ts";
import { openDialog } from "./store.ts";
import { Choice, Dialog, optionsOf, ReadButton } from "./ui.tsx";

const SAMPLE = "本日はお時間をいただき、ありがとうございます。まずは、自己紹介をお願いします。";
const TITLE = "声の見本";

export function VoiceSettings() {
  const [voices, setVoices] = useState<Awaited<ReturnType<typeof voiceChoices>>>([]);
  const [codex, setCodex] = useState<VoiceStatus | null>(null);
  const [settings, setSettings] = useState(voiceSettings);
  useEffect(() => { void voiceChoices().then(setVoices); void codexReady().then(setCodex); }, []);
  const { voice, rate } = settings;
  const change = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next); saveVoice(next);
    void readAloud(SAMPLE, TITLE);
  };
  const chosen = voices.find(({ id }) => id === voice.id);
  return (
    <div class="voice-settings">
      {codex?.available && <Choice legend="Codexの声" value={voice.kind === "codex" ? voice.id : ""} onValue={(id) => change({ voice: { kind: "codex", id: id as CodexVoice } })} options={optionsOf(CODEX_VOICES)} />}
      {codex?.available === false && <div><p>{codex.reason ?? "Codexの声を確かめられませんでした。"}</p><div class="actions"><button type="button" class="quiet" onClick={() => { setCodex(null); void codexReady(true).then(setCodex); }}>もう一度確かめる</button></div></div>}
      {!codex && <p class="loading" role="status">Codexの声を確かめています</p>}
      {voices.length > 0 && <details class="more" open={codex?.available === false || voice.kind === "system"}><summary>パソコンの声を使う</summary>
        <Choice legend="パソコンの声" hideLegend value={voice.kind === "system" ? chosen?.id ?? "auto" : ""} onValue={(id) => change({ voice: { kind: "system", id: id === "auto" ? "" : id } })} options={[{ value: "auto", label: "おまかせ" }, ...voices.map(({ id, label }) => ({ value: id, label }))]} />
        {voice.kind === "system" && chosen?.remote && <p class="note">この声は、読み上げる文章をブラウザの提供元に送って作られます。</p>}
      </details>}
      <Choice legend="速さ" value={rate} onValue={(next) => change({ rate: next as ReadingRate })} options={optionsOf(READING_RATES)} />
      <div class="actions"><ReadButton text={SAMPLE} label="試しに聞く" title={TITLE} /></div>
      <p class="note">Codexの声は、読み上げる文章をOpenAIに送って作り、ChatGPTのプランの音声の利用枠を使います。一度聞いた文章はこのブラウザに残るので、聞き直しても枠は減りません。つながらないときは、パソコンの声で読みます。</p>
    </div>
  );
}
export function VoiceDialog() {
  return <Dialog title="面接官の声" onClose={() => { closePlayer(); openDialog(null); }}><VoiceSettings /></Dialog>;
}
