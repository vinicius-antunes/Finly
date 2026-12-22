/**
 * Sync server: keeps the encrypted copy of a vault and its version number.
 * It never receives the encryption key, so it cannot read values or descriptions.
 */
export type Statement = {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};
export type Database = {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<{ meta: { changes: number } }[]>;
};
export type SyncEnv = { FINLY_SYNC_DB?: Database; FINLY_SYNC_ACTIVATION?: string };

/** Small parts keep each call inside the 10 ms of CPU of the free plan. 1 MB parts went over it. */
export const PART_LIMIT = 256 * 1024;
export const PARTS_LIMIT = 64;
export const KEPT_VERSIONS = 10;
export const VAULTS_LIMIT = 20;
export const FAILURES_LIMIT = 10;
/** A receipt has at most 10 MiB, which becomes 54 parts of encrypted text. */
export const FILE_PARTS_LIMIT = 54;
export const FILES_LIMIT = 200;
/** Room for the 100 MiB of receipts of a device, as text, and for the ones that are about to leave. */
export const FILES_TOTAL = 200 * 1024 * 1024;
export const PAIRING_TIME = 5 * 60_000;
const pendingPartsLimit = 2 * PARTS_LIMIT;
const failureWindow = 15 * 60_000;
const staleUpload = 60 * 60_000;

const identifier = /^[A-Za-z0-9_-]{22}$/;
const secret = /^[A-Za-z0-9_-]{43}$/;
const encoded = /^[A-Za-z0-9_-]+$/;

const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
const failure = (status: number, error: string, extra: Record<string, unknown> = {}) => reply(status, { error, ...extra });

async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Groups an IPv6 network (/64) as one origin. The address is only stored as a hash. */
function network(address: string) {
  if (!address.includes(":")) return address;
  const [start, end = ""] = address.split("::");
  const left = start.split(":").filter(Boolean), right = end.split(":").filter(Boolean);
  const middle = address.includes("::") ? Array(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  return [...left, ...middle, ...right].slice(0, 4).join(":");
}

/** Reads at most `limit` characters, refusing larger bodies before loading them. */
async function readBody(request: Request, limit: number) {
  const declared = Number(request.headers.get("Content-Length") ?? NaN);
  if (!Number.isSafeInteger(declared) || declared < 0) return failure(411, "length-required");
  if (declared > limit) return failure(413, "too-large");
  const text = await request.text();
  return text.length > limit ? failure(413, "too-large") : text;
}

async function readObject(request: Request, limit = 1_000) {
  const text = await readBody(request, limit);
  if (typeof text !== "string") return text;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* Same answer as any other invalid body. */ }
  return failure(400, "invalid-request");
}

/** Receipts a version needs, as [id, parts]. Undefined when the list is invalid. */
function readFiles(value: unknown) {
  if (!Array.isArray(value) || value.length > FILES_LIMIT) return undefined;
  return value.every(row => Array.isArray(row) && row.length === 2 && typeof row[0] === "string" && identifier.test(row[0]) &&
    Number.isSafeInteger(row[1]) && row[1] > 0 && row[1] <= FILE_PARTS_LIMIT) ? JSON.stringify(value) : undefined;
}
/** Listed receipts that are not complete on the server. */
const incomplete = (list: string) => `SELECT json_extract(value, '$[0]') AS file FROM json_each(${list})
  WHERE (SELECT COUNT(*) FROM file_parts WHERE vault = ?1 AND file = json_extract(value, '$[0]')) <> json_extract(value, '$[1]')`;

const latest = "(SELECT COALESCE(MAX(version), 0) FROM versions WHERE vault = ?1)";

