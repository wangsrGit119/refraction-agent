/// <reference types="vite/client" />
import type { Envelope, UpdateStatus } from "@shared/ipc";

declare global {
  interface Window {
    refractionAgent: {
      invoke: (command: unknown) => Promise<unknown>;
      onEvent: (cb: (envelope: Envelope) => void) => () => void;
      onUpdateStatus: (cb: (status: UpdateStatus) => void) => () => void;
    };
  }
}

export {};
