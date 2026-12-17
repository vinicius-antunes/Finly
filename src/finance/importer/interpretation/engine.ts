import type { Cell, ImportResult, ImportedFile, OfxField, OfxStatement, Sheet } from "../contracts.ts";
import { dateOK, periodOK } from "../../entry-system/schema.ts";
import type { Candidate, Evidence, Field, Interpretation, InterpretationOptions, InterpretationProgress, Nature, PreliminaryTotal, Source } from "./contracts.ts";
import { catalogIndexes, category, classify, installment, matchEntity, type CatalogIndexes } from "./classify.ts";
import { currencyOf, dateValue, evidence, key, monetary, orderClue, periodClue, rawText, type PeriodClue } from "./normalize.ts";
import { meaningful, planSheet, sourceOf, updateClues, type RegionPlan } from "./regions.ts";

type Row = Sheet["rows"][number];
type Fields = Candidate["original"];
type Clue = { period: PeriodClue; source: Source };
const summaryPattern = /^(?:total|totais|subtotal|subtotais)(?: geral| do mes| do periodo| (?:de |das |dos )?(?:despesas|receitas|saidas|entradas|compras|fatura|debitos|creditos))?$|^(?:saldo|balance)(?: inicial| final| anterior| atual| disponivel| bancario| opening| closing)?$|^(?:grand total|sub total|opening balance|closing balance|net total|total expenses|total income)$/;
const sectionPattern = /^(?:receitas?|despesas?|income|expenses?|entradas?|saidas?)$/;

function described(source?: Source) {
  const raw = rawText(source);
  return evidence(raw && typeof source?.raw === "string" ? raw : undefined,
    raw && typeof source?.raw === "string" ? "Descrição informada na origem." : "A descrição está ausente ou inválida.", [source]);
}

function parseAmount(original: Fields, plan?: RegionPlan): { amount: Evidence<number>; side?: "debit" | "credit" } {
  const generic = original.amount;
  const debit = rawText(original.debit) ? monetary(original.debit, plan?.separator, plan?.moneyEvidence) : undefined;
  const credit = rawText(original.credit) ? monetary(original.credit, plan?.separator, plan?.moneyEvidence) : undefined;
  const invalid = debit?.confidence === "insufficient" ? debit : credit?.confidence === "insufficient" ? credit : undefined;
  if (invalid) return { amount: invalid };
  if (debit?.value && credit?.value) return { amount: evidence<number>(undefined,
    "Débito e crédito estão preenchidos na mesma linha.", [original.debit, original.credit]) };
  const side = debit?.value ? "debit" : credit?.value ? "credit" : undefined;
  if (side) {
    const value = (side === "debit" ? debit : credit)!;
    const amount = side === "debit" ? -Math.abs(value.value!) : value.value!;
    const independent = rawText(generic) ? monetary(generic, plan?.separator, plan?.moneyEvidence) : undefined;
    if ((side === "credit" && amount < 0) || (independent && (independent.value === undefined ||
      Math.abs(independent.value) !== Math.abs(amount) || (side === "credit" && independent.value < 0))))
      return { amount: evidence<number>(undefined, "O sinal ou o valor diverge da coluna de débito ou crédito.", [original[side], generic]) };
    return { amount: evidence(amount, value.confidence === "secure" ? "Valor identificado pela coluna de débito ou crédito." : value.reason,
      [...value.sources, generic], value.confidence), side };
  }
  return { amount: monetary(generic ?? original.debit ?? original.credit, plan?.separator, plan?.moneyEvidence) };
}

type RowContext = {
  plan?: RegionPlan;
  system?: 1900 | 1904;
  excelDates?: Set<number>;
  sheetClue?: Clue;
  titleClue?: Clue;
  invoiceClue?: Clue;
  section?: Source;
  statement?: "bank" | "credit-card";
  posting?: Source;
  availability?: Source;
  ofxFields?: Source[];
  ids?: Source[];
  reversal?: Source;
  hidden: boolean;
};
function issueFields(candidate: Candidate, extra: string[]) {
  const f = candidate.fields;
  for (const item of [f.description, f.amountCents, f.currency, f.nature, f.operationDate, f.period]) {
    // An unknown type is asked once, as a choice in "Falta só escolher"; no separate notice.
    if (item === f.nature && (!item.value || item.value === "unknown")) continue;
    if (item.confidence !== "secure") extra.push(item.reason);
  }
  if (f.amountCents.value === 0) extra.push("Valor zerado precisa de revisão.");
  for (const [field, item] of [
    ["invoicePeriod", f.invoicePeriod], ["dueDate", f.dueDate], ["settlementDate", f.settlementDate],
    ["status", f.cardConfirmed ?? f.status], ["category", f.categoryId], ["account", f.accountId], ["destination", f.destinationId], ["card", f.cardId],
  ] as const) if (rawText(candidate.original[field]) && item.confidence !== "secure" &&
    // A name without match leaves the field empty; the row impediment already asks for it, so no second notice.
    !((field === "account" || field === "card" || field === "category") && item.value === undefined)) extra.push(item.reason);
  if (f.installment.sources.length && f.installment.confidence !== "secure") extra.push(f.installment.reason);
  if (candidate.hidden) extra.push("A origem contém aba, linha ou coluna oculta. Confira antes de incluir.");
  const unsupported = f.period.value !== undefined && !periodOK(f.period.value);
  if (unsupported || [f.operationDate, f.dueDate, f.settlementDate].some(field => field.value !== undefined && !dateOK(field.value)) ||
    (f.invoicePeriod.value !== undefined && !periodOK(f.invoicePeriod.value)))
    extra.push("Há datas ou competências fora do intervalo aceito pelo Finly.");
  candidate.issues = [...new Set(extra)];
  const required = [f.description, f.amountCents, f.currency, f.nature, f.period];
  candidate.confidence = unsupported || required.some(item => item.confidence === "insufficient") || f.amountCents.value === 0 ? "insufficient"
    : candidate.issues.length ? "probable" : "secure";
  candidate.needsReview = candidate.confidence !== "secure";
}

