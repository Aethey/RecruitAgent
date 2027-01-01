// #/practice/start?answer=… or ?q=…: finds or creates the practice, then replaces itself with it.
import { useEffect, useState } from "preact/hooks";
import type { State } from "../../shared/model.ts";
import { api } from "../api.ts";
import { replaceRoute } from "../route.ts";
import { message, mutate, useAppState } from "../store.ts";
import { ErrorText } from "../ui.tsx";

const MAX_ATTEMPTS = 30;
/** Attempts at the same question belong together, so progress is visible. */
export function existingPractice(state: State, question: string, answerId: string) {
  return state.practices.filter((p) => p.mode === "single" && p.turns.length < MAX_ATTEMPTS && (answerId ? p.answerId === answerId : p.title === question))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}
export function StartPractice({ query }: { query: URLSearchParams }) {
  const state = useAppState();
  const [error, setError] = useState("");
  useEffect(() => {
    const answer = state.answers.find((a) => a.id === query.get("answer"));
    const question = (answer?.question ?? query.get("q") ?? "").slice(0, 400);
    if (!question) { setError("質問が見つかりません。"); return; }
    const linked = answer ?? state.answers.find((a) => a.question === question);
    const open = (id: string) => replaceRoute(`#/practice/${encodeURIComponent(id)}`);
    const found = existingPractice(state, question, linked?.id ?? "");
    if (found) { open(found.id); return; }
    mutate(() => api.createPractice({
      mode: "single", title: question, plannedTurns: 1, answerId: linked?.id,
      applicationId: query.get("application") || undefined, interviewId: query.get("interview") || undefined,
    })).then(({ id, state: next }) => open(id ?? next.practices.at(-1)!.id), (reason) => setError(message(reason)));
  }, []);
  return <div class="page narrow">{error ? <><h1>練習を始められませんでした</h1><ErrorText text={error} /><p><a href="#/practice">練習へ戻る</a></p></> : <p class="loading" role="status">練習を準備しています</p>}</div>;
}
