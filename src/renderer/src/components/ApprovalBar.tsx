import { useStore } from "../store";

export function ApprovalBar() {
  const approval = useStore((s) => s.approval);
  const resolve = useStore((s) => s.resolveApproval);

  if (!approval) return null;

  return (
    <div className={`approval ${approval.risk}`}>
      <div className="approval-text">
        <div className="approval-title">
          需要确认：<code>{approval.toolName}</code>
          <span className={`risk ${approval.risk}`}>{approval.risk}</span>
        </div>
        <div className="approval-summary">{approval.summary}</div>
      </div>
      <div className="approval-actions">
        <button className="primary" onClick={() => void resolve("allow_once")}>
          允许一次
        </button>
        {approval.risk !== "high" && approval.toolName !== "bash" && approval.toolName !== "powershell" && (
          <button className="ghost" onClick={() => void resolve("allow_session")}>
            本会话允许相同调用
          </button>
        )}
        <button className="ghost danger" onClick={() => void resolve("deny")}>
          拒绝
        </button>
      </div>
    </div>
  );
}
