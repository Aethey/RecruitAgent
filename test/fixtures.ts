// A fictional candidate and a scripted AI, for tests and `npm run demo`.
import { setTimeout as sleep } from "node:timers/promises";
import type { z } from "zod";
import { State, type AiStatus, type AnswerDraft, type DebriefReport, type Feedback, type Intake, type InterviewPrep, type JobAnalysis, type JobDocuments, type MockReport, type ProfileDraft, type ReplyDraft, type ResumeReview } from "../src/shared/model.ts";
import type { AI, LoginEvents } from "../src/server/ai/types.ts";

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const day = (offset: number, now = new Date()) => { const d = new Date(now.getTime() + offset * DAY); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const iso = (offset: number) => new Date(Date.now() + offset * DAY).toISOString();

export const resume = `職務経歴書　氏名：佐藤 健（架空の人物）
職務要約
モバイルアプリ開発に約9年従事。予約サービスのアプリで開発リーダーを担当し、通信が不安定な場所でも予約が重複しない同期の仕組みを設計した。
職歴
2023年4月～2026年8月 サンプル予約株式会社 モバイル開発リーダー（3名）
オフライン予約の同期設計、リリース手順の整備、Flutter への段階移行を担当。
2018年4月～2023年3月 例示ソフト株式会社 Android エンジニア
健康記録アプリの開発。BLE 機器連携を担当。
資格：応用情報技術者（2020年）`;

export const posting = `モバイルエンジニア（リード候補）
会社: 架空フードテック株式会社
仕事内容: 飲食店向け注文アプリの設計・開発。Flutter への移行方針の策定、チームの技術的な意思決定。
必須: モバイルアプリの開発経験5年以上、Flutter での商用開発経験、設計レビューの経験
歓迎: 決済機能の開発経験、BLE 機器との連携経験、チームのリード経験
年収: 700万円〜950万円　勤務地: 東京（週2日出社）`;

export const analysis: JobAnalysis = {
  verdict: "apply",
  reason: "必須の3点すべてに根拠があり、移行を主導した経験がこの求人の中心課題と重なります。決済の経験がないことだけ、準備が必要です。",
  requirements: [
    { text: "モバイルアプリの開発経験5年以上", level: "must", match: "strong", evidence: "2018年から約9年、Android と Flutter で開発", advice: "年数より、オフライン同期を設計した一例に絞って話す。" },
    { text: "Flutter での商用開発経験", level: "must", match: "strong", evidence: "予約アプリを Flutter へ段階的に移行", advice: "全面書き換えを選ばなかった理由まで話す。" },
    { text: "設計レビューの経験", level: "must", match: "unknown", evidence: "", advice: "レビューで設計を変えた例があるか、面接前に一つ思い出しておく。" },
    { text: "決済機能の開発経験", level: "want", match: "gap", evidence: "", advice: "経験はないと先に伝え、予約の重複防止と共通する「再試行しても一度だけ処理する」考え方を説明する。" },
    { text: "BLE 機器との連携経験", level: "want", match: "partial", evidence: "健康記録アプリで BLE 機器連携を担当", advice: "注文端末やプリンターとの接続に置き換えて話す。" },
  ],
  appeal: ["通信が不安定な店舗でも止まらない設計。オフライン予約の同期を設計した経験が、注文アプリにそのまま生きる。", "止めずに進める Flutter 移行。画面単位で移行し、リリースを続けた。", "3名のチームで、規約とリリース手順を整えた経験。"],
  concerns: [{ concern: "決済の経験がない", response: "決済そのものの経験はありません。ただ、予約の二重登録を防ぐため、再送しても一度だけ処理する仕組みを設計しました。" }],
  conditions: ["年収: 希望の範囲内（700万〜950万円）", "働き方: 週2日出社。希望は週1日まで。相談できるか確認する", "フレックス: 記載なし。面談で確認"],
  questionsToAsk: ["Flutter への移行は、いまどの画面まで進んでいますか。", "注文が集中する時間帯の障害は、どのように検知していますか。"],
};
export const documents: JobDocuments = {
  motivation: "飲食店向け注文アプリを、営業を止めずに Flutter へ移行するという課題に関心を持ちました。前職の予約アプリでも、利用中のお客様に影響を出さないことを最優先に、画面単位での段階移行を設計し、3名のチームで進めました。\n\nまた、通信が不安定な場所で予約が重複する問題に対し、再送しても一度だけ処理される同期の仕組みを設計しました。混雑時の店舗でも注文を確実に届けるために、この経験を生かせると考えています。\n\n入社後は、まず現在の移行状況と障害の傾向を把握し、影響の小さい画面から移行の型を作ることに取り組みたいです。",
  summary: "モバイルアプリ開発に約9年従事し、直近は予約アプリの開発リーダーとして、Flutter への段階移行とオフライン同期の設計を担当しました。",
  message: "はじめまして。佐藤と申します。営業を止めずに Flutter へ移行するという課題に関心を持ちました。前職で同様の段階移行を担当しており、お役に立てると考えています。まずは現在の状況を伺えますと幸いです。",
  resumeEdits: [{ section: "サンプル予約株式会社", before: "オフライン予約の同期設計、リリース手順の整備、Flutter への段階移行を担当。", after: "Flutter への段階移行を主導。リリースを止めずに移行するため、画面単位の切り替えを設計。あわせてオフライン予約の同期を設計した。", reason: "求人の中心課題である移行を最初に見せる。" }],
  toConfirm: ["移行した画面の数と期間", "「主導」と書ける範囲（方針を決めたのは本人か）"],
};
export const prep: InterviewPrep = {
  focus: "技術的な意思決定を任せられるかを確かめる面接です。背景から話し始めず、判断とその理由を先に伝えてください。",
  introduction: "佐藤と申します。モバイルアプリの設計と開発を軸に、約9年取り組んできました。直近は予約アプリの開発リーダーとして、リリースを止めずに Flutter へ移行する方針を立て、3名のチームで進めました。通信が切れても予約が重複しない同期の設計も担当しています。御社の注文アプリも、営業中に止められないという点で近い課題があると感じ、応募しました。本日はよろしくお願いいたします。",
  questions: [
    { question: "なぜ一度に書き換えず、段階的に移行したのですか。", why: "リスクと速度の判断を見る", points: ["結論：リリースを止めないため", "画面単位で切り替え、戻せるようにした", "代償：二つの実装を保守する期間が生まれた"] },
    { question: "オフラインで登録した予約が競合したら、どう解決しますか。", why: "設計の深さを見る", points: ["サーバーを正とする", "再送には同じ識別子を使う"] },
    { question: "決済の経験はありますか。", why: "不足している経験への向き合い方を見る", points: ["経験はないと先に答える", "二重処理の防止という共通点を説明する"] },
  ],
  questionsToAsk: ["このポジションに、最初の3か月で期待されることは何ですか。"],
  checklist: ["移行の前後で変わった数字を一つ確認する", "注文アプリを店舗で一度使ってみる"],
};
export const feedback: Feedback = {
  headline: "最初の一文で「リリースを止めないためです」と答え、背景はそのあとに一文だけ足しましょう。",
  scores: { conclusion: "poor", specificity: "good", length: "fair", japanese: "good" },
  good: ["「画面ごとに切り替えた」と、自分の行動が具体的に伝わっています。"],
  improve: ["「もともとチームには…」から始まり、答えが出るまでに時間がかかっています。", "移行期間の負担にも触れると、判断の説得力が増します。"],
  phrases: [{ before: "やらせていただいておりました", after: "担当していました" }],
  improved: "リリースを止めないためです。予約は毎日使われるため、全面的な書き換えで数か月更新できないのは避けるべきだと考えました。そこで画面単位で切り替え、問題があれば元に戻せる形にしました。二つの実装を保守する負担はありましたが、移行中も毎月リリースを続けられました。",
  followUp: "二つの実装を保守する負担は、どう抑えましたか。",
};
export const mockReport: MockReport = {
  overall: "次の選考に進めたいと感じます。設計の判断に自分の言葉で理由を付けられていました。ただし、結論が出るまでが長く、質問と答えの対応が分かりにくい場面がありました。",
  strengths: ["移行の判断理由が具体的でした。"],
  priorities: [{ issue: "結論が後半に出る", practice: "同じ質問に、最初の一文だけで答える練習を3回行う。" }],
  turns: [{ comment: "経歴の時系列になっています。応募先に合う経験から始めましょう。", improved: prep.introduction, scores: { conclusion: "fair", specificity: "good", length: "fair", japanese: "good" } }],
};
export const debriefReport: DebriefReport = {
  summary: "移行の進め方は伝わっています。決済の質問で、経験がないことを認めるまでに時間がかかりました。",
  likelyConcerns: ["決済のような失敗できない処理を任せられるか"],
  toPrepare: [{ question: "決済の経験はありますか。", advice: "「ありません」を最初に言う。", improved: "決済そのものの経験はありません。近い経験として、予約の二重登録を防ぐ仕組みを設計しました。再送しても一度だけ処理されるように、端末側で識別子を付けています。" }],
  nextSteps: ["二次面接の前に、冪等性の考え方を一分で説明できるようにする"],
};
export const review: ResumeReview = {
  overall: "移行とオフライン設計の強みは伝わります。一方で、成果の規模が分からず、リーダーとしての判断が見えにくい状態です。",
  issues: [
    { priority: "high", section: "サンプル予約株式会社", issue: "利用者の規模がなく、設計の難しさが伝わりません。", suggestion: "公開できる範囲で、月間の予約数か利用店舗数を教えてください。" },
    { priority: "medium", section: "職務要約", issue: "退職後の期間の説明がありません。", suggestion: "離職後に取り組んでいることを一文で加える。" },
    { priority: "low", section: "資格", issue: "取得月がありません。", suggestion: "「2020年〇月」のように月まで書く。" },
  ],
};
const intake: Intake = {
  kind: "posting", summary: "架空フードテックのモバイルエンジニア（リード候補）の求人票", company: "架空フードテック株式会社", role: "モバイルエンジニア（リード候補）", channel: "", salary: "700万円〜950万円", location: "東京（週2日出社）",
  applicationId: "", stage: "interested", closedReason: "", interview: null, nextAction: { text: "応募するか決める", due: day(2) },
};
const draft: AnswerDraft = { points: ["結論：設計から関われる環境を求めている", "前職で移行を担当し、判断から関わる面白さを知った"], script: "設計の判断から関われる環境で働きたいと考え、転職を決めました。", toConfirm: ["退職を決めた直接のきっかけ"] };
const reply: ReplyDraft = { subject: "Re: 一次面接の日程について", body: "架空フードテック株式会社\nご担当者様\n\nお世話になっております。佐藤です。\n面接のご案内をいただき、ありがとうございます。\n［候補日］でお願いできますと幸いです。\n\nよろしくお願いいたします。\n\n佐藤 健", toConfirm: ["面接が可能な日時を3つ"] };
const profile: ProfileDraft = { name: "佐藤 健", headline: "止められないサービスを、止めずに作り替えるモバイルエンジニア", experiences: [{ title: "オフライン予約の同期設計", company: "サンプル予約株式会社", period: "2024年", themes: ["技術的判断"], tech: ["Flutter", "SQLite"], situation: "通信が不安定な場所で予約が重複していた。", action: "端末で識別子を付け、サーバーを正とする同期を設計した。", result: "", reasoning: "", missing: ["重複は何件から何件に減りましたか。"] }] };

/** Answers every task by looking at which schema was requested. */
export class FakeAI implements AI {
  requests: { system: string; prompt: string }[] = [];
  /** Replies to use first, in order. */
  queue: string[] = [];
  connected = true;
  model = "demo-model";
  constructor(private delay = 0, private provider: AiStatus["provider"] = "codex") {}
  async status(): Promise<AiStatus> {
    return { provider: this.provider, ...(this.provider === "claude" && { destination: "Anthropic" }), connected: this.connected, model: this.connected ? this.model : "", models: this.connected ? [{ id: "demo-model", name: "Demo Model" }, { id: "demo-small", name: "Demo Small" }] : [], catalog: this.connected ? "ready" : "disconnected" };
  }
  refresh() { return this.status(); }
  setModel(id: string) { this.model = id || "demo-model"; }
  async ask({ system, prompt, signal }: Parameters<AI["ask"]>[0]) {
    this.requests.push({ system, prompt });
    await sleep(this.delay, undefined, { signal });
    const queued = this.queue.shift();
    if (queued !== undefined) return queued;
    const has = (key: string) => prompt.slice(prompt.lastIndexOf("出力の JSON Schema")).includes(`"${key}"`);
    const turns = prompt.match(/^候補者: /gm)?.length ?? 0;
    const value = has("verdict") ? analysis : has("resumeEdits") ? documents : has("checklist") ? prep : has("headline") && has("phrases") ? feedback
      : has("priorities") ? { ...mockReport, turns: Array.from({ length: (prompt.match(/^\d+\. 面接官: /gm) ?? [""]).length }, () => mockReport.turns[0]) } : has("likelyConcerns") ? debriefReport : has("issues") ? review : has("applicationId") ? intake : has("subject") ? reply : has("experiences") ? profile
      : has("question") ? { question: ["自己紹介をお願いします。", ...prep.questions.map(q => q.question), "最後に、ご質問はありますか。"][turns % 5] } : draft;
    return JSON.stringify(value);
  }
  async login({ onPage, signal }: LoginEvents) { onPage("https://example.com/authorize"); await sleep(4_000, undefined, { signal }); this.connected = true; }
  async close() {}
}

export function demoState(): State {
  const at = iso(-1), answer = (id: string, category: string, question: string, script: string, points: string[], status: string, targetSeconds = 60) => ({ id, category, question, script, points, status, targetSeconds, updatedAt: iso(-5) });
  const input: z.input<typeof State> = {
    version: 2,
    profile: {
      name: "佐藤 健", headline: profile.headline, resumeFile: "職務経歴書_佐藤健.docx", resumeText: resume, resumeUpdatedAt: iso(-6), review: { ...review, at: iso(-6), resolved: [2] },
      conditions: { roles: "モバイルリード、フルスタック", salary: "750万円以上", location: "東京", workStyle: "出社は週1日まで", startDate: "すぐに可能", other: "設計の判断から関われること" },
      coachNotes: "説明が長くなり、結論が遅れやすい。最初の一文で質問に答える。",
    },
    experiences: [
      { ...profile.experiences[0], id: "exp-sync", reasoning: "最後に書いた端末を優先する案は、店舗側の変更を消す恐れがあるため採らなかった。", updatedAt: at },
      { id: "exp-migrate", title: "止めずに進めた Flutter 移行", company: "サンプル予約株式会社", period: "2025年", themes: ["リード", "技術的判断"], tech: ["Flutter", "Kotlin"], situation: "Android と iOS で二重に実装していた。", action: "画面単位の切り替えを設計し、3名で進めた。", result: "移行中も毎月リリースを続けた。", reasoning: "全面的な書き換えは、数か月更新が止まるため避けた。", missing: [], updatedAt: at },
    ],
    answers: [
      answer("ans-intro", "basic", "自己紹介をお願いします。", prep.introduction, ["軸：止められないサービスの設計", "移行とオフライン同期", "応募先との接点"], "ready"),
      answer("ans-leave", "career", "前職を退職した理由を教えてください。", "", ["設計の判断から関わりたい"], "draft", 40),
      answer("ans-fail", "experience", "仕事での失敗と、そこから変えたことを教えてください。", "", [], "draft", 90),
      answer("ans-why", "technical", "なぜ段階的な移行を選んだのですか。", feedback.improved, ["リリースを止めない", "画面単位で戻せる"], "ready"),
      answer("ans-ask", "reverse", "最後に質問はありますか。", "このポジションに、最初の3か月で期待されることは何ですか。", [], "ready", 20),
    ] as z.input<typeof State>["answers"],
    applications: [
      { id: "app-food", company: "架空フードテック株式会社", role: "モバイルエンジニア（リード候補）", stage: "interviewing", channel: "Findy", url: "https://example.com/jobs/1", salary: "700万円〜950万円", location: "東京（週2日出社）", posting, appliedOn: day(-16), analysis: { ...analysis, at: iso(-17) }, documents: { ...documents, at: iso(-17) }, nextAction: { text: "面接官の登壇資料を読む", due: day(0) }, notes: "担当：採用の田中さん（架空）",
        interviews: [
          { id: "int-casual", kind: "casual", at: `${day(-9)}T19:00`, minutes: 45, place: "https://example.com/meet/a", people: "人事", status: "done", result: "passed", debrief: { asked: [{ question: "決済の経験はありますか。", answer: "ないと答えたが、説明が長くなった。", feeling: "bad" }, { question: "移行はどう進めましたか。", answer: "段階移行の話をした。", feeling: "good" }], notes: "チームは5名。", at: iso(-9) }, debriefReport: { ...debriefReport, at: iso(-9) } },
          { id: "int-tech", kind: "technical", at: `${day(2)}T14:00`, minutes: 60, place: "https://example.com/meet/b", people: "モバイルチームのリーダー", prep: { ...prep, at } },
        ], log: [{ at: iso(-17), text: "登録" }, { at: iso(-16), text: "検討中 → 書類選考" }, { at: iso(-10), text: "書類選考 → 面接中" }], createdAt: iso(-17), updatedAt: at },
      { id: "app-clinic", company: "例示クリニックシステムズ株式会社", role: "Flutter エンジニア", stage: "interviewing", channel: "doda", interviews: [{ id: "int-first", kind: "first", at: `${day(-1)}T11:00`, minutes: 60 }], appliedOn: day(-20), log: [], createdAt: iso(-21), updatedAt: at },
      { id: "app-logi", company: "サンプル物流テクノロジー株式会社", role: "フルスタックエンジニア", stage: "applied", channel: "エージェント", appliedOn: day(-12), log: [], createdAt: iso(-13), updatedAt: iso(-12) },
      { id: "app-edu", company: "架空エデュケーション株式会社", role: "テックリード（モバイル／バックエンド）", stage: "interested", channel: "スカウト", posting, analysis: { ...analysis, verdict: "consider", reason: "経験は合いますが、出社の条件が希望と違います。", at }, nextAction: { text: "出社日数を確認する", due: day(-1) }, log: [], createdAt: iso(-3), updatedAt: at },
      { id: "app-map", company: "見本マップ株式会社", role: "Android エンジニア", stage: "interested", posting, log: [], createdAt: iso(-1), updatedAt: at },
      { id: "app-bank", company: "テスト銀行デジタル株式会社", role: "モバイルアプリエンジニア", stage: "closed", closedReason: "rejected", appliedOn: day(-40), log: [], createdAt: iso(-45), updatedAt: iso(-30) },
    ],
    practices: [
      { id: "pra-why", mode: "single", title: "なぜ段階的な移行を選んだのですか。", answerId: "ans-why", turns: [{ question: "なぜ段階的な移行を選んだのですか。", answer: "もともとチームには二つのアプリがあって、いろいろ課題がありまして、それで画面ごとに切り替えることをやらせていただいておりました。", seconds: 96, feedback, at: iso(-4) }, { question: "なぜ段階的な移行を選んだのですか。", answer: "リリースを止めないためです。画面ごとに切り替え、問題があれば戻せるようにしました。", seconds: 48, feedback: { ...feedback, headline: "結論が最初に来ました。次は、移行期間の負担にも一文触れましょう。", scores: { conclusion: "good", specificity: "fair", length: "good", japanese: "good" } }, at: iso(-1) }], createdAt: iso(-4), updatedAt: iso(-1) },
      { id: "pra-intro", mode: "single", title: "自己紹介をお願いします。", answerId: "ans-intro", createdAt: iso(-12), updatedAt: iso(-3), turns: [[-12, 104, "poor", "poor"], [-9, 78, "good", "fair"], [-6, 66, "good", "good"], [-3, 58, "good", "good"]].map(([ago, seconds, conclusion, length]) => ({
        question: "自己紹介をお願いします。", at: iso(ago as number), seconds: seconds as number,
        answer: conclusion === "poor" ? "ええと、最初の会社に入ったのが2017年でして、そこから順番にお話ししますと、いろいろなアプリを担当してきました。" : "佐藤健です。止められないサービスを、止めずに作り替えることを軸に、約9年モバイル開発をしてきました。",
        feedback: { ...feedback, scores: { conclusion: conclusion as "good", specificity: "good" as const, length: length as "good", japanese: "good" as const } },
      })) },
      { id: "pra-mock", mode: "mock", title: "カジュアル面談の模擬", interviewKind: "casual", applicationId: "app-food", plannedTurns: 1, turns: [{ question: "自己紹介をお願いします。", answer: "佐藤です。約9年モバイル開発をしてきました。", seconds: 35 }], report: { ...mockReport, at: iso(-10) }, createdAt: iso(-10), updatedAt: iso(-10) },
    ],
  };
  return State.parse(input);
}
export const emptyState = () => State.parse({ version: 2 });
