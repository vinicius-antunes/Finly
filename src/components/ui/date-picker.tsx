import {
  useEffect, useId, useLayoutEffect, useRef, useState,
  type InputHTMLAttributes, type KeyboardEvent,
} from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./button";
import "./month-picker.css";

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const brazilianDate = (iso: string) => iso.split("-").reverse().join("/");
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

function calendarDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function todayLocal() {
  const now = new Date();
  return isoDate(calendarDate(now.getFullYear(), now.getMonth(), now.getDate()));
}

function moveDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = calendarDate(year, month - 1, day + days);
  if (date.getUTCFullYear() < 1) return "0001-01-01";
  if (date.getUTCFullYear() > 9999) return "9999-12-31";
  return isoDate(date);
}

function moveMonths(iso: string, months: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const index = Math.max(12, Math.min(9999 * 12 + 11, year * 12 + month - 1 + months));
  const nextYear = Math.floor(index / 12), nextMonth = index % 12;
  return isoDate(calendarDate(nextYear, nextMonth, Math.min(day, calendarDate(nextYear, nextMonth + 1, 0).getUTCDate())));
}

type DatePickerProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  "data-field"?: string;
};

/** A visible date picker with native ISO value, form submission and constraint validation. */
export function DatePicker({
  id, value, defaultValue, onChange, onInvalid, min, max, required, disabled, readOnly, form,
  "data-field": field, "aria-label": label, "aria-labelledby": labelledBy,
  "aria-describedby": describedBy, "aria-invalid": ariaInvalid, ...inputProps
}: DatePickerProps) {
  const today = todayLocal();
  const lower = String(min ?? "0001-01-01");
  const upper = String(max ?? "9999-12-31");
  const clamp = (iso: string) => iso < lower ? lower : iso > upper ? upper : iso;

  const [local, setLocal] = useState(String(defaultValue ?? ""));
  const [cursor, setCursor] = useState(() => clamp(String(value || defaultValue || today)));
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState("");
  const popupId = useId();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);
  const selected = value === undefined ? local : String(value);
  const [year, month] = cursor.split("-").map(Number);
  const first = calendarDate(year, month - 1, 1);
  const count = calendarDate(year, month, 0).getUTCDate();
  const allowed = (iso: string) => iso >= lower && iso <= upper;

  useEffect(() => {
    const node = input.current;
    const owner = node?.form;
    const reset = () => requestAnimationFrame(() => {
      if (node) setLocal(node.value);
      setInvalid("");
    });
    owner?.addEventListener("reset", reset);
    return () => owner?.removeEventListener("reset", reset);
  }, [form]);

  function dismiss() {
    panel.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return;
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || !panel.current?.matches(":popover-open")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !panel.current || !trigger.current) return;
    const popup = panel.current;
    const anchor = trigger.current.getBoundingClientRect();
    popup.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - popup.offsetWidth - 8))}px`;
    const below = anchor.bottom + 6;
    const top = below + popup.offsetHeight <= innerHeight - 8 ? below : anchor.top - popup.offsetHeight - 6;
    popup.style.top = `${Math.max(8, top)}px`;
    if (focusDay.current) {
      popup.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]')?.focus({ preventScroll: true });
      focusDay.current = false;
    }
  }, [open, cursor]);

  function choose(iso: string) {
    const node = input.current;
    if (!node || disabled || readOnly || (iso ? !allowed(iso) : required)) return;
    if (node.value !== iso) {
      // Bypass React's value tracker so the native input event reaches onChange.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, iso);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }
    dismiss();
  }

  function onDayKey(event: KeyboardEvent<HTMLButtonElement>) {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const dayOfWeek = new Date(cursor + "T12:00:00Z").getUTCDay();
    const delta = event.key === "Home" ? -dayOfWeek : event.key === "End" ? 6 - dayOfWeek : deltas[event.key];
    const monthDelta = event.key === "PageUp" ? -1 : event.key === "PageDown" ? 1 : 0;
    if (delta === undefined && !monthDelta) return;
    event.preventDefault();
    const next = clamp(monthDelta ? moveMonths(cursor, monthDelta * (event.shiftKey ? 12 : 1)) : moveDays(cursor, delta));
    if (next === cursor) return;
    focusDay.current = true;
    setCursor(next);
  }

  const navigate = (months: number) => setCursor(clamp(moveMonths(cursor, months)));
  const canNavigate = (months: number) => clamp(moveMonths(cursor, months)).slice(0, 7) !== cursor.slice(0, 7);

  return (
    <span className="month-picker date-picker" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) panel.current?.hidePopover();
    }}>
      <Button ref={trigger} id={id} type="button" variant="outline" className="month-trigger"
        disabled={disabled || readOnly} aria-label={label} aria-labelledby={labelledBy}
        aria-describedby={[describedBy, selected && popupId + "-value", invalid && popupId + "-validation"].filter(Boolean).join(" ") || undefined}
        aria-invalid={invalid ? true : ariaInvalid} data-field={field}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={popupId} popoverTarget={popupId}>
        <CalendarDays aria-hidden="true" />
        <span id={popupId + "-value"}>{selected ? brazilianDate(selected) : "Selecionar data"}</span>
        <ChevronDown aria-hidden="true" />
      </Button>
      <input {...inputProps} ref={input} type="date" className="month-native" tabIndex={-1} aria-hidden="true"
        value={value} defaultValue={value === undefined ? defaultValue : undefined}
        form={form} min={min} max={max} required={required} disabled={disabled} readOnly={readOnly}
        onChange={event => {
          setLocal(event.currentTarget.value);
          setInvalid("");
          onChange?.(event);
        }}
        onInvalid={event => {
          onInvalid?.(event);
          event.preventDefault();
          setInvalid(event.currentTarget.validationMessage);
          trigger.current?.focus();
          panel.current?.showPopover();
        }} />
      {invalid && <span id={popupId + "-validation"} className="sr-only" role="alert">{invalid}</span>}
      <div id={popupId} ref={panel} popover="auto" role="dialog" aria-label="Selecionar dia, mês e ano"
        className="month-panel date-panel" onToggle={event => {
          const shown = event.newState === "open";
          if (shown) {
            setCursor(clamp(selected || today));
            focusDay.current = true;
          }
          setOpen(shown);
        }}>
        {open && <>
          <div className="month-year">
            <Button type="button" variant="ghost" aria-label="Ano anterior" disabled={!canNavigate(-12)} onClick={() => navigate(-12)}><ChevronLeft /></Button>
            <strong aria-live="polite">{year}</strong>
            <Button type="button" variant="ghost" aria-label="Próximo ano" disabled={!canNavigate(12)} onClick={() => navigate(12)}><ChevronRight /></Button>
          </div>
          <div className="month-year">
            <Button type="button" variant="ghost" aria-label="Mês anterior" disabled={!canNavigate(-1)} onClick={() => navigate(-1)}><ChevronLeft /></Button>
            <strong className="date-month" aria-live="polite" data-month={cursor.slice(0, 7)}>{monthName.format(first)}</strong>
            <Button type="button" variant="ghost" aria-label="Próximo mês" disabled={!canNavigate(1)} onClick={() => navigate(1)}><ChevronRight /></Button>
          </div>
          <div className="month-grid date-grid">
            {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
            {Array.from({ length: first.getUTCDay() }, (_, i) => <span key={i} aria-hidden="true" />)}
            {Array.from({ length: count }, (_, i) => {
              const iso = isoDate(calendarDate(year, month - 1, i + 1));
              return <Button key={iso} type="button" variant="ghost" disabled={!allowed(iso)} data-day={iso}
                aria-label={brazilianDate(iso)} aria-pressed={selected === iso} aria-current={today === iso ? "date" : undefined}
                tabIndex={iso === cursor ? 0 : -1} onKeyDown={onDayKey} onFocus={() => setCursor(iso)}
                onClick={() => choose(iso)}>{iso.slice(-2)}</Button>;
            })}
          </div>
          <div className="month-footer">
            <Button type="button" variant="ghost" disabled={!allowed(today)} onClick={() => choose(today)}>Hoje</Button>
            {!required && <Button type="button" variant="ghost" onClick={() => choose("")}>Limpar</Button>}
          </div>
        </>}
      </div>
    </span>
  );
}
