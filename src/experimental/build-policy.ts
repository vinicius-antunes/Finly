import { approvedHostedAuthorityOrigins } from "./authority-origins.ts";

const currentHostedOrigin = "https://finly-evolution.pages.dev";
const loopback = ["http://localhost:4174", "http://127.0.0.1:4174"];
const existingPagesLab = /^https:\/\/finly-lab-[a-z0-9-]+\.pages\.dev$/;

function isDedicatedHttpsOrigin(origin: string) {
  if (!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(origin) ||
    origin === currentHostedOrigin || origin === "https://pages.dev") return false;
  // Pages deployment and branch previews have an extra hostname component.
  return !origin.endsWith(".pages.dev") || /^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin);
}

export function experimentBuildPolicy(mode: string, command: string, env: Record<string, string | undefined>,
  approvedOrigins: readonly string[] = approvedHostedAuthorityOrigins) {
  const experiment = mode === "experimental";
  const requestedOrigin = env.FINLY_EXPERIMENT_ORIGIN ?? "";
  const origin = experiment ? requestedOrigin : "";
  const local = loopback.includes(origin);
  const hostedAuthority = approvedOrigins.includes(origin) && isDedicatedHttpsOrigin(origin);
  const authority = env.FINLY_EXPERIMENT_INDEXEDDB === "1";
  const seedOption = env.FINLY_EXPERIMENT_SEED;
  const pagesUrl = env.CF_PAGES_URL ?? "";
  const pagesHostname = URL.canParse(pagesUrl) ? new URL(pagesUrl).hostname : "";
  const reservedOrigins = approvedOrigins.filter(isDedicatedHttpsOrigin);
  const pagesTarget = reservedOrigins.find((reserved) => {
    const hostname = new URL(reserved).hostname;
    return hostname.endsWith(".pages.dev") &&
      (pagesHostname === hostname || pagesHostname.endsWith(`.${hostname}`));
  });
  const reservedTarget = pagesTarget ?? reservedOrigins.find((reserved) => reserved === requestedOrigin);
  // Cloudflare identifies the project through its deployment URL, often a preview alias.
  if (reservedTarget && (origin !== reservedTarget || !authority || command !== "build"))
    throw Error("A origem HTTPS reservada exige a autoridade IndexedDB no build experimental canônico.");
  if (experiment && (command !== "build" || origin.trim() !== origin ||
    !(local || hostedAuthority || origin === currentHostedOrigin || existingPagesLab.test(origin))))
    throw Error("Configure FINLY_EXPERIMENT_ORIGIN com a origem de laboratório autorizada.");
  if (authority && !(local || hostedAuthority))
    throw Error("A integração IndexedDB desta etapa exige uma origem de laboratório autorizada.");
  if (seedOption !== undefined && seedOption !== "0" && seedOption !== "1")
    throw Error("Configure FINLY_EXPERIMENT_SEED como 0 ou 1.");
  if (hostedAuthority && seedOption === "1")
    throw Error("O Seed Data deve permanecer desativado na origem HTTPS reservada.");
  if (!experiment && seedOption === "1")
    throw Error("O Seed Data exige um build experimental.");
  const seed = experiment && (seedOption === undefined ? !hostedAuthority : seedOption === "1");
  return { origin, authority, seed };
}
