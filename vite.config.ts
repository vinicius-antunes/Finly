import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { experimentBuildPolicy } from "./src/experimental/build-policy.ts";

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
  const { origin: experimentOrigin, authority, seed, stableOrigin = "" } = experimentBuildPolicy(mode, command, process.env);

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
    define: {
      __FINLY_EXPERIMENT_ORIGIN__: JSON.stringify(experimentOrigin),
      __FINLY_INDEXEDDB__: JSON.stringify(authority),
      __FINLY_SEED__: JSON.stringify(seed),
      __FINLY_STABLE_AUTHORITY_ORIGIN__: JSON.stringify(stableOrigin),
    },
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
          // The lab installs as its own app, so it must not look like the stable Finly.
          const manifest = resolve(output.dir, "manifest.webmanifest");
          const data = JSON.parse(readFileSync(manifest, "utf8"));
          writeFileSync(manifest, JSON.stringify({ ...data, name: "Finly Lab — laboratório", short_name: "Finly Lab" }, null, 2) + "\n");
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
