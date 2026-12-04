import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command, mode }) => {
  const git = (args: string[]) => {
    try {
      return (
        execFileSync("git", args, {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }).trim() || null
      );
    } catch {
      return null;
    }
  };
  const identity = {
    version: JSON.parse(
      readFileSync(new URL("./package.json", import.meta.url), "utf8"),
    ).version,
    commit: process.env.CF_PAGES_COMMIT_SHA || git(["rev-parse", "HEAD"]),
    branch: process.env.CF_PAGES_BRANCH || git(["branch", "--show-current"]),
    builtAt: command === "build" ? new Date().toISOString() : null,
    environment: mode,
  };
  const metadata = JSON.stringify(identity);
  return {
    resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "finly-build-identity",
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: {
                name: "finly-build",
                content: encodeURIComponent(metadata),
              },
            },
          ];
        },
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "build-info.json",
            source: metadata,
          });
        },
      },
    ],
    build: {
      outDir: "dist",
      emptyOutDir: true,
      rollupOptions: {
        output: {
          // Keep the shared React runtime cache stable across UI/effect changes.
          manualChunks(id) {
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id))
              return "react-runtime";
          },
        },
      },
    },
  };
});
