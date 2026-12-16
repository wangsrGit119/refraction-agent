import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";

const alias = { "@shared": resolve("src/shared") };

export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      rollupOptions: {
        // 主进程与 agent worker 同一次构建，产物都在 out/main/
        input: {
          index: resolve("src/main/index.ts"),
          worker: resolve("src/worker/index.ts"),
        },
        // pi 是 ESM-only 且体积大，运行时从 node_modules 解析，不打包
        external: ["@earendil-works/pi-coding-agent", "electron-updater"],
      },
    },
  },
  preload: {
    resolve: { alias },
    build: {
      rollupOptions: {
        input: { index: resolve("src/preload/index.ts") },
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: resolve("src/renderer"),
    resolve: { alias },
    build: {
      rollupOptions: { input: resolve("src/renderer/index.html") },
    },
    plugins: [react()],
  },
});
