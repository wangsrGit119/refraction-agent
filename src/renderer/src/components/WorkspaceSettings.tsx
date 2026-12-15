import { useState } from "react";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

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
        <div><div className="eyebrow">{t("工作区设置", "WORKSPACE SETTINGS")}</div><h1>{t("工作区", "Workspaces")}</h1><p>{t("选择新建对话时默认使用的工作区目录。", "Choose the default folder for new chats.")}</p></div>
      </header>
      <div className="workspace-default-note"><Icon name="shield" size={15} /><span>{t("更改默认目录只影响之后新建的对话，已有对话和目录内容不会移动。", "This only affects new chats. Existing chats and files won't be moved.")}</span></div>
      <div className="workspace-directory-actions">
        <button className="soft-button" disabled={busy} onClick={() => void chooseDirectory()}><Icon name="folder" size={15} />{t("选择系统目录", "Choose folder")}</button>
        <button className="soft-button" disabled={busy} onClick={() => void restoreDefault()}><Icon name="back" size={15} />{t("恢复默认目录", "Restore default folder")}</button>
      </div>
      {workspaces.length === 0 ? <div className="workspace-settings-empty">{t("尚未选择默认工作区目录。", "No default workspace folder selected.")}</div> : (
        <div className="workspace-default-list" role="radiogroup" aria-label={t("新对话默认工作区", "Default workspace for new chats")}>
          {workspaces.map((workspace) => {
            const active = workspace.path === defaultWorkspace;
            return <button
              className={`workspace-default-card ${active ? "active" : ""}`}
              key={workspace.path}
              role="radio"
              aria-checked={active}
              aria-label={t(`设为默认工作区：${workspace.name}`, `Set ${workspace.name} as the default workspace`)}
              title={workspace.path}
              disabled={busy}
              onClick={() => void select(workspace.path)}
            >
              <span className={`workspace-default-radio ${active ? "checked" : ""}`}>{active && <span />}</span>
              <span className="workspace-default-icon"><Icon name="folder" size={17} /></span>
              <span className="workspace-default-copy"><strong>{workspace.name || workspace.path}</strong><small>{workspace.path}</small></span>
              <span className="workspace-default-status">{busy ? t("保存中…", "Saving…") : active ? t("当前默认", "Current default") : t("设为默认", "Set as default")}</span>
            </button>;
          })}
        </div>
      )}
    </div>
  </section>;
}
