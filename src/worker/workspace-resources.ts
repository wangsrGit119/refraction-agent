import fs from "node:fs/promises";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";

export const WORKSPACE_AGENT_DIR = ".refraction-agent";

/** Resolve the chosen root once, then require ordinary directories below it. */
export async function privateDirectory(root: string, names: string[], create = true): Promise<string> {
  let current = await fs.realpath(root);
  for (const name of names) {
    const child = path.join(current, name);
    if (create) {
      try { await fs.mkdir(child, { mode: 0o700 }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    }
    const info = await fs.lstat(child);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("智能体资源目录必须是普通文件夹，不能使用符号链接");
    current = child;
  }
  return current;
}

export async function plainMemoryFile(file: string): Promise<void> {
  try {
    const info = await fs.lstat(file);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error("记忆文件必须是普通文件，不能使用符号链接");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function workspaceResources(workspace: string, create = true): Promise<{ memoryFile: string; skillsDir: string }> {
  const directory = await privateDirectory(workspace, [WORKSPACE_AGENT_DIR], create);
  const skillsDir = await privateDirectory(workspace, [WORKSPACE_AGENT_DIR, "skills"], create);
  const memoryFile = path.join(directory, "MEMORY.md");
  await plainMemoryFile(memoryFile);
  return { memoryFile, skillsDir };
}

/** Pi follows skill symlinks, so validate the complete local tree before loading it. */
export function workspaceSkillsDirectory(workspace: string): string {
  const root = realpathSync(workspace);
  const directory = path.join(root, WORKSPACE_AGENT_DIR);
  const skills = path.join(directory, "skills");
  for (const candidate of [directory, skills]) {
    const info = lstatSync(candidate);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("工作区 Skills 目录必须是普通文件夹，不能使用符号链接");
  }
  const visit = (folder: string) => {
    for (const child of readdirSync(folder, { withFileTypes: true })) {
      if (child.isSymbolicLink()) throw new Error("工作区 Skills 不能包含符号链接");
      if (child.isDirectory() && !child.name.startsWith(".") && child.name !== "node_modules") visit(path.join(folder, child.name));
    }
  };
  visit(skills);
  return skills;
}
