import { defineConfig } from "vite";

// The production build is the game only (index.html). eval.html is a developer page served by `npm run dev`.
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"] },
} as never);
