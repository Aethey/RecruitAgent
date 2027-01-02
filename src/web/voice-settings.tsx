// The interviewer's voice: which one, how fast and how high, with a sample after each change.
import { useEffect, useState } from "preact/hooks";
import { canRead, DEFAULT_VOICE, readAloud, saveVoice, stopReading, voiceChoices, voiceSettings, type VoiceSettings as Settings } from "./speech.ts";
import { openDialog } from "./store.ts";
import { Choice, Dialog, ReadButton } from "./ui.tsx";

const SAMPLE = "本日はお時間をいただき、ありがとうございます。まずは、自己紹介をお願いします。";
const RATES = [{ value: "0.85", label: "ゆっくり" }, { value: "1", label: "標準" }, { value: "1.15", label: "少し速い" }, { value: "1.3", label: "速い" }];
const PITCHES = [{ value: "0.8", label: "低い" }, { value: "1", label: "標準" }, { value: "1.2", label: "高い" }];

export function VoiceSettings() {
  const [voices, setVoices] = useState<Awaited<ReturnType<typeof voiceChoices>> | null>(null);
  const [settings, setSettings] = useState(voiceSettings);
  useEffect(() => { void voiceChoices().then(setVoices); return stopReading; }, []);
  if (!canRead || voices?.length === 0) return <p>このブラウザには日本語の読み上げ音声がありません。質問は画面の文字で読めます。</p>;
  if (!voices) return <p class="loading" role="status">声を調べています</p>;
  const change = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next); saveVoice(next);
    void readAloud(SAMPLE);
  };
  const chosen = voices.find((voice) => voice.id === settings.voice);
  return (
    <div class="voice-settings">
      <Choice legend="声" value={chosen?.id ?? ""} onValue={(voice) => change({ voice })} options={[{ value: "", label: "おまかせ" }, ...voices.map(({ id, label }) => ({ value: id, label }))]} />
      {chosen?.remote && <p class="note">この声は、読み上げる文章をブラウザの提供元に送って作られます。送りたくない場合は、ほかの声を選んでください。</p>}
      <Choice legend="速さ" value={String(settings.rate)} onValue={(rate) => change({ rate: Number(rate) })} options={RATES} />
      <Choice legend="高さ" value={String(settings.pitch)} onValue={(pitch) => change({ pitch: Number(pitch) })} options={PITCHES} />
      <div class="actions">
        <ReadButton text={SAMPLE} label="試しに聞く" />
        {JSON.stringify(settings) !== JSON.stringify(DEFAULT_VOICE) && <button type="button" class="quiet" onClick={() => change(DEFAULT_VOICE)}>最初の設定に戻す</button>}
      </div>
      <p class="note">選ぶとすぐに聞けます。声はこのパソコンに入っているものです。Macでは、システム設定の「アクセシビリティ」にある読み上げの設定から、より自然な日本語の声を追加できます。</p>
    </div>
  );
}
export function VoiceDialog() {
  return <Dialog title="面接官の声" onClose={() => openDialog(null)}><VoiceSettings /></Dialog>;
}
