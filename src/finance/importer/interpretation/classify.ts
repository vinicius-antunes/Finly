import type { Catalog, Evidence, Nature, Source } from "./contracts.ts";
import { evidence, key, rawText } from "./normalize.ts";

type Match = { id: string; name: string; aliases?: readonly string[]; archived?: boolean };
function index(items: readonly Match[]) {
  const exact = new Map<string, Set<string>>();
  const words = new Map<string, Set<string>>();
  for (const item of items) {
    if (item.archived) continue;
    for (const label of [item.name, ...item.aliases ?? []]) {
      const normalized = key(label);
      if (!normalized) continue;
      const ids = exact.get(normalized) ?? new Set<string>();
      ids.add(item.id);
      exact.set(normalized, ids);
      for (const word of normalized.split(" ")) {
        const choices = words.get(word) ?? new Set<string>();
        choices.add(item.id);
        words.set(word, choices);
      }
    }
  }
  return { exact, words };
}
type Index = ReturnType<typeof index>;
const builtinRules: [RegExp, string[]][] = [
  [/\b(supermercado|mercado|hortifruti|atacarejo)\b/, ["mercado", "supermercado"]],
  [/\b(ifood|restaurante|lanchonete)\b/, ["alimentacao"]],
  [/\b(uber|taxi|combustivel)\b/, ["transporte"]],
  [/\b(netflix|spotify)\b/, ["assinaturas", "assinatura"]],
  [/\b(farmacia|drogaria|laboratorio clinico)\b/, ["saude"]],
  [/\b(pedagio|estacionamento|recarga de transporte)\b/, ["transporte"]],
  [/\b(conta de luz|energia eletrica)\b/, ["energia", "contas de consumo"]],
  [/\b(salario|folha de pagamento)\b/, ["receitas", "salario"]],
  // Card and bank charges: only where the person has such a category.
  [/\b(iof|anuidade|juros|encargos|multa|tarifa|tarifas|seguro fatura|protecao (?:de )?fatura|avaliacao emergencial|saque credito)\b/,
    ["tarifas", "tarifas bancarias", "taxas", "taxas e tarifas", "encargos", "juros e tarifas", "tarifas e juros"]],
];
type RuleNode = { children: Map<string, RuleNode>; ids: Set<string> };
const ruleNode = (): RuleNode => ({ children: new Map(), ids: new Set() });
function categoryRuleIndex(rules: NonNullable<Catalog["categoryRules"]>, valid: ReadonlyMap<string, unknown>) {
  const root = ruleNode();
  for (const rule of rules) {
    const phrase = key(rule.contains);
    if (!phrase || !valid.has(rule.categoryId)) continue;
    let node = root;
    for (const word of phrase.split(" ")) {
      const child = node.children.get(word) ?? ruleNode();
      node.children.set(word, child);
      node = child;
    }
    node.ids.add(rule.categoryId);
  }
  return root;
}

export function catalogIndexes(catalog: Catalog = {}, today = new Date().toISOString().slice(0, 10)) {
  const categories = new Map((catalog.categories ?? []).filter(item => !item.archived).map(c => [c.id, c]));
  return {
    accounts: index((catalog.accounts ?? []).filter(account => account.type !== "credit_card")),
    cards: index(catalog.cards ?? []),
    allAccounts: index(catalog.accounts ?? []),
    cardsById: new Map((catalog.cards ?? []).map(card => [card.id, card])),
    creditAccounts: new Set((catalog.accounts ?? []).filter(account => account.type === "credit_card" && !account.archived).map(account => account.id)),
    categories,
    categoryNames: index([...categories.values()].map(category => ({ ...category, aliases: category.previousNames }))),
    categoryRules: categoryRuleIndex(catalog.categoryRules ?? [], categories),
    /** Dates up to this day already happened. */
    today,
  };
}
export type CatalogIndexes = ReturnType<typeof catalogIndexes>;

function similarNames(name: string, entities: Index) {
  const tokens = name.split(" ").filter(word => word.length >= 3 &&
    !/^(conta|cartao|banco|categoria|credito|debito|account|card|bank)$/.test(word));
  if (!tokens.length) return [];
  if (tokens.some(word => /^\d+$/.test(word) && !entities.words.has(word))) return [];
  const groups = tokens.flatMap(word => {
    const ids = entities.words.get(word);
    return ids ? [ids] : [];
  }).sort((a, b) => a.size - b.size);
  return [...groups[0] ?? []].filter(id => groups.every(group => group.has(id)));
}

