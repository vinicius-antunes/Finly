import { READY_CATEGORIES } from "../entry-system/catalog.ts";
import type { Account, Category, Operation } from "../entry-system/contracts.ts";
import { possibleDuplicates } from "../entry-system/commands.ts";
import type { ImportBatch } from "../importer/integration/history.ts";
import { validate, type State } from "../model.ts";
import { fingerprint, same, sameRecords } from "./compare.ts";
import { mergeHistory } from "./histories.ts";
import { assemble, createdBy, factsOf, flatten, idOf, kindOf, type Facts, type MemberRecord,
  type OccurrenceRecord, type RecordKey, type Records, type RecurrenceRecord } from "./records.ts";

/** local is this device; remote is the copy that came from the other one. */
export type Side = "local" | "remote";
export type Choice = Side | "both";
export type Reason =
  /** Both devices changed the same item. */
  | "edited"
  /** One device deleted what the other changed or used. */
  | "deleted"
  /** Changes that depend on each other, such as a payment and a new purchase amount. */
  | "linked"
  /** The same spreadsheet was imported on both devices. */
  | "import"
  /** A backup was restored on one device. */
  | "restored"
  /** The result did not pass the financial validation, so one whole copy has to be chosen. */
  | "whole";
export type ConflictItem = { key: string; kind: string; base: Records; local: Records; remote: Records };
export type Conflict = { id: string; reason: Reason; items: ConflictItem[]; options: Choice[] };
export type Notice =
  | { type: "kept"; keys: RecordKey[] }
  | { type: "sameCategory"; name: string }
  | { type: "possibleDuplicate"; local: string; remote: string };
export type MergeResult =
  | { status: "ready"; from: "same" | Side | "merged"; state: State; notices: Notice[] }
  | { status: "choose"; conflicts: Conflict[] };
export type MergeInput = {
  /** Last copy both devices agreed on. */
  base: State;
  local: State;
  remote: State;
  choices?: Readonly<Record<string, Choice>>;
  /** Device that restored a backup since the base, if any: missing items are not deletions then. */
  restored?: Side;
};

type Version = { records: Records; sides: ReadonlySet<Side>; facts?: Facts };
type Unit = {
  key: string; kind: string; base: Version; local: Version; remote: Version;
  /** Result without asking. */
  picked?: Version;
  /** Result that keeps the changes of both, when there is one. */
  both?: Version;
  cluster?: Unit[];
  reason?: Reason;
};
const sides: readonly Side[] = ["local", "remote"];
/** Most meaningful kind first: it names the group. */
const priority = ["purchase", "agreement", "operation", "invoice", "payment"];
const rank = (key: string) => (priority.indexOf(kindOf(key)) + 1 || priority.length + 1) + ":" + key;
const catalog = new Set(["account", "card", "category", "goal"]);
const bothLimit = 10;

function withoutRevision(state: State) {
  const { revision: _, ...content } = state;
  return content;
}

