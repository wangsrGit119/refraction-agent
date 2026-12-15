import { useStore } from "../store";
import { t } from "../i18n";

export function ApprovalBar() {
  const approval = useStore((s) => s.approval);
  const resolve = useStore((s) => s.resolveApproval);

  if (!approval) return null;

  return (
    <div className={`approval ${approval.risk}`}>
      <div className="approval-text">
        <div className="approval-title">
          {t("需要确认：", "Approval required: ")}<code>{approval.toolName}</code>
          <span className={`risk ${approval.risk}`}>{approval.risk === "high" ? t("高风险", "High risk") : approval.risk === "medium" ? t("中风险", "Medium risk") : t("低风险", "Low risk")}</span>
        </div>
        <div className="approval-summary">{approval.summary}</div>
      </div>
      <div className="approval-actions">
        <button className="primary" onClick={() => void resolve("allow_once")}>
          {t("允许一次", "Allow once")}
        </button>
        {approval.risk !== "high" && approval.toolName !== "bash" && approval.toolName !== "powershell" && (
          <button className="ghost" onClick={() => void resolve("allow_session")}>
            {t("本会话允许相同调用", "Allow similar calls for this session")}
          </button>
        )}
        <button className="ghost danger" onClick={() => void resolve("deny")}>
          {t("拒绝", "Deny")}
        </button>
      </div>
    </div>
  );
}
