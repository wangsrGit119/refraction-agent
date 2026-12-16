import fs from "node:fs/promises";
import { constants } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { Type } from "@sinclair/typebox";
import { defineTool } from "@earendil-works/pi-coding-agent";
import type { InlineExtension } from "@earendil-works/pi-coding-agent";
import { plainMemoryFile, privateDirectory, workspaceResources, workspaceSkillsDirectory } from "./workspace-resources.js";

/** 注入上限：记忆是"背景"，不能挤占任务上下文 */
const MAX_INJECT_CHARS = 6000;

export interface MemoryPaths {
  globalFile: string;
  workspaceFile: string;
}

const writes = new Map<string, Promise<unknown>>();

async function resolveMemoryFile(paths: MemoryPaths, scope: "global" | "workspace", create = false): Promise<string> {
  if (scope === "workspace") {
    return (await workspaceResources(path.dirname(path.dirname(paths.workspaceFile)), create)).memoryFile;
  }
  const directory = await privateDirectory(path.dirname(path.dirname(paths.globalFile)), [path.basename(path.dirname(paths.globalFile))], create);
  const file = path.join(directory, "MEMORY.md");
  await plainMemoryFile(file);
  return file;
}

async function readIfExists(file: string): Promise<string> {
  let handle;
  try {
    await plainMemoryFile(file);
    handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    if (!(await handle.stat()).isFile()) throw new Error("记忆文件必须是普通文件");
    return await handle.readFile("utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  } finally {
    await handle?.close();
  }
}

async function readMemory(paths: MemoryPaths, scope: "global" | "workspace"): Promise<string> {
  try { return await readIfExists(await resolveMemoryFile(paths, scope)); }
  catch (error) {
    if (scope === "global" && (error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

/**
 * 读取全局和当前工作区记忆，并渲染成 system prompt 追加块。
 * 工作区记忆保存在项目的 .refraction-agent/MEMORY.md，方便用户检查和随项目迁移。
 */
export async function loadMemoryBlock(paths: MemoryPaths): Promise<string> {
  const [globalMem, workspaceMem] = await Promise.all([
    readMemory(paths, "global"),
    readMemory(paths, "workspace"),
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

/** Refresh only the outgoing context. Running and suspended sessions remain intact. */
export function memoryContextExtension(paths: MemoryPaths, workspace: string, reportError: (error: unknown) => void): InlineExtension {
  return {
    name: "refraction-agent-memory",
    factory(pi) {
      pi.on("context_with_system", async (event, ctx) => {
        try {
          // Also covers queued prompts and links changed while a task was running.
          workspaceSkillsDirectory(workspace);
          const memory = await loadMemoryBlock(paths);
          const first = event.messages[0];
          if (first?.role !== "system") throw new Error("无法更新当前会话记忆");
          // This section is added to a cloned request context and never retained as stale history.
          return { messages: event.messages.map((message, index) => {
            if (message.role !== "system") return message;
            const sections = { ...message.sections };
            delete sections.refraction_memory;
            if (index === 0 && memory) sections.refraction_memory = memory;
            return { ...message, sections };
          }) };
        } catch (error) {
          reportError(error);
          ctx.abort();
          throw error;
        }
      });
    },
  };
}

export function memoryTool(paths: MemoryPaths) {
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
      const file = await resolveMemoryFile(paths, params.scope, true);
      const previous = writes.get(file) ?? Promise.resolve();
      const operation = previous.catch(() => {}).then(async () => {
        // Revalidate after waiting so a replaced directory cannot redirect a queued write.
        await resolveMemoryFile(paths, params.scope, true);

        const raw = await readIfExists(file);
        const line = `- [${params.key}] ${params.content}`.trim();
        const lines = raw.split("\n").filter((l) => l.trim().length > 0);
        const prefix = `- [${params.key}]`;
        const idx = lines.findIndex((l) => l === prefix || l.startsWith(`${prefix} `));

        if (params.action === "remove") {
          if (idx >= 0) lines.splice(idx, 1);
        } else if (idx >= 0) {
          lines[idx] = line;
        } else {
          lines.push(line);
        }

        const body = lines.join("\n") + "\n";
        const tmp = path.join(path.dirname(file), `.MEMORY.${randomUUID()}.tmp`);
        let handle;
        try {
          handle = await fs.open(tmp, "wx", 0o600);
          await handle.writeFile(body, "utf8");
          await handle.sync();
          await handle.close();
          handle = undefined;
          await resolveMemoryFile(paths, params.scope, true);
          await fs.rename(tmp, file);
        } finally {
          await handle?.close();
          await fs.rm(tmp, { force: true });
        }
      });
      writes.set(file, operation);
      try { await operation; }
      finally { if (writes.get(file) === operation) writes.delete(file); }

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