export function matchEntity(source: Source | undefined, entities: Index, label: string) {
  const name = key(rawText(source));
  if (!name) return evidence<string>(undefined, label + " ausente na origem.", [source]);
  const exact = entities.exact.get(name);
  if (exact?.size === 1) return evidence([...exact][0], label + " corresponde ao nome ou apelido cadastrado.", [source]);
  if (exact && exact.size > 1) return evidence<string>(undefined, "Há mais de um cadastro compatível com " + label.toLowerCase() + ".", [source]);
  const possible = similarNames(name, entities);
  if (possible.length > 1) return evidence<string>(undefined, "Há mais de um cadastro semelhante para " + label.toLowerCase() + ".", [source]);
  if (possible.length === 1) return evidence(possible[0], "Nome semelhante. Confira " + label.toLowerCase() + ".", [source], "probable");
  return evidence<string>(undefined, label + " sem correspondência no cadastro.", [source]);
}

export function category(source: Source | undefined, description: Source | undefined, nature: Nature | undefined, context: CatalogIndexes) {
  const compatible = (id: string) => {
    const item = context.categories.get(id);
    return !!item && (nature === undefined || nature === "unknown" ||
      (nature !== "reversal" && nature !== "invoice-payment" && nature !== "investment" && item.types.includes(nature)));
  };
  const named = context.categoryNames.exact.get(key(rawText(source)));
  const matching = [...named ?? []].filter(compatible);
  if (matching.length === 1) return evidence(matching[0], "Categoria da origem encontrada no catálogo.", [source]);
  if (matching.length > 1) return evidence<string>(undefined, "A categoria da origem corresponde a vários cadastros.", [source]);
  if (rawText(source)) {
    const possible = similarNames(key(rawText(source)), context.categoryNames).filter(compatible);
    return possible.length === 1 ? evidence(possible[0], "Categoria semelhante no cadastro. Confira a associação.", [source], "probable") :
      evidence<string>(undefined, "A categoria informada não corresponde a um cadastro compatível.", [source]);
  }
  const text = key(rawText(description));
  const learned = new Set<string>();
  if (context.categoryRules.children.size) {
    const words = text.split(" ");
    for (let start = 0; start < words.length; start++) {
      let node: RuleNode | undefined = context.categoryRules;
      for (let end = start; end < words.length; end++) {
        node = node.children.get(words[end]);
        if (!node) break;
        for (const id of node.ids) if (compatible(id)) learned.add(id);
      }
    }
  }
  const suggested = learned.size ? learned : new Set(builtinRules.filter(([pattern]) => pattern.test(text))
    .flatMap(([, names]) => names.flatMap(name => [...context.categoryNames.exact.get(name) ?? []])).filter(compatible));
  if (suggested.size === 1) return evidence([...suggested][0], learned.size ? "Regra de categoria fornecida no contexto." :
    "Descrição compatível com uma categoria cadastrada.", [description], "probable");
  return evidence<string>(undefined, suggested.size > 1 ? "Há mais de uma categoria possível." :
    "Sem evidência para sugerir uma categoria cadastrada.", [source, description]);
}

/** Aplicação or resgate between an account and an investment: never income or expense. Text must already be normalized by key(). */
export const investmentMovement = (text: string) => /\b(aplicacao|aplic|resgate|resg)\b/.test(text) &&
  /\b(cdb|lci|lca|rdb|tesouro|poupanca|investimentos?|renda fixa|automatic[ao])\b/.test(text);
export const investmentReason = "Aplicação ou resgate de investimento não é receita nem despesa. Registre em Investimentos.";
/** Text decides the direction; the sign is only a fallback (negative leaves the account). */
export function investmentDirection(text: string, amountCents?: number): "deposit" | "withdrawal" | undefined {
  if (/\b(resgate|resg)\b/.test(text)) return "withdrawal";
  if (/\b(aplicacao|aplic)\b/.test(text)) return "deposit";
  return amountCents ? amountCents < 0 ? "deposit" : "withdrawal" : undefined;
}

