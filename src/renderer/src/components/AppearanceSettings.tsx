import { useStore } from "../store";
import { t } from "../i18n";

export function AppearanceSettings() {
  const fontScale = useStore((state) => state.fontScale);
  const setFontScale = useStore((state) => state.setFontScale);
  const language = useStore((state) => state.language);
  const setLanguage = useStore((state) => state.setLanguage);
  const updateStatus = useStore((state) => state.updateStatus);
  const session = useStore((state) => state.session);
  const sessions = useStore((state) => state.sessions);
  const checkForUpdates = useStore((state) => state.checkForUpdates);
  const downloadUpdate = useStore((state) => state.downloadUpdate);
  const installUpdate = useStore((state) => state.installUpdate);
  const openLatestRelease = useStore((state) => state.openLatestRelease);
  const hasRunningSessions = !!session?.isStreaming || sessions.some((item) => item.isStreaming);

  const updateMessage = updateStatus?.phase === "unsupported" ? t("请安装正式发布的应用后检查更新。", "Install a release build to check for updates.")
    : updateStatus?.phase === "idle" ? t("尚未检查版本。", "Updates have not been checked yet.")
      : updateStatus?.phase === "checking" ? t("正在检查更新…", "Checking for updates…")
        : updateStatus?.phase === "available" ? updateStatus.manualDownload
          ? t(`发现新版本 ${updateStatus.availableVersion}，请前往 Release 页面下载。`, `Version ${updateStatus.availableVersion} is available. Download it from Releases.`)
          : t(`发现新版本 ${updateStatus.availableVersion}。`, `Version ${updateStatus.availableVersion} is available.`)
          : updateStatus?.phase === "downloading" ? t(`正在下载更新 ${Math.round(updateStatus.percent ?? 0)}%`, `Downloading update ${Math.round(updateStatus.percent ?? 0)}%`)
                : updateStatus?.phase === "downloaded" ? t(`版本 ${updateStatus.availableVersion} 已下载，重启后安装。`, `Version ${updateStatus.availableVersion} is ready to install after restart.`)
                  : updateStatus?.phase === "installing" ? t("正在安全退出并安装更新…", "Closing safely and installing the update…")
              : updateStatus?.phase === "up-to-date" ? t("已是最新版本。", "You're up to date.")
                : updateStatus?.phase === "error" ? t("检查或下载更新失败，请稍后重试。", "Update check or download failed. Try again later.")
                  : t("尚未检查版本。", "Updates have not been checked yet.");

  return <section className="settings-page">
    <div className="settings-page-inner">
      <header className="settings-page-head">
        <div><div className="eyebrow">{t("显示设置", "DISPLAY SETTINGS")}</div><h1>{t("显示与字体")}</h1><p>{t("调整应用内文字和控件的整体显示大小。")}</p></div>
      </header>
      <div className="appearance-setting-card">
        <div className="appearance-setting-copy">
          <strong>{t("整体字号")}</strong>
          <span>{t("更改后立即生效，并保存在本机设置中。")}</span>
        </div>
        <div className="appearance-scale-controls">
          <input
            aria-label={t("整体字号")}
            type="range"
            min={80}
            max={130}
            step={5}
            value={fontScale}
            onChange={(event) => void setFontScale(Number(event.target.value))}
          />
          <output>{fontScale}%</output>
          <button className="soft-button sm" disabled={fontScale === 100} onClick={() => void setFontScale(100)}>{t("恢复默认")}</button>
        </div>
        <div className="appearance-scale-labels"><span>{t("较小")}</span><span>{t("默认")}</span><span>{t("较大")}</span></div>
      </div>
      <div className="appearance-setting-card appearance-language-card">
        <div className="appearance-setting-copy"><strong>{t("界面语言")}</strong><span>{t("切换后界面文案会立即更新，并保存在本机。")}</span></div>
        <select aria-label={t("界面语言")} value={language} onChange={(event) => void setLanguage(event.target.value as "zh-CN" | "en")}>
          <option value="zh-CN">简体中文</option><option value="en">English</option>
        </select>
      </div>
      <div className="appearance-setting-card update-card">
        <div className="appearance-setting-copy"><strong>{t("应用更新", "App updates")}</strong><span>{t(`当前版本 ${updateStatus?.currentVersion ?? "…"} · ${updateMessage}`, `Current version ${updateStatus?.currentVersion ?? "…"} · ${updateMessage}`)}</span></div>
        <div className="update-actions">
          {updateStatus?.phase === "available" && updateStatus.manualDownload
            ? <button className="soft-button" onClick={() => void openLatestRelease()}>{t("打开 Release 下载", "Open Releases")}</button>
            : updateStatus?.phase === "available"
              ? <button className="primary" onClick={() => void downloadUpdate()}>{t("下载更新", "Download update")}</button>
              : updateStatus?.phase === "downloaded"
                ? <button className="primary" disabled={hasRunningSessions} title={hasRunningSessions ? t("请等待所有对话任务完成", "Wait for all chat tasks to finish") : undefined} onClick={() => void installUpdate()}>{hasRunningSessions ? t("等待任务完成", "Waiting for tasks") : t("重启并安装", "Restart and install")}</button>
                : null}
          {updateStatus?.phase !== "unsupported" && updateStatus?.phase !== "checking" && updateStatus?.phase !== "downloading" && updateStatus?.phase !== "installing" && <button className="soft-button" onClick={() => void checkForUpdates()}>{t("检查更新", "Check for updates")}</button>}
        </div>
      </div>
    </div>
  </section>;
}
