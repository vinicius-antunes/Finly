import { profileStorage as localStorage } from "../../experimental/profile.ts";
const service = "https://api.bcb.gov.br";
const source = "Banco Central do Brasil · SGS";
const series = {
  daily: { code: 12, unit: "% a.d." },
  annualized: { code: 4389, unit: "% a.a. (base 252 dias úteis)" },
} as const;
const cacheKey = "finly-cdi-sgs-v1";
const hour = 3_600_000;
const manualInterval = 60_000;
const maxReferenceAge = 5 * 24 * hour;

export type Quotes = { [K in keyof typeof series]: typeof series[K] & {
  referenceDate: string;
  percent: string;
} };
type Snapshot = { retrievedAt: number; quotes: Quotes };
type Issue = "timeout" | "unavailable" | "invalid-response";
type Result =
  | { status: "unavailable"; source: typeof source; issue: Issue }
  | { status: "current" | "stale"; source: typeof source; origin: "network" | "cache"; snapshot: Snapshot; issue?: Issue };
type Options = {
  request?: typeof fetch;
  now?: () => number;
  storage?: Pick<Storage, "getItem" | "setItem">;
  timeoutMs?: number;
};

const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
const isoDate = (timestamp: number) => localDate.format(timestamp);
const validDate = (date: unknown): date is string => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
};
const validPercent = (value: unknown): value is string =>
  typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) && Number.isFinite(Number(value));

class InvalidResponse extends Error {}

function decode<K extends keyof Quotes>(body: unknown, key: K, today: string) {
  if (!Array.isArray(body) || body.length !== 1 || !body[0] || typeof body[0] !== "object")
    throw new InvalidResponse();
  const { data, valor } = body[0];
  const fields = typeof data === "string" && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data);
  const referenceDate = fields ? `${fields[3]}-${fields[2]}-${fields[1]}` : "";
  if (!validDate(referenceDate) || referenceDate > today || !validPercent(valor)) throw new InvalidResponse();
  return { ...series[key], referenceDate, percent: valor };
}

function validatedCache(raw: string | null, now: number): Snapshot | undefined {
  const value = JSON.parse(raw ?? "null");
  if (!value || !Number.isSafeInteger(value.retrievedAt) || value.retrievedAt <= 0 || value.retrievedAt > now)
    return;
  const valid = (key: keyof Quotes) => {
    const quote = value.quotes?.[key];
    return quote?.code === series[key].code && quote.unit === series[key].unit &&
      validDate(quote.referenceDate) && quote.referenceDate <= isoDate(value.retrievedAt) &&
      validPercent(quote.percent);
  };
  if (valid("daily") && valid("annualized")) return value;
}

/** Read-only public rates. Call get() on demand, or refresh() for manual revalidation. */
export function createCdiClient({ request, now = Date.now, storage, timeoutMs = 5000 }: Options = {}) {
  let latest: Snapshot | undefined;
  let lastAttempt: number | undefined;
  let issue: Issue | undefined;
  let active: Promise<Result> | undefined;
  const backingStore = () => storage ?? localStorage;

  function available(snapshot: Snapshot, origin: "network" | "cache", time: number): Result {
    const today = Date.parse(isoDate(time));
    const old = Object.values(snapshot.quotes).some(quote => today - Date.parse(quote.referenceDate) >= maxReferenceAge);
    return { source, status: old || time - snapshot.retrievedAt >= 24 * hour || issue ? "stale" : "current", origin, snapshot, issue };
  }

  async function query(time: number): Promise<Result> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    async function quote<K extends keyof Quotes>(key: K) {
      const url = `${service}/dados/serie/bcdata.sgs.${series[key].code}/dados/ultimos/1?formato=json`;
      const response = await (request ?? globalThis.fetch)(url, {
        signal: controller.signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
      });
      if (!response.ok) throw new Error("SGS indisponível");
      let body: unknown;
      try { body = await response.json(); }
      catch (error) {
        if (error instanceof SyntaxError) throw new InvalidResponse();
        throw error;
      }
      return decode(body, key, isoDate(now()));
    }
    try {
      const [daily, annualized] = await Promise.all([quote("daily"), quote("annualized")]);
      const retrievedAt = now();
      latest = { retrievedAt, quotes: { daily, annualized } };
      issue = undefined;
      try { backingStore().setItem(cacheKey, JSON.stringify(latest)); } catch { /* Cache em memória. */ }
      return available(latest, "network", retrievedAt);
    } catch (error) {
      issue = controller.signal.aborted ? "timeout" : error instanceof InvalidResponse ? "invalid-response" : "unavailable";
      return latest ? available(latest, "cache", time) : { status: "unavailable", source, issue };
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  function load(manual: boolean): Promise<Result> {
    if (active) return active;
    const time = now();
    if (!latest) {
      try { latest = validatedCache(backingStore().getItem(cacheKey), time); } catch { /* Consulta sem cache. */ }
    }
    const lastCheck = lastAttempt ?? latest?.retrievedAt;
    const interval = manual ? manualInterval : hour;
    if (lastCheck !== undefined && time >= lastCheck && time - lastCheck < interval) {
      if (latest) return Promise.resolve(available(latest, "cache", time));
      if (issue) return Promise.resolve({ status: "unavailable", source, issue });
    }
    lastAttempt = time;
    active = query(time).finally(() => { active = undefined; });
    return active;
  }

  return { get: () => load(false), refresh: () => load(true) };
}

export const cdi = createCdiClient();
