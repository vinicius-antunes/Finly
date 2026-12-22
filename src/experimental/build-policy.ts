import { approvedHostedAuthorityOrigins, approvedStableAuthorityOrigins, syncOrigin } from "./authority-origins.ts";

const loopback = ["http://localhost:4174", "http://127.0.0.1:4174"];
const stableLoopback = ["http://localhost:4175", "http://127.0.0.1:4175"];
const existingPagesLab = /^https:\/\/finly-lab-[a-z0-9-]+\.pages\.dev$/;

function isDedicatedHttpsOrigin(origin: string) {
  if (!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(origin) ||
    origin === "https://pages.dev") return false;
  // Pages deployment and branch previews have an extra hostname component.
  return !origin.endsWith(".pages.dev") || /^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(origin);
}

/**
 * Production IndexedDB is opt-in per build: FINLY_STABLE_INDEXEDDB=1 plus an exact approved
 * FINLY_STABLE_AUTHORITY_ORIGIN. It never mixes with the laboratory variables. FINLY_STABLE_SYNC=1 adds the sync, which
 * also needs its own database and activation code in the project.
 */
function stableAuthorityPolicy(mode: string, command: string, env: Record<string, string | undefined>,
  approvedStable: readonly string[], approvedLab: readonly string[]) {
  const enabled = env.FINLY_STABLE_INDEXEDDB;
  const origin = env.FINLY_STABLE_AUTHORITY_ORIGIN;
  const sync = env.FINLY_STABLE_SYNC;
  if (sync !== undefined && sync !== "0" && sync !== "1") throw Error("Configure FINLY_STABLE_SYNC como 0 ou 1.");
  if (sync === "1" && enabled !== "1") throw Error("A sincronização estável exige o IndexedDB estável.");
  if (enabled === undefined && origin === undefined) return "";
  if (enabled !== "1" || !origin)
    throw Error("Configure FINLY_STABLE_INDEXEDDB=1 e FINLY_STABLE_AUTHORITY_ORIGIN juntas.");
  if (mode === "experimental" || ["FINLY_EXPERIMENT_ORIGIN", "FINLY_EXPERIMENT_INDEXEDDB", "FINLY_EXPERIMENT_SEED", "FINLY_EXPERIMENT_SYNC"]
    .some(name => env[name] !== undefined))
    throw Error("O IndexedDB estável não pode ser combinado com as variáveis do laboratório.");
  if (command !== "build") throw Error("O IndexedDB estável só vale no build de produção.");
  const approved = stableLoopback.includes(origin) ||
    (approvedStable.includes(origin) && isDedicatedHttpsOrigin(origin) && !approvedLab.includes(origin));
  if (!approved) throw Error("FINLY_STABLE_AUTHORITY_ORIGIN precisa ser um endereço estável aprovado.");
  const pagesUrl = env.CF_PAGES_URL ?? "";
  if (URL.canParse(pagesUrl) && !stableLoopback.includes(origin)) {
    const hostname = new URL(pagesUrl).hostname, expected = new URL(origin).hostname;
    if (hostname !== expected && !hostname.endsWith(`.${expected}`))
      throw Error("Este projeto do Cloudflare não corresponde ao endereço estável aprovado.");
  }
  return origin;
}

export function experimentBuildPolicy(mode: string, command: string, env: Record<string, string | undefined>,
  approvedOrigins: readonly string[] = approvedHostedAuthorityOrigins,
  approvedStable: readonly string[] = approvedStableAuthorityOrigins) {
  const stableOrigin = stableAuthorityPolicy(mode, command, env, approvedStable, approvedOrigins);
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
    !(local || hostedAuthority || existingPagesLab.test(origin))))
    throw Error("Configure FINLY_EXPERIMENT_ORIGIN com a origem de laboratório autorizada.");
  if (authority && !(local || hostedAuthority))
    throw Error("A integração IndexedDB desta etapa exige uma origem de laboratório autorizada.");
  if (seedOption !== undefined && seedOption !== "0" && seedOption !== "1")
    throw Error("Configure FINLY_EXPERIMENT_SEED como 0 ou 1.");
  if (hostedAuthority && seedOption === "1")
    throw Error("O Seed Data deve permanecer desativado na origem HTTPS reservada.");
  if (!experiment && seedOption === "1")
    throw Error("O Seed Data exige um build experimental.");
  const syncOption = env.FINLY_EXPERIMENT_SYNC;
  if (syncOption !== undefined && syncOption !== "0" && syncOption !== "1")
    throw Error("Configure FINLY_EXPERIMENT_SYNC como 0 ou 1.");
  // Among the laboratories, only the sync one has the server. Any other would offer something that never works.
  const labSync = syncOption === "1";
  if (labSync && !(experiment && authority && (local || origin === syncOrigin)))
    throw Error("A sincronização só pode ser ligada no laboratório de sincronização.");
  const sync = labSync || (!!stableOrigin && env.FINLY_STABLE_SYNC === "1");
  const seed = experiment && (seedOption === undefined ? !hostedAuthority : seedOption === "1");
  return { origin, authority, seed, ...(sync ? { sync } : {}), ...(stableOrigin ? { stableOrigin } : {}) };
}