export function mergeStates(input: MergeInput): MergeResult {
  const { base, local, remote, choices = {} } = input;
  for (const state of [base, local, remote]) validate(state);
  if (local.experimentalProfile !== remote.experimentalProfile || base.experimentalProfile !== local.experimentalProfile)
    throw Error("As cópias pertencem a perfis diferentes do Finly.");
  const revision = Math.max(base.revision, local.revision, remote.revision);
  const whole = (from: "same" | Side, state: State): MergeResult => ({ status: "ready", from, state: { ...state, revision }, notices: [] });
  const [baseContent, localContent, remoteContent] = [base, local, remote].map(withoutRevision);
  if (same(localContent, remoteContent)) return whole("same", local);

  const askWhole = (reason: "restored" | "whole"): MergeResult => {
    const id = `${reason}:${fingerprint([localContent, remoteContent])}`;
    const choice = choices[id];
    if (choice === "local") return whole("local", local);
    if (choice === "remote") return whole("remote", remote);
    return { status: "choose", conflicts: [{ id, reason, items: [], options: ["local", "remote"] }] };
  };
  if (input.restored) return askWhole("restored");
  if (same(localContent, baseContent)) return whole("remote", remote);
  if (same(remoteContent, baseContent)) return whole("local", local);

  const { local: mine, remote: theirs, names } = joinCategories(base, local, remote);
  const sources = [base, theirs, mine];
  const units = split(base, mine, theirs);
  const accounts = [...new Map([mine, theirs].flatMap(state => state.entryLedger?.accounts ?? []).map(row => [row.id, row])).values()];
  for (const unit of units) resolve(unit, accounts);
  joinImports(units, base, mine, theirs);
  const kept = connect(units);

  const clusters = [...new Set(units.flatMap(unit => unit.cluster ? [unit.cluster] : []))];
  const build = (version: (unit: Unit) => Version) => {
    const records: Records = new Map();
    for (const unit of units) for (const [key, value] of version(unit).records) records.set(key, value);
    return assemble(records, sources);
  };
  const conflicts = clusters.map((cluster): Conflict => {
    const items = cluster.filter(unit => !sameRecords(unit.local.records, unit.remote.records))
      .sort((a, b) => a.key < b.key ? -1 : 1)
      .map(({ key, kind, base, local, remote }) => ({ key, kind, base: base.records, local: local.records, remote: remote.records }));
    const reason = cluster.some(unit => unit.reason === "import") ? "import"
      : cluster.length > 1 ? "linked" : cluster[0].reason!;
    const id = `${items[0].key}:${fingerprint(items.map(item => [item.key, [...item.local].sort(), [...item.remote].sort()]))}`;
    return { id, reason, items, options: [...sides] };
  });
  // "Keep both" only appears when the result passes the same validation as any other change.
  if (clusters.length <= bothLimit) clusters.forEach((cluster, index) => {
    if (!cluster.every(unit => unit.both)) return;
    try {
      validate(build(unit => unit.cluster === cluster ? unit.both! : unit.cluster ? unit.local : unit.picked!));
      conflicts[index].options.push("both");
    } catch { /* The two versions do not fit together. */ }
  });
  const pending = conflicts.filter(conflict => !conflict.options.includes(choices[conflict.id]));
  if (pending.length) return { status: "choose", conflicts };

  const chosen = new Map(clusters.map((cluster, index) => [cluster, choices[conflicts[index].id]]));
  let state: State;
  try {
    state = build(unit => unit.cluster ? unit[chosen.get(unit.cluster)!]! : unit.picked!);
    validate(state);
  } catch {
    return askWhole("whole");
  }
  return { status: "ready", from: "merged", state, notices: [
    ...(kept.length ? [{ type: "kept" as const, keys: kept }] : []),
    ...names.map(name => ({ type: "sameCategory" as const, name })),
    ...duplicates(state, base, mine, theirs),
  ] };
}

const nameKey = (name: string) => name.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** The same category created on both devices becomes one, with the same id on both. */
function joinCategories(base: State, local: State, remote: State) {
  const known = new Set(base.entryLedger?.categories.map(row => row.id));
  const added = (state: State) => new Map((state.entryLedger?.categories ?? []).filter(row => !known.has(row.id))
    .map(row => [nameKey(row.name), row]));
  const mine = added(local), theirs = added(remote);
  const joined = new Map<string, Category>(), names: string[] = [];
  for (const [name, a] of mine) {
    const b = theirs.get(name);
    if (!b || a.id === b.id) continue;
    const [first, second] = a.id < b.id ? [a, b] : [b, a];
    const row: Category = { ...first, types: [...new Set([...first.types, ...second.types])], archived: first.archived && second.archived };
    joined.set(a.id, row);
    joined.set(b.id, row);
    names.push(row.name);
  }
  const apply = (state: State): State => {
    const ledger = state.entryLedger;
    if (!joined.size || !ledger) return state;
    const move = <T extends { categoryId?: string }>(row: T): T => {
      const target = row.categoryId === undefined ? undefined : joined.get(row.categoryId);
      return target ? { ...row, categoryId: target.id } : row;
    };
    return { ...state, entryLedger: { ...ledger,
      categories: ledger.categories.map(row => joined.get(row.id) ?? row),
      operations: ledger.operations.map(move),
      recurrences: ledger.recurrences.map(move),
      corrections: ledger.corrections.map(row => ({ ...row,
        ...(row.previousOperation ? { previousOperation: move(row.previousOperation) } : {}),
        ...(row.nextOperation ? { nextOperation: move(row.nextOperation) } : {}) })),
    } };
  };
  return { local: apply(local), remote: apply(remote), names };
}

