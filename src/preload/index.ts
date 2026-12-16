import { contextBridge, ipcRenderer } from "electron";
import type { UpdateStatus } from "@shared/ipc";

const api = {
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
};

contextBridge.exposeInMainWorld("refractionAgent", api);
