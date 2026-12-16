import assert from "node:assert/strict";
import test from "node:test";
import { mergeMacUpdateMetadata } from "./merge-mac-update-metadata.mjs";

const checksum = (value) => Buffer.alloc(64, value).toString("base64");
const metadata = (arch, sha, releaseDate = "'2026-12-16T00:00:00.000Z'") => `version: 0.1.7\nfiles:\n  - url: refraction-agent-0.1.7-mac-${arch}.zip\n    sha512: ${checksum(sha)}\n    size: 123456\npath: refraction-agent-0.1.7-mac-${arch}.zip\nsha512: ${checksum(sha)}\nreleaseDate: ${releaseDate}\n`;

test("merges matching ARM64 and x64 macOS feeds into one architecture-aware feed", () => {
  const merged = mergeMacUpdateMetadata(metadata("arm64", 1), metadata("x64", 2));
  assert.match(merged, /^version: 0\.1\.7\n/m);
  assert.match(merged, /refraction-agent-0\.1\.7-mac-arm64\.zip/);
  assert.match(merged, /refraction-agent-0\.1\.7-mac-x64\.zip/);
  assert.equal((merged.match(/^  - url:/gm) ?? []).length, 2);
  assert.match(merged, /releaseDate: '2026-12-16T00:00:00\.000Z'/);
  assert.doesNotMatch(merged, /^path:/m, "the shared feed must not point all clients at one architecture's package");
});

test("rejects version mismatches and metadata for the wrong architecture", () => {
  assert.throws(() => mergeMacUpdateMetadata(metadata("arm64", 1), metadata("x64", 2).replace("0.1.7", "0.1.8")), /versions do not match/);
  assert.throws(() => mergeMacUpdateMetadata(metadata("x64", 1), metadata("x64", 2)), /Expected a mac-arm64/);
});

test("rejects malformed checksums and incomplete metadata", () => {
  assert.throws(() => mergeMacUpdateMetadata(metadata("arm64", 1).replace(/sha512: [^\n]+/, "sha512: invalid"), metadata("x64", 2)), /Invalid SHA-512/);
  assert.throws(() => mergeMacUpdateMetadata("version: 0.1.7\n", metadata("x64", 2)), /Invalid electron-builder/);
});
