import { METHOD } from "../../shared/method.ts";
import { Icon } from "../icons.tsx";

export function MethodPage() {
  return (
    <div class="page">
      <a class="back" href="#/practice"><Icon name="back" size={18} />練習</a>
      <h1 class="display">この練習のしくみ</h1>
      <p class="lead">続けるほど本番で言葉が出るように、研究で確かめられている方法をもとに組み立てています。分かっていることの限界も、あわせて書いておきます。</p>
      <ol class="method">{METHOD.map((m) => <li key={m.title}>
        <h2>{m.title}</h2>
        <div>
          <p class="strong">{m.how}</p>
          <p>{m.why}</p>
          {m.limit && <p class="note">{m.limit}</p>}
          <a class="external" href={m.source.url} target="_blank" rel="noreferrer">{m.source.label}<Icon name="external" size={16} /><span class="visually-hidden">（新しいタブで開く）</span></a>
        </div>
      </li>)}</ol>
    </div>
  );
}
