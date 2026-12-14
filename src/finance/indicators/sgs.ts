import { profileStorage as localStorage } from "../../experimental/profile.ts";

/**
 * Read-only public series from the Banco Central SGS, with the same guarantees as the CDI client:
 * dated quotes, local cache, staleness flag and no financial write. The CDI keeps its own client.
 */
const service = "https://api.bcb.gov.br";
export const source = "Banco Central do Brasil · SGS";
const day = 86_400_000;
export const indicatorSeries = {
  selicDaily: { code: 11, unit: "% a.d.", maxAgeDays: 5, label: "Selic diária" },
  selicTarget: { code: 432, unit: "% a.a.", maxAgeDays: 5, label: "Meta Selic" },
  ipca: { code: 433, unit: "% a.m.", maxAgeDays: 75, label: "IPCA do mês" },
  poupanca: { code: 195, unit: "% no período", maxAgeDays: 5, label: "Rendimento da poupança" },
} as const;
export type IndicatorKey = keyof typeof indicatorSeries;
export type IndicatorQuote = { code: number; unit: string; referenceDate: string; percent: string };
export type IndicatorQuotes = Record<IndicatorKey, IndicatorQuote>;
type Snapshot = { retrievedAt: number; quotes: IndicatorQuotes };
type Issue = "timeout" | "unavailable" | "invalid-response";
export type IndicatorResult =
  | { status: "unavailable"; source: typeof source; issue: Issue }
  | { status: "current" | "stale"; source: typeof source; origin: "network" | "cache"; snapshot: Snapshot; issue?: Issue };
type Options = { request?: typeof fetch; now?: () => number; storage?: Pick<Storage, "getItem" | "setItem">; timeoutMs?: number };

const cacheKey = "finly-indicators-sgs-v1";
const keys = Object.keys(indicatorSeries) as IndicatorKey[];
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
const isoDate = (timestamp: number) => localDate.format(timestamp);
const validDate = (date: unknown): date is string => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(Date.parse(date)).toISOString().slice(0, 10) === date;
const validPercent = (value: unknown): value is string =>
  typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) && Number.isFinite(Number(value));
class InvalidResponse extends Error {}

function decode(body: unknown, key: IndicatorKey, today: string): IndicatorQuote {
  if (!Array.isArray(body) || body.length !== 1 || !body[0] || typeof body[0] !== "object") throw new InvalidResponse();
  const { data, valor } = body[0] as Record<string, unknown>;
  const fields = typeof data === "string" && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data);
  const referenceDate = fields ? `${fields[3]}-${fields[2]}-${fields[1]}` : "";
  if (!validDate(referenceDate) || referenceDate > today || !validPercent(valor)) throw new InvalidResponse();
  const { code, unit } = indicatorSeries[key];
  return { code, unit, referenceDate, percent: valor };
}

function validatedCache(raw: string | null, now: number): Snapshot | undefined {
  const value = JSON.parse(raw ?? "null");
  if (!value || !Number.isSafeInteger(value.retrievedAt) || value.retrievedAt <= 0 || value.retrievedAt > now) return;
  const ok = keys.every(key => {
    const quote = value.quotes?.[key];
    return quote?.code === indicatorSeries[key].code && quote.unit === indicatorSeries[key].unit &&
      validDate(quote.referenceDate) && quote.referenceDate <= isoDate(value.retrievedAt) && validPercent(quote.percent);
  });
  return ok ? value : undefined;
}

export function createIndicatorClient({ request, now = Date.now, storage, timeoutMs = 5000 }: Options = {}) {
  let latest: Snapshot | undefined;
  let lastAttempt: number | undefined;
  let issue: Issue | undefined;
  let active: Promise<IndicatorResult> | undefined;
  const backingStore = () => storage ?? localStorage;

  function available(snapshot: Snapshot, origin: "network" | "cache", time: number): IndicatorResult {
    const today = Date.parse(isoDate(time));
    const old = keys.some(key => today - Date.parse(snapshot.quotes[key].referenceDate) >= indicatorSeries[key].maxAgeDays * day);
    return { source, status: old || time - snapshot.retrievedAt >= day || issue ? "stale" : "current", origin, snapshot, issue };
  }

  async function query(time: number): Promise<IndicatorResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    async function quote(key: IndicatorKey) {
      const url = `${service}/dados/serie/bcdata.sgs.${indicatorSeries[key].code}/dados/ultimos/1?formato=json`;
      const response = await (request ?? globalThis.fetch)(url, {
        signal: controller.signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
      });
      if (!response.ok) throw new Error("SGS indisponível");
      let body: unknown;
      try { body = await response.json(); }
      catch (error) { if (error instanceof SyntaxError) throw new InvalidResponse(); throw error; }
      return decode(body, key, isoDate(now()));
    }
    try {
      const values = await Promise.all(keys.map(quote));
      const retrievedAt = now();
      latest = { retrievedAt, quotes: Object.fromEntries(keys.map((key, index) => [key, values[index]])) as IndicatorQuotes };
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

  function load(manual: boolean): Promise<IndicatorResult> {
    if (active) return active;
    const time = now();
    if (!latest) {
      try { latest = validatedCache(backingStore().getItem(cacheKey), time); } catch { /* Consulta sem cache. */ }
    }
    const lastCheck = lastAttempt ?? latest?.retrievedAt;
    const interval = manual ? 60_000 : 3_600_000;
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

export const indicators = createIndicatorClient();
