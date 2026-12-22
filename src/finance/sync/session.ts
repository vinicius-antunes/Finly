import { ensureBackupProfile } from "../../experimental/profile.ts";
import { knownState, validate, type State } from "../model.ts";
import { allReceipts } from "../receipts/model.ts";
import { deriveKeys, fromBase64Url, newPairingCode, newSecret, openCopy, preparePairing, readPairingCode, readRecoveryCode,
  recoveryCode, sealCopy, sealPairing, SyncCodeError, toBase64Url, type Bytes } from "./codes.ts";
import type { Connection, ConnectionStore } from "./connection.ts";
import { SyncError, type SyncServer } from "./server.ts";

export type Offer = { code: string; expiresAt: number };
/** A copy already opened and checked, waiting for the person to accept it on this device. */
export type Received = { state: State; connection: Connection };

const receiptsPending = "Esta base tem comprovantes, e a sincronização ainda não envia arquivos. Isso entra em uma próxima etapa.";
const now = () => new Date().toISOString();

/** Each device counts its own saves, so the revision says nothing about the content. */
const content = (state: State) => JSON.stringify({ ...state, revision: 0 });

export function syncSession(server: SyncServer, store: ConnectionStore) {
  const keysOf = (connection: Connection) => deriveKeys(fromBase64Url(connection.secret));

  async function required() {
    const connection = await store.read();
    if (!connection?.version) throw Error("Este aparelho não está conectado.");
    return connection;
  }

  /** Sends the base of this device. Nothing is sent over a version this device has not seen. */
  async function push(connection: Connection, state: State): Promise<Connection> {
    if (allReceipts(state).length) throw Error(receiptsPending);
    const keys = await keysOf(connection), raw = JSON.stringify(state);
    const { version } = await server.latest(keys);
    // An unfinished activation has no other device: its first copy may already be there.
    const base = connection.version || version;
    if (version > base) throw new SyncError("conflict");
    if (connection.version === version && connection.base && content(JSON.parse(connection.base) as State) === content(state)) return connection;
    const saved = { ...connection, version: await server.upload(keys, base, await sealCopy(keys, base + 1, raw)), base: raw, at: now() };
    await store.write(saved);
    return saved;
  }

  async function receive(secret: Bytes): Promise<Received> {
    const keys = await deriveKeys(secret);
    const { version, parts } = await server.latest(keys);
    if (!version) throw Error("O outro aparelho ainda não terminou de enviar a cópia.");
    const raw = await openCopy(keys, version, await server.download(keys, version, parts));
    const copy: unknown = JSON.parse(raw);
    validate(copy);
    ensureBackupProfile(copy.experimentalProfile);
    const state = knownState(copy);
    if (allReceipts(state).length) throw Error(receiptsPending);
    return { state, connection: { secret: toBase64Url(secret), version, base: JSON.stringify(state), at: now() } };
  }

  return {
    read: () => store.read(),
    /** First device: creates the vault and sends the first copy. Trying again continues where it stopped. */
    async turnOn(state: State, activation: string) {
      if (allReceipts(state).length) throw Error(receiptsPending);
      const known = await store.read();
      if (known?.version) throw Error("A sincronização já está ligada neste aparelho.");
      const connection = known ?? { secret: toBase64Url(newSecret()), version: 0, base: null, at: now() };
      // Saved before the first call, so a lost answer never leaves a second vault behind.
      await store.write(connection);
      try {
        await server.create(await keysOf(connection), activation.trim());
      } catch (error) {
        throw error instanceof SyncError && error.code === "unauthorized" ? new SyncError(error.code, "Código de ativação incorreto.") : error;
      }
      return push(connection, state);
    },
    /** Connection code for another device. Sends this base first, unless another device sent a newer one. */
    async offer(state: State): Promise<Offer & { connection: Connection; newer: boolean }> {
      let connection = await required(), newer = false;
      try {
        connection = await push(connection, state);
      } catch (error) {
        if (error instanceof SyncError && error.code === "unauthorized")
          throw new SyncError(error.code, "A cópia não existe mais no servidor. Desconecte este aparelho e ligue a sincronização de novo.");
        if (!(error instanceof SyncError) || error.code !== "conflict") throw error;
        newer = true;
      }
      const code = newPairingCode();
      const expiresIn = await server.offer(await keysOf(connection), await sealPairing(code, fromBase64Url(connection.secret)));
      return { code, expiresAt: Date.now() + expiresIn, connection, newer };
    },
    waiting: async () => server.waiting(await keysOf(await required())),
    cancelOffer: async () => server.cancelOffer(await keysOf(await required())),
    /** New device, by QR code or typed code. Nothing changes here until `accept`. */
    async join(text: string) {
      const code = readPairingCode(text);
      if (!code) throw new SyncCodeError("Código de conexão incompleto. São 4 grupos de 4 caracteres.");
      const { id, open } = await preparePairing(code);
      let data: string;
      try {
        data = await server.claim(id);
      } catch (error) {
        throw error instanceof SyncError && error.code === "unauthorized"
          ? new SyncError(error.code, "Código incorreto, já usado ou vencido. Gere outro no aparelho conectado.") : error;
      }
      return receive(await open(data));
    },
    async recover(text: string) {
      const secret = await readRecoveryCode(text);
      try {
        return await receive(secret);
      } catch (error) {
        throw error instanceof SyncError && error.code === "unauthorized"
          ? new SyncError(error.code, "Nenhuma cópia encontrada para este código de recuperação.") : error;
      }
    },
    /** Call after the received state was saved on this device. */
    async accept({ connection }: Received) {
      const unfinished = await store.read();
      await store.write(connection);
      // An activation that never finished here may have left an empty vault that nobody else can reach.
      if (unfinished && !unfinished.version && unfinished.secret !== connection.secret)
        await keysOf(unfinished).then(server.erase).catch(() => undefined);
    },
    recoveryCode: async () => recoveryCode(fromBase64Url((await required()).secret)),
    /** Only this device leaves. The copy and the other devices stay. */
    disconnect: () => store.clear(),
    /** Deletes the copy for everyone. The bases on the devices stay. */
    async erase() {
      const connection = await store.read();
      if (!connection) return;
      try {
        await server.erase(await keysOf(connection));
      } catch (error) {
        // Already deleted by another device.
        if (!(error instanceof SyncError) || error.code !== "unauthorized") throw error;
      }
      await store.clear();
    },
  };
}
export type SyncSession = ReturnType<typeof syncSession>;
