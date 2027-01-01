// Unsaved edits. They stay in this browser (localStorage) until saved or discarded.
import { useRef, useState } from "preact/hooks";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function readLocal<T>(key: string): T | undefined {
  try { const text = localStorage.getItem(key); return text === null ? undefined : JSON.parse(text) as T; } catch { return undefined; }
}
export function writeLocal(key: string, value: unknown) {
  try { if (value === undefined) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is full or blocked */ }
}

/** Keeps only the fields that differ from the saved value, so other fields still follow the server. Give the component a `key` per record. */
export function useDraft<T extends object>(key: string, saved: T) {
  const storageKey = `draft:${key}`;
  const [, render] = useState(0);
  const changes = useRef<Partial<T>>(undefined as never);
  changes.current ??= readLocal<Partial<T>>(storageKey) ?? {};
  const update = (next: Partial<T>) => {
    changes.current = next;
    writeLocal(storageKey, Object.keys(next).length ? next : undefined);
    render((n) => n + 1);
  };
  const diff = () => Object.fromEntries(Object.entries(changes.current).filter(([name, value]) => !same(value, saved[name as keyof T]))) as Partial<T>;
  const changed = diff();
  return {
    value: { ...saved, ...changed } as T,
    /** Read when used: a shortcut can arrive before the last keystroke is drawn. */
    get changed() { return diff(); },
    dirty: Object.keys(changed).length > 0,
    patch: (patch: Partial<T>) => update({ ...changes.current, ...patch }),
    discard: () => update({}),
    /** Call after saving: forgets what was sent, keeps what was typed meanwhile. */
    saved: (sent: Partial<T>) => update(Object.fromEntries(
      Object.entries(changes.current).filter(([name, value]) => !(name in sent) || !same(value, sent[name as keyof T])),
    ) as Partial<T>),
  };
}
export type Draft<T extends object> = ReturnType<typeof useDraft<T>>;
