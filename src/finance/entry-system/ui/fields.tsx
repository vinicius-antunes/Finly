import { PrivateInput } from "@/finance/privacy";
import { useId, type ReactNode, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/input";

import { decimal, parseMoney, formatMoneyDraft } from "./money";
export { parseMoney, decimal, today } from "./money";
export function MoneyInput({
  value,
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (v: string) => void;
}) {
  function edit(input: HTMLInputElement, grouped: boolean) {
    const caret = input.selectionStart ?? input.value.length;
    const draft = input.value;
    const formatted = formatMoneyDraft(draft, grouped);
    if (formatted !== draft) {
      const units = (text: string) =>
        [...text].filter((character) => /[\d,]/.test(character)).length;
      const prefix = draft.slice(0, caret);
      const dotDecimal = !grouped && /^\d+\.\d{0,2}$/.test(draft);
      const position = units(dotDecimal ? prefix.replace(".", ",") : prefix);
      let next = 0;
      for (let seen = 0; next < formatted.length && seen < position; next++)
        seen += units(formatted[next]);
      input.value = formatted;
      input.setSelectionRange(next, next);
    }
    onChange(formatted);
  }

  return (
    <PrivateInput as={Input}
      {...props}
      inputMode="decimal"
      placeholder="R$ 0,00"
      value={value}
      onChange={(e) => {
        const event = e.nativeEvent as InputEvent;
        const grouped =
          value.includes(".") &&
          /^(?:insertText|deleteContent)/.test(event.inputType ?? "") &&
          (event.data?.length ?? 0) <= 1;
        if (
          event.data === "." &&
          event.inputType === "insertText" &&
          !value.includes(",")
        ) {
          const input = e.currentTarget;
          const cursor = input.selectionStart ?? input.value.length;
          if (input.value[cursor - 1] === ".")
            input.setRangeText(",", cursor - 1, cursor, "end");
        }
        edit(e.currentTarget, grouped);
      }}
      onPaste={(e) => {
        props.onPaste?.(e);
        const input = e.currentTarget;
        const start = input.selectionStart;
        const end = input.selectionEnd;
        if (e.defaultPrevented || start === null || end === null) return;
        const pasted = formatMoneyDraft(e.clipboardData.getData("text"));
        if (!/^\d[\d.]*(?:,\d{0,2})?$/.test(pasted)) return;
        e.preventDefault();
        input.setRangeText(pasted.replaceAll(".", ""), start, end, "end");
        edit(input, true);
      }}
      onKeyDown={(e) => {
        props.onKeyDown?.(e);
        const input = e.currentTarget;
        const cursor = input.selectionStart;
        if (
          e.defaultPrevented ||
          cursor === null ||
          cursor !== input.selectionEnd ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey
        )
          return;
        const index = e.key === "Backspace" ? cursor - 1 : cursor;
        if (
          (e.key !== "Backspace" && e.key !== "Delete") ||
          input.value[index] !== "."
        )
          return;
        e.preventDefault();
        if (e.key === "Backspace")
          input.setRangeText("", index - 1, index + 1, "end");
        else input.setRangeText("", index, index + 2, "end");
        edit(input, true);
      }}
      onBlur={(e) => {
        try {
          if (e.target.value.trim())
            onChange(
              formatMoneyDraft(decimal(parseMoney(e.target.value.replace(/,$/, "")))),
            );
        } catch {
          /* retain invalid input for correction */
        }
        props.onBlur?.(e);
      }}
    />
  );
}

export function FormField({
  label,
  error,
  children,
  wide = false,
  name,
}: {
  label: string;
  error?: string;
  wide?: boolean;
  name?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby"?: string;
    "data-field"?: string;
  }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={"entry-field" + (wide ? " entry-wide" : "")}>
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        "aria-invalid": !!error,
        "aria-describedby": error ? id + "-error" : undefined,
        "data-field": name,
      })}
      {error && (
        <p id={id + "-error"} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
