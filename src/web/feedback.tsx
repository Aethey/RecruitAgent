// Feedback on one answer. The one thing to change comes first; the rest is folded away.
import type { ComponentChildren } from "preact";
import { RATINGS, type Feedback, type Turn } from "../shared/model.ts";
import { clock } from "./dates.ts";
import { Icon } from "./icons.tsx";
import { Ruler, scaleFor } from "./ruler.tsx";
import { Advice, Mark, useFocusWhenLost } from "./ui.tsx";

const SCORES = { conclusion: "結論が先か", specificity: "具体性", length: "長さ", japanese: "日本語" } as const;
const RATING_MARK = { good: { icon: "strong", tone: "good" }, fair: { icon: "partial", tone: "warn" }, poor: { icon: "gap", tone: "bad" } } as const;

export function FeedbackView({ feedback: f, children }: { feedback: Feedback; /** What to do now, right after the one thing to change. */ children?: ComponentChildren }) {
  const headline = useFocusWhenLost<HTMLParagraphElement>(f);
  return (
    <div class="feedback">
      <p class="feedback-headline" ref={headline} tabIndex={-1}><span class="inline-label">次に直すこと</span><Advice text={f.headline} /></p>
      {children}
      <h3 class="scores-title">AIの評価</h3>
      <dl class="scores">{(Object.keys(SCORES) as (keyof typeof SCORES)[]).map((name) => {
        const mark = RATING_MARK[f.scores[name]];
        return <div key={name}><dt>{SCORES[name]}</dt><dd><Mark name={mark.icon} tone={mark.tone} label={RATINGS[f.scores[name]]} /></dd></div>;
      })}</dl>
      {f.good.length > 0 && <div class="sheet-part"><h3>よかった点</h3><ul class="bullets">{f.good.map((t, i) => <li key={i}><Advice text={t} /></li>)}</ul></div>}
      {(f.improve.length > 0 || f.phrases.length > 0) && <details class="more"><summary>ほかに気づいたことを見る</summary>
      {f.improve.length > 0 && <div class="sheet-part"><h3>直したい点</h3><ul class="bullets">{f.improve.map((t, i) => <li key={i}><Advice text={t} /></li>)}</ul></div>}
      {f.phrases.length > 0 && <div class="sheet-part"><h3>言い換え</h3><ul class="phrases" lang="ja">{f.phrases.map((p, i) => <li key={i}><del>{p.before}</del><ins>{p.after}</ins></li>)}</ul></div>}
      </details>}
    </div>
  );
}
/** Every attempt on the same scale, so a shorter, earlier answer is visible at a glance. */
export function Attempts({ turns, target, selected, onSelect }: { turns: Turn[]; target: number; selected: number; onSelect: (index: number) => void }) {
  const scale = scaleFor(target, Math.max(...turns.map((t) => t.seconds)));
  return (
    <div class="attempts" role="group" aria-label="これまでの回答">
      {turns.map((turn, index) => {
        const score = turn.feedback?.scores.conclusion;
        return (
          <button type="button" key={index} class="attempt" aria-pressed={index === selected} onClick={() => onSelect(index)}>
            <span>{index + 1}回目</span>
            <span class="attempt-time">{turn.seconds ? clock(turn.seconds) : "入力"}</span>
            {turn.seconds ? <Ruler seconds={turn.seconds} target={target} scale={scale} labels={false} /> : <span />}
            <span class="attempt-score">{score ? <><span class="muted">結論</span><Icon name={RATING_MARK[score].icon} size={18} /><span class="visually-hidden">{RATINGS[score]}</span></> : <span class="muted">未評価</span>}</span>
          </button>
        );
      })}
    </div>
  );
}
