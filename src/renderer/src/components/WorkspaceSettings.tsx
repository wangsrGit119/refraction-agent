import { useState } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";

export function WorkspaceSettings() {
  const workspaces = useStore((state) => state.workspaces);
  const defaultWorkspace = useStore((state) => state.defaultWorkspace);
  const setDefaultWorkspace = useStore((state) => state.setDefaultWorkspace);
  const pickDefaultWorkspace = useStore((state) => state.pickDefaultWorkspace);
  const resetDefaultWorkspace = useStore((state) => state.resetDefaultWorkspace);
  const [busy, setBusy] = useState(false);

  async function select(path: string) {
    if (busy || path === defaultWorkspace) return;
    setBusy(true);
    try {
      await setDefaultWorkspace(path);
    } finally {
      setBusy(false);
    }
  }

  async function chooseDirectory() {
    if (busy) return;
    setBusy(true);
    try { await pickDefaultWorkspace(); }
    finally { setBusy(false); }
  }

  async function restoreDefault() {
    if (busy) return;
    setBusy(true);
    try { await resetDefaultWorkspace(); }
    finally { setBusy(false); }
  }

  return <section className="settings-page workspace-settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head">
        <div><div className="eyebrow">WORKSPACE SETTINGS</div><h1>工作区</h1><p>选择新建对话时默认使用的工作区目录。</p></div>
      </header>
      <div className="workspace-default-note"><Icon name="shield" size={15} /><span>更改默认目录只影响之后新建的对话，已有对话和目录内容不会移动。</span></div>
      <div className="workspace-directory-actions">
        <button className="soft-button" disabled={busy} onClick={() => void chooseDirectory()}><Icon name="folder" size={15} />选择系统目录</button>
        <button className="soft-button" disabled={busy} onClick={() => void restoreDefault()}><Icon name="back" size={15} />恢复默认目录</button>
      </div>
      {workspaces.length === 0 ? <div className="workspace-settings-empty">尚未选择默认工作区目录。</div> : (
        <div className="workspace-default-list" role="radiogroup" aria-label="新对话默认工作区">
          {workspaces.map((workspace) => {
            const active = workspace.path === defaultWorkspace;
            return <button
              className={`workspace-default-card ${active ? "active" : ""}`}
              key={workspace.path}
              role="radio"
              aria-checked={active}
              aria-label={`设为默认工作区：${workspace.name}`}
              title={workspace.path}
              disabled={busy}
              onClick={() => void select(workspace.path)}
            >
              <span className={`workspace-default-radio ${active ? "checked" : ""}`}>{active && <span />}</span>
              <span className="workspace-default-icon"><Icon name="folder" size={17} /></span>
              <span className="workspace-default-copy"><strong>{workspace.name || workspace.path}</strong><small>{workspace.path}</small></span>
              <span className="workspace-default-status">{busy ? "保存中…" : active ? "当前默认" : "设为默认"}</span>
            </button>;
          })}
        </div>
      )}
    </div>
  </section>;
}
