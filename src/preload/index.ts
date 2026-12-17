import { contextBridge, ipcRenderer } from "electron";
import type { UpdateStatus } from "@shared/ipc";

const api = {
  isWindows: process.platform === "win32",
  invoke: (command: unknown): Promise<unknown> => ipcRenderer.invoke("refraction-agent:cmd", command),
  onEvent: (cb: (envelope: unknown) => void): (() => void) => {
    const listener = (_e: unknown, envelope: unknown) => cb(envelope);
    ipcRenderer.on("refraction-agent:event", listener);
    return () => {
      ipcRenderer.removeListener("refraction-agent:event", listener);
    };
  },
  onUpdateStatus: (cb: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_e: unknown, status: UpdateStatus) => cb(status);
    ipcRenderer.on("refraction-agent:update", listener);
    return () => ipcRenderer.removeListener("refraction-agent:update", listener);
  },
  minimizeWindow: (): void => ipcRenderer.send("refraction-agent:window-control", "minimize"),
  toggleMaximizeWindow: (): void => ipcRenderer.send("refraction-agent:window-control", "toggle-maximize"),
  closeWindow: (): void => ipcRenderer.send("refraction-agent:window-control", "close"),
  onWindowMaximized: (cb: (maximized: boolean) => void): (() => void) => {
    const listener = (_e: unknown, maximized: boolean) => cb(maximized);
    ipcRenderer.on("refraction-agent:window-state", listener);
    return () => ipcRenderer.removeListener("refraction-agent:window-state", listener);
  },
};

contextBridge.exposeInMainWorld("refractionAgent", api);
