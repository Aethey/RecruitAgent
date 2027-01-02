// The practice room: little chrome, one question, one answer at a time.
import { useEffect, useMemo, useState } from "preact/hooks";
import { INTERVIEW_KINDS, MAX_ATTEMPTS, type Practice } from "../../shared/model.ts";
import { api } from "../api.ts";
import { DAILY_QUESTIONS, memoryOf, MOCK_SECONDS, practises } from "../../shared/learning.ts";
import { daysFrom, duration, formatDate, localDay } from "../dates.ts";
import { readLocal, writeLocal } from "../drafts.ts";
import { formOf, seedOf, type Mood } from "../cat.ts";
import { Companion } from "../companion.tsx";
import { Attempts, FeedbackView } from "../feedback.tsx";
import { Icon } from "../icons.tsx";
import { MemoryMark, SetLine, usePlan, why, practiceHref as answerHref } from "../learning.tsx";
import { Recorder } from "../recorder.tsx";
import { go } from "../route.ts";
import { closePlayer, prepareVoice, readAloud, usePlayer } from "../player.tsx";
import { readAloudOn, setReadAloud } from "../speech.ts";
import { mutate, openDialog, quick, startTask, useAppState, useNow, useStore, useTask } from "../store.ts";
import { TaskStatus } from "../task.tsx";
import { Advice, ConfirmButton, CopyButton, Prose, ReadButton, useFocusWhenLost } from "../ui.tsx";

export function PracticeSession({ id, recall }: { id: string; /** Opened to answer, not to look back. */ recall: boolean }) {
  const practice = useAppState().practices.find((p) => p.id === id);
  if (!practice) return <div class="page narrow"><h1>この練習は見つかりません</h1><p><a href="#/practice">練習へ戻る</a></p></div>;
  return practice.mode === "mock" ? <MockSession practice={practice} /> : <SingleSession practice={practice} recall={recall} />;
}
function Bar({ practice: p, center, children }: { practice: Practice; center?: preact.ComponentChildren; children?: preact.ComponentChildren }) {
  const back = p.interviewId && p.applicationId ? `#/applications/${encodeURIComponent(p.applicationId)}/interviews/${encodeURIComponent(p.interviewId)}` : "#/practice";
  return <header class="session-bar"><a class="back" href={back}><Icon name="back" size={18} />{p.interviewId ? "面接へ戻る" : "練習へ戻る"}</a>{center}<div>{children}</div></header>;
}
/** What the interviewer is doing, from what the app is doing: nothing here is acted. */
function useMood(recording: boolean, thinking: boolean): Mood {
  const sound = usePlayer(), speaking = sound?.kind === "question" && sound.status === "playing";
  return recording ? "listen" : thinking ? "think" : speaking ? "ask" : "rest";
}
/** The stage: the question on the left, the interviewer between, the answer on the right. The practice decides which cat it is, so a reload brings the same one back. A single question is practised for weeks, so there the day counts too. */
function Stage({ practice, mood, children }: { practice: Practice; mood: Mood; children: preact.ComponentChildren }) {
  const form = useMemo(() => formOf(seedOf(practice.mode === "single" ? practice.id + localDay(new Date()) : practice.id)), [practice.id]);
  return <div class="session stage"><Companion stage form={form} mood={mood} />{children}</div>;
}
/** Reads the question once when it first appears, if the user wants that. */
function Question({ text, quiet, recording = false }: { text: string; quiet?: boolean; recording?: boolean }) {
  const title = useFocusWhenLost<HTMLHeadingElement>(text);
  const [on, setOn] = useState(readAloudOn);
  useEffect(() => { if (on && !quiet) void readAloud(text, "面接官の質問", "question"); }, [text]);
  return (
    <div class="question">
      <h1 ref={title} tabIndex={-1} class={text.length > 90 ? "longer" : text.length > 36 ? "long" : ""}>{text}</h1>
      <div class="question-tools">
        <button type="button" class="quiet" disabled={recording} onClick={() => void readAloud(text, "面接官の質問", "question")}><Icon name="speaker" size={18} />質問を聞く</button>
        <label class="switch"><input type="checkbox" checked={on} onChange={(e) => { setOn(e.currentTarget.checked); setReadAloud(e.currentTarget.checked); if (!e.currentTarget.checked) closePlayer(); }} />自動で読み上げる</label>
        <button type="button" class="quiet" disabled={recording} onClick={() => { closePlayer(); openDialog("voice"); }}>声を変える</button>
      </div>
    </div>
  );
}
/** 400 characters is the model's limit for a question. */
const practiceHref = (question: string, p: Practice) => `#/practice/start?${new URLSearchParams({ q: question, ...(p.applicationId && { application: p.applicationId }), ...(p.interviewId && { interview: p.interviewId }) })}`;

