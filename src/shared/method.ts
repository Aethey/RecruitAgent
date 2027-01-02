// Why the practice works the way it does. Shown in the app, so each claim stays within what its source supports.
export type Principle = { title: string; how: string; why: string; limit?: string; source: { label: string; url: string } };
export const METHOD: Principle[] = [
  {
    title: "見ないで、声に出す", how: "要点や台本を見る前に、まず自分の言葉で答えます。",
    why: "読み返すより、思い出す練習の方が記憶に残りやすいことが、多くの実験をまとめた分析で示されています。",
    source: { label: "Adesope ほか（2017）", url: "https://education.wsu.edu/documents/2018/01/rethinking-use-tests.pdf/" },
  },
  {
    title: "忘れかけたころに、もう一度", how: "うまく答えられた質問ほど間をあけ、詰まった質問は翌日に戻します。面接が近いときは間隔を縮めます。",
    why: "同じ練習でも、日を分けた方が長く残ります。ちょうどよい間隔は、本番までの日数で変わります。",
    limit: "日数の決め方は、研究の傾向をもとにしたこのアプリの目安です。",
    source: { label: "Cepeda ほか（2008）", url: "https://pubmed.ncbi.nlm.nih.gov/19076480/" },
  },
  {
    title: "別の日に3回できたら、定着", how: "一度できただけで終わりにせず、日を変えて3回答えられるまで続けます。",
    why: "正しく思い出せるまで練習し、日をあけて繰り返す方法は、授業での研究でも成果が確かめられています。",
    limit: "3回は目安で、面接の合格を保証するものではありません。",
    source: { label: "Rawson・Dunlosky（2022）", url: "https://journals.sagepub.com/doi/full/10.1177/09637214221100484" },
  },
  {
    title: "直すのは、一度に一つ", how: "次の一回で変える言葉を一つに絞ります。人柄や才能は評価しません。",
    why: "助言は平均すると役立ちますが、3分の1以上の例では逆に成績が下がりました。注意が課題から自分自身へ向くほど、効果は弱くなります。",
    source: { label: "Kluger・DeNisi（1996）", url: "https://cris.huji.ac.il/en/publications/the-effects-of-feedback-interventions-on-performance-a-historical/" },
  },
  {
    title: "実際の場面で答える", how: "模擬面接では、実際にあった場面と自分の行動を聞きます。回答は、練習でも模擬面接でも同じ基準で見ます。",
    why: "質問と評価の基準をそろえた面接は、入社後の仕事ぶりを予測しやすい選考方法とされています。その形に合わせて練習します。",
    limit: "すべての会社がこの形の面接をするわけではありません。",
    source: { label: "Sackett ほか（2023）", url: "https://www.cambridge.org/core/product/A20984B138319E3D432E643978BF026D/core-reader" },
  },
  {
    title: "面接のあとまで続ける", how: "聞かれた質問を残すと、詰まったものが次の準備と模擬面接に反映されます。応募、練習、振り返りを一つにつなげます。",
    why: "求職支援の研究をまとめた分析では、伝え方などの技術と、目標や自信を支える働きかけの両方がある場合に、就職につながりやすいと報告されています。",
    limit: "人が行う支援の研究で、このアプリの効果を調べたものではありません。",
    source: { label: "Liu ほか（2014）", url: "https://research.monash.edu/en/publications/effectiveness-of-job-search-interventions-a-meta-analytic-review/" },
  },
];
