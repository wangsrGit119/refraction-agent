import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import type { WorkspaceFileEntry, WorkspaceFilePreview } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

export function LibraryPanel() {
  const openLibraryFolder = useStore((state) => state.openLibraryFolder);
  const [directory, setDirectory] = useState(".");
  const [libraryRoot, setLibraryRoot] = useState("");
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>([]);
  const [selected, setSelected] = useState<WorkspaceFilePreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    void window.refractionAgent.invoke({ type: "library.files.list", path: directory })
      .then((result) => {
        if (!current) return;
        const data = result as { entries: WorkspaceFileEntry[]; error?: string; root?: string };
        setEntries(data.entries);
        setError(data.error ?? "");
        setLibraryRoot(data.root ?? "");
      })
      .catch((reason: unknown) => { if (current) { setEntries([]); setError(reason instanceof Error ? reason.message : String(reason)); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [directory, refresh]);

  async function openEntry(entry: WorkspaceFileEntry) {
    if (entry.kind === "directory") {
      setDirectory(entry.path);
      setSelected(null);
      return;
    }
    setError("");
    try {
      setSelected(await window.refractionAgent.invoke({ type: "library.file.read", path: entry.path }) as WorkspaceFilePreview);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  function goUp() {
    if (selected) { setSelected(null); return; }
    const parent = directory.includes("/") ? directory.slice(0, directory.lastIndexOf("/")) : ".";
    if (directory !== ".") setDirectory(parent || ".");
  }

  const markdown = selected?.dataUrl ? decodeDataUrl(selected.dataUrl) : "";

  return <section className="settings-page library-page">
    <div className="settings-page-inner library-page-inner">
      <header className="settings-page-head library-page-head">
        <div>
          <div className="library-eyebrow"><Icon name="library" size={15} />{t("本机资料")}</div>
          <h1>{t("资料库")}</h1>
          <p>{t("把对话中想留存的内容整理起来，按日期和类别归档。资料在本机的所有工作区通用。", "Keep useful answers organized by date and category. Your library is shared across workspaces on this device.")}</p>
        </div>
        <div className="page-actions">
          <button className="soft-button" onClick={() => void openLibraryFolder()}><Icon name="folder" size={14} />{t("打开资料库目录")}</button>
          <button className="soft-button" onClick={() => setRefresh((value) => value + 1)} disabled={loading || !!selected}><Icon name="refresh" size={14} />{t("刷新")}</button>
        </div>
      </header>
      <div className="library-location"><Icon name="folder" size={15} /><span title={`${libraryRoot}${directory === "." ? "" : `/${directory}`}`}>{directory === "." ? t("本机资料库") : directory.replaceAll("/", " / ")}</span><small>{t("Markdown 文件")}</small></div>
      <div className="library-browser">
        <div className="library-list">
          <div className="library-list-head">
            <button className="icon-button" onClick={goUp} disabled={directory === "." && !selected} aria-label={t("返回上一级")} title={t("返回上一级")}><Icon name="back" size={15} /></button>
            <strong>{selected ? selected.name : directory === "." ? t("资料库") : directory.split("/").at(-1)}</strong>
            {!selected && <small>{entries.length}</small>}
          </div>
          {!selected && loading && <div className="library-empty">{t("正在读取文件夹…")}</div>}
          {!selected && !loading && !error && entries.length === 0 && <div className="library-empty library-empty-welcome"><span className="library-empty-icon"><Icon name="library" size={22} /></span><strong>{t("资料库还没有内容")}</strong><p>{t("在对话中说“把这段整理进资料库”，智能体会按日期和类别保存为 Markdown。", "Ask in chat to save something to your library. Your agent will file it as Markdown by date and category.")}</p></div>}
          {!selected && !loading && error && <div className="library-empty error-text">{t(error)}</div>}
          {!selected && !loading && entries.map((entry) => <button key={entry.path} className="library-entry" onClick={() => void openEntry(entry)}>
            <span className={`library-entry-icon ${entry.kind}`}><Icon name={entry.kind === "directory" ? "folder" : "file"} size={16} /></span>
            <span className="library-entry-name"><strong>{entry.name}</strong><small>{entry.kind === "directory" ? t("类别") : formatSize(entry.size)}</small></span>
            {entry.kind === "directory" && <Icon name="chevron" size={14} />}
          </button>)}
        </div>
        <article className="library-document">
          {selected ? <>
            <div className="library-document-head"><Icon name="file" size={16} /><strong>{selected.name}</strong><small>{selected.path}</small></div>
            {selected.kind === "document" && /\.md$/i.test(selected.name)
              ? <div className="library-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{markdown}</ReactMarkdown></div>
              : <div className="library-empty">{selected.message ? t(selected.message) : t("暂不支持预览此文件")}</div>}
          </> : <div className="library-document-empty"><Icon name="file" size={22} /><span>{t("选择一篇资料查看内容")}</span></div>}
        </article>
      </div>
      <div className="library-footnote"><Icon name="shield" size={13} />{t("资料只保存在系统文稿目录的“折光/资料库”中，格式为可迁移的 Markdown 文件。", "Library entries are portable Markdown files stored in Documents/折光/资料库.")}</div>
    </div>
  </section>;
}

function decodeDataUrl(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return "";
  try { return new TextDecoder().decode(Uint8Array.from(atob(dataUrl.slice(comma + 1)), (character) => character.charCodeAt(0))); }
  catch { return ""; }
}

function formatSize(size: number): string {
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}
