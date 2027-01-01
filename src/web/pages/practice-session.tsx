// The practice room: little chrome, one question, one answer at a time.
import { useEffect, useRef, useState } from "preact/hooks";
import { INTERVIEW_KINDS, type Practice } from "../../shared/model.ts";
import { api } from "../api.ts";
import { duration } from "../dates.ts";
import { Attempts, FeedbackView } from "../feedback.tsx";
import { Icon } from "../icons.tsx";
import { Recorder } from "../recorder.tsx";
import { go } from "../route.ts";
import { canRead, readAloud, readAloudOn, setReadAloud, stopReading } from "../speech.ts";
import { mutate, quick, startTask, useAppState, useStore, useTask } from "../store.ts";
import { TaskStatus } from "../task.tsx";
import { Advice, ConfirmButton, CopyButton, Prose } from "../ui.tsx";

export function PracticeSession({ id }: { id: string }) {
  const practice = useAppState().practices.find((p) => p.id === id);
  useEffect(() => stopReading, []);
  if (!practice) return <div class="page narrow"><h1>この練習は見つかりません</h1><p><a href="#/practice">練習へ戻る</a></p></div>;
  return practice.mode === "mock" ? <MockSession practice={practice} /> : <SingleSession practice={practice} />;
}
function Bar({ practice: p, children }: { practice: Practice; children?: preact.ComponentChildren }) {
  const back = p.interviewId && p.applicationId ? `#/applications/${encodeURIComponent(p.applicationId)}/interviews/${encodeURIComponent(p.interviewId)}` : "#/practice";
  return <header class="session-bar"><a class="back" href={back}><Icon name="back" size={18} />{p.interviewId ? "面接へ戻る" : "練習へ戻る"}</a><div>{children}</div></header>;
}
/** Reads the question once when it first appears, if the user wants that. */
function Question({ text, quiet, heading = true }: { text: string; quiet?: boolean; heading?: boolean }) {
  const [on, setOn] = useState(readAloudOn);
  useEffect(() => { if (on && !quiet) void readAloud(text); }, [text]);
  return (
    <div class="question">
      {heading ? <h1>{text}</h1> : <h2>{text}</h2>}
      {canRead && <div class="question-tools">
        <button type="button" class="quiet" onClick={() => void readAloud(text)}><Icon name="speaker" size={18} />質問を聞く</button>
        <label class="switch"><input type="checkbox" checked={on} onChange={(e) => { setOn(e.currentTarget.checked); setReadAloud(e.currentTarget.checked); }} />自動で読み上げる</label>
      </div>}
    </div>
  );
}
/** 400 characters is the model's limit for a question. */
const practiceHref = (question: string, p: Practice) => `#/practice/start?${new URLSearchParams({ q: question, ...(p.applicationId && { application: p.applicationId }), ...(p.interviewId && { interview: p.interviewId }) })}`;

// ───────────── One question ─────────────

