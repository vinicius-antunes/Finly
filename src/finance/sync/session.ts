import { ensureBackupProfile } from "../../experimental/profile.ts";
import { knownState, validate, type State } from "../model.ts";
import { allReceipts, type PendingReceipt, type Receipt } from "../receipts/model.ts";
import { deriveKeys, fileId, fromBase64Url, newPairingCode, newSecret, openCopy, openFile, preparePairing, readPairingCode, readRecoveryCode,
  recoveryCode, sealCopy, sealedFileLength, sealFile, sealPairing, SyncCodeError, toBase64Url, type Bytes, type Keys } from "./codes.ts";
import { same } from "./compare.ts";
import type { Connection, ConnectionStore, Device } from "./connection.ts";
import { mergeStates, type Choice, type Conflict, type Notice } from "./merge.ts";
import { fileParts, SyncError, type RemoteFile, type SyncServer } from "./server.ts";

export type Offer = { code: string; expiresAt: number };
/** A copy already opened and checked, waiting for the person to accept it on this device. */
export type Received = { state: State; connection: Connection; receipts: PendingReceipt[] };
/** The receipts kept on this device, by SHA-256. */
export type Files = {
  get(hash: string): Promise<Blob | undefined>;
  progress?(text: string): void;
};
/** What travels encrypted. The first copies had only the state. */
type Copy = { state: State; devices: Device[]; replacedAt?: number };
export type Outcome =
  /** Everything sent and received. `received` tells whether this device changed. */
  | { status: "done"; received: boolean; notices: Notice[] }
  | { status: "choose"; conflicts: Conflict[] }
  /** There is something to receive, but the person is in the middle of something. */
  | { status: "waiting" }
  /** Another device or tab was faster. Run again. */
  | { status: "retry" }
  | { status: "off" }
  /** The copy was deleted or its key was changed. */
  | { status: "gone" };
export type SyncInput = {
  state: State;
  choices?: Readonly<Record<string, Choice>>;
  /** Asked right before changing this device. */
  busy?: () => boolean;
  /** Saves the received state here, with the receipts that were missing. False when the base changed in the meantime. */
  apply: (next: State, receipts: PendingReceipt[]) => Promise<boolean>;
};

const now = () => new Date().toISOString();
/** Each device counts its own saves, so the revision says nothing about the content. */
const sameContent = (a: State, b: State) => same({ ...a, revision: 0 }, { ...b, revision: 0 });
const refusedByServer = (error: unknown) => error instanceof SyncError && error.code === "unauthorized";

function readState(value: unknown): State {
  validate(value);
  ensureBackupProfile(value.experimentalProfile);
  return knownState(value);
}
function readCopy(raw: string): Copy {
  const content = JSON.parse(raw) as { format?: unknown; state?: unknown; devices?: unknown; replacedAt?: unknown };
  if (content.format === undefined) return { state: readState(content), devices: [] };
  if (content.format !== 1) throw new SyncCodeError("A cópia foi feita por outra versão do Finly. Atualize este aparelho.");
  const devices = (Array.isArray(content.devices) ? content.devices as Partial<Device>[] : [])
    .filter((row): row is Device => !!row && typeof row.id === "string" && typeof row.name === "string" && Number.isFinite(Date.parse(row.at ?? "")))
    .map(({ id, name, at }) => ({ id, name: name.slice(0, 60), at })).slice(0, 20);
  return { state: readState(content.state), devices, ...(Number.isSafeInteger(content.replacedAt) ? { replacedAt: content.replacedAt as number } : {}) };
}

/** One row for each different content. */
const contents = (state: State) => [...new Map(allReceipts(state).map(row => [row.sha256, row])).values()];

