// Shared building blocks.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { readLocal, writeLocal, type Draft } from "./drafts.ts";
import { Icon, type IconName } from "./icons.tsx";
import { canRead, readAloud, stopReading } from "./speech.ts";
import { message, notify, useAction, useAppState } from "./store.ts";

/** A heading in the left column and its content on the right: the layout of a 職務経歴書. */
export function Section({ title, note, id, actions, children }: { title: string; note?: ComponentChildren; id?: string; actions?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="section" id={id}>
      <div class="section-head"><h2>{title}</h2>{note && <p class="note">{note}</p>}{actions}</div>
      <div class="section-body">{children}</div>
    </section>
  );
}
/** When the focused control has gone, moves the focus to what took its place, for keyboards and screen readers. */
export function useFocusWhenLost<E extends HTMLElement>(change: unknown) {
  const ref = useRef<E>(null);
  useEffect(() => { if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true }); }, [change]);
  return ref;
}
/** Reads a text aloud, and stops when pressed again or when it leaves the page. */
export function ReadButton({ text, label }: { text: string; label: string }) {
  const [reading, setReading] = useState(false);
  const mine = useRef(false);
  const end = () => { if (mine.current) stopReading(); };
  useEffect(() => end, []);
  if (!canRead) return null;
  const toggle = async () => {
    if (mine.current) { stopReading(); return; }
    mine.current = true; setReading(true);
    await readAloud(text);
    mine.current = false; setReading(false);
  };
  return <button type="button" class="quiet" onClick={() => void toggle()}><Icon name={reading ? "stop" : "speaker"} size={18} />{reading ? "止める" : label}</button>;
}
/** AI advice may be Japanese or Chinese; `lang` picks the right glyphs. */
export function Advice({ text, class: className = "" }: { text: string; class?: string }) {
  const chinese = useAppState().settings.coachLanguage === "zh";
  return <span lang={chinese && !/[ぁ-んァ-ヶ]/.test(text) ? "zh-CN" : "ja"} class={className}>{text}</span>;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, hintId: string | undefined) => ComponentChildren }) {
  const id = useId();
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {children(id, hint ? `${id}-hint` : undefined)}
      {hint && <p class="note" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
type TextProps = { label: string; value: string; onValue: (value: string) => void; hint?: string; placeholder?: string; maxLength?: number; type?: "text" | "date" | "time" | "url" | "number"; list?: string[]; required?: boolean; readOnly?: boolean };
export function TextField({ label, value, onValue, hint, list, ...rest }: TextProps) {
  const listId = useId();
  return (
    <Field label={label} hint={hint}>{(id, hintId) => <>
      <input id={id} aria-describedby={hintId} value={value} onInput={(e) => onValue(e.currentTarget.value)} maxLength={rest.type ? undefined : 500} list={list ? listId : undefined} {...rest} />
      {list && <datalist id={listId}>{list.map((item) => <option key={item} value={item} />)}</datalist>}
    </>}</Field>
  );
}
/** Grows with its text. */
export function TextArea({ label, value, onValue, hint, rows = 3, ...rest }: TextProps & { rows?: number }) {
  return (
    <Field label={label} hint={hint}>{(id, hintId) =>
      <textarea id={id} aria-describedby={hintId} rows={rows} style={{ minHeight: `${rows * 1.75 + 1.1}em` }} value={value} onInput={(e) => onValue(e.currentTarget.value)} {...rest} />
    }</Field>
  );
}
export function SelectField({ label, value, onValue, options, hint }: { label: string; value: string; onValue: (value: string) => void; options: { value: string; label: string }[]; hint?: string }) {
  return (
    <Field label={label} hint={hint}>{(id, hintId) =>
      <select id={id} aria-describedby={hintId} value={value} onChange={(e) => onValue(e.currentTarget.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    }</Field>
  );
}
export const optionsOf = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** A few mutually exclusive choices, all visible. */
export function Choice<V extends string>({ legend, value, onValue, options, hideLegend }: { legend: string; value: V; onValue: (value: V) => void; options: { value: V; label: string }[]; hideLegend?: boolean }) {
  const name = useId();
  return (
    <fieldset class="choice">
      <legend class={hideLegend ? "visually-hidden" : ""}>{legend}</legend>
      <div class="choice-options">
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} checked={value === option.value} onChange={() => onValue(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function ErrorText({ text }: { text: string }) {
  return text ? <p class="error" role="alert"><Icon name="alert" size={18} />{text}</p> : null;
}
export function CopyButton({ text, label = "コピー" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2_000); }
    catch { notify("コピーできませんでした。文章を選択してコピーしてください。", "error"); }
  };
  return <button type="button" class="quiet" onClick={copy} disabled={!text}><Icon name={done ? "check" : "copy"} size={18} /><span aria-live="polite">{done ? "コピーしました" : label}</span></button>;
}
/** Asks once, in place. */
export function ConfirmButton({ label, question, confirm, onConfirm, harmless }: { label: string; question: string; confirm: string; onConfirm: () => unknown; /** Replaces something rather than deleting it. */ harmless?: boolean }) {
  const [asking, setAsking] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null), opener = useRef<HTMLButtonElement>(null), returning = useRef(false);
  useEffect(() => { if (asking) cancel.current?.focus(); else if (returning.current) opener.current?.focus(); returning.current = false; }, [asking]);
  if (!asking) return <button type="button" ref={opener} class={harmless ? "" : "quiet danger"} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span class="confirm" role="group" aria-label={question}>
      <span>{question}</span>
      <button type="button" class={harmless ? "primary" : "danger"} onClick={() => { setAsking(false); void onConfirm(); }}>{confirm}</button>
      <button type="button" class="quiet" ref={cancel} onClick={() => { returning.current = true; setAsking(false); }}>やめる</button>
    </span>
  );
}
/** Appears only when something is unsaved. ⌘S saves. */
export function SaveBar<T extends object>({ draft, save, label = "保存" }: { draft: Draft<T>; save: (changed: Partial<T>) => Promise<unknown>; label?: string }) {
  const { busy, error, run } = useAction();
  const submit = () => {
    const changed = draft.changed;
    return run(async () => { await save(changed); draft.saved(changed); notify("保存しました"); });
  };
  const latest = useRef(submit);
  latest.current = submit;
  useEffect(() => {
    if (!draft.dirty) return;
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "s") { event.preventDefault(); void latest.current(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [draft.dirty]);
  if (!draft.dirty) return null;
  return (
    <div class="save-bar">
      <button type="button" class="primary" onClick={submit} disabled={busy}>{busy ? "保存しています" : label}</button>
      <button type="button" class="quiet" onClick={draft.discard} disabled={busy}>変更を取り消す</button>
      <span class="note">未保存の変更があります</span>
      <ErrorText text={error} />
    </div>
  );
}
const safeUrl = (url: string) => { try { const parsed = new URL(url); return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed : null; } catch { return null; } };
export function ExternalLink({ url, children }: { url: string; children?: ComponentChildren }) {
  const parsed = safeUrl(url);
  if (!parsed) return url ? <span class="break">{url}</span> : null;
  return <a class="external" href={parsed.href} target="_blank" rel="noopener noreferrer">{children ?? parsed.hostname}<Icon name="external" size={16} /><span class="visually-hidden">（新しいタブで開く）</span></a>;
}
/** Plain text with its line breaks. */
export function Prose({ text, lang }: { text: string; lang?: string }) {
  return <div class="prose" lang={lang}>{text}</div>;
}
export function Bullets({ items }: { items: string[] }) {
  return <ul class="bullets">{items.map((item, index) => <li key={index}><Advice text={item} /></li>)}</ul>;
}
/** Ticks are kept in this browser. `scope` names the document the list belongs to. */
export function Checklist({ items, scope, class: name }: { items: string[]; scope: string; class?: string }) {
  const key = `checked:${scope}`;
  const [checked, setChecked] = useState<string[]>(() => readLocal<string[]>(key) ?? []);
  const toggle = (item: string) => {
    const next = checked.includes(item) ? checked.filter((c) => c !== item) : [...checked, item];
    setChecked(next); writeLocal(key, next.length ? next : undefined);
  };
  return <ul class={name}>{items.map((item) => <li key={item}><label>
    <input type="checkbox" checked={checked.includes(item)} onChange={() => toggle(item)} /><Advice text={item} />
  </label></li>)}</ul>;
}
/** Facts the user has to check before sending anything. */
export function ToConfirm({ items, scope, title = "送る前に確認すること" }: { items: string[]; scope: string; title?: string }) {
  if (!items.length) return null;
  return (
    <div class="to-confirm">
      <h3><Icon name="alert" size={18} />{title}</h3>
      <Checklist key={scope} items={items} scope={scope} />
    </div>
  );
}
export function Mark({ name, label, tone }: { name?: IconName; label: string; tone?: "good" | "warn" | "bad" }) {
  return <span class={`mark ${tone ?? ""}`}>{name && <Icon name={name} size={18} />}{label}</span>;
}
export function Empty({ children }: { children: ComponentChildren }) { return <div class="empty">{children}</div>; }

/** Native dialog: Esc closes it and the focus returns to where it was. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header><h2 id={titleId}>{title}</h2><button type="button" class="icon-button" aria-label="閉じる" onClick={onClose}><Icon name="close" /></button></header>
      {children}
    </dialog>
  );
}
export { message };
