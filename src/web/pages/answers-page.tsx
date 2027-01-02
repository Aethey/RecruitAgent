import { useState } from "preact/hooks";
import { memoryOf } from "../../shared/learning.ts";
import { ANSWER_CATEGORIES, type Answer, type AnswerCategory, type Experience } from "../../shared/model.ts";
import { api } from "../api.ts";
import { Icon } from "../icons.tsx";
import { MemoryMark } from "../learning.tsx";
import { go } from "../route.ts";
import { useOnce, useAppState, useNow, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { Choice, Empty, Mark, TextField } from "../ui.tsx";
import { AnswerEditor } from "./answer-editor.tsx";
import { ExperienceEditor } from "./experience-editor.tsx";

/** Master and detail. On a narrow window an open item takes the whole page. */
export function AnswersPage({ tab, id }: { tab: "answers" | "experiences"; id: string }) {
  const { answers, experiences } = useAppState();
  const answer = tab === "answers" ? answers.find((a) => a.id === id) : undefined;
  const experience = tab === "experiences" ? experiences.find((e) => e.id === id) : undefined;
  const open = Boolean(answer || experience);
  return (
    <div class="page wide">
      <div class="page-head"><h1 class="display">回答帳</h1></div>
      <nav class="tabs" aria-label="回答帳の内容">
        <a href="#/answers" aria-current={tab === "answers" ? "page" : undefined}>回答<span>{answers.length}</span></a>
        <a href="#/answers/experiences" aria-current={tab === "experiences" ? "page" : undefined}>経験<span>{experiences.length}</span></a>
      </nav>
      <div class={open ? "master-detail has-detail" : "master-detail"}>
        <div class="master">{tab === "answers" ? <AnswerList answers={answers} id={id} /> : <ExperienceList experiences={experiences} id={id} />}</div>
        <div class="detail">
          {open && <a class="back only-narrow" href={tab === "answers" ? "#/answers" : "#/answers/experiences"}><Icon name="back" size={18} />一覧へ</a>}
          {answer && <AnswerEditor key={answer.id} answer={answer} />}
          {experience && <ExperienceEditor key={experience.id} experience={experience} />}
          {!open && (tab === "answers" ? answers.length : experiences.length) > 0 && <p class="detail-hint">{id ? "この項目は見つかりません。一覧から選び直してください。" : tab === "answers" ? "質問を選ぶと、要点と台本を編集できます。" : "経験を選ぶと、内容を編集できます。"}</p>}
        </div>
      </div>
    </div>
  );
}
function AnswerList({ answers, id }: { answers: Answer[]; id: string }) {
  const [filter, setFilter] = useState<"all" | "draft">("all");
  const [question, setQuestion] = useState("");
  const [adding, setAdding] = useState(false);
  const { busy, once } = useOnce();
  const state = useAppState(), now = useNow();
  const shown = answers.filter((a) => filter === "all" || a.status === "draft" || a.id === id);
  const add = async () => {
    const result = await once(() => api.createAnswer({ question: question.trim() }), "追加しました");
    if (!result) return;
    setQuestion(""); setAdding(false);
    go(`#/answers/${encodeURIComponent(result.id ?? result.state.answers.at(-1)!.id)}`);
  };
  return <>
    <div class="master-tools">
      {answers.length > 0 && <Choice legend="表示" hideLegend value={filter} onValue={setFilter} options={[{ value: "all", label: "すべて" }, { value: "draft", label: `下書き ${answers.filter((a) => a.status === "draft").length}` }]} />}
      <button type="button" class="quiet" aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon name="plus" size={18} />質問を追加</button>
    </div>
    {(adding || answers.length === 0) && <form class="with-button" onSubmit={(e) => { e.preventDefault(); if (question.trim()) void add(); }}><TextField label="質問" maxLength={400} placeholder="例：転職を考えた理由を教えてください" value={question} onValue={setQuestion} /><button type="submit" disabled={busy || !question.trim()}>追加</button></form>}
    {answers.length === 0 && <p class="muted">よく聞かれる質問を入れておくと、毎日少しずつ練習できます。</p>}
    {(Object.keys(ANSWER_CATEGORIES) as AnswerCategory[]).map((category) => {
      const rows = shown.filter((a) => a.category === category);
      return rows.length > 0 && <section key={category}><h2>{ANSWER_CATEGORIES[category]}</h2><ul>{rows.map((a) => <li key={a.id}><a href={`#/answers/${encodeURIComponent(a.id)}`} aria-current={a.id === id ? "true" : undefined}><span>{a.question}</span><span class="row-marks">{a.category !== "reverse" && <MemoryMark memory={memoryOf(a, state, now)} />}{a.status === "ready" ? <Mark name="check" tone="good" label="準備済み" /> : <span class="muted">下書き</span>}</span></a></li>)}</ul></section>;
    })}
  </>;
}
function ExperienceList({ experiences, id }: { experiences: Experience[]; id: string }) {
  const { profile } = useAppState();
  const task = useTask("importResume", {});
  const { busy, once } = useOnce();
  const add = async () => {
    const result = await once(() => api.createExperience({ title: "新しい経験" }));
    if (result) go(`#/answers/experiences/${encodeURIComponent(result.id ?? result.state.experiences.at(-1)!.id)}`);
  };
  return <>
    <div class="master-tools"><button type="button" class="quiet" disabled={busy} onClick={() => void add()}><Icon name="plus" size={18} />経験を追加</button></div>
    <TaskStatus entry={task} />
    {experiences.length === 0 && task?.status !== "running" && <Empty>
      <p>回答や書類のもとになる、具体的な経験をためておく場所です。</p>
      {profile.resumeText ? <AiButton name="importResume" input={{}} primary>職務経歴書から作る</AiButton> : <a class="button primary" href="#/me">職務経歴書を読み込む</a>}
    </Empty>}
    <ul>{experiences.map((e) => <li key={e.id}><a href={`#/answers/experiences/${encodeURIComponent(e.id)}`} aria-current={e.id === id ? "true" : undefined}><span>{e.title || "無題"}<span class="muted">{e.company}</span></span><span class="row-marks">{e.missing.length > 0 ? <Mark name="alert" tone="bad" label={`要確認 ${e.missing.length}`} /> : e.confirmed ? <Mark name="check" tone="good" label="確認済み" /> : <span class="muted">未確認</span>}</span></a></li>)}</ul>
  </>;
}
