// AI sign-in. The server holds the credentials; the browser only shows the steps.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { AI_PROVIDERS, type AiProvider, type AiStatus, type LoginView } from "../shared/model.ts";
import { api } from "./api.ts";
import { loadAi, message, notify, openDialog, quick, useAppState, useStore } from "./store.ts";
import { Choice, CopyButton, Dialog, ErrorText, ExternalLink, Mark, optionsOf, TextField } from "./ui.tsx";

/** Which AI to use, and then either how to connect it or `children`. */
export function AiConnection({ onDone, children }: { onDone?: () => void; children?: (ai: AiStatus) => ComponentChildren }) {
  const { settings: { provider } } = useAppState();
  const { ai } = useStore();
  const choose = (next: AiProvider) => void quick(() => api.saveSettings({ provider: next }), `${AI_PROVIDERS[next]}を使います`).then(() => loadAi());
  return (
    <div class="connect">
      <Choice legend="使うAI" value={provider} onValue={choose} options={optionsOf(AI_PROVIDERS) as { value: AiProvider; label: string }[]} />
      {ai?.provider !== provider ? <p class="muted">接続を確認しています。<button type="button" class="quiet" onClick={() => void loadAi()}>もう一度確認</button></p>
        : ai.connected ? <>
          <Mark name="check" tone="good" label="接続済み" />
          {ai.destination && <p>AIに頼んだときの内容は、Claude Codeの設定にしたがって<strong>{ai.destination}</strong>に送られます。</p>}
          {children?.(ai)}
        </>
        : provider === "claude" ? <ClaudeCodeSteps reason={ai.reason} /> : <CodexLogin onDone={onDone} />}
    </div>
  );
}
function ClaudeCodeSteps({ reason }: { reason?: string }) {
  const [busy, setBusy] = useState(false);
  return <>
    <p>このパソコンのClaude Codeを使います。サインインと送信先は、Claude Codeの設定にしたがいます。AIに頼んだときだけ、必要な内容が送られます。</p>
    {reason && <ErrorText text={reason} />}
    <div class="actions"><button type="button" class="primary" disabled={busy} onClick={() => { setBusy(true); void loadAi(api.refreshAi).finally(() => setBusy(false)); }}>{busy ? "確かめています" : "もう一度確かめる"}</button></div>
  </>;
}
function CodexLogin({ onDone }: { onDone?: () => void }) {
  const [login, setLogin] = useState<LoginView | null>(null);
  const [callback, setCallback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef("");

  const run = async (call: () => Promise<LoginView>) => {
    setBusy(true); setError("");
    try { const view = await call(); active.current = view.status === "pending" ? view.id : ""; setLogin(view); }
    catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (login?.status !== "pending") {
      active.current = "";
      if (login?.status === "done") void loadAi().then(() => { notify("AIを接続しました"); onDone?.(); });
      return;
    }
    const timer = setTimeout(async () => {
      try { const view = await api.login(login.id); setError(""); setLogin((now) => now?.id === view.id ? view : now); }
      catch (reason) { setError(message(reason)); setLogin((now) => now && { ...now }); }
    }, 1_000);
    return () => clearTimeout(timer);
  }, [login]);
  useEffect(() => () => { if (active.current) void api.cancelLogin(active.current).catch(() => undefined); }, []);

  if (login?.status === "pending") return (
    <div class="connect">
      <ol class="steps">
        <li>{login.url ? <ExternalLink url={login.url}>サインインのページを開く</ExternalLink> : "サインインのページを用意しています"}</li>
        {login.code && <li><span>表示された画面でこのコードを入力する</span><span class="login-code">{login.code}</span><CopyButton text={login.code} /></li>}
        <li>サインインが終わったら、この画面に戻る</li>
      </ol>
      {login.needsCallback && <form onSubmit={(e) => { e.preventDefault(); void run(() => api.answerLogin(login.id, callback.trim())); }}>
        <TextField label="自動で戻らないとき" hint="サインイン後に開いたページのURLを、ここに貼り付けてください。" value={callback} onValue={setCallback} maxLength={4000} />
        <button type="submit" disabled={!callback.trim() || busy}>続ける</button>
      </form>}
      <p class="note" role="status">{login.message || "サインインの完了を待っています。"}</p>
      <ErrorText text={error} />
      <button type="button" class="quiet" onClick={() => void run(() => api.cancelLogin(login.id))}>やめる</button>
    </div>
  );
  return (
    <div class="connect">
      <p>お使いのChatGPTアカウントでサインインすると、求人の読み取り、書類の下書き、回答へのフィードバックが使えます。AIに頼んだときだけ、必要な内容が送られます。</p>
      {login?.status === "error" && <ErrorText text={login.message || "サインインできませんでした。"} />}
      <ErrorText text={error} />
      <div class="actions"><button type="button" class="primary" disabled={busy || login?.status === "done"} onClick={() => void run(api.startLogin)}>{login?.status === "error" ? "もう一度サインインする" : "サインインを始める"}</button></div>
    </div>
  );
}
export function ConnectDialog() {
  const close = () => openDialog(null);
  return <Dialog title="AIを接続する" onClose={close}><AiConnection onDone={close} /></Dialog>;
}
