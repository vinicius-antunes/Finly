import { formatMoney } from "../entry-system/ui/money.ts";
import type { State } from "../state-types.ts";
import type { Choice, Conflict, Side } from "./merge.ts";
import { idOf, kindOf, type Records } from "./records.ts";

/** A question in the words of the person: what it is about and how it looks on each device. */
export type Question = { id: string; title: string; reason: string; local: string[]; remote: string[]; options: Choice[] };
type Row = Record<string, unknown>;

const LINES = 6;
const kinds: Record<string, string> = {
  account: "Conta", card: "Cartão", category: "Categoria", operation: "Lançamento", purchase: "Compra", settlement: "Pagamento",
  transfer: "Transferência", claim: "Reembolso", agreement: "Reembolso", recurrence: "Recorrência", invoice: "Fatura", payment: "Pagamento de fatura",
  transaction: "Lançamento", pending: "Pendência", legacyAccount: "Conta", goal: "Planejamento", porquinho: "Porquinho",
  receipt: "Comprovante", investment: "Investimento", batch: "Importação", setting: "Ajuste", invoiceStatus: "Situação da fatura",
};
/** Records that only repeat what another line already says. */
const silent = new Set(["member", "occurrence", "correction", "claim", "migration", "ledger"]);
const settings: Record<string, string> = {
  salary: "Salário líquido", reserve: "Reserva protegida", cushion: "Margem de segurança", goal: "Meta à vista",
  installmentCap: "Teto mensal de parcelas", dueDay: "Dia de vencimento", cardLabel: "Nome do cartão", includeExpectedRefunds: "Reembolsos previstos",
};
const reasons: Record<Conflict["reason"], string> = {
  edited: "Este item mudou nos dois aparelhos.",
  deleted: "Um aparelho apagou o que o outro mudou.",
  linked: "Os dois aparelhos mexeram em partes ligadas entre si.",
  import: "A mesma planilha foi importada nos dois aparelhos.",
  restored: "Um backup foi restaurado, ou os dados foram limpos, em um dos aparelhos. O que você escolher vale para todos.",
  whole: "Não foi possível juntar as mudanças com segurança. Escolha a cópia que vale para todos.",
};
const statuses: Record<string, string> = {
  active: "ativo", paused: "pausado", cancelled: "cancelado", purchased: "comprado", archived: "arquivado",
  planned: "planejado", paid: "pago", received: "recebido", open: "aberta", closed: "fechada",
};
const day = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}/.test(value)
  ? value.split("T")[0].split("-").reverse().join("/") : "";
const text = (value: unknown) => typeof value === "string" ? value : "";

/** Money and dates first; what the two sides have in common is still shown, so each side can be read alone. */
function line(key: string, value: unknown, names: Map<string, string>): string {
  const kind = kindOf(key), label = kinds[kind] ?? "Registro";
  if (kind === "setting") return `${settings[idOf(key)] ?? "Ajuste"}: ${typeof value === "boolean" ? value ? "sim" : "não"
    : typeof value === "number" && idOf(key) !== "dueDay" ? formatMoney(value) : String(value)}`;
  if (kind === "invoiceStatus") return `${label}: ${statuses[String(value)] ?? String(value)}`;
  const row = (value ?? {}) as Row;
  if (kind === "invoice") return `Fatura de ${day(row.period)}: ${names.get(text(row.cardId)) ?? "cartão"}`;
  if (kind === "receipt") return `${label}: ${text(row.name)}`;
  if (kind === "batch") return `Importação de ${(row.files as string[] | undefined)?.join(", ") ?? "planilha"}${row.reversedAt ? ", desfeita" : ""}`;
  const cents = [row.amountCents, row.contractedCents, row.openingCents, (row.terms as Row | undefined)?.totalCents, row.target]
    .find(item => typeof item === "number") as number | undefined;
  const name = text(row.description) || text(row.name) || text((row.terms as Row | undefined)?.description);
  const parts = [
    cents === undefined ? "" : formatMoney(cents),
    day(row.operationDate ?? row.date ?? row.expectedDate ?? row.period ?? row.startsOn ?? row.deadline),
    row.installmentCount && Number(row.installmentCount) > 1 ? `parcela ${row.installmentNumber}/${row.installmentCount}` : "",
    names.get(text(row.categoryId)) ?? text(row.category),
    names.get(text(row.accountId)) ?? "",
    Array.isArray(row.movements) ? `${row.movements.length} movimentações` : "",
    row.cancelled === true ? "cancelado" : row.archived === true ? "arquivado" : statuses[text(row.status)] ?? "",
    text(row.note) ? `"${text(row.note).slice(0, 80)}"` : "",
  ].filter(Boolean);
  return `${name ? `${name}` : label}${parts.length ? ": " + parts.join(", ") : ""}`;
}

/** `state` only gives the names of accounts, cards and categories. */
export function describe(conflict: Conflict, state: State): Question {
  const names = new Map<string, string>();
  for (const row of state.accounts ?? []) names.set(row.id, row.name);
  const ledger = state.entryLedger;
  for (const row of [...ledger?.accounts ?? [], ...ledger?.cards ?? [], ...ledger?.categories ?? []]) names.set(row.id, row.name);
  for (const item of conflict.items) for (const side of [item.remote, item.local])
    for (const [key, value] of side) if (["account", "card", "category"].includes(kindOf(key))) names.set(idOf(key), text((value as Row).name));

  const side = (which: Side) => {
    const lines: string[] = [];
    for (const item of conflict.items) {
      const own: Records = item[which], other = item[which === "local" ? "remote" : "local"];
      const shown = [...new Set([...own.keys(), ...other.keys()])].filter(key => !silent.has(kindOf(key)) &&
        JSON.stringify(own.get(key)) !== JSON.stringify(other.get(key)));
      for (const key of shown.length ? shown : [item.key]) {
        const value = own.get(key);
        if (value !== undefined) lines.push(line(key, value, names));
        else if (item.base.has(key)) lines.push(`Apagado: ${line(key, item.base.get(key), names).split(":")[0]}`);
      }
    }
    if (!lines.length) lines.push(conflict.items.length ? "Sem essa mudança" : which === "local" ? "Os dados deste aparelho" : "Os dados do outro aparelho");
    return lines.length > LINES ? [...lines.slice(0, LINES), `e mais ${lines.length - LINES}`] : lines;
  };
  const first = conflict.items[0];
  const main = first && (first.local.get(first.key) ?? first.remote.get(first.key) ?? first.base.get(first.key));
  const kind = first ? kinds[first.kind] ?? "Registro" : "Todos os dados";
  const name = main ? text((main as Row).description) || text((main as Row).name) : "";
  if (first?.kind === "setting") return { id: conflict.id, title: `Ajuste: ${settings[idOf(first.key)] ?? "geral"}`, reason: reasons[conflict.reason],
    local: side("local"), remote: side("remote"), options: conflict.options };
  return { id: conflict.id, title: name ? `${kind}: ${name}` : kind, reason: reasons[conflict.reason],
    local: side("local"), remote: side("remote"), options: conflict.options };
}
