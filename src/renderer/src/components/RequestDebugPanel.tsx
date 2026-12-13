import { useMemo, useState } from "react";
import type { RequestDebugEntry } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";

export function RequestDebugPanel() {
  const { enabled, entries, limit, logFile, writeError } = useStore((s) => s.requestDebug);
  const setEnabled = useStore((s) => s.setRequestDebug);
  const clear = useStore((s) => s.clearRequestDebug);
  const openFolder = useStore((s) => s.openRequestLogFolder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requests = useMemo(() => {
    const groups = new Map<string, RequestDebugEntry[]>();
    for (const entry of entries) {
      const group = groups.get(entry.id) ?? [];
      group.push(entry);
      groups.set(entry.id, group);
    }
    return [...groups.entries()].reverse();
  }, [entries]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  return (
    <section className="logs-page">
      <header className="page-head">
        <div><div className="eyebrow">DEVELOPER TOOLS</div><h1>请求日志</h1><p>检查模型请求、服务端响应和连接错误。</p></div>
        <div className="page-actions">
          <button className="soft-button" disabled={busy} onClick={() => void run(openFolder)}><Icon name="folder" size={16} /> 打开日志文件夹</button>
          <button className="soft-button" disabled={busy || entries.length === 0} onClick={() => void run(clear)}><Icon name="close" size={15} /> 清空</button>
        </div>
      </header>

      <div className={`logging-card ${enabled ? "on" : ""}`}>
        <span className="logging-icon"><Icon name="logs" size={20} /></span>
        <span className="logging-copy"><strong>{enabled ? "正在记录模型请求" : "请求日志已关闭"}</strong><span>开启后日志会追加到本机文件，最多保留 5 MB × 3 个轮转文件。</span></span>
        <label className="switch" aria-label="启用请求日志"><input type="checkbox" checked={enabled} disabled={busy} onChange={(event) => void run(() => setEnabled(event.target.checked))} /><span /></label>
      </div>
      {logFile && <div className="log-file-path"><span>日志文件</span><code>{logFile}</code></div>}
      {writeError && <div role="alert" className="banner error inline">{writeError}</div>}
      {error && <div role="alert" className="banner error inline">{error}</div>}

      <div className="logs-section-head"><div><h2>最近请求</h2><span>{entries.length} 条已载入 · 当前进程最多显示 {limit} 条</span></div><span className={`log-status ${enabled ? "active" : ""}`}><i />{enabled ? "实时记录中" : "未记录"}</span></div>
      <div className="request-debug-list logs-list" aria-label="请求日志">
        {requests.length === 0 ? (
          <div className="logs-empty"><span className="logs-empty-icon"><Icon name="logs" size={24} /></span><strong>{enabled ? "等待下一次模型请求" : "开启请求日志开始记录"}</strong><span>{enabled ? "发送一条消息后，请求详情会出现在这里。" : "日志只记录开启之后的新请求。"}</span></div>
        ) : requests.map(([id, events]) => {
          const prepared = events.find((entry) => entry.phase === "prepare");
          const sent = events.filter((entry) => entry.phase === "send").at(-1);
          const result = events.filter((entry) => (entry.phase === "response" || entry.phase === "error") && (!sent || entry.attempt === sent.attempt)).at(-1);
          const failed = result?.phase === "error" || result?.ok === false;
          return <details key={id} className={`request-debug-item ${failed ? "failed" : ""}`}>
            <summary><span className="request-debug-title"><time>{new Date(events[0].ts).toLocaleTimeString()}</time><strong>{String(prepared?.model ?? id.slice(0, 8))}</strong><span className="muted">{String(prepared?.provider ?? "")}</span></span><span className="request-debug-status">{result?.phase === "error" ? String(result.code ?? result.name ?? "请求失败") : result ? `HTTP ${result.status} · ${result.headersMs} ms` : sent ? "等待响应头…" : "准备请求…"}</span></summary>
            <div className="request-debug-url">{String(sent?.url ?? prepared?.baseUrl ?? "")}</div><pre>{JSON.stringify(events, null, 2)}</pre>
          </details>;
        })}
      </div>
      <div className="logs-privacy"><Icon name="shield" size={14} /><span>日志不包含 API Key、请求头或聊天正文。响应耗时为收到响应头的时间；WebSocket 请求和模型探测不会记录。</span></div>
    </section>
  );
}
