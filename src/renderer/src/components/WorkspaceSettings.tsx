import { useState } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";

export function WorkspaceSettings() {
  const workspaces = useStore((state) => state.workspaces);
  const defaultWorkspace = useStore((state) => state.defaultWorkspace);
  const setDefaultWorkspace = useStore((state) => state.setDefaultWorkspace);
  const [busyPath, setBusyPath] = useState<string | null>(null);

  async function select(path: string) {
    if (busyPath || path === defaultWorkspace) return;
    setBusyPath(path);
    try {
      await setDefaultWorkspace(path);
    } finally {
      setBusyPath(null);
    }
  }

  return <section className="settings-page workspace-settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head">
        <div><div className="eyebrow">WORKSPACE SETTINGS</div><h1>工作区</h1><p>选择新建对话时默认使用的工作区目录。</p></div>
      </header>
      <div className="workspace-default-note"><Icon name="shield" size={15} /><span>更改默认目录只影响之后新建的对话，已有对话和目录内容不会移动。</span></div>
      {workspaces.length === 0 ? <div className="workspace-settings-empty">还没有已添加的工作区。可以在聊天输入框旁的工作区菜单中添加。</div> : (
        <div className="workspace-default-list" role="radiogroup" aria-label="新对话默认工作区">
          {workspaces.map((workspace) => {
            const active = workspace.path === defaultWorkspace;
            const busy = busyPath === workspace.path;
            return <button
              className={`workspace-default-card ${active ? "active" : ""}`}
              key={workspace.path}
              role="radio"
              aria-checked={active}
              aria-label={`设为默认工作区：${workspace.name}`}
              title={workspace.path}
              disabled={Boolean(busyPath)}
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
