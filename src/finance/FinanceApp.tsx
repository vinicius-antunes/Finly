import { authorityEnabled, profileStorage as localStorage, scopedName } from "../experimental/profile.ts";
import type { FinancialEvent } from "./calendar/events";
import { CalendarPage } from "./calendar/CalendarPage";
import { PrivateInput, PrivacyProvider, usePrivacy, useDisplayMoney } from "@/finance/privacy";
import { AdvancedBackup } from "./backup-advanced/AdvancedBackup";
import { protectAuthorityReplacement, protectReplacement, recordExport } from "./backup-advanced/local";
import { MoneyInput } from "./entry-system/ui/fields";
import { Diagnostics } from "./diagnostics/Diagnostics";
import "./remaining-screens.css";
import { InstallmentsWorkspace } from "./InstallmentsWorkspace";
import { MonthPicker } from "@/components/ui/month-picker";
import { StoragePanel } from "./receipts/StoragePanel";
import { ReceiptManager } from "./receipts/ReceiptFields";
import { allReceipts, entryTargets, type Target } from "./receipts/model";
import { deleteOperation, restoreOperation } from "./entry-system/commands";
import "./receipts/receipts.css";
import { EntryComposer } from "./entry-system/ui/EntryComposer";
import { Activation } from "./entry-system/ui/Activation";
import { AppSkeleton, PanelSkeleton } from "@/components/ui/app-skeleton";
import { notify } from "@/components/ui/sonner";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { CatalogSettings } from "./entry-system/ui/CatalogSettings";
import { entryViews } from "./entry-system/ui/views";
import { OperationsManager } from "./entry-system/ui/OperationsManager";
import type { EntryType } from "./entry-system/contracts";
import "./entry-system/ui/entry.css";
import { reimbursementTotals } from "./entry-system/reimbursements/totals";
import { CreditActivity } from "./entry-system/credit/CreditActivity";
import { NotificationList, NotificationSettings, NotificationWelcome } from "./notifications/Controls";
import { useNotifications } from "./notifications/useNotifications";
import type { Source } from "./notifications/rules";
import { AgreementActivity } from "./entry-system/reimbursements/AgreementActivity";
import { today } from "./entry-system/ui/money";
import { PlanningPage } from "./planning/PlanningPage";
import { Eye, EyeOff, Bell, SlidersHorizontal, X } from "lucide-react";
import { EntriesWorkspace } from "./EntriesWorkspace";
import {
  initialFilters,
  selectEntries,
  canonicalCategory,
  categoryOptions,
  toggleSituation,
  entrySituation,
} from "./entries";
import { BackupImport } from "./BackupImport";
import { BACKUP_LIMIT, megabytes, prepareBackup } from "./backup";
import { setSkipImportGuide } from "./importer/ui/preferences";
import { useNavigation, destinations, tabs, tabLabels, routeHref } from "./navigation";
import { HomeOverview } from "./HomeOverview";
import {
  cloneElement,
  lazy,
  Suspense,
  useMemo,
  useId,
  type ReactElement,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import {
  FinanceSidebar,
  type Screen,
} from "@/components/navigation/FinanceSidebar";
import { RaysBackdrop } from "@/components/visual/RaysBackdrop";
import { savedTheme, PREF_KEY, type Theme } from "@/theme/theme";
import { APPEARANCE_KEY, AppMotion, savedAppearance, useSystemReducedMotion, type Appearance } from "@/theme/appearance";
import { settingsLabels } from "./settings/labels";
import type { Setting } from "./settings/search";
import { focusSetting } from "./settings/focus";
import {
  empty,
  cents,
  names,
  kinds,
  metrics,
  generate,
  csv,
  type State,
  type Entry,
  type Settings,
  type Kind,
} from "./model";
import { load, save, download, initialize } from "./storage";
import { authorityRevision, authorityToken, confirmedSnapshot, financialAuthority, saveConfirmed, type FinancialCommit } from "./persistence/runtime";
const IndexedRoot = lazy(() => import("./persistence/AuthorityRoot").then(module => ({ default: module.AuthorityRoot })));
const PorquinhoPage = lazy(() => import("./porquinho/PorquinhoPage"));
const InvestmentsPage = lazy(() => import("./investments/InvestmentsPage"));
const SettingsSearch = lazy(() => import("./settings/SettingsSearch"));
const ImportWizard = lazy(() => import("./importer/ui/ImportWizard"));
const ImportManagement = lazy(() => import("./importer/ui/ImportManagement"));
function SettingInput({ privateValue, ...props }: React.ComponentProps<"input"> & { privateValue: boolean }) {
  return privateValue ? <PrivateInput currency {...props} /> : <input {...props} />;
}

function Field({
  label,
  children,
  setting,
}: {
  label: string;
  setting?: string;
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  return (
    <div className="finance-field" data-setting={setting}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
  compact = false,
  hideCancel = false,
  className = "",
}: {
  compact?: boolean;
  hideCancel?: boolean;
  className?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className={`finance-dialog ${compact ? "notifications-panel" : ""} ${className}`}
      onClick={(e) => {
        if (compact && e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const nodes = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])',
          ),
        ).filter((n) => n.getClientRects().length);
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {compact && (
        <Button
          className="notifications-close"
          variant="ghost"
          aria-label="Fechar notificações"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      )}
      {children}
      {!compact && !hideCancel && (
        <Button variant="outline" onClick={onClose}>
          Cancelar
        </Button>
      )}
    </dialog>
  );
}
export function FinanceRoot() {
  if (authorityEnabled) return <Suspense fallback={<AppSkeleton label="Conferindo armazenamento…" />}><IndexedRoot App={FinanceApp} /></Suspense>;
  return <LegacyFinanceRoot />;
}

function LegacyFinanceRoot() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [recovering, setRecovering] = useState(false),
    [notice, setNotice] = useState("");
  function start() {
    try {
      setState(initialize());
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(() => {
    start();
  }, []);
  if (state) return <FinanceApp initial={state} initialNotice={notice} />;
  if (!error) return <AppSkeleton />;
  return (
    <main className="finance-recovery">
      <h1>Não foi possível abrir seus dados</h1>
      <p role="alert">
        {error}. Os dados existentes não foram substituídos. O Finly não iniciou
        um modo de gravação temporário.
      </p>
      <p>
        Exporte o conteúdo existente antes de tentar restaurar um backup válido.
        Se o armazenamento estiver bloqueado, habilite-o neste navegador e tente
        novamente.
      </p>
      <Button onClick={start}>Tentar novamente</Button>
      <Button
        variant="outline"
        onClick={() => {
          try {
            const current = localStorage.getItem("finly-v2");
            if (current === null)
              throw Error("Não existem dados v2 salvos para exportar.");
            download(current, "Finly-v2-recuperacao.json");
          } catch (e) {
            setError(String(e));
          }
        }}
      >
        Exportar dados v2 para recuperação
      </Button>
      <Button onClick={() => setRecovering(true)}>
        Importar backup JSON ou ZIP
      </Button>
      <details><summary>Diagnóstico técnico</summary><Diagnostics /></details>
      {recovering && (
        <BackupImport
          onClose={() => setRecovering(false)}
          onRestored={(next) => {
            setNotice(
              `Backup importado com sucesso. ${next.transactions.length + (next.entryLedger?.operations.length ?? 0)} lançamentos restaurados.`,
            );
            setState(next);
          }}
        />
      )}
    </main>
  );
}
function EntryForm({
  entry,
  initialKind,
  duplicate = false,
  compactLayout = false,
  categories,
  period,
  onSave,
  onClose,
}: {
  entry: Entry | null;
  initialKind: Kind;
  duplicate?: boolean;
  compactLayout?: boolean;
  categories: Entry[];
  period: string;
  onSave: (rows: Entry[]) => Promise<void>;
  onClose: () => void;
}) {
  const displayMoney = useDisplayMoney();
  const [kind, setKind] = useState<Kind>(entry?.legacyKind ?? initialKind),
    [parts, setParts] = useState(1),
    [repeat, setRepeat] = useState(1),
    [amount, setAmount] = useState(
      entry ? String(entry.amountCents / 100) : "",
    ),
    [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const submitting = useRef(false);
  const close = async () => {
    if (!dirty || (await confirmDialog({ title: "Descartar as alterações não salvas?", confirmLabel: "Descartar", destructive: true }))) onClose();
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    try {
      const f = new FormData(e.currentTarget),
        description = String(f.get("description")).trim(),
        amountCents = cents(amount);
      if (!description || !amountCents)
        throw Error("Descrição e valor positivo obrigatórios");
      const input = {
        description,
        amountCents,
        period: String(f.get("period")),
        legacyKind: kind,
        category:
          entry && !duplicate && String(f.get("category")) === entry.category
            ? entry.category
            : canonicalCategory(String(f.get("category")), categories),
        owner:
          kind === "credit"
            ? String(f.get("owner"))
            : entry && !duplicate && entry.legacyKind === kind
              ? entry.owner
              : "self",
        status:
          kind === "credit"
            ? entry?.legacyKind === "credit" && !duplicate
              ? entry.status
              : "planned"
            : String(f.get("status")),
        confirmed:
          kind === "credit"
            ? f.has("confirmed")
            : entry && !duplicate && entry.legacyKind === kind
              ? entry.confirmed
              : true,
        note: String(f.get("note")),
      };
      await onSave(
        entry && !duplicate
          ? [
              {
                ...entry,
                ...input,
                accountId:
                  kind === entry.legacyKind
                    ? entry.accountId
                    : kind === "credit"
                      ? "legacy-credit"
                      : "legacy-cash",
              },
            ]
          : generate(input, parts, repeat, f.has("refund")),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível salvar. Confira os dados.",
      );
    } finally {
      submitting.current = false;
    }
  }
  return (
    <Modal
      className={compactLayout ? "entries-legacy-editor" : undefined}
      title={
        duplicate
          ? "Duplicar lançamento"
          : entry
            ? "Editar lançamento"
            : "Novo lançamento"
      }
      onClose={close}
    >
      <p className="entry-hint">
        Cadastro anterior: seus IDs, parcelas e dados originais serão
        preservados. Este registro não será convertido para o novo sistema.
      </p>
      <form
        className="finance-form"
        onChangeCapture={() => setDirty(true)}
        onSubmit={submit}
      >
        <Field label="Descrição">
          <input
            name="description"
            required
            maxLength={100}
            defaultValue={entry?.description}
          />
        </Field>
        <Field label="Tipo">
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {names[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={
            kind !== "credit"
              ? "Valor (R$)"
              : parts > 1 || (!duplicate && entry?.parts && entry.parts > 1)
                ? "Valor por parcela (R$)"
                : "Valor da compra (R$)"
          }
        >
          <MoneyInput required value={amount} onChange={setAmount} />
        </Field>
        <Field label="Mês de referência">
          <MonthPicker
            required
            name="period"
            type="month"
            defaultValue={entry?.period ?? period}
          />
        </Field>
        <Field label="Categoria">
          <input
            name="category"
            list="finance-categories"
            defaultValue={entry?.category ?? "Compras"}
          />
        </Field>
        <datalist id="finance-categories">
          {categoryOptions(categories).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <p className="category-help">
          Categoria: escolha uma sugestão ou digite uma categoria personalizada.
        </p>
        {kind === "credit" && (
          <>
            {" "}
            <Field label="Responsável">
              <select name="owner" defaultValue={entry?.owner ?? "self"}>
                <option value="self">Eu</option>
                <option value="third">Outra pessoa</option>
                <option value="unknown">A confirmar</option>
              </select>
            </Field>
          </>
        )}
        {kind !== "credit" && (
          <>
            {" "}
            <Field label="Situação">
              <select name="status" defaultValue={entry?.status ?? "planned"}>
                {entry && !["planned", "received"].includes(entry.status) && (
                  <option value={entry.status}>
                    Pendente (situação importada)
                  </option>
                )}
                <option value="planned">
                  {kind === "out" ? "Pendente" : "A receber"}
                </option>
                <option value="received">
                  {kind === "out"
                    ? "Paga"
                    : kind === "income"
                      ? "Recebida"
                      : "Recebido"}
                </option>
              </select>
            </Field>
          </>
        )}{" "}
        {kind === "credit" && (
          <>
            <label>
              <input
                name="confirmed"
                type="checkbox"
                defaultChecked={entry?.confirmed ?? true}
              />{" "}
              Compra confirmada
            </label>
            {(!entry || duplicate) && (
              <>
                <Field label="Parcelas">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={parts}
                    onChange={(e) => {
                      setParts(Number(e.target.value));
                      setRepeat(1);
                    }}
                  />
                </Field>
                <Field label="Ocorrências mensais (previsões após a primeira)">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={repeat}
                    onChange={(e) => {
                      setRepeat(Number(e.target.value));
                      setParts(1);
                    }}
                  />
                </Field>
                <label>
                  <input
                    name="refund"
                    type="checkbox"
                    defaultChecked={!duplicate}
                  />{" "}
                  Gerar reembolsos se responsável for outra pessoa
                </label>
                <p role="status">
                  {parts} parcelas × valor informado. Total:{" "}
                  {(() => {
                    try {
                      return displayMoney(cents(amount) * parts);
                    } catch {
                      return "—";
                    }
                  })()}
                </p>
              </>
            )}
          </>
        )}
        <Field label="Observação">
          <textarea name="note" maxLength={400} defaultValue={entry?.note} />
        </Field>
        {entry && !duplicate && (
          <p>A edição modifica somente este registro e preserva o ID/grupo.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {duplicate && (
          <p>
            A cópia será um lançamento independente. IDs e vínculos originais
            não são copiados.
          </p>
        )}
        <Button type="submit">
          {entry && !duplicate ? "Salvar alterações" : "Salvar lançamento"}
        </Button>
      </form>
    </Modal>
  );
}
export function FinanceApp(props: { initial: State; initialNotice?: string }) {
  return <PrivacyProvider><FinanceWorkspace {...props} /></PrivacyProvider>;
}

function FinanceWorkspace({
  initial,
  initialNotice = "",
}: {
  initial: State;
  initialNotice?: string;
}) {
  const displayMoney = useDisplayMoney();
  const privacy = usePrivacy();
  const [s, setS] = useState(initial),
    [theme, setTheme] = useState<Theme>(savedTheme),
    [appearance, setAppearance] = useState(savedAppearance),
    [error, setError] = useState(""),
    [editing, setEditing] = useState<Entry | null | undefined>(undefined),
    [importing, setImporting] = useState(false),
    [intelligentImport, setIntelligentImport] = useState<{ guide: boolean }>(),
    [importManagement, setImportManagement] = useState<"history" | "preferences">(),
    [notifications, setNotifications] = useState(false);
  const {
    screen,
    period,
    tab: settingsTab,
    cardId: settingsCardId,
    porquinhoId,
    setScreen,
    setPeriod,
    setTab,
  } = useNavigation();
  const [editingDashboard, setEditingDashboard] = useState(false);
  const [openRecurrences, setOpenRecurrences] = useState(false);
  const dashboardTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (screen !== "overview") setEditingDashboard(false);
    if (screen === "installments") setOpenRecurrences(false);
  }, [screen]);
  function closeDashboard() {
    setEditingDashboard(false);
    dashboardTrigger.current?.focus();
  }
  const systemReducedMotion = useSystemReducedMotion();
  const reduceMotion = systemReducedMotion || appearance.reduceMotion;
  const settingsPanel = useRef<HTMLDivElement>(null);
  const [searchTarget, setSearchTarget] = useState<Setting>();
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-finly-reduce-motion", reduceMotion);
    return () => root.removeAttribute("data-finly-reduce-motion");
  }, [reduceMotion]);
  useEffect(() => {
    if (screen !== "settings" || searchTarget?.tab !== settingsTab || !settingsPanel.current) return;
    focusSetting(settingsPanel.current, searchTarget);
    setSearchTarget(undefined);
  }, [screen, settingsTab, searchTarget]);

  function changeAppearance<K extends keyof Appearance>(key: K, value: Appearance[K]) {
    const next = { ...appearance, [key]: value };
    setAppearance(next);
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
    } catch {
      setError("Não foi possível salvar a preferência de aparência.");
    }
  }

  const [composer, setComposer] = useState<{
    type: EntryType;
    operationId?: string;
    duplicate?: boolean;
    mode?: "installments" | "recurring";
  }>();
  const [composerMinimized, setComposerMinimized] = useState(false);
  const [preparingCatalog, setPreparingCatalog] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<Target>();
  const [newKind, setNewKind] = useState<Kind>("credit");
  const [duplicating, setDuplicating] = useState(false);
  const [filters, setFilters] = useState({ ...initialFilters });
  function newEntry(kind: Kind) {
    if (composer) { setComposerMinimized(false); return; }
    setNewKind(kind);
    setComposer({
      type: kind === "out" ? "expense" : kind === "credit" ? "card" : kind,
    });
  }
  function editOperation(id: string) {
    if (composer) { setComposerMinimized(false); return true; }
    const operation = s.entryLedger?.operations.find((o) => o.id === id);
    if (!operation) return false;
    setComposer({ type: operation.type, operationId: operation.id });
    return true;
  }
  function editEntry(x: Entry) {
    if (editOperation(x.id)) return;
    setDuplicating(false);
    setEditing(s.transactions.find((row) => row.id === x.id) ?? x);
  }
  function duplicateEntry(x: Entry) {
    if (composer) { setComposerMinimized(false); return; }
    if (s.entryLedger?.operations.some((o) => o.id === x.id)) {
      setComposer({
        type: s.entryLedger!.operations.find((o) => o.id === x.id)!.type,
        operationId: x.id,
        duplicate: true,
      });
      return;
    }
    setDuplicating(true);
    setEditing(s.transactions.find((row) => row.id === x.id) ?? x);
  }
  useEffect(() => {
    setImporting(false);
    setNotifications(false);
    document.title =
      destinations.find((d) => d.id === screen)!.label + " — Finly";
    document
      .querySelector<HTMLElement>(".heading h1")
      ?.focus({ preventScroll: true });
  }, [screen]);
  const [recoveryRaw, setRecoveryRaw] = useState<string>();
  const setNotice = notify;
  useEffect(() => { if (initialNotice) notify(initialNotice); }, [initialNotice]);
  const [legacyImport, setLegacyImport] = useState<string | undefined>();
  const [initialRaw] = useState(() => {
    try {
      if (authorityEnabled) return authorityToken(initial);
      return localStorage.getItem("finly-v2");
    } catch {
      return null;
    }
  });
  const raw = useRef(initialRaw);
  const [newerData, setNewerData] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const viewedSequence = useRef(authorityEnabled ? authorityRevision(initial).sequence : 0);
  const observedSequence = useRef(viewedSequence.current);
  function acceptConfirmed(next: State, token: string) {
    if (authorityEnabled) {
      const revision = authorityRevision(next);
      viewedSequence.current = revision.sequence;
      setRefreshRequired(revision.refreshRequired === true);
      setNewerData(observedSequence.current > viewedSequence.current);
    }
    raw.current = token;
    setS(next);
  }
  async function acceptImportReceipt(receipt: Awaited<ReturnType<typeof saveConfirmed>>["receipt"]) {
    const latest = await confirmedSnapshot();
    if (!latest || latest.sequence < receipt.sequence ||
      (latest.sequence === receipt.sequence && latest.token !== receipt.token)) return false;
    acceptConfirmed(latest.state, latest.token);
    return true;
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme =
      theme === "light" ? "light" : "dark";
    try { localStorage.setItem(PREF_KEY, theme); }
    catch { setError("Não foi possível salvar o tema"); }
  }, [theme]);
  useEffect(() => {
    if (authorityEnabled) {
      let active = true;
      let unsubscribe: (() => void) | undefined;
      const refresh = () => {
        void confirmedSnapshot().then(next => {
          if (!active || !next) return;
          observedSequence.current = Math.max(observedSequence.current, next.sequence);
          if (observedSequence.current > viewedSequence.current) setNewerData(true);
        }).catch(cause => { if (active) setError(String(cause)); });
      };
      void financialAuthority().then(store => { if (active) unsubscribe = store.subscribe(refresh); })
        .catch(cause => { if (active) setError(String(cause)); });
      const sourceChanged = (event: StorageEvent) => {
        if (event.key === null || event.key === scopedName("finly-v2")) refresh();
      };
      const visible = () => { if (!document.hidden) refresh(); };
      window.addEventListener("focus", refresh);
      window.addEventListener("storage", sourceChanged);
      document.addEventListener("visibilitychange", visible);
      return () => {
        active = false;
        unsubscribe?.();
        window.removeEventListener("focus", refresh);
        window.removeEventListener("storage", sourceChanged);
        document.removeEventListener("visibilitychange", visible);
      };
    }
    function changed(e: StorageEvent) {
      if (e.key === scopedName("finly-v2")) {
        try {
          const next = load();
          if (!next) throw Error("Dados removidos em outra aba");
          raw.current = e.newValue;
          setS(next);
        } catch (e) {
          setError(String(e));
        }
      }
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  const commit: FinancialCommit = async (next, options) => {
    try {
      if (authorityEnabled) {
        const expected = authorityToken(s);
        if (refreshRequired)
          throw Error("A gravação foi confirmada. Abra a versão atual antes de gravar novamente.");
        if (newerData || expected !== raw.current || (options?.expected && options.expected !== expected))
          throw Error("Os dados mudaram. Revise a versão atual antes de gravar.");
        const saved = await saveConfirmed({ ...next, revision: s.revision + 1 }, expected, options);
        acceptConfirmed(saved.state, saved.token);
        setError("");
        return true;
      }
      if (
        JSON.stringify(s) !== JSON.stringify(JSON.parse(raw.current ?? "null"))
      )
        throw Error(
          "Os dados foram atualizados. Revise o estado atual antes de salvar.",
        );
      next = { ...next, revision: s.revision + 1 };
      raw.current = save(next, raw.current);
      setS(next);
      setError("");
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  };
  const latest = useRef({ s, commit });
  latest.current = { s, commit };
  async function remove(x: Entry) {
    if (s.entryLedger?.operations.some((o) => o.id === x.id)) {
      editEntry(x);
      return;
    }
    if (
      await confirmDialog({
        title: `Excluir ${x.description}?`,
        description:
          allReceipts(s).filter(
            (r) => r.target.kind === "legacy" && r.target.id === x.id,
          ).length +
          " vínculo(s) de comprovantes serão removidos; arquivos permanecem recuperáveis até limpeza confirmada." +
          (x.groupId ||
          x.purchaseId ||
          s.transactions.some((e) => e.purchaseId === x.id)
            ? " Este registro tem vínculos. Somente ele será excluído; as demais parcelas e reembolsos serão mantidos."
            : ""),
        confirmLabel: "Excluir",
        destructive: true,
      })
    )
    {
      const index = s.transactions.findIndex((e) => e.id === x.id);
      const removed = s.transactions[index];
      const links = (s.receipts ?? []).filter(
        (r) => r.target.kind === "legacy" && r.target.id === x.id,
      );
      void commit({
        ...s,
        transactions: s.transactions.filter((e) => e.id !== x.id),
        receipts: (s.receipts ?? []).filter(
          (r) => r.target.kind !== "legacy" || r.target.id !== x.id,
        ),
      }).then((saved) => {
        if (saved && removed)
          setNotice({
            text: `Lançamento excluído: ${x.description}.`,
            actionLabel: "Desfazer",
            action: () => void undoDelete(x.description, (current) => {
              if (current.transactions.some((e) => e.id === removed.id))
                throw Error("O lançamento já voltou para a lista.");
              const transactions = [...current.transactions];
              transactions.splice(Math.min(index, transactions.length), 0, removed);
              const receipts = current.receipts ?? [];
              return {
                ...current,
                transactions,
                receipts: [...receipts, ...links.filter((r) => !receipts.some((x) => x.id === r.id))],
              };
            }),
          });
      });
    }
  }
  /** Desfazer de exclusão simples: regrava o item numa nova gravação, a partir da versão atual da base. */
  async function undoDelete(description: string, restore: (current: State) => State) {
    const { s: current, commit: save } = latest.current;
    try {
      if (await save(restore(current))) setNotice(`Lançamento restaurado: ${description}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível desfazer.");
    }
  }
  async function quickDelete(x: Entry) {
    if (!s.entryLedger || !(await confirmDialog({
      title: `Excluir ${x.description}?`,
      description: "Você poderá desfazer logo em seguida, pelo aviso.",
      confirmLabel: "Excluir",
      destructive: true,
    }))) return;
    try {
      const index = s.entryLedger.operations.findIndex((o) => o.id === x.id);
      const removed = s.entryLedger.operations[index];
      if (await commit({ ...s, entryLedger: deleteOperation(s.entryLedger, x.id) }))
        setNotice({
          text: `Lançamento excluído: ${x.description}.`,
          actionLabel: "Desfazer",
          action: () => void undoDelete(x.description, (current) => {
            if (!current.entryLedger) throw Error("Não foi possível desfazer.");
            return { ...current, entryLedger: restoreOperation(current.entryLedger, removed, index) };
          }),
        });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Exclusão recusada.");
    }
  }
  function toggle(x: Entry) {
    if (s.entryLedger?.operations.some((o) => o.id === x.id)) {
      editEntry(x);
      return;
    }
    commit({
      ...s,
      transactions: s.transactions.map((e) =>
        e.id === x.id ? toggleSituation(e) : e,
      ),
    });
  }
  const m = useMemo(() => metrics(s, period), [s, period]);
  const entries = useMemo(
    () => s.transactions.filter((x) => x.period === period),
    [s.transactions, period],
  );
  const showEntryViews = screen === "entries" || screen === "refunds";
  const views = useMemo(() => showEntryViews ? entryViews(s) : [], [s, showEntryViews]);
  const notificationCenter = useNotifications(s);
  function openNotificationSource(source: Source) {
    setNotifications(false);
    if (source.kind === "operation") { editOperation(source.id); return; }
    const month = source.period ?? period;
    if (source.kind === "card") window.location.hash = routeHref("settings", month, "financeiro", source.id);
    else if (source.kind === "porquinho") window.location.hash = routeHref("porquinho", month, "financeiro", source.id);
    else if (source.kind === "backup") window.location.hash = routeHref("settings", month, "backup");
    else window.location.hash = routeHref(source.kind === "invoice" ? "invoice" : source.kind, month);
  }
  function openCalendarEvent(event: FinancialEvent) {
    if (event.source.kind === "operation") editOperation(event.source.id);
    else if (event.source.kind === "porquinho")
      window.location.hash = routeHref("porquinho", event.period ?? period, "financeiro", event.source.id);
    else if (event.source.kind === "card")
      window.location.hash = routeHref("settings", period, "financeiro", event.source.id);
    else window.location.hash = routeHref(event.source.kind === "invoice" ? "invoice" : "planning", event.period ?? event.date.slice(0, 7));
  }
  function notificationSourceExists(source: Source) {
    switch (source.kind) {
      case "operation": return !!s.entryLedger?.operations.some(item => item.id === source.id);
      case "card": return !!s.entryLedger?.cards.some(item => item.id === source.id);
      case "invoice": return !!s.entryLedger?.invoices.some(item => item.id === source.id);
      case "porquinho": return !!s.porquinhos?.items.some(item => item.id === source.id);
      case "planning": return !!s.planning?.goals.some(item => item.id === source.id);
      default: return true;
    }
  }
  const title = Object.fromEntries(
    destinations.map((d) => [d.id, d.label]),
  ) as Record<Screen, string>;
  function rows(es: Entry[], emptyMessage = "Nenhum lançamento neste grupo.") {
    if (!es.length) return <p className="ledger-empty">{emptyMessage}</p>;
    return (
      <div
        className="table-scroll"
        role="region"
        aria-label="Lista de lançamentos"
        tabIndex={0}
      >
        <table className="entries-table">
          <thead>
            <tr>
              <th>Descrição / mês de referência</th>
              <th>Tipo / responsável</th>
              <th>Valor</th>
              <th>Situação</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {es.map((x) => (
              <tr key={x.id}>
                <td>
                  <strong>{x.description}</strong>
                  <small>
                    {x.period} · {x.category}{" "}
                    {x.part ? `· ${x.part}/${x.parts}` : ""}
                  </small>
                  <small>{x.note}</small>
                </td>
                <td>
                  {names[x.legacyKind]} ·{" "}
                  {x.owner === "third"
                    ? "Outra pessoa"
                    : x.owner === "unknown"
                      ? "A confirmar"
                      : "Eu"}
                </td>
                <td>{displayMoney(x.amountCents)}</td>
                <td>
                  {x.ledgerManaged
                    ? entrySituation(x).label
                    : !x.confirmed
                      ? "Previsão"
                      : x.status === "received"
                        ? "Pago / recebido"
                        : "Registrado / pendente"}
                </td>
                <td>
                  <div
                    className="finance-actions"
                    aria-label={"Ações de " + x.description}
                  >
                    <Button variant="outline" onClick={() => editEntry(x)}>
                      Editar
                    </Button>
                    <Button variant="outline" onClick={() => remove(x)}>
                      {x.ledgerManaged ? "Cancelar / regularizar" : "Excluir"}
                    </Button>
                    {x.legacyKind !== "credit" && (
                      <Button variant="outline" onClick={() => toggle(x)}>
                        {x.ledgerManaged
                          ? "Gerenciar recebimentos"
                          : x.status === "received"
                            ? x.legacyKind === "out"
                              ? "Marcar pendente"
                              : "Desfazer recebimento"
                            : x.legacyKind === "out"
                              ? "Marcar pago"
                              : "Marcar recebido"}
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!es.length && (
          <div className="empty-state">
            <p>
              Nenhum registro nesta lista. Ajuste os filtros ou cadastre seu
              primeiro lançamento.
            </p>
            <Button
              onClick={() => {
                newEntry(screen === "refunds" ? "reimbursement" : "credit");
              }}
            >
              Adicionar lançamento
            </Button>
          </div>
        )}
      </div>
    );
  }
  return (
    <AppMotion.Provider value={reduceMotion}>
    <SidebarProvider className="finly-shell finance-app" expandOnHover={appearance.sidebarHover}>
      <RaysBackdrop theme={theme} enabled={appearance.lightRays} />
      <FinanceSidebar screen={screen} onNavigate={setScreen} period={period} />
      <div className="content">
        <header className="workspace-top">
          <SidebarTrigger className="finance-sidebar-trigger" />
          <span className="breadcrumbs">
            {screen === "overview" || screen === "entries" ? "Finly" : `FINLY / ${title[screen]}`}
          </span>
          <span className="home-local-status">
            <i /> Armazenamento local
          </span>
          <Button
            className="notification-bell"
            data-privacy-toggle
            variant="outline"
            aria-label="Modo privacidade"
            aria-pressed={privacy.hidden}
            title={privacy.hidden ? "Revelar valores financeiros" : "Ocultar valores financeiros"}
            onClick={privacy.toggle}
          >
            {privacy.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
          <Button
            className="notification-bell"
            variant="outline"
            aria-label="Notificações"
            title="Notificações"
            aria-haspopup="dialog"
            aria-expanded={notifications}
            onClick={() => setNotifications(true)}
          >
            <Bell aria-hidden="true" />
            {notificationCenter.unread > 0 && (
              <span className="notification-count" aria-label="não lidas">
                {notificationCenter.unread}
              </span>
            )}
          </Button>
        </header>
        <main className={screen === "overview" ? "overview-page" : screen === "entries" ? "entries-page" : undefined}>
          <div className="heading home-heading">
            <div>
              {screen !== "overview" && screen !== "entries" && (
                <p className="eyebrow">SEU ESPAÇO FINANCEIRO · LOCAL</p>
              )}
              <h1 tabIndex={-1}>
                {screen === "planning" ? "Meus planejamentos" : title[screen]}
              </h1>
              {screen !== "overview" && screen !== "entries" && (
                <p className="muted home-subtitle">
                  {screen === "planning"
                    ? "Organize suas metas e planeje suas próximas conquistas."
                    : screen === "porquinho" ? "Acompanhe o dinheiro separado em cada instituição."
                    : screen === "investments" ? "Acompanhe suas aplicações e o saldo informado por cada instituição."
                      : "Organize seus registros e referências financeiras."}
                </p>
              )}
            </div>
            <div className={"home-header-actions" + (screen === "entries" ? " importer-header-actions" : "")}>
              <div className="finance-actions home-toolbar">
                <Field label="Mês de referência">
                  <MonthPicker
                    type="month"
                    required
                    value={period}
                    onChange={(e) => {
                      if (e.target.value) setPeriod(e.target.value);
                    }}
                  />
                </Field>
              </div>
              {screen !== "porquinho" && screen !== "investments" && (
                <Button
                  onClick={() =>
                    newEntry(
                      screen === "refunds"
                        ? "reimbursement"
                        : screen === "invoice"
                          ? "credit"
                          : "out",
                    )
                  }
                >
                  Novo lançamento
                </Button>
              )}
              {screen === "entries" && <Button variant="outline" onClick={() => setIntelligentImport({ guide: false })}>Importar</Button>}
              {screen === "overview" && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button ref={dashboardTrigger} className="dashboard-trigger" size="icon" variant="outline"
                      aria-label="Personalizar dashboard" aria-pressed={editingDashboard}
                      onClick={() => setEditingDashboard(value => !value)}>
                      <SlidersHorizontal aria-hidden="true" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent sideOffset={6}>Personalizar dashboard</TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>
          {error && (
            <p role="alert" className="warning-banner">
              {error}
            </p>
          )}
          {authorityEnabled && (newerData || refreshRequired) && (
            <p role="alert" className="warning-banner">
              {refreshRequired
                ? "A gravação foi confirmada. Abra a versão atual para conferir os dados."
                : "Outra aba gravou uma revisão mais recente. Confira seus campos antes de abrir a versão atual."}{" "}
              <Button variant="outline" onClick={() => window.location.reload()}>Abrir versão atual</Button>
            </p>
          )}
          {screen === "calendar" && <CalendarPage state={s} period={period} onPeriod={setPeriod} onSource={openCalendarEvent} />}
          {screen === "overview" && (
            <HomeOverview
              state={s}
              metrics={m}
              period={period}
              onEntries={() => setScreen("entries")}
              onSettings={() => {
                setScreen("settings");
                setTab("financeiro");
              }}
              onInvoicePage={() => setScreen("invoice")}
              onRefunds={() => setScreen("refunds")}
              onStart={{
                newEntry: () => newEntry("out"),
                importFile: () => setIntelligentImport({ guide: false }),
                restore: () => {
                  setLegacyImport(undefined);
                  setRecoveryRaw(undefined);
                  setImporting(true);
                },
              }}
              editingDashboard={editingDashboard}
              onCloseDashboard={closeDashboard}
              reduceMotion={reduceMotion}
              widgetData={{
                state: s, period, metrics: m, notifications: notificationCenter, navigate: setScreen,
                openNotifications: () => setNotifications(true), openEvent: openCalendarEvent,
                openSubscriptions: () => { setOpenRecurrences(true); setScreen("installments"); },
                openOperation: editOperation,
                openCard: id => { window.location.hash = routeHref("settings", period, "financeiro", id); },
              }}
            />
          )}
          {screen === "refunds" && s.entryLedger && (
            <AgreementActivity ledger={s.entryLedger} asOf={today()} />
          )}
          {screen === "entries" && (
            <EntriesWorkspace
              state={s}
              onReceipts={(id) => setReceiptTarget(entryTargets(s, id).at(-1)!)}
              entries={views}
              period={period}
              filters={filters}
              setFilters={setFilters}
              onEdit={editEntry}
              onDuplicate={duplicateEntry}
              onRemove={remove}
              onDelete={(x) => void quickDelete(x)}
              onToggle={toggle}
              onNew={() => newEntry("out")}
            />
          )}
          {["entries", "invoice"].includes(screen) && (
            <OperationsManager
              state={s}
              period={period}
              screen={screen}
              onCommit={commit}
              onEdit={(operationId) =>
                composer ? setComposerMinimized(false) : setComposer({
                  type: s.entryLedger!.operations.find(
                    (o) => o.id === operationId,
                  )!.type,
                  operationId,
                })
              }
              onNewTransfer={() => composer ? setComposerMinimized(false) : setComposer({ type: "transfer" })}
            />
          )}
          {screen === "invoice" && (
            <>
              {" "}
              <section className="category-panel invoice-panel">
                <h2>
                  {s.settings.cardLabel} · fatura de {period}
                </h2>
                <div className="invoice-summary">
                  <div>
                    <span>Total da fatura</span>
                    <strong className="invoice-total">
                      {displayMoney(
                        entries
                          .filter((x) => x.legacyKind === "credit")
                          .reduce((n, x) => n + x.amountCents, 0),
                      )}
                    </strong>
                    <p>Vencimento estimado no dia {s.settings.dueDay}</p>
                  </div>
                  <div>
                    <Field label="Status da fatura">
                      <select
                        value={s.invoiceStatuses[period] ?? "unknown"}
                        onChange={(e) =>
                          commit({
                            ...s,
                            invoiceStatuses: {
                              ...s.invoiceStatuses,
                              [period]: e.target.value,
                            },
                          })
                        }
                      >
                        <option value="unknown">A confirmar</option>
                        <option value="unpaid">Em aberto</option>
                        <option value="paid">Paga</option>
                      </select>
                    </Field>
                    <p>Marcar como paga preserva o total de despesas.</p>
                  </div>
                </div>
                <h3>Lançamentos da fatura</h3>
                {rows(
                  entries.filter((x) => x.legacyKind === "credit"),
                  "Nenhum lançamento de cartão neste mês.",
                )}
              </section>
            </>
          )}
          {screen === "settings" && settingsTab === "financeiro" && (
            <CreditActivity state={s} settings />
          )}
          {screen === "installments" && (
            <InstallmentsWorkspace
              initialTab={openRecurrences ? "recurrences" : "purchases"}
              state={s}
              period={period}
              onCommit={commit}
              onEdit={editOperation}
              onLegacyRows={rows}
              onNew={(recurring) =>
                composer ? setComposerMinimized(false) : setComposer({
                  type: recurring ? "expense" : "card",
                  mode: recurring ? "recurring" : "installments",
                })
              }
              onDeleteGroup={async (id) => {
                if (
                  await confirmDialog({
                    title: "Excluir todo o grupo?",
                    description: "As parcelas e os reembolsos vinculados também serão excluídos.",
                    confirmLabel: "Excluir grupo",
                    destructive: true,
                  })
                )
                  void commit({
                    ...s,
                    transactions: s.transactions.filter(
                      (x) => x.groupId !== id,
                    ),
                  }).then((saved) => {
                    if (saved) setNotice("Grupo de parcelas excluído.");
                  });
              }}
            />
          )}
          {screen === "refunds" && (
            <>
              {" "}
              <section className="category-panel refund-summary">
                <h2>Resumo de reembolsos</h2>
                <dl className="credit-facts">
                  <div>
                    <dt>Total a receber</dt>
                    <dd>{displayMoney(reimbursementTotals(s).pending)}</dd>
                  </div>
                  <div>
                    <dt>Total recebido</dt>
                    <dd>{displayMoney(reimbursementTotals(s).received)}</dd>
                  </div>
                </dl>
                <h3>Pendentes</h3>
                {rows(
                  views.filter(
                    (x) =>
                      x.legacyKind === "reimbursement" &&
                      x.status !== "received",
                  ),
                )}
                <h3>Recebidos</h3>
                {rows(
                  views.filter(
                    (x) =>
                      x.legacyKind === "reimbursement" &&
                      x.status === "received",
                  ),
                )}
              </section>
            </>
          )}{" "}
          {screen === "porquinho" && (
            <Suspense fallback={<PanelSkeleton label="Carregando Porquinho…" className="category-panel" />}>
              <PorquinhoPage state={s} period={period} selectedId={porquinhoId} snapshot={raw.current}
                onSaved={(next, serialized) => {
                  acceptConfirmed(next, serialized);
                  setError("");
                  setNotice("Porquinho atualizado.");
                }} />
            </Suspense>
          )}
          {screen === "investments" && (
            <Suspense fallback={<PanelSkeleton label="Carregando Investimentos…" className="category-panel" />}>
              <InvestmentsPage state={s} snapshot={raw.current}
                onSaved={(next, serialized) => {
                  acceptConfirmed(next, serialized);
                  setError("");
                  setNotice("Investimento atualizado.");
                }} />
            </Suspense>
          )}
          {screen === "planning" && (
            <PlanningPage
              state={s}
              period={period}
              commit={commit}
              onOpenOperation={editOperation}
              onNotice={setNotice}
            />
          )}
          {screen === "settings" && (
            <>
              <Suspense fallback={null}>
                <SettingsSearch onSelect={setting => {
                  setSearchTarget(setting);
                  setTab(setting.tab);
                }} />
              </Suspense>
              <div
                role="tablist"
                aria-label="Seções de Configurações"
                className="settings-tabs"
              >
                {tabs.map((t, i) => (
                  <Button
                    key={t}
                    role="tab"
                    tabIndex={settingsTab === t ? 0 : -1}
                    id={"tab-" + t}
                    aria-controls={"panel-" + t}
                    aria-selected={settingsTab === t}
                    variant={settingsTab === t ? "default" : "outline"}
                    onClick={() => setTab(t)}
                    onKeyDown={(e) => {
                      if (
                        ["ArrowRight", "ArrowLeft", "Home", "End"].includes(
                          e.key,
                        )
                      ) {
                        e.preventDefault();
                        const index =
                          e.key === "Home"
                            ? 0
                            : e.key === "End"
                              ? tabs.length - 1
                              : (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
                        setTab(tabs[index]);
                        document.getElementById("tab-" + tabs[index])?.focus();
                      }
                    }}
                  >
                    {tabLabels[t]}
                  </Button>
                ))}
              </div>
              <div
                ref={settingsPanel}
                role="tabpanel"
                className="settings-panel"
                id={"panel-" + settingsTab}
                aria-labelledby={"tab-" + settingsTab}
              >
                {settingsTab === "aparencia" && (
                  <>
                    {" "}
                    <section aria-label="Aparência">
                      <h2>Aparência</h2>{" "}
                      <div className="theme-panel">
                        {(["graphite", "dark", "light"] as Theme[]).map(
                          (t, i) => (
                            <Button
                              key={t}
                              data-setting={"theme-" + t}
                              variant="ghost"
                              className={t === theme ? "theme-active" : ""}
                              aria-pressed={t === theme}
                              onClick={() => setTheme(t)}
                            >
                              <span aria-hidden="true" data-theme={t} className="theme-preview" />
                              {["Graphite Green", "Escuro Padrão", "Claro"][i]}
                            </Button>
                          ),
                        )}
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            data-setting="light-rays"
                            checked={appearance.lightRays}
                            onChange={e => changeAppearance("lightRays", e.target.checked)}
                          />{" "}
                          Efeitos de luz
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <input type="checkbox" data-setting="sidebar-hover" checked={appearance.sidebarHover}
                            onChange={e => changeAppearance("sidebarHover", e.target.checked)} />{" "}
                          Expandir menu lateral ao passar o mouse
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <input type="checkbox" data-setting="reduce-motion" checked={appearance.reduceMotion}
                            aria-describedby={systemReducedMotion ? "system-motion-note" : undefined}
                            onChange={e => changeAppearance("reduceMotion", e.target.checked)} />{" "}
                          Reduzir animações
                        </label>
                        {systemReducedMotion && <small id="system-motion-note" className="muted">O sistema está reduzindo o movimento.</small>}
                      </div>
                    </section>
                  </>
                )}
                {settingsTab === "privacidade" && (
                  <section className="category-panel">
                    <h2>Privacidade</h2>
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" data-setting="privacy" checked={privacy.hidden} onChange={privacy.toggle}
                        aria-describedby="privacy-note" />{" "}
                      Modo privacidade
                    </label>
                    <p id="privacy-note">Oculta valores na tela, com revelação individual nos campos disponíveis. Os dados locais continuam sem criptografia.</p>
                  </section>
                )}
                {(settingsTab === "financeiro" || settingsTab === "categorias") && (
                  <section className="category-panel">
                    {s.entryLedger ? (
                      <CatalogSettings key={settingsTab} state={s} onCommit={commit}
                        section={settingsTab === "categorias" ? "categories" : "finance"} focusCardId={settingsCardId} />
                    ) : (
                      <Button variant="outline" data-setting="prepare-catalog" onClick={() => setPreparingCatalog(true)}>Preparar cadastros</Button>
                    )}
                  </section>
                )}
                {preparingCatalog && !s.entryLedger && (settingsTab === "financeiro" || settingsTab === "categorias") && (
                  <Activation catalog state={s} onClose={() => setPreparingCatalog(false)}
                    onCommit={async (next, options) => {
                      const saved = await commit(next, options);
                      if (saved) setPreparingCatalog(false);
                      return saved;
                    }} />
                )}
                {settingsTab === "financeiro" && (
                  <>
                    {" "}
                    <section className="category-panel">
                      <h2>Referências financeiras</h2>
                      <form
                        className="finance-form"
                        key={authorityEnabled ? authorityToken(s) : s.revision}
                        onSubmit={(e) => {
                          e.preventDefault();
                          try {
                            const f = new FormData(e.currentTarget),
                              next = { ...s.settings };
                            for (const k of [
                              "salary",
                              "reserve",
                              "cushion",
                              "goal",
                              "installmentCap",
                            ] as const)
                              next[k] = cents(f.get(k));
                            if (next.goal <= 0 || next.installmentCap <= 0)
                              throw Error(
                                "Meta e teto de parcelas devem ser maiores que zero.",
                              );
                            next.dueDay = Number(f.get("dueDay"));
                            next.cardLabel = String(f.get("cardLabel")).trim();
                            next.includeExpectedRefunds = f.has(
                              "includeExpectedRefunds",
                            );
                            commit({ ...s, settings: next });
                          } catch (e) {
                            setError(String(e));
                          }
                        }}
                      >
                        {Object.entries(settingsLabels).map(([key, label]) => (
                          <Field key={key} label={label} setting={key}>
                            {key === "includeExpectedRefunds" ? (
                              <input
                                name={key}
                                type="checkbox"
                                defaultChecked={
                                  s.settings.includeExpectedRefunds
                                }
                              />
                            ) : (
                              <SettingInput
                                privateValue={key !== "cardLabel" && key !== "dueDay"}
                                required
                                name={key}
                                defaultValue={
                                  key === "cardLabel"
                                    ? s.settings.cardLabel
                                    : key === "dueDay"
                                      ? s.settings.dueDay
                                      : String(
                                          (s.settings[
                                            key as keyof Settings
                                          ] as number) / 100,
                                        )
                                }
                                inputMode={
                                  key === "cardLabel" ? "text" : "decimal"
                                }
                              />
                            )}
                          </Field>
                        ))}
                        <Button type="submit">Salvar ajustes</Button>
                      </form>
                    </section>
                    <section className="category-panel finance-stack">
                      <h2>Importador Inteligente</h2>
                      <p>Revise movimentações de planilhas e extratos antes de incluí-las no Finly.</p>
                      <div className="finance-actions">
                        <Button data-setting="intelligent-import" onClick={() => setIntelligentImport({ guide: false })}>Iniciar importação</Button>
                        <Button variant="outline" onClick={() => setIntelligentImport({ guide: true })}>Ver orientações</Button>
                        <Button variant="outline" onClick={() => {
                          try {
                            setSkipImportGuide(false);
                            setNotice("As orientações aparecerão na próxima importação.");
                          } catch { setError("Não foi possível salvar a preferência de importação."); }
                        }}>Reativar orientações</Button>
                        <Button variant="outline" onClick={() => setImportManagement("history")}>Histórico de importações</Button>
                        <Button variant="outline" onClick={() => setImportManagement("preferences")}>Modelos e aprendizado</Button>
                      </div>
                    </section>
                  </>
                )}
                {settingsTab === "backup" && (
                  <>
                    {" "}
                    <StoragePanel state={s} onCommit={commit} />
                    <section className="category-panel finance-stack">
                      <h2>Backup e importação</h2>
                      <p>
                        O JSON preserva os metadados, mas não os arquivos dos
                        comprovantes: use também o backup completo ZIP. Exporte
                        antes de substituir ou limpar. O JSON contém seus dados
                        privados; não publique. Outro domínio exige importação
                        manual.
                      </p>
                      <section className="backup-settings-group">
                        <h3>Salvar meus dados</h3>
                        <p>
                          Guarde uma cópia privada para recuperar seus registros
                          depois.
                        </p>
                        <div className="finance-actions">
                          <Button
                            data-setting="backup-json"
                            onClick={async () => {
                              try {
                                const source = authorityEnabled ? (await confirmedSnapshot())?.state : s;
                                if (!source) throw Error("Nenhum estado confirmado está disponível.");
                                const raw = JSON.stringify(source, null, 2);
                                // Large bases exceed the plain JSON limit; the ZIP keeps the same state compressed.
                                const large = new TextEncoder().encode(raw).byteLength > BACKUP_LIMIT;
                                if (large) {
                                  const { exportZip } = await import("./receipts/zip");
                                  download(new Blob([await exportZip(source)], { type: "application/zip" }), "Finly-v2-backup.zip");
                                } else download(raw, "Finly-v2-backup.json");
                                if (!recordExport(large ? "ZIP" : "JSON"))
                                  setError("Backup gerado. Histórico local indisponível.");
                                else if (large)
                                  setNotice(`A base passou de ${megabytes(BACKUP_LIMIT)} MiB. O backup foi gerado em ZIP comprimido.`);
                              } catch (cause) { setError(String(cause)); }
                            }}
                          >
                            Exportar backup JSON
                          </Button>

                          <Button
                            data-setting="backup-csv"
                            onClick={() =>
                              download(
                                csv(entryViews(s)),
                                "Finly-lancamentos.csv",
                                "text/csv;charset=utf-8",
                              )
                            }
                          >
                            Exportar lançamentos CSV
                          </Button>
                          <Button data-setting="backup-print" onClick={() => window.print()}>
                            Imprimir
                          </Button>
                        </div>
                      </section>
                      <AdvancedBackup
                        state={s}
                        onRecovery={(raw) => {
                          setLegacyImport(undefined);
                          setRecoveryRaw(raw);
                          setImporting(true);
                        }}
                      />
                      <section className="backup-settings-group">
                        <h3>Recuperar meus dados</h3>
                        <p>
                          Restaure lançamentos e configurações de um backup
                          Finly em JSON, ZIP ou .finly. A substituição só acontece
                          após sua confirmação.
                        </p>
                        <Button data-setting="backup-import"
                          onClick={() => {
                            setLegacyImport(undefined);
                            setRecoveryRaw(undefined);
                            setImporting(true);
                          }}
                        >
                          Importar backup JSON ou ZIP
                        </Button>
                        <LegacyBackupOption
                          onSelect={(raw) => {
                            setLegacyImport(raw);
                            setRecoveryRaw(undefined);
                            setImporting(true);
                          }}
                        />
                      </section>
                      <div className="danger-zone">
                        <h3>Zona de cuidado</h3>
                        <p>Exporte um backup antes de limpar seus dados.</p>
                        <div className="finance-actions">
                          <Button
                            variant="outline"
                            data-setting="backup-clear"
                            onClick={async () => {
                              if (
                                await confirmDialog({
                                  title: "Limpar TODOS os dados v2?",
                                  description: `Exporte um backup antes. ${allReceipts(s).length} vínculos de comprovantes serão removidos. Os arquivos ficam recuperáveis até uma limpeza confirmada de órfãos. O legado permanecerá intacto.`,
                                  confirmLabel: "Limpar dados",
                                  destructive: true,
                                })
                              )
                                try {
                                  if (authorityEnabled) await commit(empty(), { recovery: protectAuthorityReplacement(s, "limpeza") });
                                  else { protectReplacement(raw.current, "limpeza"); await commit(empty()); }
                                } catch (e) {
                                  setError(
                                    e instanceof Error ? e.message : "Não foi possível limpar os dados.",
                                  );
                                }
                            }}
                          >
                            Limpar dados v2
                          </Button>
                        </div>
                      </div>
                    </section>
                  </>
                )}
                {settingsTab === "notificacoes" && <NotificationSettings center={notificationCenter} />}
                {settingsTab === "diagnostico" && <Diagnostics />}
                {settingsTab === "sobre" && (
                  <section className="category-panel">
                    <h2 data-setting="about" tabIndex={-1}>Sobre o Finly</h2>
                    <p>
                      Finanças pessoais com armazenamento local. Os dados ficam
                      neste navegador; não há sincronização automática.
                    </p>
                    <p>
                      {s.entryLedger
                        ? "Contas e cartões, parcelas, recorrências, acordos de reembolso e planejamentos. Comprovantes locais e backup completo ZIP disponíveis em Backup e importação."
                        : "Cadastro anterior preservado. Prepare Novo lançamento para usar contas, cartões, reembolsos parciais e transferências."}
                    </p>
                  </section>
                )}
              </div>
            </>
          )}{" "}
          {screen === "invoice" && s.pending.length > 0 && (
            <section className="category-panel">
              <h2>Pendências sem mês de referência (fora da fatura)</h2>
              {s.pending.map((x) => (
                <PendingRow
                  key={x.id}
                  x={x}
                  period={period}
                  assign={async (p) => {
                    if (
                      await confirmDialog({
                        title: "Conferiu a fatura e verificou que não é duplicata?",
                        confirmLabel: "Lançar na fatura",
                      })
                    ) {
                      const row = generate({
                        description: x.description,
                        amountCents: x.amountCents,
                        period: p,
                        legacyKind: "credit",
                        category: "Assinatura",
                        owner: "self",
                        status: "planned",
                        confirmed: true,
                        note: x.note ?? "",
                      });
                      commit({
                        ...s,
                        transactions: [...s.transactions, ...row],
                        pending: s.pending.filter((a) => a.id !== x.id),
                      });
                    }
                  }}
                  discard={async () => {
                    if (await confirmDialog({ title: "Descartar esta pendência?", confirmLabel: "Descartar", destructive: true }))
                      commit({
                        ...s,
                        pending: s.pending.filter((a) => a.id !== x.id),
                      });
                  }}
                />
              ))}
            </section>
          )}
          {composer &&
            (s.entryLedger ? (
              <EntryComposer
                compactLayout={screen === "entries"}
                minimized={composerMinimized}
                onMinimize={() => setComposerMinimized(true)}
                onRestore={() => setComposerMinimized(false)}
                state={s}
                type={composer.type}
                initialMode={composer.mode}
                period={period}
                operationId={composer.operationId}
                duplicate={composer.duplicate}
                onCommit={commit}
                onClose={() => { setComposerMinimized(false); setComposer(undefined); }}
                onDeleted={() => {
                  setComposerMinimized(false);
                  setComposer(undefined);
                  setNotice(
                    "Lançamento excluído. Os demais vínculos foram preservados.",
                  );
                }}
                onSaved={(targetPeriod) => {
                  setComposerMinimized(false);
                  setComposer(undefined);
                  const text = composer.operationId && !composer.duplicate
                    ? "Lançamento atualizado."
                    : "Lançamento criado.";
                  if (screen === "entries") {
                    setNotice(text + " Se não aparecer, confira os filtros da lista.");
                    window.location.hash = routeHref("entries", targetPeriod);
                  } else
                    setNotice({
                      text,
                      actionLabel: "Ver na lista",
                      action: () => { window.location.hash = routeHref("entries", targetPeriod); },
                    });
                }}
              />
            ) : (
              <Activation
                state={s}
                onCommit={commit}
                onClose={() => setComposer(undefined)}
                onLegacy={() => {
                  setComposer(undefined);
                  setNewKind(
                    composer.type === "expense"
                      ? "out"
                      : composer.type === "card"
                        ? "credit"
                        : composer.type === "transfer"
                          ? "out"
                          : composer.type,
                  );
                  setEditing(null);
                }}
              />
            ))}
          {editing !== undefined && (
            <EntryForm
              compactLayout={screen === "entries"}
              entry={editing}
              duplicate={duplicating}
              categories={s.transactions}
              initialKind={newKind}
              period={period}
              onClose={() => {
                setEditing(undefined);
                setDuplicating(false);
              }}
              onSave={async (rows) => {
                if (
                  editing &&
                  !duplicating &&
                  JSON.stringify(editing) !==
                    JSON.stringify(
                      s.transactions.find((x) => x.id === editing.id),
                    )
                )
                  throw Error(
                    "Este lançamento foi alterado em outra aba. Seus campos foram preservados; feche e reabra para revisar os dados atuais.",
                  );
                const next =
                  editing && !duplicating
                    ? s.transactions.map((x) =>
                        x.id === editing.id ? rows[0] : x,
                      )
                    : [...s.transactions, ...rows];
                if (await commit({ ...s, transactions: next })) {
                  let visible = true;
                  try {
                    visible = selectEntries(next, period, filters).some((x) =>
                      rows.some((r) => r.id === x.id),
                    );
                  } catch {
                    visible = false;
                  }
                  setNotice(
                    (editing && !duplicating
                      ? "Lançamento atualizado"
                      : "Lançamento cadastrado") +
                      (visible
                        ? "."
                        : ". Ele não aparece na lista devido aos filtros ativos."),
                  );
                  setEditing(undefined);
                  if (!editing || duplicating) setScreen("entries");
                  setDuplicating(false);
                } else
                  throw Error(
                    "Não foi possível salvar. Confira o armazenamento ou atualize os dados de outra aba.",
                  );
              }}
            />
          )}
          {receiptTarget && (
            <ReceiptManager
              state={s}
              target={receiptTarget}
              onCommit={commit}
              onClose={() => setReceiptTarget(undefined)}
            />
          )}
          {importing && (
            <BackupImport
              legacyRaw={legacyImport}
              recoveryRaw={recoveryRaw}
              onClose={() => {
                setRecoveryRaw(undefined);
                setImporting(false);
              }}
              onRestored={(next, serialized) => {
                setRecoveryRaw(undefined);
                acceptConfirmed(next, serialized);
                setImporting(false);
                setNotice(
                  `Backup importado com sucesso. ${next.transactions.length + (next.entryLedger?.operations.length ?? 0)} lançamentos restaurados.`,
                );
              }}
            />
          )}
          {intelligentImport && (
            <Suspense fallback={<Modal title="Importador Inteligente" onClose={() => setIntelligentImport(undefined)}>
              <p role="status">Carregando o assistente…</p>
            </Modal>}>
              <ImportWizard Modal={Modal} state={s} guide={intelligentImport.guide}
                onPrepareCatalog={() => {
                  setIntelligentImport(undefined);
                  setScreen("settings");
                  setTab("financeiro");
                  setPreparingCatalog(true);
                }}
                onCatalogCommit={commit}
                onClose={() => setIntelligentImport(undefined)}
                onEntries={() => { setIntelligentImport(undefined); setScreen("entries"); }}
                onImported={acceptImportReceipt} />
            </Suspense>
          )}
          {importManagement && <Suspense fallback={<Modal title="Importador Inteligente" onClose={() => setImportManagement(undefined)}>
            <p role="status">Carregando…</p>
          </Modal>}>
            <ImportManagement Modal={Modal} state={s} view={importManagement} onClose={() => setImportManagement(undefined)}
              onReceipt={acceptImportReceipt} />
          </Suspense>}
          {!notificationCenter.local.onboarded && (
            <Modal title="Bem-vindo ao Finly" className="notification-welcome" hideCancel
              onClose={() => notificationCenter.configure(notificationCenter.local.preferences)}>
              <NotificationWelcome preferences={notificationCenter.local.preferences} onContinue={notificationCenter.configure} />
            </Modal>
          )}
          {notifications && (
            <Modal title="Notificações" compact onClose={() => setNotifications(false)}>
              <NotificationList center={notificationCenter} onSource={openNotificationSource}
                sourceExists={notificationSourceExists}
                onSettings={() => { setNotifications(false); setTab("notificacoes"); }} />
            </Modal>
          )}
        </main>
      </div>
    </SidebarProvider>
    </AppMotion.Provider>
  );
}
function PendingRow({
  x,
  period,
  assign,
  discard,
}: {
  x: State["pending"][number];
  period: string;
  assign: (p: string) => void;
  discard: () => void;
}) {
  const displayMoney = useDisplayMoney();
  const [p, setP] = useState(period);
  return (
    <article className="finance-actions">
      <p>
        {x.description} · {displayMoney(x.amountCents)} · {x.chargedAt} · {x.note}
      </p>
      <MonthPicker
        aria-label={"Mês de referência de " + x.description}
        type="month"
        value={p}
        onChange={(e) => setP(e.target.value)}
      />
      <Button onClick={() => assign(p)}>Atribuir à fatura</Button>
      <Button variant="outline" onClick={discard}>
        Descartar
      </Button>
    </article>
  );
}

function LegacyBackupOption({ onSelect }: { onSelect: (raw: string) => void }) {
  const [raw, setRaw] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    try {
      const original = localStorage.getItem("saldoclaro-v1");
      if (
        original &&
        JSON.parse(original.replace(/^\uFEFF/, ""))?.version === 1
      )
        void prepareBackup(original)
          .then(() => {
            if (active) setRaw(original);
          })
          .catch(() => {});
    } catch {}
    return () => {
      active = false;
    };
  }, []);
  return raw ? (
    <details className="backup-advanced">
      <summary>Recuperação avançada</summary>
      <p>
        Há dados antigos compatíveis neste navegador. Eles não serão alterados
        nem apagados.
      </p>
      <Button variant="outline" onClick={() => onSelect(raw)}>
        Recuperar dados antigos deste navegador
      </Button>
    </details>
  ) : null;
}
