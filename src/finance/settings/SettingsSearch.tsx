import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tabLabels } from "../navigation";
import { searchSettings, type Setting } from "./search";

export default function SettingsSearch({ onSelect }: { onSelect: (setting: Setting) => void }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const active = !!query.trim();
  const results = searchSettings(query);
  function clear() {
    setQuery("");
    input.current?.focus();
  }
  function choose(setting: Setting) {
    setQuery("");
    onSelect(setting);
  }
  return (
    <form className="settings-search" role="search" aria-label="Configurações"
      onSubmit={event => {
        event.preventDefault();
        if (results[0]) choose(results[0]);
      }}
      onKeyDown={event => {
        if (event.key === "Escape" && query) {
          event.preventDefault();
          clear();
        }
      }}>
      <div className="settings-search-input">
        <label className="sr-only" htmlFor={id}>Buscar nas configurações</label>
        <Input id={id} ref={input} type="search" autoComplete="off" value={query}
          placeholder="Buscar nas configurações" onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== "ArrowDown" || !results.length) return;
            event.preventDefault();
            list.current?.querySelector("button")?.focus();
          }} />
        {query && <Button variant="ghost" type="button" onClick={clear}>Limpar busca</Button>}
      </div>
      {active && <p className={results.length ? "sr-only" : "muted"} role="status">
        {results.length ? `${results.length} opções encontradas.` : "Nenhuma configuração encontrada."}
      </p>}
      {!!results.length && <ul ref={list} className="settings-search-results" aria-label="Resultados da busca">
        {results.map((setting, i) => (
          <li key={setting.target}>
            <Button type="button" variant="ghost" onClick={() => choose(setting)}
              onKeyDown={event => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                event.preventDefault();
                const next = i + (event.key === "ArrowDown" ? 1 : -1);
                if (next < 0) input.current?.focus();
                else list.current?.querySelectorAll("button")[next]?.focus();
              }}>
              <span>{setting.label}</span>
              <small>{tabLabels[setting.tab]}</small>
            </Button>
          </li>
        ))}
      </ul>}
    </form>
  );
}