/** Groups the records that only make sense together, considering the links of the three copies. */
function split(base: State, local: State, remote: State): Unit[] {
  const flats = [base, local, remote].map(flatten);
  const parent = new Map<string, string>();
  const find = (key: string) => {
    let root = key;
    while (parent.has(root)) root = parent.get(root)!;
    while (parent.has(key)) {
      const next = parent.get(key)!;
      parent.set(key, root);
      key = next;
    }
    return root;
  };
  for (const { links } of flats) for (const [a, b] of links) {
    const [x, y] = [find(a), find(b)];
    if (x !== y) parent.set(x, y);
  }
  const groups = new Map<string, Records[]>();
  flats.forEach(({ records }, index) => {
    for (const [key, value] of records) {
      const root = find(key);
      const versions = groups.get(root) ?? [new Map(), new Map(), new Map()];
      versions[index].set(key, value);
      groups.set(root, versions);
    }
  });
  return [...groups.values()].map(([before, mine, theirs]) => {
    const key = [...new Set([before, mine, theirs].flatMap(records => [...records.keys()]))]
      .reduce((best, item) => rank(item) < rank(best) ? item : best);
    return { key, kind: kindOf(key), base: { records: before, sides: new Set<Side>() },
      local: { records: mine, sides: new Set<Side>(["local"]) }, remote: { records: theirs, sides: new Set<Side>(["remote"]) } };
  });
}

function resolve(unit: Unit, accounts: readonly Account[]) {
  const [mine, theirs] = [unit.local.records, unit.remote.records];
  // A ready category created on both devices started equal, so only what the person changed counts.
  const ready = unit.kind === "category" && !unit.base.records.size && mine.size && theirs.size
    ? READY_CATEGORIES.find(row => row.id === idOf(unit.key)) : undefined;
  const before: Records = ready ? new Map([[unit.key, ready]]) : unit.base.records;
  const none = new Set<Side>();
  if (sameRecords(mine, theirs)) unit.picked = { records: mine, sides: new Set(sides) };
  else if (sameRecords(mine, before)) unit.picked = unit.remote;
  else if (sameRecords(theirs, before)) unit.picked = unit.local;
  else if (unit.kind === "read") unit.picked = { records: new Map([[unit.key, true]]), sides: none };
  else {
    const [a, b, c] = [before, mine, theirs].map(records => records.get(unit.key));
    if (unit.kind === "batch" && (b as ImportBatch)?.reversedAt && (c as ImportBatch)?.reversedAt) {
      // Undone on both devices: the first one counts.
      unit.picked = (b as ImportBatch).reversedAt! < (c as ImportBatch).reversedAt! ? unit.local : unit.remote;
      unit.picked = { records: unit.picked.records, sides: new Set(sides) };
    } else if (a !== undefined && b !== undefined && c !== undefined) {
      const merged = mergeHistory(unit.kind, a, b, c, accounts);
      if (merged) unit.picked = { records: new Map([[unit.key, merged]]), sides: none };
    }
  }
  unit.both = unit.picked ?? separate(before, mine, theirs);
  if (!unit.picked) {
    unit.reason = mine.has(unit.key) && theirs.has(unit.key) ? "edited" : "deleted";
    unit.cluster = [unit];
  }
}

