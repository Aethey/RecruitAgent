// Where practice questions come from: everything, or one practice pack. The choice is kept with the records.
import { api } from "./api.ts";
import { chosenPack, packAnswers } from "../shared/packs.ts";
import { quick, useAppState } from "./store.ts";
import { SelectField } from "./ui.tsx";

export function PackChoice({ all = "すべて", hint }: { /** What practising without a pack means here. */ all?: string; hint?: string }) {
  const state = useAppState();
  if (!state.packs.length) return null;
  return <SelectField label="出題する練習パック" value={chosenPack(state)?.id ?? ""} hint={hint} onValue={(practicePackId) => void quick(() => api.saveSettings({ practicePackId }))}
    options={[{ value: "", label: all }, ...state.packs.map((p) => ({ value: p.id, label: `${p.title}（${packAnswers(state, p).length}問）` }))]} />;
}
/** Says so wherever questions are limited to a pack, with the way to change it. */
export function PackNote() {
  const pack = chosenPack(useAppState());
  return pack ? <p class="note">「{pack.title}」から出題しています。<a href="#/practice">変える</a></p> : null;
}
