const { spawn } = require("node:child_process");
const path = require("node:path");

const electronPath = require("electron");
if (typeof electronPath !== "string") throw new Error("Could not resolve the Electron executable");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, [path.join(__dirname, "workspace-preview-smoke.cjs")], { env, stdio: "inherit" });
child.on("error", (error) => { console.error(error); process.exitCode = 1; });
child.on("exit", (code, signal) => { process.exitCode = signal ? 1 : code ?? 1; });