function SingleSession({ practice: p }: { practice: Practice }) {
  const { answers } = useAppState();
  const answer = answers.find((a) => a.id === p.answerId);
  const question = answer?.question ?? p.turns[0]?.question ?? p.title;
  const target = answer?.targetSeconds ?? 60;
  const last = p.turns.length - 1;
  const [selected, setSelected] = useState(last);
  const [answering, setAnswering] = useState(p.turns.length === 0);
  const result = useRef<HTMLDivElement>(null);
  const shown = Math.min(Math.max(selected, 0), last);
  const turn = p.turns[shown];
  const input = { practiceId: p.id, turn: Math.max(shown, 0) };
  const task = useTask("feedback", input);

  const submit = async (text: string, seconds: number) => {
    const { state } = await mutate(() => api.addTurn(p.id, { question, answer: text, seconds }));
    const index = state.practices.find((item) => item.id === p.id)!.turns.length - 1;
    setSelected(index); setAnswering(false);
    scrollTo({ top: 0 });
    void startTask("feedback", { practiceId: p.id, turn: index });
  };
  return (
    <div class="session">
      <Bar practice={p}>{p.turns.length > 0 && <ConfirmButton label="記録を消す" question="この質問の練習記録をすべて消しますか。" confirm="消す" onConfirm={async () => { if (await quick(() => api.deletePractice(p.id), "消しました")) go("#/practice"); }} />}</Bar>
      <Question text={question} quiet={p.turns.length > 0} />
      {answer && (answer.points.length > 0 || answer.script) && answering && <details class="cues"><summary>要点を見る</summary>{answer.points.length > 0 ? <ul class="bullets" lang="ja">{answer.points.map((point, i) => <li key={i}>{point}</li>)}</ul> : <Prose text={answer.script} />}</details>}
      {answering
        ? <Recorder draftKey={`answer:${p.id}`} target={target} submitLabel="フィードバックをもらう" onSubmit={submit} />
        : p.turns.length < 30
          ? <div class="actions"><button type="button" class="record-button" onClick={() => setAnswering(true)}><Icon name="practice" />もう一度答える</button></div>
          : <div class="actions"><a class="button" href={practiceHref(question, p)}>新しい記録で続ける</a></div>}
      {p.turns.length > 0 && !answering && turn && <div ref={result}>
        <Attempts turns={p.turns} target={target} selected={shown} onSelect={setSelected} />
        <div aria-live="polite"><TaskStatus entry={task} /></div>
        {turn.feedback ? <>
          <FeedbackView feedback={turn.feedback} />
          <div class="compare">
            <div><h3>あなたの回答{turn.seconds ? <span class="muted">　{duration(turn.seconds)}</span> : null}</h3><Prose text={turn.answer} lang="ja" /></div>
            <div class="compare-better"><h3>同じ内容を、より伝わる形に</h3><Prose text={turn.feedback.improved} lang="ja" /><SaveImproved practice={p} question={question} text={turn.feedback.improved} /></div>
          </div>
          {turn.feedback.followUp && <div class="follow-up"><h3>続けて聞かれそうな質問</h3><p>{turn.feedback.followUp}</p><a class="button" href={practiceHref(turn.feedback.followUp, p)}>この質問にも答える</a></div>}
          {answer?.status === "draft" && <div class="follow-up"><p>本番で言えそうなら、回答帳に印を付けておけます。</p><button type="button" onClick={() => void quick(() => api.saveAnswer(answer.id, { status: "ready" }), "準備できた回答にしました")}><Icon name="check" size={18} />準備できた回答にする</button></div>}
        </> : <div class="plain-answer"><h3>あなたの回答</h3><Prose text={turn.answer} lang="ja" />{!task && <div class="actions"><button type="button" class="primary" onClick={() => void startTask("feedback", input)}>フィードバックをもらう</button></div>}</div>}
      </div>}
    </div>
  );
}
function SaveImproved({ practice: p, question, text }: { practice: Practice; question: string; text: string }) {
  const { answers } = useAppState();
  const answer = answers.find((a) => a.id === p.answerId) ?? answers.find((a) => a.question === question);
  const saved = answer?.script === text;
  const save = () => quick(() => answer ? api.saveAnswer(answer.id, { script: text }) : api.createAnswer({ question, script: text, category: "other" }), "回答帳に保存しました");
  return <div class="actions">
    {saved ? <span class="mark good"><Icon name="check" size={18} />回答帳に保存済み</span>
      : answer?.script ? <ConfirmButton harmless label="回答帳の台本にする" question="今の台本を置き換えます。" confirm="置き換える" onConfirm={save} />
      : <button type="button" onClick={() => void save()}>回答帳に保存</button>}
    <CopyButton text={text} />
    {canRead && <button type="button" class="quiet" onClick={() => void readAloud(text)}><Icon name="speaker" size={18} />聞く</button>}
  </div>;
}

// ───────────── Mock interview ─────────────