function candidateFor(id: string, source: Source, original: Fields, ctx: RowContext, catalog: CatalogIndexes): Candidate {
  const issues: string[] = [];
  const { plan, sheetClue, titleClue, statement, posting } = ctx;
  const yearConflict = sheetClue?.period.year && titleClue?.period.year && sheetClue.period.year !== titleClue.period.year;
  const monthConflict = sheetClue?.period.month && titleClue?.period.month && sheetClue.period.month !== titleClue.period.month;
  if (yearConflict || monthConflict) issues.push("O período da aba diverge do título da seção.");
  const opts = (at?: Source) => ({
    order: plan?.order, year: yearConflict ? undefined : titleClue?.period.year ?? sheetClue?.period.year,
    month: monthConflict ? undefined : titleClue?.period.month ?? sheetClue?.period.month,
    system: ctx.system, excel: !!at?.at && ctx.excelDates?.has(at.at.column), ofx: !!statement, dayOnly: !statement,
  });
  const parsed = dateValue(original.operationDate ?? posting, opts(original.operationDate));
  const rowOrder = orderClue(rawText(original.operationDate));
  if (rowOrder && plan?.order && rowOrder !== plan.order)
    issues.push("A ordem de dia e mês desta linha diverge do padrão sugerido para a tabela.");
  const day = (at?: Source) => {
    const value = dateValue(at, opts(at));
    return evidence(value.value?.day, value.value && !value.value.day ? "A origem indica mês e ano, com dia indisponível." : value.reason,
      [...value.sources, ...(value.confidence === "probable" ? [sheetClue?.source, titleClue?.source, ...plan?.dateEvidence ?? []] : [])],
      value.value?.day ? value.confidence : "insufficient");
  };
  const operationDate = original.operationDate ? day(original.operationDate) :
    evidence<string>(undefined, posting ? "O extrato informa a data do registro bancário. Confira a data da operação." : "Data da operação ausente.",
      [posting]);
  const explicit = dateValue(original.period, { ...opts(original.period), ofx: false, periodOnly: true });
  const periodValue = explicit.value?.period ?? parsed.value?.period;
  const clueYear = titleClue?.period.year ?? sheetClue?.period.year, clueMonth = titleClue?.period.month ?? sheetClue?.period.month;
  const labelSources = [titleClue?.source, sheetClue?.source];
  if (periodValue && [sheetClue, titleClue].some(clue => clue && (
    (clue.period.year && clue.period.year !== Number(periodValue.slice(0, 4))) ||
    (clue.period.month && clue.period.month !== Number(periodValue.slice(5, 7)))
  ))) issues.push("A competência indicada pelos dados da linha diverge da aba ou do título.");
  if (rawText(original.period) && explicit.confidence === "insufficient") issues.push(explicit.reason);
  if (explicit.value?.period && parsed.value?.period && explicit.value.period !== parsed.value.period)
    issues.push("A competência financeira informada difere do mês da operação ou do registro bancário.");
  const period = periodValue ? evidence(periodValue, explicit.value?.period ? "Competência financeira informada na origem." :
    original.operationDate ? "Competência sugerida pelo mês da operação." : "Competência sugerida pelo mês do registro bancário.",
    [...explicit.sources, ...parsed.sources, ...(parsed.confidence === "probable" ? labelSources : [])],
    explicit.value?.period ? explicit.confidence : original.operationDate ? parsed.confidence : "probable")
    : clueYear && clueMonth && !yearConflict && !monthConflict ? evidence(clueYear + "-" + String(clueMonth).padStart(2, "0"),
      "Mês e ano sugeridos pelo título e pelo nome da aba.", labelSources, "probable")
      : evidence<string>(undefined, "A competência financeira não está determinada.", labelSources);

  const invoice = dateValue(original.invoicePeriod, { ...opts(original.invoicePeriod), ofx: false, periodOnly: true });
  const invoiceClue = ctx.invoiceClue;
  const invoiceYear = invoiceClue?.period.year ?? sheetClue?.period.year;
  const invoiceMonth = invoiceClue?.period.month;
  const titleInvoice = invoiceYear && invoiceMonth ? invoiceYear + "-" + String(invoiceMonth).padStart(2, "0") : undefined;
  if (invoice.value?.period && titleInvoice && invoice.value.period !== titleInvoice) issues.push("A competência da fatura diverge do título.");
  const invoicePeriod = invoice.value?.period ? evidence(invoice.value.period, "Competência de fatura identificada na coluna correspondente.", invoice.sources, invoice.confidence)
    : titleInvoice && !rawText(original.invoicePeriod) ? evidence(titleInvoice, "Competência de fatura sugerida pelo título.", [invoiceClue?.source, sheetClue?.source], "probable")
      : evidence<string>(undefined, invoice.reason, invoice.sources);
  const { amount, side } = parseAmount(original, plan);
  const statusText = key(rawText(original.status));
  const paidColumn = /^(pago|paid)$/.test(key(rawText(plan?.region.mapping.status?.sources.at(-1))));
  const explicitStatus = /^(pago|paga|recebido|recebida|liquidado|liquidada|quitado|quitada|paid|settled|received)$/.test(statusText) ||
    (paidColumn && (/^(sim|yes|true)$/.test(statusText) || original.status?.raw === true)) ? "settled"
    : /^(pendente|previsto|prevista|pending|unpaid|aberto|aberta)$/.test(statusText) ||
      (paidColumn && (/^(nao|no|false)$/.test(statusText) || original.status?.raw === false)) ? "pending"
      : /^(cancelado|cancelada|cancelled|canceled|void)$/.test(statusText) ? "cancelled" : undefined;
  const namedCard = !rawText(original.card) ? matchEntity(original.account, catalog.cards, "Cartão") : undefined;
  const nature = ctx.reversal ? evidence<Nature>("reversal", "O OFX identifica a operação anterior que foi revertida.", [ctx.reversal])
    : classify(original.description, original.kind, ctx.section, amount, side, original.account, original.destination, original.card, statement, original.paymentMethod, namedCard?.confidence === "secure" ? original.account : undefined);
  const settlementDate = day(original.settlementDate);
  const settlementColumn = plan?.region.mapping.settlementDate;
  const dateColumn = settlementColumn?.confidence === "secure" &&
    (!settlementColumn.sources.length || /\b(?:data|dates?)\b/.test(key(settlementColumn.sources.map(rawText).join(" "))));
  const settledByDate = explicitStatus === undefined && !statusText && typeof original.status?.raw !== "boolean" &&
    original.status?.formula === undefined && original.settlementDate?.formula === undefined &&
    dateColumn && settlementDate.confidence === "secure" && dateOK(settlementDate.value) &&
    (nature.value === "income" || nature.value === "expense" || nature.value === "invoice-payment");
  // No situation in the source and the date already passed: the movement happened on that date.
  const settledByPast = !settledByDate && explicitStatus === undefined && !statusText && typeof original.status?.raw !== "boolean" &&
    original.status?.formula === undefined && !rawText(original.settlementDate) && operationDate.confidence === "secure" &&
    dateOK(operationDate.value) && operationDate.value <= catalog.today && (nature.value === "income" || nature.value === "expense");
  const cardState = /^(confirmad[ao]|lancad[ao]|contabilizad[ao]|confirmed|posted)$/.test(statusText) ? true :
    /^(previst[ao]|autorizad[ao]|authorized)$/.test(statusText) ? false : undefined;
  const cardConfirmed = nature.value === "card" ?
    cardState !== undefined && original.status?.formula === undefined ? evidence(cardState, "Situação da compra declarada na origem.", [original.status]) :
    !original.status && statement === "credit-card" && day(posting).confidence === "secure" ?
      evidence(true, "Compra lançada no extrato do cartão.", [posting]) : undefined : undefined;
  const cardId = nature.value === "card" && namedCard?.confidence === "secure" ? namedCard : matchEntity(original.card, catalog.cards, "Cartão");
  const matchedAccount = matchEntity(original.account, nature.value === "card" ? catalog.allAccounts : catalog.accounts, "Conta de origem");
  const linkedAccount = cardId.confidence === "secure" && cardId.value ? catalog.cardsById.get(cardId.value)?.accountId : undefined;
  const cardLabel = cardId.confidence === "secure" && cardId.sources[0] &&
    key(rawText(original.account)) === key(rawText(cardId.sources[0]));
  const accountId = nature.value === "card" && linkedAccount && catalog.creditAccounts.has(linkedAccount) &&
    (!rawText(original.account) || (cardLabel && matchedAccount.confidence !== "secure")) ?
    evidence(linkedAccount, "Conta vinculada ao cartão reconhecido.", [original.account, original.card]) : matchedAccount;
  const currency = currencyOf(amount.sources[0], original.currency);
  const fields: Candidate["fields"] = {
    description: described(original.description), amountCents: amount, currency, nature, operationDate,
    ...(posting ? { postingDate: day(posting) } : {}),
    ...(ctx.availability ? { availabilityDate: day(ctx.availability) } : {}),
    period, invoicePeriod, dueDate: day(original.dueDate),
    settlementDate: settledByPast ? evidence(operationDate.value!, "Data já passou: liquidada na data da operação.", operationDate.sources) : settlementDate,
    status: nature.value === "card" && explicitStatus !== "cancelled" ?
      evidence<"pending" | "settled" | "cancelled">(undefined, "A situação da compra é distinta do pagamento da fatura.", [original.status]) : settledByDate ? evidence("settled", "A origem informa a data efetiva da liquidação.", settlementDate.sources) :
      settledByPast ? evidence("settled", "Data já passou: liquidada na data da operação.", operationDate.sources) :
      evidence(explicitStatus, explicitStatus ? "Situação indicada explicitamente na origem." : "Situação de pagamento ausente ou ambígua.", [original.status]),
    ...(cardConfirmed ? { cardConfirmed } : {}),
    categoryId: category(original.category, original.description, nature.value, catalog),
    accountId,
    destinationId: matchEntity(original.destination, catalog.accounts, "Conta de destino"),
    cardId,
    installment: installment(original.part, original.parts, original.installment, original.description),
    institution: evidence(rawText(original.institution) || undefined, rawText(original.institution) ? "Instituição informada na origem." : "Instituição ausente.", [original.institution]),
  };
  const written = writtenAmount(rawText(original.description));
  if (written !== undefined && amount.value !== undefined && written !== Math.abs(amount.value))
    issues.push("O valor escrito na descrição difere da coluna de valor. Confira qual está certo.");
  if (nature.value === "transfer" && fields.accountId.value && fields.accountId.value === fields.destinationId.value)
    issues.push("Origem e destino correspondem à mesma conta.");
  if (nature.value === "income" && (amount.value ?? 0) < 0)
    issues.push("A origem indica receita, mas o valor tem sinal negativo.");
  if (explicitStatus === "pending" && fields.settlementDate.value)
    issues.push("A origem informa data de pagamento ou recebimento e situação pendente.");
  if (Object.values(original).some(source => source?.formula !== undefined))
    issues.push("Confira os campos cujo valor vem de uma fórmula da planilha.");
  if (plan && (Object.values(plan.region.mapping).some(field => field?.confidence === "insufficient") ||
    (["description", "operationDate", "amount"] as const).some(field => plan.region.mapping[field]?.confidence === "probable")))
    issues.push("Confira o mapeamento sugerido para esta tabela.");
  const candidate: Candidate = { id, source, regionId: plan?.region.id, fields, original,
    externalIds: ctx.ids ?? (original.externalId ? [original.externalId] : []), ofxFields: ctx.ofxFields, issues: [],
    hidden: ctx.hidden, confidence: "secure", needsReview: false };
  if (!operationDate.value && original.operationDate && !statement) {
    // Any leap year reads the day and month; the real year comes from the person.
    const guess = dateValue(original.operationDate, { ...opts(original.operationDate), year: 2000 }).value?.day;
    if (guess) candidate.yearless = { month: +guess.slice(5, 7), day: +guess.slice(8, 10) };
  }
  issueFields(candidate, issues);
  return candidate;
}

