import fs from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { InlineExtension } from "@earendil-works/pi-coding-agent";

export type Risk = "low" | "medium" | "high";

export interface ApprovalRequest {
  toolCallId: string;
  toolName: string;
  args: unknown;
  risk: Risk;
  summary: string;
}

export type AskFn = (req: ApprovalRequest) => Promise<boolean>;

const SENSITIVE = [
  /(^|\/)\.ssh(\/|$)/,
  /(^|\/)\.aws(\/|$)/,
  /(^|\/)\.config\/gh(\/|$)/,
  /(^|\/)\.env(\.|$)/,
  /(^|\/)\.git\/config$/,
];

const DANGEROUS_BASH = [
  /\brm\s+-rf\s+[/~]/,
  /\bcurl\b[^|]*\|\s*(ba)?sh/,
  /\bsudo\b/,
  /\bgit\s+push\s+--force/,
  /\bmkfs\b/,
  /\bdd\s+if=/,
];

const DANGEROUS_POWERSHELL = [
  /\bRemove-Item\b(?:(?!;).)*(?:-Recurse|-Force)|\b(?:del|erase|rd|rmdir)\b(?:(?!;).)*\/(?:s|q)\b/i,
  /\b(?:Invoke-Expression|iex)\b/i,
  /\bStart-Process\b(?:(?!;).)*-Verb\s+RunAs/i,
  /\b(?:Format-Volume|Clear-Disk|Initialize-Disk)\b/i,
  /\bSet-ExecutionPolicy\b(?:(?!;).)*(?:Unrestricted|Bypass)/i,
];

const READ_ONLY = new Set(["read", "ls", "grep", "find"]);
const BROWSE_READ_ONLY = new Set(["snapshot", "status"]);
let browseCallQueue: Promise<void> = Promise.resolve();
const browseCallReleases = new Map<string, () => void>();

async function acquireBrowseCall(toolCallId: string): Promise<void> {
  const previous = browseCallQueue;
  let release!: () => void;
  browseCallQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  browseCallReleases.set(toolCallId, release);
}

function releaseBrowseCall(toolCallId: string): void {
  const release = browseCallReleases.get(toolCallId);
  if (!release) return;
  browseCallReleases.delete(toolCallId);
  release();
}

/** A session grant is limited to the same tool call and arguments. */
export function approvalKey(toolName: string, input: unknown): string {
  return `${toolName}\0${JSON.stringify(input)}`;
}

// Repeating a shell command can execute changed scripts or affect different files.
export function canReuseApproval(toolName: string, risk: Risk): boolean {
  return risk !== "high" && toolName !== "bash" && toolName !== "powershell";
}

function isWithin(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

// Match the Pi tools' @path, ~, Unicode-space and file:// path syntax.
function resolveToolPath(value: string, cwd: string): string {
  let normalized = value.replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ");
  if (normalized.startsWith("@")) normalized = normalized.slice(1);
  if (normalized === "~") normalized = homedir();
  else if (normalized.startsWith("~/") || (process.platform === "win32" && normalized.startsWith("~\\"))) {
    normalized = path.join(homedir(), normalized.slice(2));
  }
  if (normalized.startsWith("file://")) normalized = fileURLToPath(normalized);
  return path.resolve(cwd, normalized || ".");
}

// A new file can live below an existing symlinked directory.
async function resolveExistingParent(target: string): Promise<string> {
  try {
    return await fs.realpath(target);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    const parent = path.dirname(target);
    if (parent === target) throw err;
    return path.join(await resolveExistingParent(parent), path.basename(target));
  }
}

export async function classify(toolName: string, input: any, cwd: string): Promise<Risk> {
  if (toolName.startsWith("mcp__browse__")) {
    const browseTool = toolName.slice("mcp__browse__".length);
    return BROWSE_READ_ONLY.has(browseTool) ? "low" : "medium";
  }
  if (toolName === "bash" || toolName === "powershell") {
    const cmd = String(input?.command ?? "");
    const dangerous = toolName === "powershell" ? DANGEROUS_POWERSHELL : DANGEROUS_BASH;
    return dangerous.some((r) => r.test(cmd)) ? "high" : "medium";
  }
  if (READ_ONLY.has(toolName) || toolName === "write" || toolName === "edit") {
    try {
      const root = path.resolve(cwd);
      const target = resolveToolPath(String(input?.path ?? ""), root);
      if (!isWithin(root, target)) return "high";
      const realRoot = await fs.realpath(root);
      const realTarget = await resolveExistingParent(target);
      if (!isWithin(realRoot, realTarget)) return "high";
      const sensitive = [target, realTarget].some((p) =>
        SENSITIVE.some((r) => r.test(p.split(path.sep).join("/"))),
      );
      if (sensitive) return "high";
      return READ_ONLY.has(toolName) ? "low" : "medium";
    } catch {
      // Unresolvable paths must not silently pass the approval gate.
      return "high";
    }
  }
  // 自定义工具（memory、web_fetch 等）默认中危
  return "medium";
}

export function summarize(toolName: string, input: any): string {
  if (toolName === "bash" || toolName === "powershell") return String(input?.command ?? "");
  if (toolName === "read" || toolName === "write" || toolName === "edit") {
    return String(input?.path ?? "");
  }
  if (toolName === "memory") return `${input?.scope}/${input?.action}: ${input?.key ?? ""}`;
  try {
    const s = JSON.stringify(input);
    return s.length > 160 ? `${s.slice(0, 157)}...` : s;
  } catch {
    return toolName;
  }
}

/**
 * 审批中间件。
 * 关键：拒绝时返回 block + reason，而不是抛异常 —— 原因会作为工具结果回灌模型，
 * 模型才能换方案；抛异常只会让整轮直接失败。
 */
export function approvalExtension(ask: AskFn, cwd: string, allowed: Set<string>): InlineExtension {
  return {
    name: "refraction-agent-approval",
    factory: (pi) => {
      pi.on("tool_call", async (event) => {
        const risk = await classify(event.toolName, event.input, cwd);
        if (risk !== "low" && !(canReuseApproval(event.toolName, risk) && allowed.has(approvalKey(event.toolName, event.input)))) {
          const ok = await ask({
            toolCallId: event.toolCallId,
            toolName: event.toolName,
            args: event.input,
            risk,
            summary: summarize(event.toolName, event.input),
          });

          if (!ok) {
            return {
              block: true,
              reason: "用户拒绝了该操作。请换一种方式，或先说明理由再请求。",
            };
          }
        }
        // Different conversations share the same browser profile, so their
        // browser actions must run one at a time to avoid racing tabs and inputs.
        if (event.toolName.startsWith("mcp__browse__")) await acquireBrowseCall(event.toolCallId);
      });
      pi.on("tool_execution_end", (event) => {
        if (event.toolName.startsWith("mcp__browse__")) releaseBrowseCall(event.toolCallId);
      });
    },
  };
}