// ───────────── One question ─────────────

function SingleSession({ practice: p, recall }: { practice: Practice; recall: boolean }) {
  const state = useAppState(), today = localDay(new Date());
  const answer = state.answers.find((a) => practises(p, a));
  const question = answer?.question ?? p.turns[0]?.question ?? p.title;
  const target = answer?.targetSeconds ?? 60;
  const last = p.turns.length - 1;
  const draftKey = `answer:${p.id}`, peekKey = `draft:peeked:${p.id}`;
  const [selected, setSelected] = useState(last);
  // An unsent answer is waiting: come back to it, not to the last feedback.
  const [answering, setAnswering] = useState(() => p.turns.length === 0 || recall || Boolean(readLocal(`draft:${draftKey}`)) || readLocal(peekKey) === today);
  const [recording, setRecording] = useState(false);
  const [peeked, setPeeked] = useState(() => readLocal(peekKey) === today);
  const shown = Math.min(Math.max(selected, 0), last);
  const turn = p.turns[shown];
  const input = { practiceId: p.id, turn: Math.max(shown, 0) };
  const task = useTask("feedback", input);
  const thinking = task?.status === "running" && !turn?.feedback;
  const mood = useMood(recording, thinking && !answering);
  const peek = () => { if (!peeked) { setPeeked(true); writeLocal(peekKey, today); } };
  // Only the first answer of a day tells what was remembered, so looking back before it counts as peeking.
  const lookedBack = () => { const at = p.turns[last]?.at; if (at && localDay(new Date(at)) !== today) peek(); };

  const submit = async (text: string, seconds: number) => {
    const { state: after } = await mutate(() => api.addTurn(p.id, { question, answer: text, seconds, peeked }));
    const index = after.practices.find((item) => item.id === p.id)!.turns.length - 1;
    writeLocal(peekKey, undefined); setPeeked(false);
    setSelected(index); setAnswering(false);
    scrollTo({ top: 0 });
    void startTask("feedback", { practiceId: p.id, turn: index });
  };
  const again = p.turns.length < MAX_ATTEMPTS
    ? <button type="button" class="primary big" onClick={() => { lookedBack(); setAnswering(true); scrollTo({ top: 0 }); }}><Icon name="practice" />もう一度答える</button>
    : <a class="button primary big" href={practiceHref(question, p)}>新しい記録で続ける</a>;
  const bar = <Bar practice={p}>{p.turns.length > 0 && !answering && <ConfirmButton label="記録を消す" question="この質問の練習記録をすべて消しますか。" confirm="消す" onConfirm={async () => { if (await quick(() => api.deletePractice(p.id), "消しました")) go("#/practice"); }} />}
    {p.turns.length > 0 && answering && !recording && <button type="button" class="quiet" onClick={() => { lookedBack(); setAnswering(false); }}>これまでの回答を見る</button>}</Bar>;
  const notes = answer && (answer.points.length > 0 || answer.script);

  if (answering || thinking) return (
    <Stage practice={p} mood={mood}>
      {bar}
      <div class="stage-question">
        <Question text={question} quiet={p.turns.length > 0 && !recall} recording={recording} />
        {answering && notes && <details class="cues" onToggle={(e) => { if (e.currentTarget.open) peek(); }}>
          <summary>要点を見る</summary>
          {answer.points.length > 0 ? <ul class="bullets" lang="ja">{answer.points.map((point, i) => <li key={i}>{point}</li>)}</ul> : <Prose text={answer.script} />}
        </details>}
        {answering && (notes || p.turns.length > 0) && <p class="note" role="status">{peeked ? `${p.turns.length > 0 ? "要点か前の回答" : "要点"}を見たので、今回は「見ないで答えた」に数えません。練習としては十分役に立ちます。` : "まずは見ないで、思い出しながら。"}</p>}
      </div>
      {answering ? <Recorder draftKey={draftKey} target={target} submitLabel="フィードバックをもらう" onSubmit={submit} onRecording={setRecording} status={mood === "ask" ? "質問しています" : undefined} />
        : <div class="recorder-panel"><p class="state">読んでいます</p><div aria-live="polite"><TaskStatus entry={task} /></div>{turn && <Prose text={turn.answer} lang="ja" />}</div>}
    </Stage>
  );
  return (
    <div class="session">
      {bar}
      <Question text={question} quiet />
      {turn && <>
        <div aria-live="polite"><TaskStatus entry={task} /></div>
        {turn.feedback ? <>
          <FeedbackView feedback={turn.feedback}>
            <div class="again">{again}<Return practice={p} peeked={turn.peeked} /></div>
          </FeedbackView>
          <div class="compare">
            <div><h3>あなたの回答{turn.seconds ? <span class="muted">　{duration(turn.seconds)}</span> : null}</h3><Prose text={turn.answer} lang="ja" /></div>
            <div><h3>同じ内容を、より伝わる形に</h3><Prose text={turn.feedback.improved} lang="ja" /><SaveImproved practice={p} question={question} text={turn.feedback.improved} /></div>
          </div>
        </> : <div class="plain-answer"><h3>あなたの回答</h3><Prose text={turn.answer} lang="ja" /><div class="actions">{!task && <button type="button" class="primary big" onClick={() => void startTask("feedback", input)}>フィードバックをもらう</button>}{task ? again : <button type="button" onClick={() => { lookedBack(); setAnswering(true); }}>もう一度答える</button>}</div></div>}
        <section class="sheet-part"><h3>これまでの回答</h3><Attempts turns={p.turns} target={target} selected={shown} onSelect={(index) => { setSelected(index); scrollTo({ top: 0 }); }} /></section>
        {turn.feedback?.followUp && <div class="follow-up"><h3>続けて聞かれそうな質問</h3><p class="lead">{turn.feedback.followUp}</p><a class="button" href={practiceHref(turn.feedback.followUp, p)}>この質問にも答える</a></div>}
        {turn.feedback && answer?.status === "draft" && <div class="follow-up"><p>本番で言えそうなら、回答帳に印を付けておけます。</p><button type="button" onClick={() => void quick(() => api.saveAnswer(answer.id, { status: "ready" }), "準備できた回答にしました")}><Icon name="check" size={18} />準備できた回答にする</button></div>}
      </>}
    </div>
  );
}
/** When this question comes back, and what is left of today's set. */
function Return({ practice: p, peeked }: { practice: Practice; peeked: boolean }) {
  const state = useAppState(), now = useNow(), plan = usePlan();
  const answer = state.answers.find((a) => practises(p, a));
  const memory = answer && answer.category !== "reverse" ? memoryOf(answer, state, now) : null;
  const next = plan.items.find((item) => item.answer.id !== answer?.id);
  const today = answer && memory?.last && daysFrom(now, memory.last) === 0;
  return (
    <div class="return">
      {memory?.due ? <p><strong>{memory.overdue >= 0 ? "今日が復習の日です" : `次は${formatDate(localDay(memory.due))}に戻ってきます`}</strong><MemoryMark memory={memory} next={false} /></p>
        : !answer && <p class="note">回答帳に保存すると、忘れかけたころに復習できます。</p>}
      {peeked && <p class="note">この回は要点や前の回答を見て答えたので、「見ないで答えた」には数えていません。</p>}
      {today && (next
        ? <p class="return-next"><span>{why(next, now)}</span><a href={answerHref(next.answer)}>次の質問へ：{next.answer.question}</a></p>
        : <p class="return-next"><SetLine done={Math.min(plan.doneToday, DAILY_QUESTIONS)} total={Math.min(plan.total, DAILY_QUESTIONS)} /><span>今日の練習はここまでです。</span></p>)}
    </div>
  );
}
function SaveImproved({ practice: p, question, text }: { practice: Practice; question: string; text: string }) {
  const { answers } = useAppState();
  const answer = answers.find((a) => a.id === p.answerId) ?? answers.find((a) => a.question === question);
  const saved = answer?.script === text;
  const save = () => quick(() => answer ? /* The AI wrote it, so it waits for the user's own check again. */ api.saveAnswer(answer.id, { script: text, status: "draft" }) : api.createAnswer({ question, script: text, category: "other" }), "回答帳に保存しました");
  return <div class="actions">
    {saved ? <span class="mark good"><Icon name="check" size={18} />回答帳に保存済み</span>
      : answer?.script ? <ConfirmButton harmless label="回答帳の台本にする" question="今の台本を置き換え、下書きに戻します。" confirm="置き換える" onConfirm={save} />
      : <button type="button" onClick={() => void save()}>回答帳に保存</button>}
    <CopyButton text={text} />
    <ReadButton text={text} label="聞く" title="より伝わる形の回答" />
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
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const thinking = sending || next?.status === "running" || reporting?.status === "running";
  const mood = useMood(recording, thinking);
  const writing = next?.status === "running";
  useEffect(() => { if (writing) void prepareVoice(); }, [writing]);
  const submit = async (text: string, seconds: number) => {
    setSending(true);
    try { await mutate(() => api.addTurn(p.id, { question: open!.question, answer: text, seconds })); }
    finally { setSending(false); }
    void (answered + 1 < p.plannedTurns ? startTask("mockNext", input) : startTask("mockReport", input));
  };
  if (p.report) return <MockResult practice={p} />;
  return (
    <Stage practice={p} mood={mood}>
      <Bar practice={p} center={<p class="progress"><span>{p.title}</span>{started && <span>質問 {number} / {p.plannedTurns}</span>}</p>}>{started && answered > 0 && !reporting && !recording && <ConfirmButton harmless label="ここで終える" question="ここまでの回答で講評を出します。" confirm="終える" onConfirm={() => startTask("mockReport", input)} />}</Bar>
      {!started || p.turns.length === 0 && !next
        ? <>
          <div class="stage-question"><h1>{INTERVIEW_KINDS[p.interviewKind ?? "first"]}の模擬面接を始めます</h1></div>
          <div class="recorder-panel"><p>全部で{p.plannedTurns}問です。途中では評価を出しません。</p><p>答えに詰まっても、本番と同じようにそのまま続けてください。</p></div>
          <div class="recorder-foot"><div class="recorder-main"><button type="button" class="primary big" onClick={begin}>{ai && !ai.connected ? "AIを接続して始める" : "最初の質問を聞く"}</button></div></div>
        </>
        : open && !reporting
          ? <><div class="stage-question"><Question text={open.question} recording={recording} /></div><Recorder key={p.turns.length} draftKey={`mock:${p.id}:${p.turns.length}`} target={MOCK_SECONDS} submitLabel={answered + 1 < p.plannedTurns ? "答えて次の質問へ" : "答えて面接を終える"} onSubmit={submit} onRecording={setRecording} status={mood === "ask" ? "質問しています" : undefined} /></>
          : <><h1 class="visually-hidden">{p.title}</h1>
            <div class="recorder-panel">{thinking && <p class="state">考えています</p>}
              <TaskStatus entry={next?.status !== "done" && !reporting ? next : reporting} note="ほかのページへ移っても、ここから続けられます。" />
            </div>
            {next?.status !== "running" && next?.status !== "failed" && !reporting && <div class="recorder-foot"><div class="recorder-main">{answered < p.plannedTurns
              ? <button type="button" class="primary big" onClick={() => void startTask("mockNext", input)}>次の質問へ</button>
              : <button type="button" class="primary big" onClick={() => void startTask("mockReport", input)}>講評を見る</button>}</div></div>}
          </>}
    </Stage>
  );
}
function MockResult({ practice: p }: { practice: Practice }) {
  const report = p.report!;
  const turns = p.turns.filter((t) => t.answer);
  const title = useFocusWhenLost<HTMLHeadingElement>(p.id);
  return (
    <div class="session">
      <Bar practice={p}><ConfirmButton label="記録を消す" question="この模擬面接の記録を消しますか。" confirm="消す" onConfirm={async () => { if (await quick(() => api.deletePractice(p.id), "消しました")) go("#/practice"); }} /></Bar>
      <p class="progress"><span>{p.title}</span><span>{turns.length}問</span></p>
      <h1 class="display" ref={title} tabIndex={-1}>面接の講評</h1>
      <p class="lead"><Advice text={report.overall} /></p>
      {report.priorities.length > 0 && <div class="sheet-part"><h2>次までに直すこと</h2><ol class="priorities">{report.priorities.map((item, i) => <li key={i}><strong><Advice text={item.issue} /></strong><Advice text={item.practice} /></li>)}</ol></div>}
      {report.strengths.length > 0 && <div class="sheet-part"><h2>伝わっていた強み</h2><ul class="bullets">{report.strengths.map((item, i) => <li key={i}><Advice text={item} /></li>)}</ul></div>}
      <div class="sheet-part"><h2>質問ごとの講評</h2><ol class="questions">{turns.map((turn, i) => <li key={i}><details open={i === 0}><summary><span>{turn.question}</span>{turn.seconds > 0 && <span class="muted">{duration(turn.seconds)}</span>}</summary>
        {report.turns[i] && <p><Advice text={report.turns[i].comment} /></p>}
        <div class="compare"><div><h3>あなたの回答</h3><Prose text={turn.answer} lang="ja" /></div>{report.turns[i]?.improved && <div><h3>より伝わる形に</h3><Prose text={report.turns[i].improved} lang="ja" /><SaveImproved practice={{ ...p, answerId: undefined }} question={turn.question} text={report.turns[i].improved} /></div>}</div>
        <a class="button" href={practiceHref(turn.question, p)}><Icon name="practice" size={18} />この質問を練習する</a>
      </details></li>)}</ol></div>
      <div class="actions"><a class="button primary" href={p.interviewId ? `#/practice?interview=${encodeURIComponent(p.interviewId)}` : "#/practice"}>もう一度模擬面接をする</a></div>
    </div>
  );
}