function summary(text: string) {
  return text.length < 120 && (summaryPattern.test(key(text)) ||
    /^(?:saldo (?:em |anterior em |final em |inicial em |da conta)|(?:observação|observações|nota|notes?)\s*[:–-])/i.test(text));
}

/** "LOJA 01/02 33,99", "UBER R$ 12,50": a money amount written in the description, in cents. */
function writtenAmount(text: string) {
  const match = /(?:^|[\s(])(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,7},\d{2})(?=$|[\s)])/.exec(text);
  return match ? Number(match[1].replace(/\./g, "").replace(",", "")) : undefined;
}
export const writtenDateIssue = "Data lida dentro da descrição. Confira.";
function dateInText(text: string) {
  const full = /(?:^|\s)(\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2}))(?=\s|$)/.exec(text)?.[1];
  if (full) return full;
  // "13/10 CX" is a date; "01/04 LOJA" reads as part 1 of 4, so a pair that could be an installment stays one.
  const short = /^(\d{1,2})([./-])(\d{1,2})(?=\s+\p{L})/u.exec(text);
  if (!short) return undefined;
  const [day, month] = [+short[1], +short[3]];
  const installment = short[2] === "/" && day >= 1 && month >= 2 && day <= month;
  return !installment && day >= 1 && day <= 31 && month >= 1 && month <= 12 ? short[0] : undefined;
}
export const carriedReason = "Saldo de fatura anterior: não é compra nova.";
/** "fatura passada", "saldo da fatura anterior": a balance carried from another invoice. Plain "saldo anterior" only inside a named card table. */
function carriedBalance(text: string, named: boolean) {
  const label = key(text);
  return /^(?:fatura (?:passada|anterior)|saldo (?:da |de )?fatura (?:passada|anterior)|saldo remanescente|(?:resto|restante) da fatura)\b/.test(label) ||
    (named && /^saldo anterior\b/.test(label));
}
const cardCue = /\b(?:cartao|card|credito|visa|master|mastercard|elo|amex|hipercard|infinite|infinity|platinum|black|gold|fecha|fechamento)\b/;
const schedule = /\s*[-–|:(]?\s*\b(?:fecha|fechamento|vence|vencimento|venc)\b.*$/i;
const bankCue = /\b(?:conta|banco|nubank|itau|inter|bradesco|santander|caixa|bb|c6|picpay|mercado pago|sicredi|sicoob|carteira|dinheiro|poupanca)\b/;
const genericSheet = /^(?:plan(?:ilha)?|sheet|folha|pagina|tabela|aba|dados|gastos|despesas|lancamentos|movimentacoes|extrato|csv)\s*\d*$/;
/** A sheet called "Cartão Azul" or "Nubank", without a card or account column, names the card or account of its rows. */
function sheetName(sheet: Source, catalog: CatalogIndexes) {
  const label = key(rawText(sheet));
  if (!label || genericSheet.test(label) || periodClue(rawText(sheet))) return undefined;
  const named = tableName(sheet, false, catalog);
  if (named) return named;
  return bankCue.test(label) ? { field: "account" as const, source: { ...sheet, text: rawText(sheet).trim() } } : undefined;
}
/** A table title names its card or account: "VISA FREE - FECHA DIA 06" is the card "VISA FREE". */
function tableName(title: Source, sideBySide: boolean, catalog: CatalogIndexes): { field: "card" | "account"; source: Source } | undefined {
  const raw = rawText(title);
  const name = raw.replace(schedule, "").replace(/[\s\-–|:]+$/, "").trim() || raw;
  const source = { ...title, text: name };
  const card = matchEntity(source, catalog.cards, "Cartão"), account = matchEntity(source, catalog.accounts, "Conta");
  if (card.value || cardCue.test(key(raw))) return { field: "card", source };
  if (account.value) return { field: "account", source };
  // An unknown name only counts when tables sit side by side, one per card or account.
  return sideBySide ? { field: "card", source } : undefined;
}

function lowerBound(rows: Row[], start: number) {
  let low = 0, high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (rows[mid].row < start) low = mid + 1;
    else high = mid;
  }
  return low;
}

