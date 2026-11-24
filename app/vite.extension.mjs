// Builds the Chrome extension (extension/) into ../dist-extension/ (outside app/, so a build never reloads the dev server). envDir points at a folder with no .env file, so
// the extension has no Firebase project: getFirebaseApp() starts in local-only mode and only on-device inference
// can run. tools/check-dist.mjs --no-cloud verifies that no project key is in the build.
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
const r = (p) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: r("./extension/"),
  envDir: r("./extension/"),
  publicDir: r("./extension/public/"),
  base: "./",
  build: {
    outDir: r("../dist-extension/"), emptyOutDir: true, target: "chrome138", modulePreload: false,
    rollupOptions: {
      input: { sidepanel: r("./extension/sidepanel.html"), background: r("./extension/background.ts") },
      output: { entryFileNames: "[name].js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "assets/[name]-[hash][extname]" },
    },
  },
});
