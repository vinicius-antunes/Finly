import type { ComponentProps, ReactNode } from "react";
import { PrivateInput } from "../privacy";
import { decimal, parseMoney } from "../entry-system/ui/money";
import type { MovementKind } from "./model";

export const movementLabels: Record<MovementKind | "reversal", string> = {
  deposit: "Guardar dinheiro", withdrawal: "Retirar dinheiro", "yield-gross": "Rendimento bruto",
  "yield-net": "Rendimento líquido", tax: "Imposto", fee: "Taxa",
  "adjustment-credit": "Ajuste de crédito", "adjustment-debit": "Ajuste de débito", reversal: "Estorno",
};

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="pig-field"><span>{label}</span>{children}</label>;
}

export function MoneyField({ label, name, initial, required }: {
  label: string; name: string; initial?: number; required?: boolean;
}) {
  return <Field label={label}><PrivateInput currency name={name} aria-label={label}
    inputMode="decimal" defaultValue={initial === undefined ? "" : decimal(initial)} required={required} /></Field>;
}

export function PercentField({ label, ...props }: ComponentProps<typeof PrivateInput> & { label: string }) {
  return <Field label={label}><PrivateInput inputMode="decimal" aria-label={label} {...props} /></Field>;
}

export const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
export function amount(form: FormData, name: string, fallback?: number) {
  const value = text(form, name);
  return !value && fallback !== undefined ? fallback : parseMoney(value);
}
export function percent(form: FormData, name: string) {
  const value = text(form, name).replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) throw Error("Informe um percentual válido.");
  return Number(value);
}
export const dateLabel = (iso: string) => iso.split("-").reverse().join("/");
