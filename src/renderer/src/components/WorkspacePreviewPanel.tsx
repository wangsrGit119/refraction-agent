import { useEffect, useMemo, useState } from "react";
import DocViewer, { DocViewerRenderers, HTMLRenderer, MSDocRenderer } from "@cyntler/react-doc-viewer";
import "@cyntler/react-doc-viewer/dist/index.css";
import type { WorkspaceFileEntry, WorkspaceFilePreview } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";

const renderers = DocViewerRenderers.filter((renderer) => renderer !== MSDocRenderer && renderer !== HTMLRenderer);

export function WorkspacePreviewPanel({ width }: { width: number }) {
  const workspace = useStore((s) => s.workspace);
  const selectedFile = useStore((s) => s.workspacePreviewFile);
  const selectFile = useStore((s) => s.selectWorkspacePreviewFile);
  const close = useStore((s) => s.closeWorkspacePreview);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const [directory, setDirectory] = useState(".");
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>([]);
  const [preview, setPreview] = useState<WorkspaceFilePreview | null>(null);
  const [listing, setListing] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [opening, setOpening] = useState(false);
  const htmlPreview = !!preview && /\.html?$/i.test(preview.name);

  useEffect(() => {
    setDirectory(".");
  }, [workspace]);

  useEffect(() => {
    let current = true;
    if (navigationBusy) {
      setListing(true);
      setEntries([]);
      setError("");
      return () => { current = false; };
    }
    setListing(true);
    setEntries([]);
    setError("");
    void window.refractionAgent.invoke({ type: "workspace.files.list", path: directory })
      .then((result) => {
        if (!current) return;
        const data = result as { entries: WorkspaceFileEntry[]; error?: string };
        setEntries(data.entries);
        setError(data.error ?? "");
      })
      .catch((err: unknown) => { if (current) { setEntries([]); setError(err instanceof Error ? err.message : String(err)); } })
      .finally(() => { if (current) setListing(false); });
    return () => { current = false; };
  }, [workspace, directory, refreshKey, navigationBusy]);

  useEffect(() => {
    let current = true;
    if (!selectedFile) {
      setPreview(null);
      setReading(false);
      return () => { current = false; };
    }
    setReading(true);
    setError("");
    void window.refractionAgent.invoke({ type: "workspace.file.read", path: selectedFile })
      .then((result) => { if (current) setPreview(result as WorkspaceFilePreview); })
      .catch((err: unknown) => { if (current) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (current) setReading(false); });
    return () => { current = false; };
  }, [workspace, selectedFile]);

  const documents = useMemo(() => preview?.dataUrl ? [{
    uri: preview.dataUrl,
    fileName: preview.name,
    fileType: extension(preview.name),
  }] : [], [preview]);
  const config = useMemo(() => ({
    header: { disableHeader: true },
    noRenderer: { overrideComponent: () => <div className="workspace-preview-empty">此格式没有内置预览。<OpenFileButton path={selectedFile} onBusy={setOpening} onError={setError} opening={opening} /></div> },
  }), [selectedFile, opening]);

  function goBack() {
    if (selectedFile) {
      const parent = selectedFile.includes("/") ? selectedFile.slice(0, selectedFile.lastIndexOf("/")) : ".";
      setDirectory(parent || ".");
      selectFile(null);
      return;
    }
    if (directory !== ".") {
      const parent = directory.includes("/") ? directory.slice(0, directory.lastIndexOf("/")) : ".";
      setDirectory(parent || ".");
    }
  }

  return (
    <aside className="workspace-preview" style={{ flexBasis: `${width}px` }} aria-label="工作区文件预览">
      <header className="workspace-preview-head">
        <div className="workspace-preview-title"><Icon name="folder" size={16} /><strong>工作区文件</strong></div>
        <div className="workspace-preview-actions">
          <button className="icon-button" onClick={goBack} disabled={!selectedFile && directory === "."} title={selectedFile ? "返回文件列表" : "上一级文件夹"} aria-label={selectedFile ? "返回文件列表" : "上一级文件夹"}><Icon name="back" size={15} /></button>
          <button className="icon-button" onClick={() => setRefreshKey((value) => value + 1)} disabled={listing || !!selectedFile} title="刷新" aria-label="刷新文件列表"><Icon name="refresh" size={14} /></button>
          <button className="icon-button" onClick={close} title="关闭预览" aria-label="关闭预览"><Icon name="close" size={15} /></button>
        </div>
        <div className="workspace-preview-path" title={workspace}>{workspace}</div>
      </header>

      {selectedFile ? <>
        <div className="workspace-preview-file-title"><Icon name="file" size={15} /><span title={preview?.path ?? selectedFile}>{preview?.path ?? selectedFile}</span></div>
        <div className="workspace-preview-content">
          {reading && <div className="workspace-preview-empty">正在读取…</div>}
          {!reading && error && <div className="workspace-preview-empty error-text">{error}</div>}
          {!reading && preview?.kind === "unsupported" && <div className="workspace-preview-empty">{preview.message}<OpenFileButton path={selectedFile} onBusy={setOpening} onError={setError} opening={opening} /></div>}
          {!reading && preview?.kind === "document" && htmlPreview && <OfflineHtmlPreview dataUrl={preview.dataUrl!} name={preview.name} />}
          {!reading && preview?.kind === "document" && !htmlPreview && documents.length > 0 && <DocViewer className="workspace-doc-viewer" style={{ width: "100%", height: "100%" }} documents={documents} pluginRenderers={renderers} config={config} />}
        </div>
      </> : <>
        <div className="workspace-preview-directory" title={directory === "." ? workspace : directory}>{directory === "." ? "当前工作区" : directory}</div>
        <div className="workspace-preview-list">
          {listing && <div className="workspace-preview-empty">正在读取文件夹…</div>}
          {!listing && error && <div className="workspace-preview-empty error-text">{error}</div>}
          {!listing && !error && entries.length === 0 && <div className="workspace-preview-empty">这个文件夹是空的</div>}
          {!listing && entries.map((entry) => <button key={entry.path} className="workspace-preview-entry" onClick={() => entry.kind === "directory" ? setDirectory(entry.path) : selectFile(entry.path)}>
            <Icon name={entry.kind === "directory" ? "folder" : "file"} size={15} />
            <span title={entry.name}>{entry.name}</span>
            {entry.kind === "file" && <small>{formatSize(entry.size)}</small>}
            {entry.kind === "directory" && <Icon name="chevron" size={13} />}
          </button>)}
        </div>
      </>}
    </aside>
  );
}

