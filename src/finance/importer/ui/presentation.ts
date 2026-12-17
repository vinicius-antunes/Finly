import type { ImportFailure, ImportedFile } from "../contracts";
import type { Candidate, Confidence, Field, Nature, Source } from "../interpretation/contracts";
import type { Duplicate, ImportSelection } from "../integration/contracts";
import { reviewedFields } from "../integration/validate";

export const confidenceLabels: Record<Confidence, string> = {
  secure: "Seguro", probable: "Provável", insufficient: "Insuficiente",
};
export const natureLabels: Record<Nature, string> = {
  unknown: "A definir", income: "Receita", expense: "Despesa", card: "Compra no cartão",
  transfer: "Transferência", "invoice-payment": "Pagamento de fatura", reimbursement: "Reembolso", reversal: "Estorno",
  investment: "Aplicação ou resgate",
};
export const duplicateLabels: Record<Duplicate["status"], string> = {
  new: "Novo", possible: "Possível duplicidade", proven: "Duplicidade comprovada", conflict: "Conflito",
};
export const columnLabels: Record<Field, string> = {
  description: "Descrição", operationDate: "Data da operação", period: "Mês de referência",
  invoicePeriod: "Mês da fatura", dueDate: "Vencimento", settlementDate: "Data de pagamento",
  amount: "Valor", debit: "Débito", credit: "Crédito", currency: "Moeda", kind: "Tipo", paymentMethod: "Forma de pagamento",
  category: "Categoria", institution: "Instituição", account: "Conta", destination: "Conta de destino",
  card: "Cartão", installment: "Parcela", part: "Número da parcela", parts: "Total de parcelas",
  status: "Situação", externalId: "Referência da origem",
  interestRate: "Juros ao mês (%)", originalAmount: "Valor à vista",
  reimbursementAmount: "Valor do reembolso", reimbursementPerson: "Pessoa do reembolso",
};
export const fileFailures: Record<ImportFailure, string> = {
  "unsupported-format": "Formato incompatível. Use XLSX, XLS, ODS, CSV ou OFX.",
  "signature-mismatch": "O conteúdo não corresponde à extensão do arquivo.",
  "empty-file": "Arquivo vazio.",
  "invalid-file": "Arquivo corrompido ou estrutura não suportada.",
  "unsafe-content": "O arquivo contém uma estrutura que não pode ser processada com segurança.",
  "file-limit": "O arquivo excede o tamanho permitido.",
  "batch-limit": "O lote ultrapassa o limite de processamento.",
  "structure-limit": "O arquivo ultrapassa os limites de linhas, colunas ou conteúdo.",
  "expanded-limit": "O tamanho após extrair o arquivo XLSX excede o limite.",
  timeout: "A leitura excedeu o tempo disponível.",
  "worker-unavailable": "A leitura local está indisponível neste navegador.",
};

export const isBlockedDuplicate = (status?: Duplicate["status"]) => status === "proven" || status === "conflict";
export const formatBytes = (bytes: number) => bytes < 1024 ? bytes + " B" :
  bytes < 1048576 ? (bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " KiB" :
    (bytes / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " MiB";
export const searchKey = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").trim();
export const fileName = (file: ImportedFile, hidden: boolean) => hidden ? "Arquivo " + file.index : file.name;
export const sheetKey = (source: Source) => source.sheet ? source.file.index + ":" + source.sheet.index : "";
export const sheetName = (source: Source, hidden: boolean) =>
  source.sheet ? hidden ? "Aba " + source.sheet.index : source.sheet.name : "—";
export const location = (source: Source) => source.at
  ? `Linha ${source.at.row}, coluna ${source.at.column}`
  : source.record === undefined ? "—" : "Registro " + source.record;

export const currentFields = (candidate: Candidate, edits?: ImportSelection) =>
  reviewedFields(candidate, edits ?? { candidateId: candidate.id });

export function exactMoney(cents: string) {
  const value = BigInt(cents);
  const magnitude = value < 0n ? -value : value;
  return `${value < 0n ? "−" : ""}R$ ${(magnitude / 100n).toLocaleString("pt-BR")},${String(magnitude % 100n).padStart(2, "0")}`;
}
