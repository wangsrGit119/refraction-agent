import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import DocViewer, { DocViewerRenderers, HTMLRenderer, MSDocRenderer, PDFRenderer } from "@cyntler/react-doc-viewer";
import "@cyntler/react-doc-viewer/dist/index.css";
import { Document as PdfDocument, Page as PdfPage, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { CommandSchema, type WorkspaceFileEntry, type WorkspaceFilePreview } from "@shared/ipc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { dashboardDataScript } from "../dashboard-data-bridge";
import { t } from "../i18n";

// PDF files use the local react-pdf renderer below. Keep the doc-viewer PDF
// renderer out of the fallback list because it loads its worker from unpkg.
const renderers = DocViewerRenderers.filter((renderer) => renderer !== MSDocRenderer && renderer !== HTMLRenderer && renderer !== PDFRenderer);
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
// Keep this object stable. react-pdf treats a changed options identity as a
// new PDF load and destroys the previous worker task, which interrupts text
// extraction while pages are being laid out.
const pdfDocumentOptions = { isEvalSupported: false };

export function WorkspacePreviewPanel({ width }: { width: number }) {
  const workspace = useStore((s) => s.workspace);
  const selectedFile = useStore((s) => s.workspacePreviewFile);
  const selectedFileWorkspace = useStore((s) => s.workspacePreviewFileWorkspace);
  const selectFile = useStore((s) => s.selectWorkspacePreviewFile);
  const close = useStore((s) => s.closeWorkspacePreview);
  const navigationBusy = useStore((s) => s.navigationBusy);
  const language = useStore((s) => s.language);
  const [directory, setDirectory] = useState(".");
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>([]);
  const [preview, setPreview] = useState<WorkspaceFilePreview | null>(null);
  const [listing, setListing] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [opening, setOpening] = useState(false);
  const htmlPreview = !!preview && /\.html?$/i.test(preview.name);
  const markdownPreview = !!preview && /\.md$/i.test(preview.name);
  const pdfPreview = !!preview && /\.pdf$/i.test(preview.name);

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
    setPreview(null);
    setReading(true);
    setError("");
    void window.refractionAgent.invoke({ type: "workspace.file.read", path: selectedFile, workspace: selectedFileWorkspace ?? workspace })
      .then((result) => { if (current) setPreview(result as WorkspaceFilePreview); })
      .catch((err: unknown) => { if (current) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (current) setReading(false); });
    return () => { current = false; };
  }, [workspace, selectedFile, selectedFileWorkspace]);

  const documents = useMemo(() => preview?.dataUrl ? [{
    uri: preview.dataUrl,
    fileName: preview.name,
    fileType: extension(preview.name),
  }] : [], [preview]);
  const config = useMemo(() => ({
    header: { disableHeader: true },
    loadingRenderer: { overrideComponent: () => <div className="workspace-preview-empty">{t("正在读取…", "Reading…")}</div> },
    noRenderer: { overrideComponent: () => <div className="workspace-preview-empty">{t("此格式没有内置预览。")}<OpenFileButton path={selectedFile} onBusy={setOpening} onError={setError} opening={opening} /></div> },
  }), [selectedFile, opening, language]);

  function goBack() {
    if (selectedFile) {
      selectFile(null);
      return;
    }
    if (directory !== ".") {
      const parent = directory.includes("/") ? directory.slice(0, directory.lastIndexOf("/")) : ".";
      setDirectory(parent || ".");
    }
  }

  return (
    <aside className="workspace-preview" style={{ flexBasis: `${width}px` }} aria-label={t("工作区文件预览")}>
      <header className="workspace-preview-head">
        <div className="workspace-preview-title"><Icon name="folder" size={16} /><strong>{t("工作区文件")}</strong></div>
        <div className="workspace-preview-actions">
          <button className="icon-button" onClick={goBack} disabled={!selectedFile && directory === "."} title={selectedFile ? t("返回文件列表") : t("上一级文件夹")} aria-label={selectedFile ? t("返回文件列表") : t("上一级文件夹")}><Icon name="back" size={15} /></button>
          <button className="icon-button" onClick={() => setRefreshKey((value) => value + 1)} disabled={listing || !!selectedFile} title={t("刷新")} aria-label={t("刷新文件列表")}><Icon name="refresh" size={14} /></button>
          <button className="icon-button" onClick={close} title={t("关闭预览")} aria-label={t("关闭预览")}><Icon name="close" size={15} /></button>
        </div>
        <div className="workspace-preview-path" title={workspace}>{workspace}</div>
      </header>

      {selectedFile ? <>
        <div className="workspace-preview-file-title"><Icon name="file" size={15} /><span title={preview?.path ?? selectedFile}>{preview?.path ?? selectedFile}</span></div>
        <div className="workspace-preview-content">
          {reading && <div className="workspace-preview-empty">{t("正在读取…", "Reading…")}</div>}
          {!reading && error && <div className="workspace-preview-empty error-text">{t(error)}</div>}
          {!reading && preview?.kind === "unsupported" && <div className="workspace-preview-empty">{preview.message && t(preview.message)}<OpenFileButton path={selectedFile} onBusy={setOpening} onError={setError} opening={opening} /></div>}
          {!reading && preview?.kind === "document" && htmlPreview && <OfflineHtmlPreview dataUrl={preview.dataUrl!} name={preview.name} />}
          {!reading && preview?.kind === "document" && markdownPreview && preview.dataUrl && <OfflineMarkdownPreview dataUrl={preview.dataUrl} />}
          {!reading && preview?.kind === "document" && pdfPreview && <OfflinePdfPreview dataUrl={preview.dataUrl!} />}
          {!reading && preview?.kind === "document" && !htmlPreview && !markdownPreview && !pdfPreview && documents.length > 0 && <DocViewer className="workspace-doc-viewer" style={{ width: "100%", height: "100%" }} documents={documents} pluginRenderers={renderers} config={config} language={language === "en" ? "en" : undefined} />}
        </div>
      </> : <>
        <div className="workspace-preview-directory" title={directory === "." ? workspace : directory}>{directory === "." ? t("当前工作区") : directory}</div>
        <div className="workspace-preview-list">
          {listing && <div className="workspace-preview-empty">{t("正在读取文件夹…")}</div>}
          {!listing && error && <div className="workspace-preview-empty error-text">{t(error)}</div>}
          {!listing && !error && entries.length === 0 && <div className="workspace-preview-empty">{t("这个文件夹是空的")}</div>}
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

function OfflineMarkdownPreview({ dataUrl }: { dataUrl: string }) {
  const markdown = useMemo(() => decodeTextDataUrl(dataUrl), [dataUrl]);
  return <div className="workspace-markdown-preview library-markdown">
    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{markdown}</ReactMarkdown>
  </div>;
}

function OfflinePdfPreview({ dataUrl }: { dataUrl: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const update = () => setPageWidth(Math.max(200, Math.floor(element.clientWidth - 24)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <div className="workspace-pdf-preview" ref={container}>
    <PdfDocument
      file={dataUrl}
      onLoadSuccess={({ numPages }) => setPageCount(numPages)}
      loading={<div className="workspace-preview-empty">正在读取 PDF…</div>}
      error={<div className="workspace-preview-empty error-text">PDF 无法读取或文件已损坏。</div>}
      options={pdfDocumentOptions}
    >
      {pageWidth > 0 && Array.from({ length: pageCount }, (_, index) => <PdfPage
        key={index + 1}
        pageNumber={index + 1}
        width={pageWidth}
        renderTextLayer
        renderAnnotationLayer
        loading={<div className="workspace-preview-empty">正在渲染第 {index + 1} 页…</div>}
      />)}
    </PdfDocument>
  </div>;
}

function decodeTextDataUrl(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return "";
  try {
    const bytes = Uint8Array.from(atob(dataUrl.slice(comma + 1)), (character) => character.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

export function OfflineHtmlPreview({ dataUrl, name, dashboardWorkspace }: { dataUrl: string; name: string; dashboardWorkspace?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const channel = useMemo(() => crypto.randomUUID(), [dataUrl, dashboardWorkspace]);
  const srcDoc = useMemo(() => prepareOfflineHtml(dataUrl, dashboardWorkspace ? dashboardDataScript(channel) : ""), [dataUrl, dashboardWorkspace, channel]);
  useEffect(() => {
    if (!dashboardWorkspace) return;
    const inFlight = new Set<string>();
    const responses = new Map<string, Record<string, unknown>>();
    const receive = (event: MessageEvent) => {
      const source = frame.current?.contentWindow;
      const data = event.data;
      if (!source || event.source !== source || event.origin !== "null" || data?.type !== "refraction-dashboard:request" || data.channel !== channel) return;
      if (typeof data.id !== "string" || data.id.length > 100 || !["get", "set", "delete", "keys"].includes(data.action)) return;
      const cached = responses.get(data.id);
      if (cached) { source.postMessage(cached, "*"); return; }
      if (inFlight.has(data.id)) return;
      inFlight.add(data.id);
      void (async () => {
        let reply: Record<string, unknown>;
        try {
          if (useStore.getState().defaultWorkspace !== dashboardWorkspace) throw new Error(t("默认工作区已切换，请刷新工作台", "The default workspace changed. Reload the dashboard."));
          const command = CommandSchema.parse(data.action === "keys"
            ? { type: "dashboard.data.keys", workspace: dashboardWorkspace }
            : data.action === "get"
              ? { type: "dashboard.data.get", workspace: dashboardWorkspace, key: data.key }
              : data.action === "delete"
                ? { type: "dashboard.data.delete", workspace: dashboardWorkspace, key: data.key }
                : { type: "dashboard.data.set", workspace: dashboardWorkspace, key: data.key, value: data.value });
          const value = await window.refractionAgent.invoke(command);
          reply = { type: "refraction-dashboard:reply", channel, id: data.id, ok: true, value };
        } catch (error) {
          reply = { type: "refraction-dashboard:reply", channel, id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        inFlight.delete(data.id);
        responses.set(data.id, reply);
        if (responses.size > 64) responses.delete(responses.keys().next().value!);
        source.postMessage(reply, "*");
      })();
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [channel, dashboardWorkspace]);
  return <iframe
    ref={frame}
    key={name}
    id="workspace-html-preview"
    className="workspace-html-preview"
    title={name}
    srcDoc={srcDoc}
    sandbox="allow-scripts allow-forms"
    referrerPolicy="no-referrer"
  />;
}

function prepareOfflineHtml(dataUrl: string, extraHead = ""): string {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error(t("HTML 文件内容无效", "Invalid HTML file content"));
  const encoded = dataUrl.slice(comma + 1);
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  const html = new TextDecoder("utf-8").decode(bytes);
  const head = `
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob: data:; style-src 'unsafe-inline' blob: data:; img-src blob: data:; font-src blob: data:; media-src blob: data:; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'">
    <script>document.addEventListener('submit', event => {
      const method = event.submitter?.getAttribute('formmethod') ?? event.target.getAttribute('method') ?? 'get';
      if (method.toLowerCase() !== 'dialog') event.preventDefault();
    }, true);</script>
    <style id="refraction-agent-adaptive-html">
      *, *::before, *::after { box-sizing: border-box !important; max-width: 100% !important; }
      html, body { width: 100% !important; min-width: 0 !important; max-width: none !important; height: 100% !important; min-height: 100% !important; margin: 0 !important; }
      body { overflow-x: hidden !important; }
    </style>${extraHead}`;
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
  }}>{opening ? t("正在打开…") : t("用系统应用打开")}</button>;
}

function extension(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ext === "md" ? "txt" : ext;
}

function formatSize(size: number): string {
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}
