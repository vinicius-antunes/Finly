import { approvedHostedAuthorityOrigins } from "./authority-origins.ts";

declare const __FINLY_EXPERIMENT_ORIGIN__: string;
declare const __FINLY_INDEXEDDB__: boolean;
declare const __FINLY_STABLE_AUTHORITY_ORIGIN__: string;
export const experimentOrigin = typeof __FINLY_EXPERIMENT_ORIGIN__ === "string" ? __FINLY_EXPERIMENT_ORIGIN__ : "";
export const experimentProfile = "finly-lab-v1";
export const experimental = !!experimentOrigin;
/** Production build with IndexedDB, locked to one approved address. Never combined with the laboratory profile. */
export const stableAuthorityOrigin = !experimental && typeof __FINLY_STABLE_AUTHORITY_ORIGIN__ === "string" ?
  __FINLY_STABLE_AUTHORITY_ORIGIN__ : "";
export const authorityEnabled = experimental ? typeof __FINLY_INDEXEDDB__ === "boolean" && __FINLY_INDEXEDDB__ :
  !!stableAuthorityOrigin;
export const seedEnabled = experimental && typeof __FINLY_SEED__ === "boolean" && __FINLY_SEED__;
/** Sync between devices: only in builds with FINLY_EXPERIMENT_SYNC=1 (local laboratory) or FINLY_STABLE_SYNC=1 (production). */
export const syncEnabled = authorityEnabled && typeof __FINLY_SYNC__ === "boolean" && __FINLY_SYNC__;

export function ensureExperimentOrigin() {
  const actualOrigin = globalThis.location?.origin;
  if (experimental && actualOrigin !== experimentOrigin)
    throw Error("Este build experimental só pode ser aberto na origem de testes configurada.");
  if (stableAuthorityOrigin && actualOrigin !== stableAuthorityOrigin)
    throw Error("Esta versão do Finly só pode ser aberta no endereço aprovado.");
  if (actualOrigin && approvedHostedAuthorityOrigins.includes(actualOrigin) && (!authorityEnabled || seedEnabled))
    throw Error("Este ambiente de testes exige IndexedDB e inicia sem dados fictícios.");
}

export const scopedName = (key: string) => experimental ? `${experimentProfile}:${key}` : key;

/** Resolve browser storage lazily, preserving native errors and test doubles. */
export const profileStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem(key) {
    ensureExperimentOrigin();
    if (experimental && key === "saldoclaro-v1") return null;
    return globalThis.localStorage.getItem(scopedName(key));
  },
  setItem(key, value) {
    ensureExperimentOrigin();
    if (authorityEnabled && key === "finly-v2") throw Error("Grave os dados pela autoridade IndexedDB.");
    if (experimental && key === "saldoclaro-v1") throw Error("Armazenamento legado indisponível no perfil experimental.");
    globalThis.localStorage.setItem(scopedName(key), value);
  },
  removeItem(key) {
    ensureExperimentOrigin();
    if (authorityEnabled && key === "finly-v2") throw Error("Preserve a origem da migração.");
    if (experimental && key === "saldoclaro-v1") throw Error("Armazenamento legado indisponível no perfil experimental.");
    globalThis.localStorage.removeItem(scopedName(key));
  },
};

export function ensureBackupProfile(profile: unknown) {
  if (experimental ? profile !== experimentProfile : profile !== undefined)
    throw Error("Este backup pertence a outro perfil do Finly.");
}