export function syncSession(server: SyncServer, store: ConnectionStore, files: Files, deviceName: () => string = () => "Aparelho") {
  const keysOf = (secret: string) => deriveKeys(fromBase64Url(secret));

  async function required() {
    const connection = await store.read();
    if (!connection?.version) throw Error("Este aparelho não está conectado.");
    return connection;
  }

  const remoteFile = async (keys: Keys, { sha256, size }: Receipt): Promise<RemoteFile> =>
    [await fileId(keys, sha256), fileParts(sealedFileLength(size))];

  /** Sends the receipts the server does not have yet. A stopped sending continues with the ones that are left. */
  async function sendFiles(keys: Keys, rows: Receipt[]) {
    if (!rows.length) return;
    const there = await server.files(keys);
    const left: Receipt[] = [];
    for (const row of rows) {
      const [id, parts] = await remoteFile(keys, row);
      if (there.get(id) !== parts) left.push(row);
    }
    for (const [index, row] of left.entries()) {
      files.progress?.(`Enviando comprovante ${index + 1} de ${left.length}`);
      const blob = await files.get(row.sha256);
      if (!blob) throw Error(`O arquivo do comprovante "${row.name}" não está neste aparelho. Anexe de novo ou restaure um backup completo.`);
      const { id, data } = await sealFile(keys, row.sha256, new Uint8Array(await blob.arrayBuffer()));
      await server.uploadFile(keys, id, data);
    }
  }

  /** Receipts already received and not saved yet, so waiting for the person does not download them again. */
  const fetched = new Map<string, Blob>();
  async function fetchFiles(keys: Keys, state: State): Promise<PendingReceipt[]> {
    const missing: Receipt[] = [];
    for (const row of contents(state)) if (!await files.get(row.sha256)) missing.push(row);
    for (const [index, row] of missing.entries()) {
      if (fetched.has(row.sha256)) continue;
      files.progress?.(`Recebendo comprovante ${index + 1} de ${missing.length}`);
      const content = await openFile(keys, row.sha256, await server.downloadFile(keys, await remoteFile(keys, row)));
      fetched.set(row.sha256, new Blob([content], { type: row.mime }));
    }
    return missing.map(receipt => ({ receipt, blob: fetched.get(receipt.sha256)! }));
  }

  /** Sends a state as the version after the one this device knows, and remembers it as the common point. */
  async function push(connection: Connection, keys: Keys, state: State, leaving = false): Promise<Connection> {
    const id = connection.device ?? toBase64Url(newSecret()).slice(0, 12), version = connection.version + 1;
    const others = (connection.devices ?? []).filter(row => row.id !== id);
    const devices = leaving ? others : [...others, { id, name: deviceName(), at: now() }];
    const replacedAt = connection.replacing ? version : connection.replacedAt;
    const raw = JSON.stringify({ format: 1, state, devices, ...(replacedAt ? { replacedAt } : {}) });
    // Every receipt of the last version is already there.
    const rows = contents(state), known = new Set(connection.base ? contents(JSON.parse(connection.base) as State).map(row => row.sha256) : []);
    await sendFiles(keys, rows.filter(row => !known.has(row.sha256)));
    const needed = await Promise.all(rows.map(row => remoteFile(keys, row))), sealed = await sealCopy(keys, version, raw);
    try {
      await server.upload(keys, connection.version, sealed, needed);
    } catch (error) {
      if (!(error instanceof SyncError) || error.code !== "missing-files") throw error;
      // Sent long ago and never used by a version, so the server had let it go.
      await sendFiles(keys, rows);
      await server.upload(keys, connection.version, sealed, needed);
    }
    const { replacing: _, ...rest } = connection;
    const saved: Connection = { ...rest, version, base: JSON.stringify(state), at: now(), device: id, devices, ...(replacedAt ? { replacedAt } : {}) };
    await store.write(saved);
    return saved;
  }

  /** The last copy read, so looking again while the person decides does not download it again. */
  let last: { vault: string; version: number; copy: Copy } | undefined;
  async function fetchCopy(keys: Keys, version: number, parts: number) {
    if (last?.vault === keys.vault && last.version === version) return last.copy;
    const copy = readCopy(await openCopy(keys, version, await server.download(keys, version, parts)));
    last = { vault: keys.vault, version, copy };
    return copy;
  }

  async function receive(secret: Bytes): Promise<Received> {
    const keys = await deriveKeys(secret);
    const { version, parts } = await server.latest(keys);
    if (!version) throw Error("O outro aparelho ainda não terminou de enviar a cópia.");
    const { state, devices, replacedAt } = await fetchCopy(keys, version, parts);
    const receipts = await fetchFiles(keys, state);
    return { state, receipts, connection: { secret: toBase64Url(secret), version, base: JSON.stringify(state), at: now(), devices,
      ...(replacedAt ? { replacedAt } : {}) } };
  }

  /** The copy of a key that is no longer used. Tried again on every sync until the server confirms. */
  async function deleteRetired(connection: Connection): Promise<Connection> {
    if (!connection.retired) return connection;
    try {
      await server.erase(await keysOf(connection.retired));
    } catch (error) {
      if (!refusedByServer(error)) return connection;
    }
    const { retired: _, ...rest } = connection;
    await store.write(rest);
    return rest;
  }

  async function sync({ state, choices, busy, apply }: SyncInput): Promise<Outcome> {
    let connection = await store.read();
    if (!connection?.version || !connection.base) return { status: "off" };
    if (connection.gone) return { status: "gone" };
    connection = await deleteRetired(connection);
    const keys = await keysOf(connection.secret);
    let latest: Awaited<ReturnType<SyncServer["latest"]>>;
    try {
      latest = await server.latest(keys);
    } catch (error) {
      if (!refusedByServer(error)) throw error;
      await store.write({ ...connection, gone: true });
      return { status: "gone" };
    }
    if (latest.version < connection.version) throw Error("O servidor respondeu com uma cópia antiga. Nada mudou neste aparelho.");

    const base = JSON.parse(connection.base!) as State;
    const incoming: Copy = latest.version === connection.version
      ? { state: base, devices: connection.devices ?? [], replacedAt: connection.replacedAt }
      : await fetchCopy(keys, latest.version, latest.parts);
    const replacedHere = store.wasReplaced() || !!connection.replacing;
    const replacedThere = (incoming.replacedAt ?? 0) > connection.version;
    const untouched = !replacedHere && sameContent(state, base);

    let next = incoming.state, notices: Notice[] = [], replacing = false;
    if (!untouched && connection.replacing && latest.version === connection.version) {
      // Already chosen, only the sending failed.
      next = state;
      replacing = true;
    } else if (!untouched) {
      const restored = replacedHere ? "local" as const : replacedThere ? "remote" as const : undefined;
      const merged = mergeStates({ base, local: state, remote: incoming.state, choices, ...(restored ? { restored } : {}) });
      if (merged.status === "choose") return merged;
      next = merged.state;
      notices = merged.notices;
      replacing = merged.from === "local" && (!!restored || !sameContent(incoming.state, base));
    }

    const received = !sameContent(next, state);
    if (received) {
      if (busy?.()) return { status: "waiting" };
      let receipts: PendingReceipt[];
      try {
        receipts = await fetchFiles(keys, next);
      } catch (error) {
        // Another device deleted the receipt and sent a new version in the meantime.
        if (error instanceof SyncError && error.code === "not-found" && (await server.latest(keys)).version !== latest.version) return { status: "retry" };
        throw error;
      }
      await store.keepCopy(JSON.stringify(state));
      if (busy?.()) return { status: "waiting" };
      if (!await apply(next, receipts)) return { status: "retry" };
      fetched.clear();
    }
    const { replacing: _, replacedAt: __, ...rest } = connection;
    connection = { ...rest, version: latest.version, base: JSON.stringify(incoming.state), devices: incoming.devices,
      at: latest.version === connection.version ? connection.at : now(),
      ...(incoming.replacedAt ? { replacedAt: incoming.replacedAt } : {}), ...(replacing ? { replacing: true as const } : {}) };
    await store.write(connection);
    store.forgetReplaced();
    last = undefined;

    const listed = connection.devices!.some(row => row.id === connection!.device);
    if (!listed || replacing || !sameContent(next, incoming.state)) {
      try {
        await push(connection, keys, next);
      } catch (error) {
        if (error instanceof SyncError && error.code === "conflict") return { status: "retry" };
        throw error;
      }
    }
    return { status: "done", received, notices };
  }

  return {
    read: () => store.read(),
    copies: () => store.copies(),
    sync,
    /** First device: creates the vault and sends the first copy. Trying again continues where it stopped. */
    async turnOn(state: State, activation: string) {
      const known = await store.read();
      if (known?.version && !known.gone) throw Error("A sincronização já está ligada neste aparelho.");
      const connection: Connection = known && !known.gone ? known : { secret: toBase64Url(newSecret()), version: 0, base: null, at: now() };
      // Saved before the first call, so a lost answer never leaves a second vault behind.
      await store.write(connection);
      const keys = await keysOf(connection.secret);
      try {
        await server.create(keys, activation.trim());
      } catch (error) {
        throw refusedByServer(error) ? new SyncError("unauthorized", "Código de ativação incorreto.") : error;
      }
      // An unfinished activation has no other device: its first copy may already be there.
      const saved = await push({ ...connection, version: (await server.latest(keys)).version }, keys, state);
      store.forgetReplaced();
      return saved;
    },
    /** Connection code for another device, which receives the last copy sent. */
    async offer(): Promise<Offer> {
      const connection = await required(), code = newPairingCode();
      const expiresIn = await server.offer(await keysOf(connection.secret), await sealPairing(code, fromBase64Url(connection.secret)));
      return { code, expiresAt: Date.now() + expiresIn };
    },
    waiting: async () => server.waiting(await keysOf((await required()).secret)),
    cancelOffer: async () => server.cancelOffer(await keysOf((await required()).secret)),
    /** New device, by QR code or typed code. Nothing changes here until `accept`. */
    async join(text: string) {
      const code = readPairingCode(text);
      if (!code) throw new SyncCodeError("Código de conexão incompleto. São 4 grupos de 4 caracteres.");
      const { id, open } = await preparePairing(code);
      let data: string;
      try {
        data = await server.claim(id);
      } catch (error) {
        throw refusedByServer(error)
          ? new SyncError("unauthorized", "Código incorreto, já usado ou vencido. Gere outro no aparelho conectado.") : error;
      }
      return receive(await open(data));
    },
    async recover(text: string) {
      const secret = await readRecoveryCode(text);
      try {
        return await receive(secret);
      } catch (error) {
        throw refusedByServer(error)
          ? new SyncError("unauthorized", "Nenhuma cópia encontrada para este código de recuperação.") : error;
      }
    },
    /** Safety copy of what is here before `accept`. */
    keepCopy: (state: State) => store.keepCopy(JSON.stringify(state)),
    /** Call after the received state was saved on this device. The next sync adds this device to the list. */
    async accept({ connection }: Received) {
      const unfinished = await store.read();
      await store.write(connection);
      store.forgetReplaced();
      fetched.clear();
      // An activation that never finished here may have left an empty vault that nobody else can reach.
      if (unfinished && !unfinished.version && unfinished.secret !== connection.secret)
        await keysOf(unfinished.secret).then(server.erase).catch(() => undefined);
    },
    recoveryCode: async () => recoveryCode(fromBase64Url((await required()).secret)),
    /**
     * Changes the key, so every other device loses access at once, even one that is lost. The others have to connect
     * again and the recovery code changes. Call after a finished sync; trying again continues where it stopped.
     */
    async changeKey(state: State) {
      let connection = await required();
      if (!connection.next) {
        connection = { ...connection, next: toBase64Url(newSecret()) };
        await store.write(connection);
      }
      const secret = connection.next!, keys = await keysOf(secret);
      await server.succeed(await keysOf(connection.secret), keys);
      const { version } = await server.latest(keys);
      await deleteRetired(await push({ secret, version, base: null, at: now(), device: connection.device, retired: connection.secret }, keys, state));
    },
    /** Only this device leaves. The copy and the other devices stay. */
    async disconnect() {
      const connection = await store.read();
      if (connection?.version && connection.base && !connection.gone) try {
        await push(connection, await keysOf(connection.secret), JSON.parse(connection.base) as State, true);
      } catch { /* Without internet the name stays in the list of the others until they remove it. */ }
      await store.clear();
    },
    /** Deletes the copy for everyone. The bases on the devices stay. */
    async erase() {
      const connection = await store.read();
      if (!connection) return;
      if (connection.retired) await deleteRetired(connection);
      try {
        await server.erase(await keysOf(connection.secret));
      } catch (error) {
        // Already deleted by another device.
        if (!refusedByServer(error)) throw error;
      }
      await store.clear();
    },
  };
}
export type SyncSession = ReturnType<typeof syncSession>;
