import { profileStorage as localStorage, ensureBackupProfile, authorityEnabled } from "../experimental/profile.ts";
import { V2_KEY, validate, empty, type State } from "./model.ts";
export function load(): State | null {
  if (authorityEnabled) throw Error("Leia o estado financeiro pelo IndexedDB.");
  const raw = localStorage.getItem(V2_KEY);
  if (raw === null) return null;
  const s: unknown = JSON.parse(raw);
  validate(s);
  ensureBackupProfile(s.experimentalProfile);
  return s;
}
export function save(next: State, expected: string | null) {
  if (authorityEnabled) throw Error("Grave o estado financeiro pelo IndexedDB.");
  validate(next);
  ensureBackupProfile(next.experimentalProfile);
  if (localStorage.getItem(V2_KEY) !== expected)
    throw Error(
      "Os dados mudaram em outra aba. Atualize a página antes de continuar.",
    );
  const raw = JSON.stringify(next);
  localStorage.setItem(V2_KEY, raw);
  return raw;
}
export function download(
  content: string | Blob,
  name: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(
    typeof content === "string" ? new Blob([content], { type }) : content,
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Creates an empty v2 only for a genuinely absent key. Never replaces invalid data. */
export function initialize(): State {
  const current = load();
  if (current) return current;
  const next = empty();
  save(next, null);
  const persisted = load();
  if (!persisted)
    throw Error("Não foi possível confirmar a gravação dos dados.");
  return persisted;
}
