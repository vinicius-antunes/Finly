// Tutorial de primeiro acesso: boas-vindas, contas, cartão, renda e resumo. Só grava em "Concluir".
import { useSlidingSelection } from "@/hooks/use-sliding-selection";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { CardColorPicker } from "../cards/CardColorPicker";
import { cardTint } from "../cards/CardStrip";
import type { CardColor } from "../entry-system/credit/colors";
import { FormField, MoneyInput, parseMoney } from "../entry-system/ui/fields";
import { formatMoney } from "../entry-system/ui/money";
import type { State } from "../model";
import type { FinancialCommit } from "../persistence/runtime";
import { MASKED_MONEY, usePrivacy } from "../privacy";
import { Modal } from "../workspace/ui";
import { applySetup, parseDay, sameName, type NewAccount, type NewCard } from "./setup";
import "./first-access.css";

const accountTypes = { bank: "Banco", cash: "Dinheiro", savings: "Poupança" } as const;
const accountExamples = { bank: "Ex.: conta do banco", cash: "Ex.: carteira", savings: "Ex.: poupança" } as const;
type Step = "welcome" | "existing" | "accounts" | "cards" | "income" | "done";
const numbered: Step[] = ["accounts", "cards", "income"];
const titles: Record<Step, string> = {
  welcome: "Bem-vindo ao Finly",
  existing: "Trazer meus dados",
  accounts: "Onde fica o seu dinheiro?",
  cards: "Você usa cartão de crédito?",
  income: "Quanto você recebe por mês?",
  done: "Tudo pronto",
};
const emptyCard = () => ({ id: crypto.randomUUID() as string, name: "", closing: "", due: "", limit: "", color: undefined as CardColor | undefined });
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function FirstAccess({ state, legacyRaw, commit, onClose, onFirstEntry, onRestore, onConnect }: {
  state: State;
  /** Dados do Finly antigo neste navegador, como lidos ao abrir. */
  legacyRaw: string | null;
  commit: FinancialCommit;
  /** Fecha o tutorial; ele não volta a abrir sozinho. */
  onClose: () => void;
  onFirstEntry: () => void;
  onRestore: () => void;
  /** Abre a sincronização; ausente onde ela está desligada. */
  onConnect?: () => void;
}) {
  const { hidden } = usePrivacy();
  const slide = useSlidingSelection("ring");
  const [step, setStep] = useState<Step>("welcome");
  const [accounts, setAccounts] = useState<NewAccount[]>([]);
  const [cards, setCards] = useState<NewCard[]>([]);
  const [accountType, setAccountType] = useState<NewAccount["type"]>("bank");
  const [accountName, setAccountName] = useState("");
  const [card, setCard] = useState(emptyCard);
  const [salary, setSalary] = useState("");
  const [salaryCents, setSalaryCents] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const position = numbered.indexOf(step);
  useEffect(() => { body.current?.focus({ preventScroll: true }); }, [step]);

  function go(next: Step) { setError(""); setStep(next); }
  async function leave() {
    if (saving) return;
    const filled = accounts.length || cards.length || accountName.trim() || card.name.trim() || salary;
    if (step !== "done" && filled && !await confirmDialog({
      title: "Sair sem salvar?",
      description: "O que você preencheu até aqui não será guardado.",
      confirmLabel: "Sair",
    })) return;
    onClose();
  }
  /** Inclui a conta digitada. Devolve a lista atual, ou undefined quando há algo a corrigir. */
  function addAccount(required: boolean) {
    const name = accountName.trim();
    if (!name) {
      if (!required) return accounts;
      setError("Informe o nome da conta.");
      return;
    }
    if (accounts.some(item => sameName(item.name, name))) {
      setError("Você já adicionou uma conta com esse nome.");
      return;
    }
    const next = [...accounts, { id: crypto.randomUUID(), name, type: accountType }];
    setAccounts(next);
    setAccountName("");
    setError("");
    return next;
  }
  function addCard(required: boolean) {
    const name = card.name.trim();
    if (!name && !required && !card.closing && !card.due && !card.limit) return cards;
    if (!name) { setError("Informe o nome do cartão."); return; }
    if (cards.some(item => sameName(item.name, name))) { setError("Você já adicionou um cartão com esse nome."); return; }
    try {
      const next = [...cards, {
        id: card.id, name, closingDay: parseDay(card.closing), dueDay: parseDay(card.due),
        limitCents: card.limit ? parseMoney(card.limit) : undefined, color: card.color,
      }];
      setCards(next);
      setCard(emptyCard());
      setError("");
      return next;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Confira os dados do cartão.");
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step === "accounts") {
      const next = addAccount(false);
      if (!next) return;
      if (!next.length) setError("Adicione pelo menos uma conta para continuar.");
      else go("cards");
    } else if (step === "cards") {
      if (addCard(!cards.length)) go("income");
    } else if (step === "income") {
      if (saving) return;
      setSaving(true);
      try {
        const cents = salary ? parseMoney(salary) : 0;
        if (!await commit(await applySetup(state, { accounts, cards, salaryCents: cents }, legacyRaw)))
          throw Error("Não foi possível salvar. Tente de novo.");
        setSalaryCents(cents);
        go("done");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Não foi possível salvar. Tente de novo.");
      } finally {
        setSaving(false);
      }
    }
  }
  const problem = error && <p className="field-error" role="alert">{error}</p>;
  const footer = (back: Step, label: string) => (
    <div className="first-access-footer">
      <Button type="button" variant="outline" disabled={saving} onClick={() => go(back)}>Voltar</Button>
      <Button type="submit" disabled={saving}>{saving ? "Salvando…" : label}</Button>
    </div>
  );

  return (
    <Modal title={titles[step]} className="first-access" hideCancel onClose={() => void leave()}>
      <div ref={body} tabIndex={-1} className="first-access-body">
        {position >= 0 && (
          <div className="first-access-steps" role="img" aria-label={`Passo ${position + 1} de ${numbered.length}`}>
            {numbered.map((item, index) => <span key={item} data-done={index <= position || undefined} />)}
          </div>
        )}
        {step === "welcome" && <>
          <p>Vamos deixar tudo pronto em 3 passos: suas contas, seu cartão e sua renda.</p>
          <p className="muted">Seus dados ficam guardados neste aparelho.</p>
          <Button onClick={() => go("accounts")}>Começar</Button>
          <Button variant="outline" onClick={() => go("existing")}>Já uso o Finly em outro aparelho</Button>
          <Button variant="ghost" onClick={onClose}>Pular por agora</Button>
        </>}
        {step === "existing" && <>
          <p>{onConnect ? "Escolha de onde eles vêm." : "Salve um backup no outro aparelho e abra o arquivo aqui."}</p>
          {onConnect && <Button onClick={onConnect}>Conectar ao outro aparelho</Button>}
          <Button variant={onConnect ? "outline" : "default"} onClick={onRestore}>Restaurar backup</Button>
          <Button variant="ghost" onClick={() => go("welcome")}>Voltar</Button>
        </>}
        {step === "accounts" && (
          <form noValidate onSubmit={submit} onChange={() => setError("")}>
            {accounts.length > 0 && <ul className="first-access-list">
              {accounts.map(item => <li key={item.id}>
                <span>{item.name}<small>{accountTypes[item.type]}</small></span>
                <Button type="button" variant="ghost" aria-label={"Remover " + item.name}
                  onClick={() => setAccounts(accounts.filter(row => row.id !== item.id))}>Remover</Button>
              </li>)}
            </ul>}
            <div ref={slide} className="first-access-types" role="group" aria-label="Tipo de conta">
              {(Object.keys(accountTypes) as NewAccount["type"][]).map(type => (
                <Button key={type} type="button" variant="outline" aria-pressed={accountType === type}
                  onClick={() => setAccountType(type)}>{accountTypes[type]}</Button>
              ))}
            </div>
            <FormField label="Nome da conta">
              {props => <Input {...props} value={accountName} maxLength={60} autoComplete="off" placeholder={accountExamples[accountType]}
                onChange={event => setAccountName(event.target.value)}
                onKeyDown={event => {
                  // Enter adiciona a conta; com o campo vazio, segue o formulário.
                  if (event.key !== "Enter" || event.nativeEvent.isComposing || !accountName.trim()) return;
                  event.preventDefault();
                  addAccount(true);
                }} />}
            </FormField>
            <Button type="button" variant="outline" onClick={() => addAccount(true)}>
              {accounts.length ? "Adicionar outra conta" : "Adicionar conta"}
            </Button>
            {problem}
            {footer("welcome", "Continuar")}
          </form>
        )}
        {step === "cards" && (
          <form noValidate onSubmit={submit} onChange={() => setError("")}>
            {cards.length > 0 && <ul className="first-access-list">
              {cards.map(item => <li key={item.id}>
                <i style={{ background: cardTint(item.id, item.color) }} aria-hidden="true" />
                <span>{item.name}<small>
                  {item.closingDay ? `Fecha dia ${item.closingDay}` : "Fechamento a completar"}, {item.dueDay ? `vence dia ${item.dueDay}` : "vencimento a completar"}
                </small></span>
                <Button type="button" variant="ghost" aria-label={"Remover " + item.name}
                  onClick={() => setCards(cards.filter(row => row.id !== item.id))}>Remover</Button>
              </li>)}
            </ul>}
            <FormField label="Nome do cartão">
              {props => <Input {...props} value={card.name} maxLength={60} autoComplete="off" placeholder="Ex.: cartão principal"
                onChange={event => setCard({ ...card, name: event.target.value })} />}
            </FormField>
            <div className="first-access-days">
              <FormField label="Dia que fecha">
                {props => <Input {...props} value={card.closing} inputMode="numeric" maxLength={2} autoComplete="off"
                  onChange={event => setCard({ ...card, closing: event.target.value })} />}
              </FormField>
              <FormField label="Dia que vence">
                {props => <Input {...props} value={card.due} inputMode="numeric" maxLength={2} autoComplete="off"
                  onChange={event => setCard({ ...card, due: event.target.value })} />}
              </FormField>
            </div>
            <p className="muted">Não sabe os dias? Deixe em branco e complete depois em Cartões.</p>
            <FormField label="Limite (opcional)">
              {props => <MoneyInput {...props} value={card.limit} onChange={limit => setCard({ ...card, limit })} />}
            </FormField>
            <CardColorPicker value={card.color} onChange={color => setCard({ ...card, color })} autoTint={cardTint(card.id)} />
            {cards.length > 0 && <Button type="button" variant="outline" onClick={() => addCard(true)}>Adicionar outro cartão</Button>}
            {problem}
            {footer("accounts", "Continuar")}
            {!cards.length && <Button type="button" variant="ghost"
              onClick={() => { setCard(emptyCard()); go("income"); }}>Não uso cartão</Button>}
          </form>
        )}
        {step === "income" && (
          <form noValidate onSubmit={submit} onChange={() => setError("")}>
            <p className="muted">O valor que cai na conta, já com os descontos. Serve para prever quanto sobra no mês.</p>
            <FormField label="Renda mensal (opcional)">
              {props => <MoneyInput {...props} value={salary} onChange={setSalary} />}
            </FormField>
            {problem}
            {footer("cards", "Concluir")}
          </form>
        )}
        {step === "done" && <>
          <ul className="first-access-list">
            <li><span>{count(accounts.length, "conta", "contas")}<small>{accounts.map(item => item.name).join(", ")}</small></span></li>
            <li><span>{cards.length ? count(cards.length, "cartão", "cartões") : "Nenhum cartão"}
              <small>{cards.map(item => item.name).join(", ") || "Cadastre depois em Cartões"}</small></span></li>
            <li><span>Renda mensal<small>{!salaryCents ? "Não informada" : hidden ? MASKED_MONEY : formatMoney(salaryCents)}</small></span></li>
            <li><span>Categorias e lembretes<small>Já vêm prontos. Mude quando quiser em Configurações.</small></span></li>
          </ul>
          <Button onClick={onFirstEntry}>Lançar meu primeiro gasto</Button>
          <Button variant="outline" onClick={onClose}>Ir para o Finly</Button>
        </>}
      </div>
    </Modal>
  );
}
