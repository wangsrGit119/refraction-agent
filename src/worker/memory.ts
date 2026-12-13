import fs from "node:fs/promises";
import path from "node:path";
import { Type } from "@sinclair/typebox";
import { defineTool } from "@earendil-works/pi-coding-agent";

/** 注入上限：记忆是"背景"，不能挤占任务上下文 */
const MAX_INJECT_CHARS = 6000;

export interface MemoryPaths {
  globalFile: string;
  workspaceFile: string;
}

async function readIfExists(file: string): Promise<string> {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return "";
  }
}

/**
 * 读取全局和当前工作区记忆，并渲染成 system prompt 追加块。
 * 工作区记忆保存在项目的 .refraction-agent/MEMORY.md，方便用户检查和随项目迁移。
 */
export async function loadMemoryBlock(paths: MemoryPaths): Promise<string> {
  const [globalMem, workspaceMem] = await Promise.all([
    readIfExists(paths.globalFile),
    readIfExists(paths.workspaceFile),
  ]);

  const parts: string[] = [];
  if (globalMem.trim()) {
    parts.push(`<global-memory>\n${globalMem.trim().slice(0, MAX_INJECT_CHARS)}\n</global-memory>`);
  }
  if (workspaceMem.trim()) {
    parts.push(
      `<workspace-memory>\n${workspaceMem.trim().slice(0, MAX_INJECT_CHARS)}\n</workspace-memory>`,
    );
  }
  if (!parts.length) return "";

  return [
    "以下是用户的长期记忆，属于背景信息，不要复述给用户。",
    "冲突时：工作区记忆优先于全局记忆；用户当前指令优先于两者。",
    ...parts,
  ].join("\n\n");
}

export function memoryTool(paths: MemoryPaths, onChange: () => void) {
  return defineTool({
    name: "memory",
    label: "记忆",
    description:
      "在全局或工作区记忆中追加、更新、删除一条跨会话仍然成立的长期事实。" +
      "仅在用户明确要求记住，或出现影响后续所有工作的关键决策时使用；不要记录临时状态、命令输出或过程描述。",
    parameters: Type.Object({
      scope: Type.Union([Type.Literal("global"), Type.Literal("workspace")], {
        description: "global = 跨项目；workspace = 仅当前工作目录",
      }),
      action: Type.Union([
        Type.Literal("add"),
        Type.Literal("update"),
        Type.Literal("remove"),
      ]),
      key: Type.String({ description: "条目标识（短横线命名），用于后续更新或删除" }),
      content: Type.String({ description: "一句话事实；remove 时可为空" }),
    }),
    async execute(_id, params) {
      const file = params.scope === "global" ? paths.globalFile : paths.workspaceFile;
      await fs.mkdir(path.dirname(file), { recursive: true });

      const raw = await readIfExists(file);
      const line = `- [${params.key}] ${params.content}`.trim();
      const lines = raw.split("\n").filter((l) => l.trim().length > 0);
      const idx = lines.findIndex((l) => l.includes(`[${params.key}]`));

      if (params.action === "remove") {
        if (idx >= 0) lines.splice(idx, 1);
      } else if (idx >= 0) {
        lines[idx] = line;
      } else {
        lines.push(line);
      }

      const body = lines.join("\n") + "\n";
      const tmp = `${file}.tmp`;
      await fs.writeFile(tmp, body, "utf8");
      await fs.rename(tmp, file);

      onChange();

      return {
        content: [
          {
            type: "text" as const,
            text:
              params.action === "remove"
                ? `已从 ${params.scope} 记忆中删除 ${params.key}`
                : `已写入 ${params.scope} 记忆：${params.key}`,
          },
        ],
        details: {},
      };
    },
  });
}
