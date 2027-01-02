// #/practice/start?answer=… or ?q=…: finds or creates the practice, then replaces itself with it.
import { useEffect, useState } from "preact/hooks";
import { MAX_ATTEMPTS, type State } from "../../shared/model.ts";
import { practises } from "../../shared/learning.ts";
import { api } from "../api.ts";
import { replaceRoute } from "../route.ts";
import { message, mutate, useAppState } from "../store.ts";
import { ErrorText } from "../ui.tsx";

/** Attempts at the same question belong together, so progress is visible. */
function existingPractice(state: State, answer: { id: string; question: string }) {
  return state.practices.filter((p) => p.turns.length < MAX_ATTEMPTS && practises(p, answer))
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
    const found = existingPractice(state, linked ?? { id: "", question });
    if (found) { replaceRoute(`#/practice/${encodeURIComponent(found.id)}?recall=1`); return; }
    mutate(() => api.createPractice({
      mode: "single", title: question, plannedTurns: 1, answerId: linked?.id,
      applicationId: query.get("application") || undefined, interviewId: query.get("interview") || undefined,
    })).then(({ id, state: next }) => open(id ?? next.practices.at(-1)!.id), (reason) => setError(message(reason)));
  }, []);
  return <div class="page narrow">{error ? <><h1>練習を始められませんでした</h1><ErrorText text={error} /><p><a href="#/practice">練習へ戻る</a></p></> : <p class="loading" role="status">練習を準備しています</p>}</div>;
}
