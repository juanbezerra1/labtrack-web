/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // LABTRACK_* come from the shell or from .env.local (the shell wins). Only VITE_* variables reach the browser code.
  const env = loadEnv(mode, process.cwd(), "LABTRACK_");

  // The API sends no CORS headers, so a page from another address cannot call it directly. The browser talks to this
  // app's own address instead, and the dev and preview servers forward everything under /api to the API. In production,
  // any reverse proxy can do the same (see the README).
  const target = env.LABTRACK_API_URL ?? "http://127.0.0.1:8000";
  const proxy = {
    "/api": { target, changeOrigin: true, rewrite: (path: string) => path.replace(/^\/api/, "") },
  };

  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
    test: {
      // Not the lab's time zone, on purpose: the app must show lab time wherever the browser is.
      // LABTRACK_TEST_TZ=America/Sao_Paulo npm test  runs the same tests with the clock of the lab.
      env: { TZ: env.LABTRACK_TEST_TZ ?? "Asia/Tokyo" },
      environment: "jsdom",
      setupFiles: ["tests/setup.ts"],
      include: ["tests/**/*.test.{ts,tsx}"],
      css: false,
    },
  };
});
