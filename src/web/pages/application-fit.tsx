import { MATCH, VERDICT, type Application, type JobAnalysis } from "../../shared/model.ts";
import { api } from "../api.ts";
import { formatStamp } from "../dates.ts";
import type { IconName } from "../icons.tsx";
import { go } from "../route.ts";
import { quick, useTask } from "../store.ts";
import { AiButton, TaskStatus } from "../task.tsx";
import { Advice, Bullets, Empty, Mark, Section } from "../ui.tsx";

const TONE = { strong: "good", partial: "warn", gap: "bad", unknown: undefined } as const;
const ORDER: JobAnalysis["requirements"][number]["match"][] = ["gap", "unknown", "partial", "strong"];

export function FitTab({ application: a }: { application: Application }) {
  const input = { applicationId: a.id };
  const task = useTask("analyze", input);
  const fit = a.analysis;
  const base = `#/applications/${encodeURIComponent(a.id)}`;
  const decide = async (stage: "applied" | "closed") => {
    const done = await quick(() => api.saveApplication(a.id, stage === "closed" ? { stage, closedReason: "skipped" } : { stage }), stage === "closed" ? "見送りにしました" : "書類選考に進めました");
    if (done && stage === "applied") go(`${base}/documents`);
  };
  if (!fit) return <>
    <TaskStatus entry={task} />
    {task?.status !== "running" && <Empty>
      {a.posting
        ? <><p>求人票の条件を、あなたの職務経歴書と経験カードに照らして確認します。</p><AiButton name="analyze" input={input} primary>相性を確認する</AiButton></>
        : <><p>相性の確認には求人票の本文が必要です。</p><a class="button primary" href={`${base}/posting`}>求人票を貼り付ける</a></>}
    </Empty>}
  </>;
  const count = (match: string) => fit.requirements.filter((r) => r.match === match).length;
  const requirements = (level: "must" | "want") => fit.requirements.filter((r) => r.level === level).sort((x, y) => ORDER.indexOf(x.match) - ORDER.indexOf(y.match));
  return <>
    <TaskStatus entry={task} />
    <div class="verdict">
      <h2>{VERDICT[fit.verdict]}</h2>
      <p><Advice text={fit.reason} /></p>
      <p class="verdict-counts">{(["strong", "partial", "gap", "unknown"] as const).filter(count).map((match) => <Mark key={match} name={match} tone={TONE[match]} label={`${MATCH[match]} ${count(match)}`} />)}</p>
      {a.stage === "interested" && <div class="actions">
        <a class="button primary" href={`${base}/documents`}>応募書類を作る</a>
        <button type="button" onClick={() => void decide("applied")}>応募済みにする</button>
        <button type="button" class="quiet" onClick={() => void decide("closed")}>見送る</button>
      </div>}
    </div>
    {fit.appeal.length > 0 && <Section title="最初に伝える強み"><ol class="appeal">{fit.appeal.map((item, i) => <li key={i}><Advice text={item} /></li>)}</ol></Section>}
    {(["must", "want"] as const).map((level) => requirements(level).length > 0 && <Section key={level} title={level === "must" ? "必須条件" : "歓迎条件"}>
      <ul class="requirements">{requirements(level).map((r, i) => <li key={i}>
        <Mark name={r.match as IconName} tone={TONE[r.match]} label={MATCH[r.match]} />
        <div><p class="strong">{r.text}</p>{r.evidence && <p><span class="inline-label">根拠</span><Advice text={r.evidence} /></p>}{r.advice && <p><span class="inline-label">伝え方</span><Advice text={r.advice} /></p>}</div>
      </li>)}</ul>
    </Section>)}
    {fit.concerns.length > 0 && <Section title="懸念と答え方"><dl class="pairs">{fit.concerns.map((c, i) => <div key={i}><dt><Advice text={c.concern} /></dt><dd><Advice text={c.response} /></dd></div>)}</dl></Section>}
    {fit.conditions.length > 0 && <Section title="希望条件との違い"><Bullets items={fit.conditions} /></Section>}
    {fit.questionsToAsk.length > 0 && <Section title="確認したいこと"><Bullets items={fit.questionsToAsk} /></Section>}
    <p class="stamp">{formatStamp(fit.at)}に確認　<AiButton name="analyze" input={input} disabled={task?.status === "running" || !a.posting}>もう一度確認する</AiButton></p>
  </>;
}
