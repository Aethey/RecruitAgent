import { useState } from "preact/hooks";
import { INTERVIEW_KINDS, STAGES, VERDICT, type Application } from "../../shared/model.ts";
import { api } from "../api.ts";
import { daysFrom, formatDate, relativeDay, toDate } from "../dates.ts";
import { Icon } from "../icons.tsx";
import { ACTIVE_STAGES, bySoonest, funnel, needsDebrief, nextInterview, parseStage, stageLabel, STAGE_OPTIONS, stageValue } from "../pipeline.ts";
import { openDialog, quick, useAppState, useNow } from "../store.ts";
import { signalOf, Strand } from "../strand.tsx";
import { Empty } from "../ui.tsx";

export function ApplicationsPage() {
  const { applications } = useAppState();
  const now = useNow();
  const [closed, setClosed] = useState(false);
  const counts = funnel(applications);
  const ended = applications.filter((a) => a.stage === "closed").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <div class="page wide">
      <div class="page-head">
        <h1 class="display">応募</h1>
        {applications.length > 0 && <p class="funnel"><span>応募 <b>{counts.applied}</b></span><Icon name="chevron" size={14} /><span>書類通過 <b>{counts.passed}</b></span><Icon name="chevron" size={14} /><span>内定 <b>{counts.offered}</b></span></p>}
        <button type="button" onClick={() => openDialog("capture")}><Icon name="plus" size={18} />応募先を追加</button>
      </div>
      {applications.length === 0 && <Empty>
        <p>まだ応募先がありません。</p><p>求人のURLやスカウトの文面を貼り付けると、会社名や条件を読み取って登録します。</p>
        <div class="actions"><button type="button" class="primary" onClick={() => openDialog("capture")}>求人を貼り付ける</button><button type="button" class="quiet" onClick={() => openDialog("manual")}>自分で入力する</button></div>
      </Empty>}
      {ACTIVE_STAGES.map((stage) => {
        const rows = applications.filter((a) => a.stage === stage).sort(bySoonest(now));
        return rows.length > 0 && <section class="stage-group" key={stage}>
          <h2>{STAGES[stage]}<span>{rows.length}</span></h2>
          <ul>{rows.map((a) => <Row key={a.id} application={a} now={now} />)}</ul>
        </section>;
      })}
      {ended.length > 0 && <section class="stage-group">
        <h2><button type="button" class="quiet" aria-expanded={closed} onClick={() => setClosed(!closed)}><span class={closed ? "turn open" : "turn"}><Icon name="chevron" size={16} /></span>終了<span>{ended.length}</span></button></h2>
        {closed && <ul>{ended.map((a) => <Row key={a.id} application={a} now={now} />)}</ul>}
      </section>}
    </div>
  );
}
function Row({ application: a, now }: { application: Application; now: Date }) {
  const interview = nextInterview(a, now);
  const last = interview ? undefined : a.interviews.filter((i) => i.status !== "cancelled").sort((x, y) => y.at.localeCompare(x.at))[0];
  const due = toDate(a.nextAction.due);
  const late = due ? daysFrom(now, due) < 0 : false;
  const sent = a.stage === "applied" ? toDate(a.appliedOn) : null;
  const waiting = sent ? -daysFrom(now, sent) : 0;
  return (
    <li class="row">
      <div class="row-name"><a href={`#/applications/${encodeURIComponent(a.id)}`}>{a.company}</a><span>{a.role || "職種未入力"}</span></div>
      <div class="row-cell">
        {interview ? <><span class="strong soon">{INTERVIEW_KINDS[interview.kind]}</span><span>{interview.at ? <>{formatDate(interview.at)}　{relativeDay(daysFrom(now, toDate(interview.at)!))}</> : "日程未定"}</span></>
          : last ? <><span>{INTERVIEW_KINDS[last.kind]}{last.at && ` ${formatDate(last.at.slice(0, 10))}`}</span><span>{needsDebrief(last, now) ? "振り返りがまだです" : last.result === "waiting" ? "結果待ち" : last.result === "passed" ? "通過" : "不通過"}</span></>
          : sent ? <><span>{waiting > 0 ? `応募から${waiting}日` : "今日応募"}</span><span>{formatDate(a.appliedOn)}に応募</span></>
          : a.stage === "closed" ? <span>{stageLabel(a)}</span> : a.stage === "interested" ? <span>{a.analysis ? VERDICT[a.analysis.verdict] : "相性は未確認"}</span> : null}
      </div>
      <div class="row-cell">
        {a.nextAction.text && <><span class="strong">{a.nextAction.text}</span>{a.nextAction.due && <span class={late ? "late" : ""}>{late ? `${-daysFrom(now, due!)}日超過　` : ""}{formatDate(a.nextAction.due)}まで</span>}</>}
      </div>
      <StageSelect application={a} />
      <Strand signal={signalOf(a, now)} />
    </li>
  );
}
export function StageSelect({ application: a }: { application: Application }) {
  return (
    <select class="stage-select" aria-label={`${a.company}の選考の段階`} value={stageValue(a)}
      onChange={(e) => { const next = parseStage(e.currentTarget.value); void quick(() => api.saveApplication(a.id, next), `${stageLabel(next)}に変更しました`); }}>
      {STAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}
