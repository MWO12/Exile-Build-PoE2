/// <reference types="vitest" />
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    // Electron loads http://127.0.0.1:5173. Vite's default "localhost" can resolve to ::1
    // only on Windows, and the window then stays empty. A silent move to another port
    // would have the same effect.
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  test: {
    environment: "node",
    include: [
      "src/**/__tests__/**/*.test.ts",
      "src/**/*.test.ts",
      "electron/**/__tests__/**/*.test.ts",
    ],
  },
});
