/// <reference types="vite/client" />
import type { Envelope, UpdateStatus } from "@shared/ipc";

declare global {
  interface Window {
    refractionAgent: {
      isWindows: boolean;
      invoke: (command: unknown) => Promise<unknown>;
      addDroppedFiles: (files: File[]) => Promise<unknown>;
      onEvent: (cb: (envelope: Envelope) => void) => () => void;
      onUpdateStatus: (cb: (status: UpdateStatus) => void) => () => void;
      minimizeWindow: () => void;
      toggleMaximizeWindow: () => void;
      closeWindow: () => void;
      onWindowMaximized: (cb: (maximized: boolean) => void) => () => void;
    };
  }
}

export {};
