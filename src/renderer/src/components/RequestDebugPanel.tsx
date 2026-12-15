import { useMemo, useState } from "react";
import type { RequestDebugEntry } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { currentUiLanguage, t } from "../i18n";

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
        <div><div className="eyebrow">{t("开发与诊断", "DEVELOPER TOOLS")}</div><h1>{t("请求日志", "Request logs")}</h1><p>{t("检查模型请求、服务端响应和连接错误。", "Inspect model requests, server responses, and connection errors.")}</p></div>
        <div className="page-actions">
          <button className="soft-button" disabled={busy} onClick={() => void run(openFolder)}><Icon name="folder" size={16} /> {t("打开日志文件夹", "Open log folder")}</button>
          <button className="soft-button" disabled={busy || entries.length === 0} onClick={() => void run(clear)}><Icon name="close" size={15} /> {t("清空", "Clear")}</button>
        </div>
      </header>

      <div className={`logging-card ${enabled ? "on" : ""}`}>
        <span className="logging-icon"><Icon name="logs" size={20} /></span>
        <span className="logging-copy"><strong>{enabled ? t("正在记录模型请求", "Recording model requests") : t("请求日志已关闭", "Request logging is off")}</strong><span>{t("开启后日志会追加到本机文件，最多保留 5 MB × 3 个轮转文件。", "Logs are appended to a local file, with up to three 5 MB files retained.")}</span></span>
        <label className="switch" aria-label={t("启用请求日志", "Enable request logs")}><input type="checkbox" checked={enabled} disabled={busy} onChange={(event) => void run(() => setEnabled(event.target.checked))} /><span /></label>
      </div>
      {logFile && <div className="log-file-path"><span>{t("日志文件", "Log file")}</span><code>{logFile}</code></div>}
      {writeError && <div role="alert" className="banner error inline">{t(writeError)}</div>}
      {error && <div role="alert" className="banner error inline">{t(error)}</div>}

      <div className="logs-section-head"><div><h2>{t("最近请求", "Recent requests")}</h2><span>{t(`${entries.length} 条已载入 · 当前进程最多显示 ${limit} 条`, `${entries.length} loaded · Showing up to ${limit} in this session`)}</span></div><span className={`log-status ${enabled ? "active" : ""}`}><i />{enabled ? t("实时记录中", "Recording") : t("未记录", "Not recording")}</span></div>
      <div className="request-debug-list logs-list" aria-label={t("请求日志", "Request logs")}>
        {requests.length === 0 ? (
          <div className="logs-empty"><span className="logs-empty-icon"><Icon name="logs" size={24} /></span><strong>{enabled ? t("等待下一次模型请求", "Waiting for the next model request") : t("开启请求日志开始记录", "Enable request logs to start recording")}</strong><span>{enabled ? t("发送一条消息后，请求详情会出现在这里。", "Request details will appear here after you send a message.") : t("日志只记录开启之后的新请求。", "Only new requests are recorded after logging is enabled.")}</span></div>
        ) : requests.map(([id, events]) => {
          const prepared = events.find((entry) => entry.phase === "prepare");
          const sent = events.filter((entry) => entry.phase === "send").at(-1);
          const result = events.filter((entry) => (entry.phase === "response" || entry.phase === "error") && (!sent || entry.attempt === sent.attempt)).at(-1);
          const failed = result?.phase === "error" || result?.ok === false;
          return <details key={id} className={`request-debug-item ${failed ? "failed" : ""}`}>
            <summary><span className="request-debug-title"><time>{new Date(events[0].ts).toLocaleTimeString(currentUiLanguage() === "en" ? "en-US" : "zh-CN")}</time><strong>{String(prepared?.model ?? id.slice(0, 8))}</strong><span className="muted">{String(prepared?.provider ?? "")}</span></span><span className="request-debug-status">{result?.phase === "error" ? String(result.code ?? result.name ?? t("请求失败", "Request failed")) : result ? `HTTP ${result.status} · ${result.headersMs} ms` : sent ? t("等待响应头…", "Waiting for response headers…") : t("准备请求…", "Preparing request…")}</span></summary>
            <div className="request-debug-url">{String(sent?.url ?? prepared?.baseUrl ?? "")}</div><pre>{JSON.stringify(events, null, 2)}</pre>
          </details>;
        })}
      </div>
      <div className="logs-privacy"><Icon name="shield" size={14} /><span>{t("日志不包含 API Key、请求头或聊天正文。响应耗时为收到响应头的时间；WebSocket 请求和模型探测不会记录。", "Logs exclude API keys, request headers, and chat content. Response time measures when headers arrive. WebSocket requests and model discovery are not recorded.")}</span></div>
    </section>
  );
}
