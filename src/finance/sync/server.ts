import { random, toBase64Url, type Keys } from "./codes.ts";

/** Same limits as server/sync/handler.ts. */
const PART = 256 * 1024;
const PARTS = 64;
/** Parts of a receipt that travel at the same time. */
const TOGETHER = 4;
const TIMEOUT = 30_000;

const messages = {
  offline: "Sem conexão com o servidor. Seus dados continuam neste aparelho. Tente de novo em instantes.",
  unauthorized: "Acesso recusado pelo servidor.",
  "too-many-attempts": "Muitas tentativas recusadas. Espere 15 minutos e tente de novo.",
  "vaults-limit": "O servidor chegou ao limite de cópias guardadas.",
  "vault-exists": "Não foi possível criar a cópia. Tente de novo.",
  conflict: "Outro aparelho enviou uma cópia mais nova.",
  "missing-files": "Faltam comprovantes na cópia. Tente de novo em instantes.",
  "files-limit": "Os comprovantes passaram do espaço da sincronização.",
  "not-found": "Um comprovante não está mais na cópia.",
  "too-large": "A base passou do tamanho que a sincronização aceita.",
} as const;
export type SyncFailure = keyof typeof messages;

export class SyncError extends Error {
  readonly code: SyncFailure;
  constructor(code: SyncFailure, message: string = messages[code]) {
    super(message);
    this.code = code;
  }
}

export type Send = (path: string, init: RequestInit) => Promise<Response>;
const send: Send = (path, init) => fetch("/api/sync/" + path, {
  ...init, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT),
});

/** A receipt as the server knows it: its name there and how many parts it has. */
export type RemoteFile = [id: string, parts: number];
export const fileParts = (length: number) => Math.ceil(length / PART);
async function inGroups(parts: number, work: (part: number) => Promise<void>) {
  for (let start = 0; start < parts; start += TOGETHER)
    await Promise.all(Array.from({ length: Math.min(TOGETHER, parts - start) }, (_, index) => work(start + index)));
}

type Answer = Record<string, unknown>;
type Options = { token?: string; code?: string; body?: unknown };

export function syncServer(request: Send = send) {
  async function call(method: string, path: string, { token, code, body }: Options = {}) {
    let response: Response, text: string;
    try {
      response = await request(path, {
        method,
        headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(code ? { "X-Finly-Activation": code } : {}) },
        ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      });
      text = await response.text();
    } catch {
      throw new SyncError("offline");
    }
    return { ok: response.ok, text, type: response.headers.get("Content-Type") ?? "" };
  }
  async function json(method: string, path: string, options?: Options): Promise<Answer> {
    const { ok, text, type } = await call(method, path, options);
    let answer: Answer | undefined;
    // Right after a publication the address may still answer with a page: that is not an answer from the server.
    if (type.startsWith("application/json")) try { answer = JSON.parse(text) as Answer; } catch { /* Same as no answer. */ }
    if (ok && answer) return answer;
    const error = answer?.error;
    throw new SyncError(typeof error === "string" && Object.hasOwn(messages, error) ? error as SyncFailure : "offline");
  }

  return {
    async create(keys: Keys, activation: string) {
      await json("POST", "vaults", { token: keys.token, code: activation, body: { vault: keys.vault } });
    },
    /** Opens the vault of the new key. Repeating it is harmless. */
    async succeed(keys: Keys, next: Keys) {
      await json("POST", `vaults/${keys.vault}/successor`, { token: keys.token, body: { vault: next.vault, token: next.token } });
    },
    async latest(keys: Keys) {
      const { version, versions } = await json("GET", "vaults/" + keys.vault, { token: keys.token });
      const row = Array.isArray(versions) ? versions[0] as { parts?: unknown } | undefined : undefined;
      if (!Number.isSafeInteger(version) || (version && !Number.isSafeInteger(row?.parts))) throw new SyncError("offline");
      return { version: version as number, parts: version ? row!.parts as number : 0 };
    },
    async files(keys: Keys) {
      const { files } = await json("GET", `vaults/${keys.vault}/files`, { token: keys.token });
      if (!Array.isArray(files)) throw new SyncError("offline");
      return new Map(files as RemoteFile[]);
    },
    async uploadFile(keys: Keys, id: string, data: string) {
      await inGroups(fileParts(data.length), async part => {
        await json("PUT", `vaults/${keys.vault}/files/${id}/${part}`, { token: keys.token, body: data.slice(part * PART, (part + 1) * PART) });
      });
    },
    async downloadFile(keys: Keys, [id, parts]: RemoteFile) {
      const data: string[] = [];
      await inGroups(parts, async part => {
        const { ok, text, type } = await call("GET", `vaults/${keys.vault}/files/${id}/${part}`, { token: keys.token });
        if (ok && type.startsWith("text/plain")) data[part] = text;
        else throw new SyncError(text.includes('"not-found"') ? "not-found" : "offline");
      });
      return data.join("");
    },
    /**
     * Sends a copy on top of `base`, with the receipts it needs. Refused with `conflict` when another device was faster
     * and with `missing-files` when a receipt is not there.
     */
    async upload(keys: Keys, base: number, data: string, files: RemoteFile[] = []) {
      const parts = Math.ceil(data.length / PART);
      if (parts > PARTS) throw new SyncError("too-large");
      const upload = toBase64Url(random(16)), path = "vaults/" + keys.vault;
      for (let part = 0; part < parts; part++)
        await json("PUT", `${path}/uploads/${upload}/${part}`, { token: keys.token, body: data.slice(part * PART, (part + 1) * PART) });
      const publish = () => json("POST", path + "/versions", { token: keys.token, body: { upload, parts, base, files } });
      try {
        await publish();
      } catch (error) {
        // The answer may have been lost after the copy was saved. Asking again confirms it without a new version.
        if (!(error instanceof SyncError) || error.code !== "offline") throw error;
        await publish();
      }
      return base + 1;
    },
    async download(keys: Keys, version: number, parts: number) {
      let data = "";
      for (let part = 0; part < parts; part++) {
        const answer = await call("GET", `vaults/${keys.vault}/versions/${version}/${part}`, { token: keys.token });
        if (!answer.ok || !answer.type.startsWith("text/plain")) throw new SyncError("offline");
        data += answer.text;
      }
      return data;
    },
    async erase(keys: Keys) {
      await json("DELETE", "vaults/" + keys.vault, { token: keys.token });
    },
    async offer(keys: Keys, pairing: { id: string; data: string }) {
      const { expiresIn } = await json("POST", `vaults/${keys.vault}/pairings`, { token: keys.token, body: { pairing: pairing.id, data: pairing.data } });
      return Number(expiresIn);
    },
    async waiting(keys: Keys) {
      return (await json("GET", `vaults/${keys.vault}/pairings`, { token: keys.token })).waiting === true;
    },
    async cancelOffer(keys: Keys) {
      await json("DELETE", `vaults/${keys.vault}/pairings`, { token: keys.token });
    },
    async claim(id: string) {
      return String((await json("POST", "pairings/" + id, { body: "{}" })).data);
    },
  };
}
export type SyncServer = ReturnType<typeof syncServer>;