export function classify(description: Source | undefined, kind: Source | undefined, section: Source | undefined,
  amount: Evidence<number>, side: "debit" | "credit" | undefined, from?: Source, to?: Source, card?: Source,
  statement?: "bank" | "credit-card", method?: Source, namedCard?: Source) {
  const label = key(rawText(kind)), text = key(rawText(description)), context = key(rawText(section));
  const all = label + " " + text;
  if (/\b(estorno|reversal|chargeback|reversao)\b/.test(all))
    return evidence<Nature>("reversal", "A origem indica estorno.", [kind, description]);
  if (/\b(reembolso|refund|reimbursement|ressarcimento)\b/.test(all))
    return evidence<Nature>("reimbursement", "A origem indica reembolso.", [kind, description]);
  if (/\b((?:pagamento|quitacao) (?:d[aeo] )?(?:fatura|cartao)|fatura (?:paga|quitada)|cartao pago|(?:card|invoice) payment|payment thank you)\b/.test(all) ||
      (statement === "credit-card" && label === "payment"))
    return evidence<Nature>("invoice-payment", "A origem indica pagamento de fatura.", [kind, description, card]);
  if (investmentMovement(all))
    return evidence<Nature>("investment", "A origem indica aplicação ou resgate de investimento.", [kind, description]);
  if (/\b(transferencia|transfer|xfer|ted|doc bancario)\b/.test(all) || (rawText(from) && rawText(to)))
    return evidence<Nature>("transfer", "Possível transferência. Confira contas e titularidade.", [kind, description, from, to], "probable");
  if (statement === "credit-card" && (label === "credit" || label === "other") && (amount.value ?? 0) > 0)
    return evidence<Nature>("unknown", "Crédito no cartão pode ser pagamento, ajuste ou devolução.", [kind, description, ...amount.sources], "insufficient");
  const payment = key(rawText(method));
  const creditMethod = /^(credito|cartao de credito|credit card)$/.test(payment || label);
  const purchaseKind = !label || /^(despesa|compra|expense|purchase|credito|cartao de credito|credit card)$/.test(label);
  if (creditMethod && (rawText(card) || namedCard) && purchaseKind)
    return evidence<Nature>("card", "Forma de pagamento e identificação indicam compra no cartão.", [method, kind, card ?? namedCard]);
  const cardPurchase = /^(?:compra (?:no |com )?cartao|card purchase)$/.test(label);
  if (statement === "credit-card" || !!rawText(card) || /\b(compra (?:no |com )?cartao|card purchase)\b/.test(all))
    return evidence<Nature>("card", "A origem associa a movimentação a um cartão.", [kind, description, card],
      statement || cardPurchase ? "secure" : "probable");
  const byLabel = /^(receitas?|income|recebimento|salary|salario|deposit|dep|deposito|entradas?|ganhos?|rendas?)$/.test(label) ? "income"
    : /^(despesas?|expense|compra|purchase|fee|atm|check|debit|saidas?|gastos?|debito)$/.test(label) ? "expense" : label === "credit" && statement === "bank" ? "income" : undefined;
  const byColumn = side === "debit" ? "expense" : side === "credit" ? "income" : undefined;
  const bySection = /^(receitas?|income|entradas?)$/.test(context) ? "income"
    : /^(despesas?|expenses?|saidas?)$/.test(context) ? "expense" : undefined;
  const votes = new Set([byLabel, byColumn, bySection].filter(vote => vote !== undefined));
  if (votes.size > 1) return evidence<Nature>("unknown", "Tipo, seção e coluna de valor divergem.", [kind, section, ...amount.sources], "insufficient");
  if (byLabel || byColumn || bySection) return evidence<Nature>(byLabel ?? byColumn ?? bySection,
    byLabel ? "Tipo informado no arquivo." : byColumn ? "Valor identificado em coluna de débito ou crédito." : "Natureza identificada pelo título da seção.",
    [kind, section, ...amount.sources], byLabel ? "secure" : "probable");
  // PIX is only the payment method: the sign still tells whether money came in or went out.
  if (/\bpix\b/.test(all) && !amount.value)
    return evidence<Nature>("unknown", "PIX indica o meio de pagamento. Confira a natureza da movimentação.", [kind, description], "insufficient");
  if (/\b(salario|folha de pagamento)\b/.test(text)) return evidence<Nature>("income", "Descrição compatível com salário.", [description], "probable");
  // A negative amount left the account. A positive one is income only in a bank statement or a PIX; elsewhere it may be a purchase.
  if (amount.value && (amount.value < 0 || statement === "bank" || /\bpix\b/.test(all)))
    return evidence<Nature>(amount.value < 0 ? "expense" : "income", amount.value < 0 ? "Valor negativo: saída." : "Valor positivo: entrada.", amount.sources);
  return evidence<Nature>("unknown", "A origem não esclarece a natureza da movimentação.", [kind, description], "insufficient");
}

