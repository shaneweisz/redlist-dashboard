import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary", "html", "lcov", "json-summary"],
      reportsDirectory: "coverage",
      // Two layers, reported separately by scripts/ci/coverage-report.mjs: the
      // application logic (src/**/*.ts) and the sync (scripts/sync/**/*.ts). React
      // UI components (*.tsx) and the build, map and narrative scripts are not
      // unit-tested, so they are left out to keep the numbers actionable. Files
      // matching `include` are reported even when no test imports them (as 0%),
      // so gaps stay visible: for the sync that is the builders that need the
      // Red List database or a GBIF snapshot to run.
      include: ["src/**/*.ts", "scripts/sync/**/*.ts"],
      exclude: [
        "**/*.test.ts",
        "**/__tests__/**",
        "**/*.d.ts",
        // React UI components are not unit-tested; some get imported
        // transitively by tested code, so drop them explicitly.
        "**/*.tsx",
        "src/instrumentation*.ts",
        "**/*.config.{ts,mts,mjs}",
      ],
    },
  },
});
