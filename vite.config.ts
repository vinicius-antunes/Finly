import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
  const { origin: experimentOrigin, authority, seed, stableOrigin = "", sync = false } = experimentBuildPolicy(mode, command, process.env);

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
  let outputDir: string | undefined;
  return {
    resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
    define: {
      __FINLY_EXPERIMENT_ORIGIN__: JSON.stringify(experimentOrigin),
      __FINLY_INDEXEDDB__: JSON.stringify(authority),
      __FINLY_SEED__: JSON.stringify(seed),
      __FINLY_SYNC__: JSON.stringify(sync),
      // Botão "Carregar dados fictícios": só no laboratório que abre vazio, nunca no build de produção.
      __FINLY_DEMO__: JSON.stringify(!!experimentOrigin && authority && !seed),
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
          outputDir = output.dir;
          if (!output.dir) return;
          // The old HTML app stays in public/legacy/ as a reference only: no build publishes it.
          rmSync(resolve(output.dir, "legacy"), { recursive: true, force: true });
          if (sync) {
            // Only this build talks to its own server and reads a QR code. The other addresses keep both closed.
            const headers = resolve(output.dir, "_headers");
            const opened = readFileSync(headers, "utf8").replace("connect-src https:", "connect-src 'self' https:")
              .replace("camera=()", "camera=(self)");
            if (!opened.includes("connect-src 'self' https:") || !opened.includes("camera=(self)")) throw Error("Cabeçalhos da sincronização não aplicados.");
            writeFileSync(headers, opened);
          }
          if (!experimentOrigin) return;
          rmSync(resolve(output.dir, "theme-init.js"), { force: true });
          // The lab installs as its own app, so it must not look like the stable Finly.
          const manifest = resolve(output.dir, "manifest.webmanifest");
          const data = JSON.parse(readFileSync(manifest, "utf8"));
          writeFileSync(manifest, JSON.stringify({ ...data, name: "Finly Lab — laboratório", short_name: "Finly Lab" }, null, 2) + "\n");
        },
        // After every file is in place (public copy and lab clean-up), list them for the offline cache.
        closeBundle() {
          if (command !== "build" || !outputDir) return;
          const files: string[] = [];
          const walk = (dir: string) => {
            for (const name of readdirSync(dir).sort()) {
              const path = resolve(dir, name);
              if (statSync(path).isDirectory()) walk(path);
              else files.push(path.slice(outputDir!.length).replaceAll("\\", "/"));
            }
          };
          walk(outputDir);
          const cached = files.filter((file) => !["/_headers", "/sw.js", "/build-info.json"].includes(file));
          const hash = createHash("sha256");
          for (const file of cached) hash.update(file).update(readFileSync(resolve(outputDir, "." + file)));
          const template = readFileSync(new URL("./src/pwa/sw.template.js", import.meta.url), "utf8");
          writeFileSync(resolve(outputDir, "sw.js"), template
            .replace("__FINLY_SW_VERSION__", hash.digest("hex").slice(0, 16))
            // Cloudflare Pages redirects /x/index.html to /x/, and a redirected response cannot answer a navigation.
            .replace("__FINLY_SW_FILES__", JSON.stringify(cached.map((file) => file.replace(/index\.html$/, "")))));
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
