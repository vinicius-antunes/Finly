import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { readFileSync, rmSync } from "node:fs";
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
  const experimentOrigin = mode === "experimental" ? process.env.FINLY_EXPERIMENT_ORIGIN ?? "" : "";
  const indexedDBExperiment = process.env.FINLY_EXPERIMENT_INDEXEDDB === "1";
  if (mode === "experimental" && (command !== "build" ||
    (experimentOrigin !== "https://finly-evolution.pages.dev" &&
      !/^https:\/\/finly-lab-[a-z0-9-]+\.pages\.dev$|^http:\/\/(localhost|127\.0\.0\.1):4174$/.test(experimentOrigin))))
    throw Error("Configure FINLY_EXPERIMENT_ORIGIN com a origem de laboratório autorizada.");
  if (indexedDBExperiment && !/^http:\/\/(localhost|127\.0\.0\.1):4174$/.test(experimentOrigin))
    throw Error("A integração IndexedDB desta etapa está disponível no laboratório local autorizado.");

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
    define: { __FINLY_EXPERIMENT_ORIGIN__: JSON.stringify(experimentOrigin), __FINLY_INDEXEDDB__: JSON.stringify(indexedDBExperiment) },
    worker: { format: "es" },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "finly-build-identity",
        transformIndexHtml(html) {
          if (experimentOrigin) return {
            html: html.replace('<script src="/theme-init.js"></script>', ""),
            tags: [{ tag: "meta", attrs: { name: "finly-build", content: encodeURIComponent(metadata) } }],
          };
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
        writeBundle(output) {
          if (!experimentOrigin || !output.dir) return;
          rmSync(resolve(output.dir, "legacy"), { recursive: true, force: true });
          rmSync(resolve(output.dir, "theme-init.js"), { force: true });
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