// Card statements write the part inside the description: "LOJA 03/04", "LOJA 7-8", "LOJA 02 02", "LOJA-1/2", "LOJA 01/04 FULANO",
// "PARC 03/04 LOJA", "LOJA PARCELA 2 DE 5 X".
const labeledInstallment = /\bparc(?:ela)?s?\.?\s*(\d{1,3})\s*(?:\/|\bde\b)\s*(\d{1,3})\b/i;
// "Parcela 2" with no total: the part is known, the plan is not.
const partOnly = /\bparc(?:ela)?\.?\s*(\d{1,3})\b(?!\s*(?:\/|de\b|-)\s*\d)/i;
const installmentPatterns = [
  /(?:\bparcela\s+|\bcompra\s+|\s+)(\d{1,3})\s*(?:\/|\bde\b)\s*(\d{1,3})\s*$/i,
  labeledInstallment,
  /(?:^|[\s*-])(\d{1,2})\s*\/\s*(\d{1,2})(?:\s+\d{1,6}[.,]\d{2})?\s*$/,
  /(?:^|[\s*-])(\d{1,2})\s*\/\s*(\d{1,2})\s+\p{L}[\p{L} ]{0,30}$/u,
  /\s(\d{1,2})(?:-|\s)(\d{1,2})(?:\s+\d{1,6}[.,]\d{2})?\s*$/,
];
function describedInstallment(text: string) {
  for (const pattern of installmentPatterns) {
    const match = pattern.exec(text);
    // Without a slash, "LOJA 10 20" could be anything: only a plausible part of a plan counts.
    if (match && (pattern === installmentPatterns[0] || pattern === labeledInstallment || (+match[1] >= 1 && +match[2] >= 2 && +match[1] <= +match[2] && +match[2] <= 48)))
      return match;
  }
  const part = partOnly.exec(text);
  return part && +part[1] >= 2 ? [part[0], part[1], undefined] as unknown as RegExpExecArray : null;
}

export function installment(part: Source | undefined, parts: Source | undefined, combined: Source | undefined, description: Source | undefined) {
  const marked = rawText(combined);
  const explicit = /^(?:parcela\s+)?(\d{1,3})\s*(?:\/|\bde\b)\s*(\d{1,3})$/i.exec(marked);
  const fallback = describedInstallment(rawText(description));
  const p = rawText(part), n = rawText(parts);
  const split = (value: string) => /^\d{1,3}$/.test(value) ? Number(value) : undefined;
  const label = explicit ?? fallback;
  const number = split(p || (!marked || explicit ? "" : marked)) ?? (label ? Number(label[1]) : undefined);
  const count = split(n) ?? (label?.[2] ? Number(label[2]) : undefined);
  const sources = [part, parts, combined, fallback ? description : undefined];
  if (!p && !n && !marked && !fallback) return evidence<CandidateInstallment>(undefined, "A origem não informa parcelamento.");
  if (number === 0 || count === 0 || (number !== undefined && count !== undefined && number > count) ||
    (p && split(p) === undefined) || (n && split(n) === undefined) ||
    (label && ((p && Number(p) !== Number(label[1])) || (n && label[2] && Number(n) !== Number(label[2])))))
    return evidence<CandidateInstallment>(undefined, "O número e o total de parcelas são inválidos ou conflitantes.", sources);
  // "1 de 1" (or a total of 1) is a single payment, not an installment plan. No installment rule applies to it.
  if (count === 1 && (number === undefined || number === 1))
    return evidence<CandidateInstallment>(undefined, "Parcela única (1 de 1), tratada como à vista.");
  const value = number !== undefined || count !== undefined ? { number, count } : undefined;
  return evidence(value, value && number !== undefined && count !== undefined ? "Número e total indicados na origem." :
    "A origem informa apenas parte dos dados do parcelamento.", sources,
    !value ? "insufficient" : number === undefined || count === undefined || (!explicit && !!fallback) ? "probable" : "secure");
}
type CandidateInstallment = { number?: number; count?: number };