export function OfflineHtmlPreview({ dataUrl, name }: { dataUrl: string; name: string }) {
  const srcDoc = useMemo(() => prepareOfflineHtml(dataUrl), [dataUrl]);
  return <iframe
    key={name}
    id="workspace-html-preview"
    className="workspace-html-preview"
    title={name}
    srcDoc={srcDoc}
    sandbox="allow-scripts"
    referrerPolicy="no-referrer"
  />;
}

function prepareOfflineHtml(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("HTML 文件内容无效");
  const encoded = dataUrl.slice(comma + 1);
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  const html = new TextDecoder("utf-8").decode(bytes);
  const head = `
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob: data:; style-src 'unsafe-inline' blob: data:; img-src blob: data:; font-src blob: data:; media-src blob: data:; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'">
    <style id="refraction-agent-adaptive-html">
      *, *::before, *::after { box-sizing: border-box !important; max-width: 100% !important; }
      html, body { width: 100% !important; min-width: 0 !important; max-width: none !important; height: 100% !important; min-height: 100% !important; margin: 0 !important; }
      body { overflow-x: hidden !important; }
    </style>`;
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (tag) => `${tag}${head}`);
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (tag) => `${tag}<head>${head}</head>`);
  return `<!doctype html><html><head>${head}</head><body>${html}</body></html>`;
}

function OpenFileButton({ path, onBusy, onError, opening }: { path: string | null; onBusy: (busy: boolean) => void; onError: (error: string) => void; opening: boolean }) {
  if (!path) return null;
  return <button className="soft-button workspace-open-file" disabled={opening} onClick={() => {
    onBusy(true);
    void window.refractionAgent.invoke({ type: "workspace.file.open", path })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : String(err)))
      .finally(() => onBusy(false));
  }}>{opening ? "正在打开…" : "用系统应用打开"}</button>;
}

function extension(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ext === "md" ? "txt" : ext;
}

function formatSize(size: number): string {
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}
