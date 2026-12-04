import { createContext, useContext, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { money } from "./model";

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

type PrivateInputProps = InputHTMLAttributes<HTMLInputElement> & { as?: typeof import("@/components/ui/input").Input };

export function PrivateInput({ as: Control = undefined, ...props }: PrivateInputProps) {
  const { hidden } = usePrivacy();
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState(props.defaultValue ?? "");
  const value = props.value ?? draft;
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
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setDraft(event.currentTarget.value);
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
