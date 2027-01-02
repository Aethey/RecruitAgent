import { useState } from "preact/hooks";
import type { Application } from "../../shared/model.ts";
import { api } from "../api.ts";
import { daysFrom, formatDate, toDate } from "../dates.ts";
import { useDraft } from "../drafts.ts";
import { Icon } from "../icons.tsx";
import { nextInterview } from "../pipeline.ts";

import { mutate, quick, useAction, useAppState, useNow } from "../store.ts";
import { signalOf, Strand } from "../strand.tsx";
import { ErrorText, ExternalLink, TextField } from "../ui.tsx";
import { DocumentsTab } from "./application-documents.tsx";
import { FitTab } from "./application-fit.tsx";
import { InterviewsTab } from "./application-interviews.tsx";
import { MailTab } from "./application-mail.tsx";
import { PostingTab } from "./application-posting.tsx";
import { StageSelect } from "./applications-page.tsx";

const TABS = { fit: "求人との相性", documents: "応募書類", interviews: "面接", mail: "メール", posting: "求人票・メモ" } as const;
type Tab = keyof typeof TABS;
/** Opens where the work is at this stage. */
const defaultTab = (a: Application): Tab => a.interviews.length || a.stage === "interviewing" || a.stage === "offer" ? "interviews" : a.stage === "applied" || !a.posting && !a.analysis && a.stage === "closed" ? "documents" : "fit";

export function ApplicationPage({ id, tab, sub, query }: { id: string; tab: string; sub: string; query: URLSearchParams }) {
  const a = useAppState().applications.find((item) => item.id === id);
  const now = useNow();
  if (!a) return <div class="page"><h1>この応募先は見つかりません</h1><p><a href="#/applications">応募の一覧へ</a></p></div>;
  const current = tab in TABS ? tab as Tab : defaultTab(a);
  const base = `#/applications/${encodeURIComponent(a.id)}`;
  const signal = signalOf(a, now);
  const facts = [a.channel, a.location, a.salary].filter(Boolean);
  return (
    <div class="page">
      <a class="back" href="#/applications"><Icon name="back" size={18} />応募</a>
      <div class="application-head">
        <div>
          <h1 class="display">{a.company}</h1>
          {a.role && <p class="lead">{a.role}</p>}
          <p class="facts">{facts.map((fact) => <span key={fact}>{fact}</span>)}{a.url && <ExternalLink url={a.url}>求人ページ</ExternalLink>}</p>
        </div>
        <StageSelect application={a} />
      </div>
      <div class="standing"><span>{signal.text}</span><Strand signal={signal} /></div>
      <NextAction application={a} key={a.id} />
      <nav class="tabs" aria-label={`${a.company}の内容`}>
        {(Object.keys(TABS) as Tab[]).map((name) => <a key={name} href={`${base}/${name}`} aria-current={name === current ? "page" : undefined}>{TABS[name]}</a>)}
      </nav>
      {current === "fit" && <FitTab application={a} />}
      {current === "documents" && <DocumentsTab application={a} />}
      {current === "interviews" && <InterviewsTab application={a} open={sub} action={query.get("do") ?? ""} />}
      {current === "mail" && <MailTab application={a} purpose={query.get("purpose") ?? ""} />}
      {current === "posting" && <PostingTab application={a} />}
    </div>
  );
}

function NextAction({ application: a }: { application: Application }) {
  const now = useNow();
  const draft = useDraft(`next:${a.id}`, a.nextAction);
  const [editing, setEditing] = useState(draft.dirty);
  const { busy, error, run } = useAction();
  const due = toDate(a.nextAction.due);
  const late = due && daysFrom(now, due) < 0;
  const interview = nextInterview(a, now);
  if (!editing) return (
    <div class="next-action">
      <span class="next-label">次にすること</span>
      {a.nextAction.text
        ? <><strong>{a.nextAction.text}</strong>{due && <span class={late ? "late" : ""}>{formatDate(a.nextAction.due)}まで{late ? "（期限超過）" : ""}</span>}</>
        : <span class="muted">{interview ? "面接に向けて準備する" : a.stage === "closed" ? "なし" : "未設定"}</span>}
      <span class="next-buttons">
        {a.nextAction.text && <button type="button" class="quiet" onClick={() => void quick(() => api.saveApplication(a.id, { nextAction: { text: "", due: "" } }), "完了にしました")}><Icon name="check" size={18} />完了</button>}
        {a.stage !== "closed" && <button type="button" class="quiet" onClick={() => setEditing(true)}>{a.nextAction.text ? "変更" : "決める"}</button>}
      </span>
    </div>
  );
  const v = draft.value;
  return (
    <form class="next-action editing" onSubmit={(e) => { e.preventDefault(); void run(async () => { await mutate(() => api.saveApplication(a.id, { nextAction: v })); draft.discard(); setEditing(false); }); }}>
      <TextField label="次にすること" value={v.text} placeholder="例：カジュアル面談の候補日を返信する" onValue={(text) => draft.patch({ text })} />
      <TextField label="期限" type="date" value={v.due} onValue={(next) => draft.patch({ due: next })} />
      <div class="actions"><button type="submit" class="primary" disabled={busy}>保存</button><button type="button" class="quiet" onClick={() => { draft.discard(); setEditing(false); }}>やめる</button></div>
      <ErrorText text={error} />
    </form>
  );
}
