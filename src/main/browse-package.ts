import { createHash, timingSafeEqual } from "node:crypto";
import { gunzipSync } from "node:zlib";

export const BROWSE_PACKAGE_NAME = "@opencode/browse";
export const BROWSE_KNOWN_VERSION = "0.5.1";
const REGISTRY = "https://registry.npmjs.org";
const MAX_COMPRESSED_BYTES = 64 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 128 * 1024 * 1024;
const MAX_BINARY_BYTES = 100 * 1024 * 1024;

interface PackageMetadata {
  name?: string;
  version?: string;
  dist?: { tarball?: string; integrity?: string };
}

export interface BrowseTarget {
  packageName: string;
  executableName: "browse" | "browse.exe";
}

export function browseTarget(platform: NodeJS.Platform, arch: string, isMusl = false): BrowseTarget {
  if (platform === "darwin" && (arch === "arm64" || arch === "x64")) {
    return { packageName: `@opencode/browse-darwin-${arch}`, executableName: "browse" };
  }
  if (platform === "linux" && (arch === "arm64" || arch === "x64")) {
    return {
      packageName: `@opencode/browse-linux-${arch}${isMusl ? "-musl" : ""}`,
      executableName: "browse",
    };
  }
  // Upstream publishes a Windows x64 binary, which also runs on Windows ARM64.
  if (platform === "win32") return { packageName: "@opencode/browse-windows-x64", executableName: "browse.exe" };
  throw new Error(`Browse does not publish a binary for ${platform}-${arch}.`);
}

export function isMuslLinux(): boolean {
  if (process.platform !== "linux") return false;
  try {
    return !(process.report.getReport() as any).header?.glibcVersionRuntime;
  } catch {
    return false;
  }
}

export async function getBrowsePackageMetadata(name: string, version: string): Promise<PackageMetadata & { name: string; version: string; dist: { tarball: string; integrity: string } }> {
  const encodedName = name.replace("/", "%2f");
  const response = await fetch(`${REGISTRY}/${encodedName}/${encodeURIComponent(version)}`, {
    signal: AbortSignal.timeout(30_000),
    headers: { accept: "application/vnd.npm.install-v1+json" },
  });
  if (!response.ok) throw new Error(`Browse package lookup failed (${response.status}).`);
  if (new URL(response.url).origin !== REGISTRY) throw new Error("Browse package metadata was redirected outside npmjs.org.");
  const metadata = JSON.parse(new TextDecoder().decode(await readLimited(response, 1024 * 1024))) as PackageMetadata;
  if (metadata.name !== name || metadata.version !== version || !metadata.dist?.tarball || !metadata.dist.integrity) {
    throw new Error("The Browse package metadata is incomplete or does not match the requested version.");
  }
  const tarball = new URL(metadata.dist.tarball);
  if (tarball.protocol !== "https:" || tarball.hostname !== "registry.npmjs.org") {
    throw new Error("Browse package metadata points outside the official npm registry.");
  }
  if (!metadata.dist.integrity.startsWith("sha512-")) {
    throw new Error("The Browse package does not provide a supported SHA-512 integrity value.");
  }
  return metadata as PackageMetadata & { name: string; version: string; dist: { tarball: string; integrity: string } };
}

export async function getLatestBrowseVersion(): Promise<string> {
  const response = await fetch(`${REGISTRY}/@opencode%2fbrowse/latest`, {
    signal: AbortSignal.timeout(15_000),
    headers: { accept: "application/vnd.npm.install-v1+json" },
  });
  if (!response.ok) throw new Error(`Browse version check failed (${response.status}).`);
  if (new URL(response.url).origin !== REGISTRY) throw new Error("Browse version metadata was redirected outside npmjs.org.");
  const metadata = JSON.parse(new TextDecoder().decode(await readLimited(response, 1024 * 1024))) as PackageMetadata;
  if (metadata.name !== BROWSE_PACKAGE_NAME || typeof metadata.version !== "string" || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(metadata.version)) {
    throw new Error("The npm registry returned an invalid Browse version.");
  }
  return metadata.version;
}

export async function downloadBrowseBinary(packageName: string, version: string, executableName: BrowseTarget["executableName"]): Promise<{ binary: Buffer; license: string }> {
  const metadata = await getBrowsePackageMetadata(packageName, version);
  const response = await fetch(metadata.dist.tarball, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Browse download failed (${response.status}).`);
  if (new URL(response.url).origin !== REGISTRY) throw new Error("Browse package download was redirected outside npmjs.org.");
  const compressed = Buffer.from(await readLimited(response, MAX_COMPRESSED_BYTES));
  if (compressed.length === 0 || compressed.length > MAX_COMPRESSED_BYTES) throw new Error("The Browse download has an unexpected size.");

  const [algorithm, expectedText] = metadata.dist.integrity.split("-");
  if (algorithm !== "sha512" || !expectedText) throw new Error("The Browse integrity metadata is invalid.");
  const actual = createHash("sha512").update(compressed).digest();
  const expected = Buffer.from(expectedText, "base64");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new Error("Browse download integrity check failed.");

  let archive: Buffer;
  try {
    archive = gunzipSync(compressed, { maxOutputLength: MAX_UNPACKED_BYTES });
  } catch {
    throw new Error("The Browse package archive could not be opened.");
  }
  const expectedPath = `package/bin/${executableName}`;
  let result: Buffer | undefined;
  let license: string | undefined;
  for (let offset = 0; offset + 512 <= archive.length;) {
    const header = archive.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = readTarString(header, 0, 100);
    const prefix = readTarString(header, 345, 155);
    const entryPath = prefix ? `${prefix}/${name}` : name;
    const sizeText = readTarString(header, 124, 12).trim().replace(/\0.*$/, "");
    if (!/^[0-7]+$/.test(sizeText)) throw new Error("The Browse package contains an invalid archive entry.");
    const size = Number.parseInt(sizeText, 8);
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_BINARY_BYTES) throw new Error("The Browse executable has an unexpected size.");
    const fileType = String.fromCharCode(header[156] ?? 0);
    const contentStart = offset + 512;
    const next = contentStart + Math.ceil(size / 512) * 512;
    if (next > archive.length) throw new Error("The Browse package archive is truncated.");
    if (entryPath === expectedPath) {
      if (fileType !== "0" && fileType !== "\0") throw new Error("The Browse package executable is not a regular file.");
      if (result) throw new Error("The Browse package contains duplicate executables.");
      result = Buffer.from(archive.subarray(contentStart, contentStart + size));
    } else if (entryPath === "package/LICENSE") {
      if (fileType !== "0" && fileType !== "\0") throw new Error("The Browse package license is not a regular file.");
      if (size < 1 || size > 1024 * 1024) throw new Error("The Browse license has an unexpected size.");
      license = new TextDecoder("utf-8", { fatal: true }).decode(archive.subarray(contentStart, contentStart + size));
    }
    offset = next;
  }
  if (!result?.length || !license?.includes("MIT License")) throw new Error("The Browse package is missing its executable or MIT license.");
  return { binary: result, license };
}

function readTarString(header: Buffer, start: number, length: number): string {
  return header.subarray(start, start + length).toString("utf8").split("\0", 1)[0] ?? "";
}

async function readLimited(response: Response, limit: number): Promise<Uint8Array> {
  if (!response.body) throw new Error("The npm registry returned an empty response.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new Error("The Browse package response exceeded the size limit.");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return output;
}
