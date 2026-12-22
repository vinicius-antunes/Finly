/** The real sync server over an in-memory SQLite with the published tables. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleSync } from "../../server/sync/handler.ts";

export const activation = "codigo-sintetico";
export function database() {
  const db = new DatabaseSync(":memory:");
  const schema = readFileSync(new URL("../../server/sync/schema.sql", import.meta.url), "utf8");
  db.exec(schema);
  db.exec(schema);
  const statement = (sql, values = []) => {
    // D1 binds ?1, ?2… by position.
    const named = Object.fromEntries(values.map((value, index) => ["?" + (index + 1), value]));
    const query = () => values.length ? [named] : [];
    return {
      bind: (...next) => statement(sql, next),
      first: async () => db.prepare(sql).get(...query()) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...query()) }),
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...query()).changes) } }),
      now: () => ({ meta: { changes: Number(db.prepare(sql).run(...query()).changes) } }),
    };
  };
  return {
    raw: db, prepare: statement,
    batch: async statements => {
      db.exec("BEGIN");
      try { const results = statements.map(item => item.now()); db.exec("COMMIT"); return results; }
      catch (error) { db.exec("ROLLBACK"); throw error; }
    },
  };
}
export const count = (db, table) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
export function client(db, { address = "203.0.113.7", now, env = { FINLY_SYNC_DB: db, FINLY_SYNC_ACTIVATION: activation } } = {}) {
  return (path, init) => {
    const headers = new Headers(init.headers);
    headers.set("CF-Connecting-IP", address);
    if (init.body !== undefined) headers.set("Content-Length", String(Buffer.byteLength(init.body)));
    return handleSync(new Request("https://finly.test/api/sync/" + path, { ...init, headers }), env, now);
  };
}

/** Everything the server keeps, as text. */
export const dump = db => JSON.stringify(["vaults", "versions", "parts", "file_parts", "failures", "pairings"]
  .map(table => db.raw.prepare(`SELECT * FROM ${table}`).all()));

/** A small synthetic PDF and the row that describes it. */
export function document(label, size = 0) {
  const bytes = Buffer.from(`%PDF-1.4\n${label}\n${"x".repeat(size)}\n%%EOF\n`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { blob: new Blob([bytes], { type: "application/pdf" }), sha256, size: bytes.length, name: label + ".pdf", mime: "application/pdf" };
}
/** Receipt files of a device, in memory. */
export function deviceFiles() {
  const rows = new Map();
  return { rows, get: async hash => rows.get(hash), keep: receipts => { for (const { receipt, blob } of receipts) rows.set(receipt.sha256, blob); } };
}

/** What a device keeps, in memory. */
export function deviceStore() {
  let kept, replaced = false;
  const copies = [];
  return {
    read: async () => kept && structuredClone(kept), write: async value => { kept = structuredClone(value); }, clear: async () => { kept = undefined; },
    keepCopy: async raw => { copies.unshift({ key: String(copies.length), at: new Date().toISOString(), raw }); }, copies: async () => copies,
    wasReplaced: () => replaced, forgetReplaced: () => { replaced = false; }, replace: () => { replaced = true; },
  };
}