function workbook(result: Interpretation, sheet: Sheet, file: ImportedFile, system: 1900 | 1904 | undefined,
  overrides: NonNullable<InterpretationOptions["mappings"]>, catalog: CatalogIndexes, checkpoint: () => void) {
  const sheetSource = sourceOf(file, sheet);
  const sheetPeriod = periodClue(sheet.name);
  const sheetClue = sheetPeriod && { period: sheetPeriod, source: sheetSource };
  const sheetOwner = sheetName(sheetSource, catalog);
  let titleClue: Clue | undefined, invoiceClue: Clue | undefined, section: Source | undefined;
  const plans = planSheet(file, sheet, overrides, checkpoint);
  const sideBySide = new Set(plans.filter(plan => plans.some(other => other !== plan &&
    other.region.headerRows.at(-1) === plan.region.headerRows.at(-1))));
  const headers = new Map<number, Set<number>>();
  result.regions.push(...plans.map(plan => plan.region));
  for (const plan of plans) {
    for (const row of plan.region.headerRows) {
      const columns = headers.get(row) ?? new Set<number>();
      for (let column = plan.region.start.column; column <= plan.region.end.column; column++) columns.add(column);
      headers.set(row, columns);
    }
    const first = lowerBound(sheet.rows, plan.region.start.row);
    const sample = sheet.rows.slice(first, first + 32).filter(row => row.row <= plan.region.end.row);
    updateClues(plan, file, sheet, sample);
  }
  const hiddenRows = new Set(sheet.hiddenRows), hiddenColumns = new Set(sheet.hiddenColumns);
  const byColumn = new Map<number, RegionPlan>();
  const closed = new Set<RegionPlan>();
  const carried = new Map<string, number>();
  let pending = 0;
  for (const row of sheet.rows) {
    checkpoint();
    result.counts.rowsRead++;
    const header = headers.get(row.row);
    const cells = row.cells.filter(cell => meaningful(cell) && !header?.has(cell.column));
    const anchor = sourceOf(file, sheet, row, cells[0]);
    const ignore = (reason: string, source = anchor) => result.ignored.push({ source, reason });
    if (header) ignore("Cabeçalho da tabela.", sourceOf(file, sheet, row, row.cells.find(cell => header.has(cell.column))));
    if (!cells.length) {
      if (!header) ignore("Linha em branco.");
      continue;
    }
    const texts = cells.filter(cell => cell.kind === "text" && cell.formula === undefined);
    const title = texts.length <= 2 && texts.length === cells.length
      ? texts.map(cell => String(cell.value)).join(" ") : "";
    const titlePeriod = title && periodClue(title);
    if (titlePeriod || (title && sectionPattern.test(key(title)))) {
      if (!hiddenRows.has(row.row) && !texts.some(cell => hiddenColumns.has(cell.column))) {
        const clueSource = { ...anchor, raw: title };
        if (titlePeriod) {
          if (/^(fatura|invoice)\b/.test(key(title))) invoiceClue = { period: titlePeriod, source: clueSource };
          else titleClue = { period: titlePeriod, source: clueSource };
        } else section = clueSource;
      }
      ignore("Título ou seção de contexto.");
      continue;
    }
    while (pending < plans.length && plans[pending].region.start.row <= row.row) {
      const plan = plans[pending++], r = plan.region;
      for (let column = r.start.column; column <= r.end.column; column++) byColumn.set(column, plan);
    }
    const segments = new Map<RegionPlan, Cell[]>();
    for (const cell of cells) {
      const plan = byColumn.get(cell.column);
      if (!plan || plan.region.end.row < row.row) continue;
      const group = segments.get(plan) ?? [];
      group.push(cell);
      segments.set(plan, group);
    }
    for (const [plan, segment] of segments) {
      const r = plan.region;
      const values = new Map(segment.map(cell => [cell.column, cell]));
      const excelDates = new Set(segment.filter(cell => cell.kind === "excel-date").map(cell => cell.column));
      const original: Fields = {};
      for (const [field, col] of Object.entries(r.mapping)) {
        const cell = col?.value === undefined ? undefined : values.get(col.value);
        if (cell) original[field as Field] = sourceOf(file, sheet, row, cell);
      }
      if (plan.region.title && !original.card && !original.account) {
        const named = tableName(plan.region.title, sideBySide.has(plan), catalog);
        if (named) original[named.field] = named.source;
      }
      if (sheetOwner && !original.card && !original.account) original[sheetOwner.field] = sheetOwner.source;
      const description = rawText(original.description);
      // No date column: a date written in the description ("13/10 CX", "COMPRA 13/10/2026") is the purchase date.
      const written = !original.operationDate && !original.period ? dateInText(description) : undefined;
      if (written && original.description) original.operationDate = { ...original.description, text: written };
      const position = sourceOf(file, sheet, row, segment[0]);
      const hasAmount = original.amount || original.debit || original.credit;
      const hasDate = original.operationDate || original.period;
      if (carriedBalance(description, !!r.title) && hasAmount) {
        // Balance brought from another invoice: already owed, not a new purchase. The table total still counts it.
        ignore(carriedReason, position);
        const value = monetary(original.amount ?? original.debit ?? original.credit, plan.separator, plan.moneyEvidence).value;
        if (value !== undefined) carried.set(r.id, (carried.get(r.id) ?? 0) + value);
      } else if (summary(description || rawText(position)) || segment.some(cell =>
        cell.formula && /^\s*(?:SUM|SUBTOTAL|AGGREGATE|SUMIF|SUMIFS)\s*\(/i.test(cell.formula))) {
        ignore("Total, subtotal, saldo ou fórmula de resumo.", position);
        // A named table side by side with others ends at its total; what comes below are loose notes.
        if (r.title && !closed.has(plan)) {
          closed.add(plan);
          const declared = monetary(original.amount, plan.separator, plan.moneyEvidence).value;
          const rows = result.candidates.filter(candidate => candidate.regionId === r.id);
          const carriedCents = carried.get(r.id) ?? 0;
          if (declared !== undefined) (result.tableTotals ??= []).push({ regionId: r.id, title: rawText(r.title), declaredCents: declared,
            sumCents: rows.reduce((sum, candidate) => sum + (candidate.fields.amountCents.value ?? 0), carriedCents), rows: rows.length,
            ...(carriedCents ? { carriedCents } : {}), source: position });
        }
      } else if (closed.has(plan)) {
        ignore("Anotação abaixo do total da tabela.", position);
      } else if (hasAmount && (description || hasDate || rawText(original.kind) || r.title) || description && hasDate) {
        const hidden = r.hidden || hiddenRows.has(row.row) || Object.values(original).some(field => field.at && hiddenColumns.has(field.at.column));
        result.candidates.push(candidateFor(r.id + ":" + row.row, position, original,
          { plan, system, excelDates, sheetClue, titleClue, invoiceClue, section, hidden }, catalog));
        if (written) {
          const candidate = result.candidates.at(-1)!;
          candidate.issues = [...new Set([...candidate.issues, writtenDateIssue])];
          candidate.needsReview = true;
          if (candidate.confidence === "secure") candidate.confidence = "probable";
        }
      } else ignore("Linha auxiliar ou sem campos mínimos para sugerir uma movimentação.", position);
    }
    if (!segments.size) ignore(summary(rawText(anchor)) ? "Total, subtotal ou saldo de referência." : "Linha fora de uma tabela reconhecida.");
  }
  creditsOnCard(result.candidates.filter(candidate => plans.some(plan => plan.region.id === candidate.regionId)));
}

/** In a table of card purchases, the rows with the opposite sign of most rows are credits (refunds, adjustments). */
function creditsOnCard(candidates: Candidate[]) {
  const byRegion = new Map<string, Candidate[]>();
  // "ESTORNO LOJA" in a card table reads as a bank reversal; on a card it is a credit on the invoice.
  const cardReversal = (candidate: Candidate) => candidate.fields.nature.value === "reversal" &&
    (!!candidate.fields.cardId.value || !!rawText(candidate.original.card));
  for (const candidate of candidates) if (candidate.regionId && candidate.fields.amountCents.value &&
    (candidate.fields.nature.value === "card" || cardReversal(candidate)))
    byRegion.set(candidate.regionId, [...byRegion.get(candidate.regionId) ?? [], candidate]);
  for (const rows of byRegion.values()) {
    const negative = rows.filter(candidate => candidate.fields.amountCents.value! < 0);
    const minority = negative.length * 2 < rows.length ? negative : negative.length * 2 > rows.length ?
      rows.filter(candidate => candidate.fields.amountCents.value! > 0) : rows;
    for (const candidate of minority) {
      if (cardReversal(candidate))
        candidate.fields.nature = evidence("card", "Estorno no cartão: crédito na fatura.", candidate.fields.nature.sources, "probable");
      else if (candidate.fields.nature.value !== "card") continue;
      candidate.creditOnCard = true;
      candidate.issues = [...new Set([...candidate.issues, "Valor com sinal contrário ao das compras da tabela: entra como crédito na fatura (estorno ou ajuste)."])];
      candidate.needsReview = true;
      if (candidate.confidence === "secure") candidate.confidence = "probable";
    }
  }
}

function ofxSource(file: ImportedFile, field: OfxField): Source {
  return { file, at: field.at, raw: field.raw, text: field.value, path: field.path };
}
function ofx(file: ImportedFile, statements: OfxStatement[], fields: OfxField[], result: Interpretation, catalog: CatalogIndexes, checkpoint: () => void) {
  const institution = fields.find(field => field.path.at(-1) === "ORG") ?? fields.find(field => field.path.at(-1) === "FID");
  const organization = institution && ofxSource(file, institution);
  for (const [index, statement] of statements.entries()) {
    const source = { file, at: statement.at, raw: null };
    result.statements.push({ source, kind: statement.kind, institution: organization,
      fields: statement.fields.map(field => ofxSource(file, field)), balances: statement.balances.map(field => ofxSource(file, field)) });
    if (statement.kind === "investment") {
      result.counts.rowsRead += statement.transactions.length;
      result.ignored.push({ source, reason: "Extrato de investimentos aguardando validação.", count: statement.transactions.length });
      continue;
    }
    const bankFields = new Map(statement.fields.map(field => [field.path.at(-1), field]));
    const lookup = (name: string) => { const field = bankFields.get(name); return field && ofxSource(file, field); };
    for (const [row, transaction] of statement.transactions.entries()) {
      checkpoint();
      result.counts.rowsRead++;
      const names = new Map(transaction.fields.map(field => [field.path.at(-1), field]));
      const get = (name: string) => { const field = names.get(name); return field && ofxSource(file, field); };
      const ids = transaction.externalIds.map(field => ofxSource(file, field));
      const destination = transaction.fields.find(field => field.path.includes("BANKACCTTO") && field.path.at(-1) === "ACCTID");
      const original: Fields = {
        description: get("NAME") ?? get("MEMO"), operationDate: get("DTUSER"), amount: get("TRNAMT"),
        currency: get("CURSYM") ?? lookup("CURDEF"), kind: get("TRNTYPE"), institution: organization ?? lookup("BANKID"),
        account: statement.kind === "bank" ? lookup("ACCTID") : undefined,
        card: statement.kind === "credit-card" ? lookup("ACCTID") : undefined,
        destination: destination && ofxSource(file, destination),
        externalId: get("FITID"), dueDate: get("DTDUE"),
      };
      const candidate = candidateFor(file.index + ":ofx:" + (index + 1) + ":" + (row + 1),
        { file, at: transaction.at, raw: null }, original,
        { statement: statement.kind, posting: get("DTPOSTED"), availability: get("DTAVAIL"),
          reversal: get("REVERSALFITID"), ids, ofxFields: transaction.fields.map(field => ofxSource(file, field)), hidden: false }, catalog);
      if (get("CORRECTFITID")) {
        candidate.issues.push("O OFX referencia uma correção. Confira a movimentação original.");
        candidate.needsReview = true;
        if (candidate.confidence === "secure") candidate.confidence = "probable";
      }
      result.candidates.push(candidate);
    }
  }
}

type Accumulator = Map<Nature, { count: number; signed: bigint; absolute: bigint }>;
function add(accumulator: Accumulator, nature: Nature, cents: number) {
  const entry = accumulator.get(nature) ?? { count: 0, signed: 0n, absolute: 0n };
  entry.count++;
  entry.signed += BigInt(cents);
  entry.absolute += BigInt(Math.abs(cents));
  accumulator.set(nature, entry);
}
function totals(accumulator: Accumulator): Partial<Record<Nature, PreliminaryTotal>> {
  return Object.fromEntries([...accumulator].map(([nature, value]) => [nature, {
    count: value.count, signedCents: String(value.signed), absoluteCents: String(value.absolute),
  }]));
}

export function interpret(results: readonly ImportResult[], options: InterpretationOptions = {},
  onProgress?: (progress: InterpretationProgress) => void, signal?: AbortSignal): Interpretation {
  const result: Interpretation = { files: [], regions: [], candidates: [], ignored: [], statements: [], periods: [], years: [], totals: {},
    counts: { rowsRead: 0, candidates: 0, ignored: 0, needsReview: 0, withoutPeriod: 0 } };
  const catalog = catalogIndexes(options.catalog, options.today);
  for (const item of results) {
    signal?.throwIfAborted();
    const { file } = item;
    if (item.status !== "read") {
      result.files.push({ file, status: item.status, ...(item.status === "failed" ? { code: item.code } : {}) });
      continue;
    }
    const start = result.counts.rowsRead;
    const firstCandidate = result.candidates.length;
    let steps = 0, previousRows = 0;
    const checkpoint = () => {
      if (++steps % 512 === 0) {
        const rowsProcessed = result.counts.rowsRead - start;
        if (rowsProcessed > previousRows) onProgress?.({ file, rowsProcessed });
        previousRows = rowsProcessed;
        signal?.throwIfAborted();
      }
    };
    result.files.push({ file, status: item.status, diagnostics: item.diagnostics, omittedDiagnostics: item.omittedDiagnostics });
    const { content } = item;
    onProgress?.({ file, rowsProcessed: 0 });
    signal?.throwIfAborted();
    if (content.format === "ofx") ofx(file, content.statements, content.fields, result, catalog, checkpoint);
    else for (const sheet of content.sheets) workbook(result, sheet, file, "dateSystem" in content ? content.dateSystem : undefined,
      options.mappings?.filter(mapping => mapping.fileIndex === file.index && mapping.sheetIndex === sheet.index) ?? [], catalog, checkpoint);
    if (item.diagnostics.some(diagnostic => diagnostic.code === "delimiter-ambiguous" || diagnostic.code === "encoding-ambiguous")) {
      for (let row = firstCandidate; row < result.candidates.length; row++) {
        const candidate = result.candidates[row];
        candidate.issues.push("Confira o separador ou a codificação do arquivo indicado no diagnóstico de leitura.");
        candidate.needsReview = true;
        if (candidate.confidence === "secure") candidate.confidence = "probable";
      }
    }
    onProgress?.({ file, rowsProcessed: result.counts.rowsRead - start });
    signal?.throwIfAborted();
  }
  const overall: Accumulator = new Map();
  const groups = new Map<string, { ids: string[]; totals: Accumulator }>();
  const years = new Map<string, { periods: Set<string>; count: number; totals: Accumulator }>();
  for (const candidate of result.candidates) {
    const { amountCents, nature, period, currency, status } = candidate.fields;
    const include = amountCents.value !== undefined && nature.value && nature.value !== "unknown" &&
      currency.confidence !== "insufficient" && !candidate.hidden && status.value !== "cancelled";
    if (include && nature.value && amountCents.value !== undefined) add(overall, nature.value, amountCents.value);
    if (period.value) {
      const group = groups.get(period.value) ?? { ids: [] as string[], totals: new Map() };
      group.ids.push(candidate.id);
      if (include && nature.value && amountCents.value !== undefined) add(group.totals, nature.value, amountCents.value);
      groups.set(period.value, group);
      const year = period.value.slice(0, 4);
      const yearly = years.get(year) ?? { periods: new Set<string>(), count: 0, totals: new Map() };
      yearly.periods.add(period.value);
      yearly.count++;
      if (include && nature.value && amountCents.value !== undefined) add(yearly.totals, nature.value, amountCents.value);
      years.set(year, yearly);
    } else result.counts.withoutPeriod++;
    if (candidate.needsReview) result.counts.needsReview++;
  }
  result.periods = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([period, group]) => ({ period, candidateIds: group.ids, totals: totals(group.totals) }));
  result.years = [...years].sort(([a], [b]) => a.localeCompare(b)).map(([year, group]) =>
    ({ year, periods: [...group.periods].sort(), count: group.count, totals: totals(group.totals) }));
  result.totals = totals(overall);
  result.counts.candidates = result.candidates.length;
  result.counts.ignored = result.ignored.reduce((sum, row) => sum + (row.count ?? 1), 0);
  return result;
}
