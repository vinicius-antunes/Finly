import { profileStorage as localStorage } from "../experimental/profile.ts";
import { createContext, useContext, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { money } from "./model";
import { currencyFromDigits, formatCurrencyInput } from "./entry-system/ui/currency";

const KEY = "finly-visual-privacy";
export const MASKED_MONEY = "R$ ••••••";
const Privacy = createContext({ hidden: false, toggle: () => {} });

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(KEY) === "true"; } catch { return false; }
  });
  function toggle() {
    const next = !hidden;
    setHidden(next);
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      // Keep the preference for the current session.
    }
  }
  return <Privacy.Provider value={{ hidden, toggle }}>{children}</Privacy.Provider>;
}

export function usePrivacy() {
  return useContext(Privacy);
}

const masked = () => MASKED_MONEY;
export function useDisplayMoney() {
  return usePrivacy().hidden ? masked : money;
}

type PrivateInputProps = InputHTMLAttributes<HTMLInputElement> & { as?: typeof import("@/components/ui/input").Input; currency?: boolean };

export function PrivateInput({ as: Control = undefined, currency = false, ...props }: PrivateInputProps) {
  const { hidden } = usePrivacy();
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(props.defaultValue ?? "");
  const rawValue = props.value ?? draft;
  const value = currency ? formatCurrencyInput(String(rawValue)) : rawValue;
  function changeValue(input: HTMLInputElement, next: string, caret?: number) {
    input.value = next;
    if (caret !== undefined) input.setSelectionRange(caret, caret);
  }
  const maskedInput = useRef<HTMLInputElement>(null);
  useEffect(() => { setRevealed(false); }, [hidden]);
  useEffect(() => {
    if (maskedInput.current) maskedInput.current.value = String(value);
  }, [value, hidden, revealed]);

  const inputProps = {
    ...props,
    value,
    defaultValue: undefined,
    autoFocus: revealed || props.autoFocus,
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      props.onKeyDown?.(event);
      if (!currency || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const input = event.currentTarget;
      const cursor = input.selectionStart;
      if (cursor === null || cursor !== input.selectionEnd) return;
      if (event.key !== "Backspace" && event.key !== "Delete") return;
      const backwards = event.key === "Backspace";
      const index = backwards ? cursor - 1 : cursor;
      if (index < 0 || index >= input.value.length || /\d/.test(input.value[index])) return;
      let digit = index;
      while (digit >= 0 && digit < input.value.length && !/\d/.test(input.value[digit]))
        digit += backwards ? -1 : 1;
      event.preventDefault();
      if (digit < 0 || digit >= input.value.length) return;
      const remaining = input.value.slice(0, digit) + input.value.slice(digit + 1);
      const formatted = currencyFromDigits(remaining.replace(/\D/g, ""));
      const following = remaining.slice(digit).replace(/\D/g, "").length;
      let next = formatted.length;
      for (let count = 0; next > 0 && count < following;) {
        next--;
        if (/\d/.test(formatted[next])) count++;
      }
      changeValue(input, formatted, next);
      setDraft(formatted);
      props.onChange?.(event as unknown as React.ChangeEvent<HTMLInputElement>);
    },
    onPaste: (event: React.ClipboardEvent<HTMLInputElement>) => {
      props.onPaste?.(event);
      if (!currency || event.defaultPrevented) return;
      const pasted = event.clipboardData.getData("text").trim();
      if (!/[,.R$]/.test(pasted)) return;
      const formatted = formatCurrencyInput(pasted);
      if (formatted === pasted && !/^R\$/.test(formatted)) return;
      event.preventDefault();
      const input = event.currentTarget;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? input.value.length;
      const replacement = start === 0 && end === input.value.length
        ? formatted
        : currencyFromDigits(
            (input.value.slice(0, start) + formatted + input.value.slice(end)).replace(/\D/g, ""),
          );
      if (!replacement) return;
      const trailing = input.value.slice(end).replace(/\D/g, "").length;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, replacement);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      let nextCaret = replacement.length;
      for (let count = 0; nextCaret > 0 && count < trailing;) {
        nextCaret--;
        if (/\d/.test(replacement[nextCaret])) count++;
      }
      input.setSelectionRange(nextCaret, nextCaret);
    },
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      if (currency) {
        const caret = input.selectionStart ?? input.value.length;
        const following = input.value.slice(caret).replace(/\D/g, "").length;
        const digits = input.value.replace(/\D/g, "");
        const formatted = currencyFromDigits(digits);
        if (digits && !formatted) {
          changeValue(input, String(value));
          return;
        }
        let nextCaret = formatted.length;
        for (let count = 0; nextCaret > 0 && count < following;) {
          nextCaret--;
          if (/\d/.test(formatted[nextCaret])) count++;
        }
        changeValue(input, formatted, nextCaret);
      }
      setDraft(input.value);
      props.onChange?.(event);
    },
  };
  const concealed = hidden && !revealed;
  return <>
    {concealed ? (
      <>
        {props.name && <input ref={maskedInput} type="text" hidden readOnly name={props.name} disabled={props.disabled} />}
        <button id={props.id} type="button" className="private-value-control"
          aria-label={`Revelar valor${props["aria-label"] ? ": " + props["aria-label"] : ""}`}
          onClick={() => setRevealed(true)}>{MASKED_MONEY} · Revelar valor</button>
      </>
    ) : Control ? <Control {...inputProps} /> : <input {...inputProps} />}
    {hidden && revealed && <button type="button" className="private-value-control" onClick={() => setRevealed(false)}>Ocultar valor</button>}
  </>;
}
