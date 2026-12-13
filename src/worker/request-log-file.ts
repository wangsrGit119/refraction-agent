import fs from "node:fs/promises";
import path from "node:path";
import type { RequestDebugEntry } from "../shared/ipc.ts";

async function exists(file: string): Promise<boolean> {
  try { await fs.stat(file); return true; }
  catch { return false; }
}

/** Serialized append/rotation keeps concurrent provider attempts in one readable JSONL file. */
export class RequestLogFile {
  readonly file: string;
  private queue: Promise<void> = Promise.resolve();
  private readonly reportError: (message?: string) => void;
  private readonly maxBytes: number;

  constructor(
    agentDir: string,
    reportError: (message?: string) => void,
    maxBytes = 5 * 1024 * 1024,
  ) {
    this.file = path.join(agentDir, "logs", "requests.jsonl");
    this.reportError = reportError;
    this.maxBytes = maxBytes;
  }

  async recent(limit: number): Promise<RequestDebugEntry[]> {
    const entries: RequestDebugEntry[] = [];
    for (const file of [`${this.file}.2`, `${this.file}.1`, this.file]) {
      try {
        const handle = await fs.open(file, "r");
        try {
          const { size } = await handle.stat();
          const length = Math.min(size, 512 * 1024);
          const buffer = Buffer.alloc(length);
          await handle.read(buffer, 0, length, size - length);
          const lines = buffer.toString("utf8").split("\n");
          if (size > length) lines.shift();
          entries.push(...lines.flatMap((line): RequestDebugEntry[] => {
            try {
              const entry = JSON.parse(line);
              return typeof entry?.id === "string" && typeof entry?.ts === "string" && typeof entry?.phase === "string" ? [entry] : [];
            } catch { return []; }
          }));
        } finally { await handle.close(); }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          this.reportError("无法读取请求日志，请检查日志目录权限。");
          return [];
        }
      }
    }
    return entries.slice(-limit);
  }

  append(entry: RequestDebugEntry): void {
    this.queue = this.queue.then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
      const line = `${JSON.stringify(entry)}\n`;
      let size = 0;
      try { size = (await fs.stat(this.file)).size; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      if (size > 0 && size + Buffer.byteLength(line) > this.maxBytes) {
        await fs.rm(`${this.file}.2`, { force: true });
        // Probe for existence instead of catching ENOENT: macOS reports EIO when renaming a missing source.
        if (await exists(`${this.file}.1`)) await fs.rename(`${this.file}.1`, `${this.file}.2`);
        await fs.rename(this.file, `${this.file}.1`);
      }
      await fs.appendFile(this.file, line, { encoding: "utf8", mode: 0o600 });
      this.reportError(undefined);
    }).catch(() => this.reportError("请求日志写入失败，请检查磁盘空间和日志目录权限。"));
  }

  async clear(): Promise<void> {
    await this.queue;
    await fs.mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    await fs.writeFile(this.file, "", { encoding: "utf8", mode: 0o600 });
    await Promise.all([fs.rm(`${this.file}.1`, { force: true }), fs.rm(`${this.file}.2`, { force: true })]);
  }

  async flush(): Promise<void> { await this.queue; }
}
