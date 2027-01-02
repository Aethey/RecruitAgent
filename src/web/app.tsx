// Shell: navigation, routing, dialogs and the status line.
import { useEffect, useRef } from "preact/hooks";
import { CaptureDialog, ManualDialog } from "./capture.tsx";
import { ConnectDialog } from "./connect.tsx";
import { PlayerBar } from "./player.tsx";
import { VoiceDialog } from "./voice-settings.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { AnswersPage } from "./pages/answers-page.tsx";
import { ApplicationPage } from "./pages/application-page.tsx";
import { ApplicationsPage } from "./pages/applications-page.tsx";
import { MePage } from "./pages/me-page.tsx";
import { MethodPage } from "./pages/method-page.tsx";
import { PacksPage } from "./pages/packs-page.tsx";
import { PracticePage } from "./pages/practice-page.tsx";
import { PracticeSession } from "./pages/practice-session.tsx";
import { StartPractice } from "./pages/start-practice.tsx";
import { TodayPage } from "./pages/today-page.tsx";
import { useRoute, type Route } from "./route.ts";
import { load, openDialog, refresh, useStore, useTask } from "./store.ts";

const PLACES: { href: string; label: string; icon: IconName; match: string }[] = [
  { href: "#/", label: "今日", icon: "today", match: "" },
  { href: "#/applications", label: "応募", icon: "applications", match: "applications" },
  { href: "#/practice", label: "練習", icon: "practice", match: "practice" },
  { href: "#/answers", label: "回答帳", icon: "answers", match: "answers" },
  { href: "#/me", label: "マイ情報", icon: "me", match: "me" },
];
function page({ parts: [place, id, tab, sub], query }: Route) {
  if (!place) return <TodayPage />;
  if (place === "applications") return id ? <ApplicationPage key={id} id={id} tab={tab ?? ""} sub={sub ?? ""} query={query} /> : <ApplicationsPage />;
  if (place === "practice") return id === "method" ? <MethodPage /> : id === "packs" ? <PacksPage /> : id === "start" ? <StartPractice key={query.toString()} query={query} /> : id ? <PracticeSession key={id} id={id} recall={query.has("recall")} /> : <PracticePage key={query.toString()} query={query} />;
  if (place === "answers") return id === "experiences" ? <AnswersPage tab="experiences" id={tab ?? ""} /> : <AnswersPage tab="answers" id={id ?? ""} />;
  if (place === "me") return <MePage query={query} />;
  return <div class="page"><h1>ページが見つかりません</h1><p><a href="#/">今日へ戻る</a></p></div>;
}

export function App() {
  const store = useStore();
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  const traversed = useRef(false);
  const first = useRef(true);
  const place = route.parts[0] ?? "";
  const focused = place === "practice" && Boolean(route.parts[1]) && !["method", "packs"].includes(route.parts[1]!);
  const loaded = Boolean(store.state);

  // Following a link starts at the top; back and forward keep the browser's position.
  useEffect(() => {
    const navigation = (window as { navigation?: EventTarget }).navigation;
    const listen = (event: Event) => { traversed.current = (event as Event & { navigationType?: string }).navigationType === "traverse"; };
    navigation?.addEventListener("navigate", listen);
    return () => navigation?.removeEventListener("navigate", listen);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    document.title = `${document.querySelector("h1")?.textContent || "今日"} | RecruitAgent`;
    if (first.current) { first.current = false; return; }
    if (!traversed.current) scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route.parts.slice(0, 2).join("/"), loaded]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) { event.preventDefault(); openDialog("capture"); }
    };
    // Another window may have changed the data meanwhile.
    const back = () => { if (document.visibilityState === "visible") void refresh().catch(() => undefined); };
    addEventListener("keydown", key);
    document.addEventListener("visibilitychange", back);
    return () => { removeEventListener("keydown", key); document.removeEventListener("visibilitychange", back); };
  }, []);

  return <>
    <a class="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>本文へ</a>
    <div class={focused ? "shell focused" : "shell"}>
      {!focused && <header class="side">
        <a class="brand" href="#/">RecruitAgent</a>
        <nav aria-label="メイン">
          {PLACES.map((item) => <a key={item.href} href={item.href} aria-current={item.match === place ? "page" : undefined}><Icon name={item.icon} />{item.label}</a>)}
        </nav>
        <AiLine />
        <CaptureButton />
      </header>}
      <main id="main" ref={main} tabIndex={-1}>
        {loaded ? page(route) : store.loadError
          ? <div class="page load-error" role="alert"><h1>読み込めませんでした</h1><p class="lead">{store.loadError}</p><button type="button" class="primary" onClick={() => void load()}>もう一度読み込む</button></div>
          : <p class="loading" role="status">読み込んでいます</p>}
      </main>
    </div>
    <PlayerBar />
    {loaded && store.dialog === "capture" && <CaptureDialog />}
    {loaded && store.dialog === "manual" && <ManualDialog />}
    {loaded && store.dialog === "connect" && <ConnectDialog />}
    {loaded && store.dialog === "voice" && <VoiceDialog />}
    <div class="toast-area" role="status" aria-live="polite">{store.toast && <p class={`toast ${store.toast.tone}`}>{store.toast.text}</p>}</div>
  </>;
}
function CaptureButton() {
  const task = useTask("intake", { text: "" });
  const label = task?.status === "running" ? "読み取り中" : task?.status === "done" ? "読み取りを確認" : "貼り付けて登録";
  return (
    <button type="button" class={task?.status === "done" ? "capture-button waiting" : "capture-button"} onClick={() => openDialog("capture")} aria-keyshortcuts="Meta+K Control+K">
      <Icon name="plus" size={18} /><span>{label}</span><kbd>{/Mac/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}
function AiLine() {
  const { ai, tasks } = useStore();
  const running = Object.values(tasks).filter((task) => task.status === "running").length;
  return (
    <div class="ai-line">
      {ai && !ai.connected
        ? <button type="button" class="quiet" onClick={() => openDialog("connect")}><Icon name="alert" size={18} />AIは未接続です</button>
        : running > 0 && <p role="status">AIが{running}件作業中です</p>}
    </div>
  );
}
