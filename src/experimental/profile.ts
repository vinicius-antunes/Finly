declare const __FINLY_EXPERIMENT_ORIGIN__: string;
export const experimentOrigin = typeof __FINLY_EXPERIMENT_ORIGIN__ === "string" ? __FINLY_EXPERIMENT_ORIGIN__ : "";
export const experimentProfile = "finly-lab-v1";
export const experimental = !!experimentOrigin;

export function ensureExperimentOrigin() {
  if (experimental && globalThis.location?.origin !== experimentOrigin)
    throw Error("Este build experimental só pode ser aberto na origem de testes configurada.");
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
    if (experimental && key === "saldoclaro-v1") throw Error("Armazenamento legado indisponível no perfil experimental.");
    globalThis.localStorage.setItem(scopedName(key), value);
  },
  removeItem(key) {
    ensureExperimentOrigin();
    if (experimental && key === "saldoclaro-v1") throw Error("Armazenamento legado indisponível no perfil experimental.");
    globalThis.localStorage.removeItem(scopedName(key));
  },
};

export function ensureBackupProfile(profile: unknown) {
  if (experimental ? profile !== experimentProfile : profile !== undefined)
    throw Error("Este backup pertence a outro perfil do Finly.");
}