/** Keeps both changes when they touched different records of the group. */
function separate(before: Records, mine: Records, theirs: Records): Version | undefined {
  const records: Records = new Map();
  for (const key of new Set([...before.keys(), ...mine.keys(), ...theirs.keys()])) {
    const [a, b, c] = [before.get(key), mine.get(key), theirs.get(key)];
    if (!same(b, a) && !same(c, a) && !same(b, c)) return undefined;
    const value = same(b, a) ? c : b;
    if (value !== undefined) records.set(key, value);
  }
  return { records, sides: new Set() };
}

function unite(a: Unit, b: Unit) {
  for (const unit of [a, b]) unit.cluster ??= [unit];
  if (a.cluster === b.cluster) return;
  const joined = [...a.cluster!, ...b.cluster!];
  for (const unit of joined) unit.cluster = joined;
}

/** The same spreadsheet line, or the same bank identifier, imported since the base on both devices. */
function joinImports(units: Unit[], base: State, local: State, remote: State) {
  const known = new Set(base.importHistory?.batches.map(row => row.id));
  const added = (state: State, other: State) => {
    const shared = new Set(other.importHistory?.batches.map(row => row.id));
    return (state.importHistory?.batches ?? []).filter(row => !known.has(row.id) && !shared.has(row.id) && !row.reversedAt);
  };
  const lines = (batch: ImportBatch) => batch.rows.filter(row => row.targets).flatMap(row => [row.row, ...(row.bank ? [row.bank[0]] : [])]);
  const mine = added(local, remote), theirs = added(remote, local);
  if (!mine.length || !theirs.length) return;
  const owner = new Map<string, Unit>();
  for (const unit of units) for (const version of [unit.local, unit.remote]) for (const key of version.records.keys()) owner.set(key, unit);
  for (const a of mine) {
    const seen = new Set(lines(a));
    for (const b of theirs) {
      if (!lines(b).some(line => seen.has(line))) continue;
      const first = owner.get(`batch:${a.id}`)!;
      first.reason = "import";
      for (const key of [`batch:${b.id}`, ...createdBy(a), ...createdBy(b)]) {
        const unit = owner.get(key);
        if (unit) unite(first, unit);
      }
    }
  }
}

const apart = (a: Version, b: Version) => ![...a.sides].some(side => b.sides.has(side));
const facts = (version: Version) => version.facts ??= factsOf(version.records);
/** Results this unit can still have. */
const possible = (unit: Unit) => unit.cluster ? [unit.local, unit.remote] : [unit.picked!];

/**
 * Two results taken from different devices were never seen together. Every pair that depends on each other is checked:
 * something still in use is kept, and the rest becomes one question about the whole group.
 */
