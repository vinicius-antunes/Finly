import { ZIP_LIMIT } from "../receipts/model.ts";

// V1: ASCII magic, version byte, 16-byte salt, 12-byte nonce, AES-GCM
// ciphertext with a 128-bit tag. The entire fixed header is authenticated.
const MAGIC = new TextEncoder().encode("FINLYBK");
const VERSION = 1;
const SALT_OFFSET = MAGIC.length + 1;
const NONCE_OFFSET = SALT_OFFSET + 16;
const HEADER = NONCE_OFFSET + 12;
const TAG = 16;
export const ENCRYPTED_LIMIT = ZIP_LIMIT + HEADER + TAG;

function passwordBytes(password: string) {
  if (password.length < 12 || password.length > 1024)
    throw Error("Use uma senha de 12 a 1.024 caracteres.");
  return new TextEncoder().encode(password);
}

async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const bytes = passwordBytes(password);
  try {
    const material = await crypto.subtle.importKey(
      "raw",
      bytes,
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    bytes.fill(0);
  }
}

function options(header: Uint8Array<ArrayBuffer>): AesGcmParams {
  return {
    name: "AES-GCM",
    iv: header.subarray(NONCE_OFFSET),
    additionalData: header,
    tagLength: 128,
  };
}

export async function encryptBackup(
  zip: Uint8Array<ArrayBuffer>,
  password: string,
) {
  if (!zip.length || zip.length > ZIP_LIMIT)
    throw Error("Tamanho de backup inválido.");
  const header = new Uint8Array(HEADER);
  header.set(MAGIC);
  header[MAGIC.length] = VERSION;
  crypto.getRandomValues(header.subarray(SALT_OFFSET));
  const secret = await key(
    password,
    header.subarray(SALT_OFFSET, NONCE_OFFSET),
  );
  const encrypted = await crypto.subtle.encrypt(options(header), secret, zip);
  return new Blob([header, encrypted], { type: "application/octet-stream" });
}

export async function decryptBackup(file: Blob, password: string) {
  if (!globalThis.crypto?.subtle)
    throw Error("Desbloqueie o backup em HTTPS ou localhost.");
  if (file.size <= HEADER + TAG || file.size > ENCRYPTED_LIMIT)
    throw Error("Tamanho de backup criptografado inválido.");
  const header = new Uint8Array(await file.slice(0, HEADER).arrayBuffer());
  if (
    !MAGIC.every((byte, i) => header[i] === byte) ||
    header[MAGIC.length] !== VERSION
  )
    throw Error("Formato ou versão de backup criptografado incompatível.");
  const secret = await key(
    password,
    header.subarray(SALT_OFFSET, NONCE_OFFSET),
  );
  const body = await file.slice(HEADER).arrayBuffer();
  try {
    const decrypted = await crypto.subtle.decrypt(
      options(header),
      secret,
      body,
    );
    return new Blob([decrypted], { type: "application/zip" });
  } catch {
    throw Error("Senha incorreta ou backup criptografado alterado.");
  }
}