async function route(request: Request, db: Database, activation: string, now: number): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/sync\//, "").split("/");
  const method = request.method;
  const token = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  const origin = await sha256(network(request.headers.get("CF-Connecting-IP") ?? "") + "|" + activation);

  async function blocked() {
    const row = await db.prepare("SELECT count FROM failures WHERE origin = ?1 AND until > ?2")
      .bind(origin, now).first<{ count: number }>();
    return (row?.count ?? 0) >= FAILURES_LIMIT;
  }
  /** Counts a refused attempt. A blocked origin stops writing to the database. */
  async function refuse() {
    if (await blocked()) return failure(429, "too-many-attempts");
    await db.batch([
      db.prepare("DELETE FROM failures WHERE until <= ?1").bind(now),
      db.prepare("INSERT INTO failures (origin, count, until) VALUES (?1, 1, ?2) ON CONFLICT (origin) DO UPDATE SET count = count + 1")
        .bind(origin, now + failureWindow),
    ]);
    return failure(401, "unauthorized");
  }

  async function create(vault: string, token: string, limit: number) {
    const hash = await sha256(token);
    const created = await db.prepare(
      "INSERT INTO vaults (id, token_hash, created) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM vaults) < ?4 ON CONFLICT (id) DO NOTHING")
      .bind(vault, hash, now, limit).run();
    if (created.meta.changes) return reply(201, { version: 0 });
    // A repeated request, after a lost answer, confirms the same vault.
    const known = await db.prepare("SELECT token_hash FROM vaults WHERE id = ?1").bind(vault).first<{ token_hash: string }>();
    if (!known) return failure(507, "vaults-limit");
    return known.token_hash === hash ? reply(200, { version: 0 }) : failure(409, "vault-exists");
  }

  if (path.length === 1 && path[0] === "vaults") {
    if (method !== "POST") return failure(405, "method");
    if (await blocked()) return failure(429, "too-many-attempts");
    if (await sha256(request.headers.get("X-Finly-Activation") ?? "") !== await sha256(activation)) return refuse();
    const body = await readObject(request);
    if (body instanceof Response) return body;
    if (typeof body.vault !== "string" || !identifier.test(body.vault) || !secret.test(token)) return failure(400, "invalid-request");
    return create(body.vault, token, VAULTS_LIMIT);
  }

  // The new device has no vault yet. Reading a connection code deletes it, so it works once.
  if (path.length === 2 && path[0] === "pairings") {
    if (method !== "POST") return failure(405, "method");
    if (await blocked()) return failure(429, "too-many-attempts");
    const row = identifier.test(path[1]) && await db.prepare("DELETE FROM pairings WHERE id = ?1 AND expires > ?2 RETURNING data")
      .bind(path[1], now).first<{ data: string }>();
    return row ? reply(200, { data: row.data }) : refuse();
  }

  const [scope, vault, resource, first, second] = path;
  if (scope !== "vaults" || !identifier.test(vault ?? "")) return failure(404, "not-found");
  const owner = secret.test(token) &&
    await db.prepare("SELECT id FROM vaults WHERE id = ?1 AND token_hash = ?2").bind(vault, await sha256(token)).first();
  if (!owner) return refuse();

  if (path.length === 2) {
    if (method === "GET") {
      const { results } = await db.prepare("SELECT version, parts, size, created FROM versions WHERE vault = ?1 ORDER BY version DESC")
        .bind(vault).all<{ version: number; parts: number; size: number; created: number }>();
      return reply(200, { version: results[0]?.version ?? 0, versions: results });
    }
    if (method !== "DELETE") return failure(405, "method");
    await db.batch(["DELETE FROM pairings WHERE vault = ?1", "DELETE FROM parts WHERE vault = ?1", "DELETE FROM file_parts WHERE vault = ?1", "DELETE FROM versions WHERE vault = ?1", "DELETE FROM vaults WHERE id = ?1"]
      .map(sql => db.prepare(sql).bind(vault)));
    return reply(200, { deleted: true });
  }

  // Changing the key: whoever has the current one opens the next vault without the activation code, one place above
  // the limit because the current vault is deleted right after.
  if (path.length === 3 && resource === "successor") {
    if (method !== "POST") return failure(405, "method");
    const body = await readObject(request);
    if (body instanceof Response) return body;
    if (typeof body.vault !== "string" || !identifier.test(body.vault) || typeof body.token !== "string" || !secret.test(body.token))
      return failure(400, "invalid-request");
    return create(body.vault, body.token, VAULTS_LIMIT + 1);
  }

  if (path.length === 3 && resource === "pairings") {
    if (method === "GET") {
      const row = await db.prepare("SELECT expires FROM pairings WHERE vault = ?1 AND expires > ?2").bind(vault, now).first();
      return reply(200, { waiting: !!row });
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM pairings WHERE vault = ?1").bind(vault).run();
      return reply(200, { deleted: true });
    }
    if (method !== "POST") return failure(405, "method");
    const body = await readObject(request);
    if (body instanceof Response) return body;
    const { pairing, data } = body;
    if (typeof pairing !== "string" || !identifier.test(pairing) || typeof data !== "string" || data.length > 200 || !encoded.test(data))
      return failure(400, "invalid-request");
    // One code at a time: a new one cancels the previous.
    await db.batch([
      db.prepare("DELETE FROM pairings WHERE vault = ?1 OR expires <= ?2").bind(vault, now),
      db.prepare("INSERT INTO pairings (id, vault, data, expires) VALUES (?1, ?2, ?3, ?4)").bind(pairing, vault, data, now + PAIRING_TIME),
    ]);
    return reply(201, { expiresIn: PAIRING_TIME });
  }

  if (path.length === 3 && resource === "files") {
    if (method !== "GET") return failure(405, "method");
    const { results } = await db.prepare("SELECT file, COUNT(*) AS parts FROM file_parts WHERE vault = ?1 GROUP BY file")
      .bind(vault).all<{ file: string; parts: number }>();
    return reply(200, { files: results.map(row => [row.file, row.parts]) });
  }

  if (path.length === 5 && resource === "files") {
    const part = Number(second);
    if (!identifier.test(first) || !/^\d{1,2}$/.test(second) || part >= FILE_PARTS_LIMIT) return failure(400, "invalid-request");
    if (method === "GET") {
      const row = await db.prepare("SELECT data FROM file_parts WHERE vault = ?1 AND file = ?2 AND part = ?3")
        .bind(vault, first, part).first<{ data: string }>();
      return row ? new Response(row.data, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } }) : failure(404, "not-found");
    }
    if (method !== "PUT") return failure(405, "method");
    const data = await readBody(request, PART_LIMIT);
    if (typeof data !== "string") return data;
    if (!encoded.test(data)) return failure(400, "invalid-request");
    const saved = await db.prepare(
      `INSERT INTO file_parts (vault, file, part, size, created, data) SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE (SELECT COALESCE(SUM(size), 0) FROM file_parts WHERE vault = ?1 AND NOT (file = ?2 AND part = ?3)) + ?4 <= ?7
       ON CONFLICT (vault, file, part) DO UPDATE SET data = excluded.data, size = excluded.size, created = excluded.created`)
      .bind(vault, first, part, data.length, now, data, FILES_TOTAL).run();
    return saved.meta.changes ? reply(200, { saved: true }) : failure(507, "files-limit");
  }

  if (path.length === 5 && resource === "versions") {
    if (method !== "GET") return failure(405, "method");
    if (!/^[1-9]\d{0,8}$/.test(first) || !/^\d{1,2}$/.test(second)) return failure(404, "not-found");
    const row = await db.prepare(
      "SELECT data FROM parts WHERE vault = ?1 AND part = ?3 AND upload = (SELECT upload FROM versions WHERE vault = ?1 AND version = ?2)")
      .bind(vault, Number(first), Number(second)).first<{ data: string }>();
    return row ? new Response(row.data, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } }) : failure(404, "not-found");
  }

  if (path.length === 5 && resource === "uploads") {
    if (method !== "PUT") return failure(405, "method");
    const part = Number(second);
    if (!identifier.test(first) || !/^\d{1,2}$/.test(second) || part >= PARTS_LIMIT) return failure(400, "invalid-request");
    const data = await readBody(request, PART_LIMIT);
    if (typeof data !== "string") return data;
    if (!encoded.test(data)) return failure(400, "invalid-request");
    const pending = "upload NOT IN (SELECT upload FROM versions WHERE vault = ?1)";
    const statements = [db.prepare(
      `INSERT INTO parts (vault, upload, part, data, size, created) SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE NOT EXISTS (SELECT 1 FROM versions WHERE vault = ?1 AND upload = ?2)
         AND (SELECT COUNT(*) FROM parts WHERE vault = ?1 AND ${pending} AND NOT (upload = ?2 AND part = ?3)) < ?7
       ON CONFLICT (vault, upload, part) DO UPDATE SET data = excluded.data, size = excluded.size, created = excluded.created`)
      .bind(vault, first, part, data, data.length, now, pendingPartsLimit)];
    // Abandoned uploads leave when a new one starts.
    if (part === 0) statements.unshift(
      db.prepare(`DELETE FROM parts WHERE vault = ?1 AND created <= ?2 AND ${pending}`).bind(vault, now - staleUpload));
    const saved = (await db.batch(statements)).at(-1)!;
    return saved.meta.changes ? reply(200, { saved: true }) : failure(409, "upload-closed");
  }

  if (path.length === 3 && resource === "versions") {
    if (method !== "POST") return failure(405, "method");
    const body = await readObject(request, 10_000);
    if (body instanceof Response) return body;
    const { upload, parts, base } = body;
    // Devices from before the receipts send no list: they never have any, and nothing is deleted on their behalf.
    const files = body.files === undefined ? "" : readFiles(body.files);
    if (typeof upload !== "string" || !identifier.test(upload) || !Number.isSafeInteger(base) || Number(base) < 0 ||
      !Number.isSafeInteger(parts) || Number(parts) < 1 || Number(parts) > PARTS_LIMIT || files === undefined) return failure(400, "invalid-request");
    // One transaction: the new version only enters on top of the latest one, with every part and every receipt in place.
    const expired = `version <= ${latest} - ${KEPT_VERSIONS}`;
    const list = files || "[]";
    const statements = [
      db.prepare(
        `INSERT INTO versions (vault, version, upload, parts, size, created)
         SELECT ?1, ?2 + 1, ?3, COUNT(*), SUM(size), ?5 FROM parts WHERE vault = ?1 AND upload = ?3
         HAVING COUNT(*) = ?4 AND MAX(part) = ?4 - 1 AND ${latest} = ?2
           AND NOT EXISTS (SELECT 1 FROM versions WHERE vault = ?1 AND upload = ?3)
           AND NOT EXISTS (${incomplete("?6")})`)
        .bind(vault, Number(base), upload, Number(parts), now, list),
      db.prepare(`DELETE FROM parts WHERE vault = ?1 AND upload IN (SELECT upload FROM versions WHERE vault = ?1 AND ${expired})`).bind(vault),
      db.prepare(`DELETE FROM versions WHERE vault = ?1 AND ${expired}`).bind(vault),
    ];
    // Receipts out of the version just saved leave, except the ones another device may still be sending.
    if (files) statements.push(db.prepare(
      `DELETE FROM file_parts WHERE vault = ?1 AND created <= ?2 AND file NOT IN (SELECT json_extract(value, '$[0]') FROM json_each(?3))
         AND EXISTS (SELECT 1 FROM versions WHERE vault = ?1 AND upload = ?4 AND version = ${latest})`)
      .bind(vault, now - staleUpload, list, upload));
    const [saved] = await db.batch(statements);
    if (saved.meta.changes) return reply(201, { version: Number(base) + 1 });
    const state = await db.prepare(
      `SELECT ${latest} AS version, (SELECT version FROM versions WHERE vault = ?1 AND upload = ?2) AS confirmed`)
      .bind(vault, upload).first<{ version: number; confirmed: number | null }>();
    // A repeated request, after a lost answer, confirms the version already saved.
    if (state?.confirmed) return reply(200, { version: state.confirmed });
    if (state?.version !== base) return failure(409, "conflict", { version: state?.version ?? 0 });
    const missing = await db.prepare(incomplete("?2")).bind(vault, list).first();
    return failure(422, missing ? "missing-files" : "incomplete-upload");
  }
  return failure(404, "not-found");
}

export async function handleSync(request: Request, env: SyncEnv, now = Date.now()): Promise<Response> {
  // Projects without the database and the activation code do not offer sync.
  if (!env.FINLY_SYNC_DB || !env.FINLY_SYNC_ACTIVATION) return failure(404, "not-found");
  try {
    return await route(request, env.FINLY_SYNC_DB, env.FINLY_SYNC_ACTIVATION, now);
  } catch {
    // Daily quota or a database failure. The device keeps its data and tries again later.
    return failure(503, "unavailable");
  }
}
