import { contextBridge, ipcRenderer } from "electron";

const api = {
  invoke: (command: unknown): Promise<unknown> => ipcRenderer.invoke("refraction-agent:cmd", command),
  onEvent: (cb: (envelope: unknown) => void): (() => void) => {
    const listener = (_e: unknown, envelope: unknown) => cb(envelope);
    ipcRenderer.on("refraction-agent:event", listener);
    return () => {
      ipcRenderer.removeListener("refraction-agent:event", listener);
    };
  },
};

contextBridge.exposeInMainWorld("refractionAgent", api);
