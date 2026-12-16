import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

function parseUpdateMetadata(source, expectedArchitecture) {
  const version = source.match(/^version:\s*(\S+)\s*$/m)?.[1];
  const releaseDate = source.match(/^releaseDate:\s*(.+)\s*$/m)?.[1];
  const entry = source.match(/^  - url:\s*([^\s]+)\s*\r?\n    sha512:\s*([^\s]+)\s*\r?\n    size:\s*(\d+)\s*$/m);
  if (!version || !releaseDate || !entry) throw new Error("Invalid electron-builder macOS update metadata");

  const [, url, sha512, rawSize] = entry;
  if (!url.endsWith(".zip") || !url.includes(`mac-${expectedArchitecture}`)) {
    throw new Error(`Expected a mac-${expectedArchitecture} ZIP update entry`);
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(sha512) || Buffer.from(sha512, "base64").length !== 64) {
    throw new Error(`Invalid SHA-512 checksum for ${url}`);
  }
  const size = Number(rawSize);
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error(`Invalid file size for ${url}`);
  return { version, releaseDate, file: { url, sha512, size } };
}

export function mergeMacUpdateMetadata(arm64Source, x64Source) {
  const arm64 = parseUpdateMetadata(arm64Source, "arm64");
  const x64 = parseUpdateMetadata(x64Source, "x64");
  if (arm64.version !== x64.version) throw new Error("macOS update metadata versions do not match");
  if (arm64.file.url === x64.file.url) throw new Error("macOS update assets must have unique names");

  return [
    `version: ${arm64.version}`,
    "files:",
    ...[arm64.file, x64.file].flatMap(({ url, sha512, size }) => [
      `  - url: ${url}`,
      `    sha512: ${sha512}`,
      `    size: ${size}`,
    ]),
    `releaseDate: ${arm64.releaseDate}`,
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [arm64Path, x64Path, outputPath] = process.argv.slice(2);
  if (!arm64Path || !x64Path || !outputPath) {
    throw new Error("Usage: node scripts/merge-mac-update-metadata.mjs <arm64.yml> <x64.yml> <output.yml>");
  }
  const [arm64, x64] = await Promise.all([readFile(arm64Path, "utf8"), readFile(x64Path, "utf8")]);
  await writeFile(outputPath, mergeMacUpdateMetadata(arm64, x64), "utf8");
}