function MockSession({ practice: p }: { practice: Practice }) {
  const input = { practiceId: p.id };
  const next = useTask("mockNext", input);
  const reporting = useTask("mockReport", input);
  const { ai } = useStore();
  const open = p.turns.at(-1)?.answer === "" ? p.turns.at(-1)! : null;
  const answered = p.turns.filter((t) => t.answer).length;
  const number = Math.min(answered + 1, p.plannedTurns);
  const [started, setStarted] = useState(p.turns.length > 0);
  const begin = () => { setStarted(true); void startTask("mockNext", input); };
  const submit = async (text: string, seconds: number) => {
    await mutate(() => api.addTurn(p.id, { question: open!.question, answer: text, seconds }));
    void (answered + 1 < p.plannedTurns ? startTask("mockNext", input) : startTask("mockReport", input));
  };
  if (p.report) return <MockResult practice={p} />;
  return (
    <div class="session">
      <Bar practice={p}>{started && answered > 0 && !reporting && <ConfirmButton harmless label="ここで終える" question="ここまでの回答で講評を出します。" confirm="終える" onConfirm={() => startTask("mockReport", input)} />}</Bar>
      <p class="progress"><span>{p.title}</span>{started && <span>質問 {number} / {p.plannedTurns}</span>}</p>
      {!started || p.turns.length === 0 && !next
        ? <div class="mock-intro">
          <h1>{INTERVIEW_KINDS[p.interviewKind ?? "first"]}の模擬面接を始めます</h1>
          <p>全部で{p.plannedTurns}問です。途中では評価を出しません。答えに詰まっても、本番と同じようにそのまま続けてください。</p>
          <div class="actions"><button type="button" class="record-button" onClick={begin}>{ai && !ai.connected ? "AIを接続して始める" : "最初の質問を聞く"}</button></div>
        </div>
        : open && !reporting
          ? <><Question text={open.question} /><Recorder key={p.turns.length} draftKey={`mock:${p.id}:${p.turns.length}`} target={90} submitLabel={answered + 1 < p.plannedTurns ? "答えて次の質問へ" : "答えて面接を終える"} onSubmit={submit} /></>
          : <div class="mock-wait"><h1 class="visually-hidden">{p.title}</h1>
            <TaskStatus entry={next?.status !== "done" && !reporting ? next : reporting} note="ほかのページへ移っても、ここから続けられます。" />
            {next?.status !== "running" && next?.status !== "failed" && !reporting && <div class="actions">{answered < p.plannedTurns
              ? <button type="button" class="primary" onClick={() => void startTask("mockNext", input)}>次の質問へ</button>
              : <button type="button" class="primary" onClick={() => void startTask("mockReport", input)}>講評を見る</button>}</div>}
          </div>}
    </div>
  );
}
function MockResult({ practice: p }: { practice: Practice }) {
  const report = p.report!;
  const turns = p.turns.filter((t) => t.answer);
  return (
    <div class="session">
      <Bar practice={p}><ConfirmButton label="記録を消す" question="この模擬面接の記録を消しますか。" confirm="消す" onConfirm={async () => { if (await quick(() => api.deletePractice(p.id), "消しました")) go("#/practice"); }} /></Bar>
      <p class="progress"><span>{p.title}</span><span>{turns.length}問</span></p>
      <h1>面接の講評</h1>
      <p class="lead"><Advice text={report.overall} /></p>
      {report.priorities.length > 0 && <div class="sheet-part"><h2>次までに直すこと</h2><ol class="priorities">{report.priorities.map((item, i) => <li key={i}><strong><Advice text={item.issue} /></strong><Advice text={item.practice} /></li>)}</ol></div>}
      {report.strengths.length > 0 && <div class="sheet-part"><h2>伝わっていた強み</h2><ul class="bullets">{report.strengths.map((item, i) => <li key={i}><Advice text={item} /></li>)}</ul></div>}
      <div class="sheet-part"><h2>質問ごとの講評</h2><ol class="questions">{turns.map((turn, i) => <li key={i}><details open={i === 0}><summary><span>{turn.question}</span>{turn.seconds > 0 && <span class="muted">{duration(turn.seconds)}</span>}</summary>
        {report.turns[i] && <p><Advice text={report.turns[i].comment} /></p>}
        <div class="compare"><div><h3>あなたの回答</h3><Prose text={turn.answer} lang="ja" /></div>{report.turns[i]?.improved && <div class="compare-better"><h3>より伝わる形に</h3><Prose text={report.turns[i].improved} lang="ja" /><SaveImproved practice={{ ...p, answerId: undefined }} question={turn.question} text={report.turns[i].improved} /></div>}</div>
        <a class="button" href={practiceHref(turn.question, p)}><Icon name="practice" size={18} />この質問を練習する</a>
      </details></li>)}</ol></div>
      <div class="actions"><a class="button primary" href={p.interviewId ? `#/practice?interview=${encodeURIComponent(p.interviewId)}` : "#/practice"}>もう一度模擬面接をする</a></div>
    </div>
  );
}
