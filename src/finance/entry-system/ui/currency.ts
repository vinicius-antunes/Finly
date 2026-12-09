import { parseMoney } from "./money.ts";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatCurrencyInput(value: string): string {
  if (!value.trim()) return "";
  try {
    const cents = parseMoney(value);
    return formatCents(BigInt(cents));
  } catch {
    return value;
  }
}

export function currencyFromDigits(digits: string): string {
  if (!digits) return "";
  const cents = BigInt(digits);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return "";
  return formatCents(cents);
}

function formatCents(cents: bigint): string {
  const whole = cents / 100n;
  const fraction = String(cents % 100n).padStart(2, "0");
  return currency.formatToParts(whole).map((part) =>
    part.type === "fraction" ? fraction : part.value,
  ).join("");
}
