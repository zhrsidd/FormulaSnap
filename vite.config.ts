import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Keep the desktop build at /; only the Pages build uses the repository path.
  base: mode === "web" ? "/FormulaSnap/" : "/",
  build: { copyPublicDir: mode !== "production", outDir: mode === "web" ? "dist-web" : "dist" },
  plugins: [react(), {
    // Both desktop webviews support WOFF2. Skip the duplicate WOFF and TTF files.
    name: "desktop-katex-fonts",
    enforce: "pre",
    transform(css, id) {
      if (mode === "production" && id.endsWith("/katex/dist/katex.min.css")) {
        return css.replace(/format\("woff2"\),[^}]+/g, 'format("woff2")');
      }
    },
  }],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
