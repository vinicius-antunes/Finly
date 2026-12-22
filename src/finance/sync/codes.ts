import { STATE_LIMIT } from "../state-limits.ts";
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";

/**
 * Keys of the sync. One secret of 160 bits opens everything: it stays on the connected devices and, written as text,
 * is the recovery code. The server receives the vault id and the access token derived from it, never the secret.
 */
export type Bytes = Uint8Array<ArrayBuffer>;
export type Keys = { vault: string; token: string; copy: CryptoKey };

const SECRET = 20, CODE = 10, NONCE = 12, FORMAT = 1;
/** Crockford base32: no I, L, O or U, so a code read aloud or typed has no lookalikes. */
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const encoder = new TextEncoder();

export class SyncCodeError extends Error {}

export const random = (size: number): Bytes => crypto.getRandomValues(new Uint8Array(size));
export const newSecret = () => random(SECRET);

export function toBase64Url(bytes: Bytes) {
  let text = "";
  for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Bytes {
  return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
}

function toBase32(bytes: Bytes) {
  let text = "", bits = 0, value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    for (bits += 8; bits >= 5; bits -= 5) text += alphabet[(value >>> (bits - 5)) & 31];
    value &= 31;
  }
  return text;
}

function fromBase32(text: string, size: number): Bytes {
  const bytes = new Uint8Array(size);
  let bits = 0, value = 0, at = 0;
  for (const char of text) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) bytes[at++] = (value >>> (bits -= 8)) & 255;
    value &= 255;
  }
  return bytes;
}

const group = (text: string) => text.match(/.{4}/g)!.join("-");
/** Accepts lower case, spaces, hyphens and the usual lookalikes. */
const clean = (text: string) => text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
const valid = (text: string, length: number) => text.length === length && [...text].every(char => alphabet.includes(char));

async function checksum(secret: Bytes) {
  return toBase32(new Uint8Array(await crypto.subtle.digest("SHA-256", secret)).slice(0, 5)).slice(0, 4);
}

/** 32 characters of the secret and 4 that catch typing mistakes. */
export async function recoveryCode(secret: Bytes) {
  return group(toBase32(secret) + await checksum(secret));
}

export async function readRecoveryCode(text: string): Promise<Bytes> {
  const code = clean(text);
  const secret = valid(code, 36) ? fromBase32(code.slice(0, 32), SECRET) : undefined;
  if (!secret || await checksum(secret) !== code.slice(32))
    throw new SyncCodeError("Código de recuperação incorreto. Confira os 9 grupos de 4 caracteres.");
  return secret;
}

const prefix = "FINLY1:";
export const newPairingCode = () => group(toBase32(random(CODE)));
/** Not a link on purpose: outside the Finly the camera only shows text. */
export const pairingQr = (code: string) => prefix + clean(code);

/** Reads what was typed or the content of a QR code. Undefined when it is not a connection code of the Finly. */
export function readPairingCode(text: string) {
  const trimmed = text.trim().toUpperCase();
  const code = clean(trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed);
  return valid(code, 16) ? group(code) : undefined;
}

async function expand(material: Bytes, purpose: string, size: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode("finly-sync-1"), info: encoder.encode(purpose) }, key, size * 8));
}
const aes = (bytes: Bytes) => crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);

export async function deriveKeys(secret: Bytes): Promise<Keys> {
  const [vault, token, copy] = await Promise.all([expand(secret, "vault", 16), expand(secret, "token", 32), expand(secret, "copy", 32)]);
  return { vault: toBase64Url(vault), token: toBase64Url(token), copy: await aes(copy) };
}

async function encrypt(key: CryptoKey, content: Bytes, context: string) {
  const nonce = random(NONCE);
  const body = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: encoder.encode(context) }, key, content));
  const result = new Uint8Array(1 + NONCE + body.length);
  result[0] = FORMAT;
  result.set(nonce, 1);
  result.set(body, 1 + NONCE);
  return result;
}

async function decrypt(key: CryptoKey, sealed: Bytes, context: string): Promise<Bytes> {
  if (sealed[0] !== FORMAT) throw new SyncCodeError("A cópia foi feita por outra versão do Finly. Atualize este aparelho.");
  try {
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealed.slice(1, 1 + NONCE), additionalData: encoder.encode(context) }, key, sealed.slice(1 + NONCE)));
  } catch {
    throw new SyncCodeError("A cópia recebida está danificada ou foi alterada. Os dados deste aparelho não mudaram.");
  }
}

/** The vault and the version are part of the seal: an old copy cannot be passed off as a new one. */
const place = (keys: Keys, version: number) => `finly-copy|${keys.vault}|${version}`;

export async function sealCopy(keys: Keys, version: number, raw: string) {
  return toBase64Url(await encrypt(keys.copy, gzipSync(strToU8(raw)) as Bytes, place(keys, version)));
}

export async function openCopy(keys: Keys, version: number, text: string) {
  const content = await decrypt(keys.copy, fromBase64Url(text), place(keys, version));
  const size = new DataView(content.buffer).getUint32(content.length - 4, true);
  if (size > STATE_LIMIT) throw new SyncCodeError("A cópia recebida passa do limite deste aparelho.");
  return strFromU8(gunzipSync(content));
}

/** What the server needs to deliver a connection, without being able to open it. */
async function pairingKeys(code: string) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(clean(code)), "PBKDF2", false, ["deriveBits"]);
  const stretched = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: encoder.encode("finly-pairing-1"), iterations: 600_000 }, material, 256));
  const [id, key] = await Promise.all([expand(stretched, "pairing-id", 16), expand(stretched, "pairing-key", 32)]);
  return { id: toBase64Url(id), key: await aes(key) };
}

export async function sealPairing(code: string, secret: Bytes) {
  const { id, key } = await pairingKeys(code);
  return { id, data: toBase64Url(await encrypt(key, secret, "finly-pairing|" + id)) };
}

export async function preparePairing(code: string) {
  const { id, key } = await pairingKeys(code);
  return { id, open: async (data: string) => {
    const secret = await decrypt(key, fromBase64Url(data), "finly-pairing|" + id);
    if (secret.length !== SECRET) throw new SyncCodeError("Código de conexão inválido.");
    return secret;
  } };
}