function connect(units: Unit[]): RecordKey[] {
  const providers = new Map<string, Unit[]>();
  const recurring = new Map<string, Unit[]>(), invoiced = new Map<string, Unit[]>();
  const push = (map: Map<string, Unit[]>, key: string, unit: Unit) => {
    const rows = map.get(key);
    if (!rows) map.set(key, [unit]);
    else if (rows.at(-1) !== unit) rows.push(unit);
  };
  const versions = (unit: Unit) => [...new Set([unit.local, unit.remote, ...(unit.picked ? [unit.picked] : [])])];
  for (const unit of units) for (const version of versions(unit)) {
    for (const token of facts(version).provides) push(providers, token, unit);
    for (const [key, value] of version.records) {
      if (kindOf(key) === "occurrence") push(recurring, `recurrence:${(value as OccurrenceRecord).recurrenceId}`, unit);
      if (kindOf(key) === "member") push(invoiced, `invoice:${(value as MemberRecord).invoice}`, unit);
    }
  }
  const kept: RecordKey[] = [];
  const clash = (a: Unit, b: Unit, test: (a: Version, b: Version) => boolean) => a !== b && !(a.cluster && a.cluster === b.cluster) &&
    possible(a).some(left => possible(b).some(right => apart(left, right) && test(left, right)));

  for (let changed = true; changed;) {
    changed = false;
    const join = (a: Unit, b: Unit) => {
      unite(a, b);
      changed = true;
    };
    for (const unit of units) {
      const mixed = unit.cluster || unit.picked!.sides.size < 2;
      if (!mixed) continue;
      for (const token of new Set(possible(unit).flatMap(version => [...facts(version).requires])))
        for (const provider of providers.get(token) ?? []) {
          if (!clash(unit, provider, (a, b) => facts(a).requires.has(token) && !facts(b).provides.has(token))) continue;
          const alive = provider.local.records.size ? provider.local : provider.remote;
          if (!provider.cluster && catalog.has(provider.kind) && !provider.picked!.records.size) {
            provider.picked = alive;
            kept.push(provider.key);
            changed = true;
          } else join(unit, provider);
        }
      for (const token of new Set(possible(unit).flatMap(version => [...facts(version).excludes])))
        for (const provider of providers.get(token) ?? [])
          if (clash(unit, provider, (a, b) => facts(a).excludes.has(token) && facts(b).provides.has(token))) join(unit, provider);
      if (unit.kind === "recurrence") for (const other of recurring.get(unit.key) ?? [])
        if (clash(unit, other, (a, b) => outdated(unit, other, a, b))) join(unit, other);
      if (unit.kind === "invoice") for (const other of invoiced.get(unit.key) ?? [])
        if (clash(unit, other, (a, b) => repriced(unit, other, a, b))) join(unit, other);
    }
  }
  return kept;
}

/** Occurrences created on one device from a recurrence that changed on the other. */
function outdated(recurrence: Unit, occurrence: Unit, a: Version, b: Version) {
  const rules = (version: Version) => {
    const { note: _, ...rest } = (version.records.get(recurrence.key) ?? {}) as Partial<RecurrenceRecord>;
    return rest;
  };
  return [...a.sides].some(side => [...b.sides].some(other => !same(rules(recurrence[side]), rules(recurrence[other])) &&
    [...b.records.keys()].some(key => kindOf(key) === "occurrence" && !occurrence[side].records.has(key))));
}

/** A payment made on one device for parts whose amount, month or existence changed on the other. */
function repriced(invoice: Unit, parts: Unit, a: Version, b: Version) {
  if (![...a.records.keys()].some(key => kindOf(key) === "payment")) return false;
  const value = (version: Version, id: string) => {
    const row = version.records.get(`operation:${id}`) as Operation | undefined;
    return [row?.amountCents, row?.period, row?.cardId, row?.cancelled, row?.credit];
  };
  return [...a.sides].some(side => [...parts[side].records].some(([key, member]) => kindOf(key) === "member" &&
    `invoice:${(member as MemberRecord).invoice}` === invoice.key && !same(value(parts[side], idOf(key)), value(b, idOf(key)))));
}

/** New entries that look the same on both devices. Both stay; the person may delete one. */
function duplicates(state: State, base: State, local: State, remote: State): Notice[] {
  const ledger = state.entryLedger;
  if (!ledger) return [];
  const ids = (source: State) => new Set(source.entryLedger?.operations.map(row => row.id));
  const [before, mine, theirs] = [base, local, remote].map(ids);
  const added = ledger.operations.filter(row => !before.has(row.id) && mine.has(row.id) !== theirs.has(row.id));
  const own = added.filter(row => mine.has(row.id)), other = { ...ledger, operations: added.filter(row => theirs.has(row.id)) };
  if (own.length * other.operations.length > 1_000_000) return [];
  return own.flatMap(row => possibleDuplicates(other, row).map(id => ({ type: "possibleDuplicate" as const, local: row.id, remote: id })));
}
