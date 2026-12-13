/// <reference types="vite/client" />
import type { Envelope } from "@shared/ipc";

declare global {
  interface Window {
    refractionAgent: {
      invoke: (command: unknown) => Promise<unknown>;
      onEvent: (cb: (envelope: Envelope) => void) => () => void;
    };
  }
}

export {};
