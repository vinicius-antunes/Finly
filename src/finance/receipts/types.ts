export type Target = {
  kind:
    | "legacy"
    | "operation"
    | "purchase"
    | "transfer"
    | "settlement"
    | "invoicePayment";
  id: string;
};
export type Receipt = {
  id: string;
  target: Target;
  name: string;
  mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  size: number;
  sha256: string;
  addedAt?: string;
};
export type PendingReceipt = { receipt: Omit<Receipt, "target">; blob: Blob };
