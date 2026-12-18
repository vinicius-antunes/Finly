// Datas para leitura (pt-BR). Os dados continuam em ISO (AAAA-MM e AAAA-MM-DD);
// só o texto mostrado na tela passa por aqui.
const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const shortMonthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" });

/** "2026-12" → "dezembro de 2026". Valor fora do padrão volta como veio. */
export function monthLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period ?? "");
  return m ? monthFormat.format(Date.UTC(+m[1], +m[2] - 1, 1)) : period;
}

/** "2026-12" → "dez. de 2026" (para listas apertadas). */
export function shortMonthLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period ?? "");
  return m ? shortMonthFormat.format(Date.UTC(+m[1], +m[2] - 1, 1)) : period;
}

/** "2026-12-05" → "05/12/2026". Valor fora do padrão volta como veio. */
export function dayLabel(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : date;
}
