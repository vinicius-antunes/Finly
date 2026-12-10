import type { Candidate } from "../interpretation/contracts.ts";
import { key as normalize, rawText } from "../interpretation/normalize.ts";

function evidence(candidate: Candidate) {
  const { description, accountId, destinationId } = candidate.fields;
  const pair = destinationId.value && accountId.value ? [accountId.value, destinationId.value].sort() : undefined;
  const title = description.value && normalize(description.value);
  const references = candidate.externalIds.filter(source => /^(?:REFNUM|CHECKNUM|SRVRTID|TRNUID)$/.test(source.path?.at(-1) ?? ""))
    .map(source => [source.path!.at(-1)!, rawText(source)]).filter(([, value]) => value)
    .map(reference => JSON.stringify(["reference", ...reference]));
  return [...new Set([...references, ...(pair ? [JSON.stringify(["accounts", ...pair])] : []),
    ...(title ? [JSON.stringify(["description", title])] : [])])];
}

/** Suggest opposite legs on the same date. A suggestion never confirms ownership. */
export function suggestTransferPairs(candidates: readonly Candidate[]) {
  const groups = new Map<string, { outgoing: Candidate[]; incoming: Candidate[] }>();
  for (const candidate of candidates) {
    const { amountCents, currency, operationDate, accountId, nature } = candidate.fields;
    if (nature.value !== "transfer" || !amountCents.value || !operationDate.value || !accountId.value ||
      currency.value !== "BRL" || currency.confidence === "insufficient") continue;
    const key = JSON.stringify([operationDate.value, Math.abs(amountCents.value)]);
    const group = groups.get(key) ?? { outgoing: [], incoming: [] };
    group[amountCents.value < 0 ? "outgoing" : "incoming"].push(candidate);
    groups.set(key, group);
  }
  const suggestions: { outgoingIds: string[]; incomingIds: string[]; ambiguous: boolean;
    corroborated: { outgoingId: string; incomingId: string }[] }[] = [];
  for (const { outgoing, incoming } of groups.values()) {
    if (!outgoing.length || !incoming.length) continue;
    if (outgoing.length === 1 && incoming.length === 1 && outgoing[0].fields.accountId.value === incoming[0].fields.accountId.value) continue;
    const candidates = new Map<string, { out?: Candidate; in?: Candidate; repeated?: true }>();
    for (const [side, rows] of [["out", outgoing], ["in", incoming]] as const) for (const row of rows) {
      for (const clue of evidence(row)) {
        const match = candidates.get(clue) ?? {};
        if (match[side]) match.repeated = true;
        match[side] = row;
        candidates.set(clue, match);
      }
    }
    const corroborated = new Map<string, { outgoingId: string; incomingId: string }>();
    for (const { out, in: entry, repeated } of candidates.values()) {
      if (!out || !entry || repeated || out.fields.accountId.value === entry.fields.accountId.value) continue;
      corroborated.set(JSON.stringify([out.id, entry.id]), { outgoingId: out.id, incomingId: entry.id });
    }
    suggestions.push({ outgoingIds: outgoing.map(row => row.id), incomingIds: incoming.map(row => row.id),
      ambiguous: outgoing.length !== 1 || incoming.length !== 1, corroborated: [...corroborated.values()] });
  }
  return suggestions;
}
