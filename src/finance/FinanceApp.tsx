import { authorityEnabled, profileStorage as localStorage, syncEnabled } from "../experimental/profile.ts";
import type { FinancialEvent } from "./calendar/events";
import { CalendarPage } from "./calendar/CalendarPage";
import { PrivacyProvider } from "@/finance/privacy";
import { Diagnostics } from "./diagnostics/Diagnostics";
import "./remaining-screens.css";
import { InstallmentsWorkspace } from "./InstallmentsWorkspace";
import { ReceiptManager } from "./receipts/ReceiptFields";
import { entryTargets, type Target } from "./receipts/model";
import "./receipts/receipts.css";
import { AppSkeleton, PanelSkeleton } from "@/components/ui/app-skeleton";
import { notify } from "@/components/ui/sonner";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { entryViews } from "./entry-system/ui/views";
import { OperationsManager } from "./entry-system/ui/OperationsManager";
import "./entry-system/ui/entry.css";
import { useNotifications } from "./notifications/useNotifications";
import type { Source } from "./notifications/rules";
import { AgreementActivity } from "./entry-system/reimbursements/AgreementActivity";
import { today } from "./entry-system/ui/money";
import { PlanningPage } from "./planning/PlanningPage";
import { EntriesWorkspace } from "./EntriesWorkspace";
import {
  initialFilters,
} from "./entries";
import { BackupImport } from "./BackupImport";
import { useNavigation, destinations, inEntries, inInvestments, routeHref } from "./navigation";
import { HomeOverview } from "./HomeOverview";
import {
  lazy,
  Suspense,
  useMemo,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { SidebarProvider } from "@/components/ui/sidebar";
import {
  FinanceSidebar,
  type Screen,
} from "@/components/navigation/FinanceSidebar";
import { RaysBackdrop } from "@/components/visual/RaysBackdrop";
import { savedTheme, PREF_KEY, type Theme } from "@/theme/theme";
import { APPEARANCE_KEY, AppMotion, savedAppearance, useSystemReducedMotion, type Appearance } from "@/theme/appearance";
import type { Setting } from "./settings/search";
import { focusSetting } from "./settings/focus";
import {
  metrics,
  type State,
  type Entry,
  type Kind,
} from "./model";
import { download, initialize } from "./storage";
import { useFinanceState } from "./workspace/useFinanceState";
import { entryActions } from "./workspace/entryActions";
const IndexedRoot = lazy(() => import("./persistence/AuthorityRoot").then(module => ({ default: module.AuthorityRoot })));
const PorquinhoPage = lazy(() => import("./porquinho/PorquinhoPage"));
const InvestmentsPage = lazy(() => import("./investments/InvestmentsPage"));
import { ComposerDialog, type ComposerRequest } from "./workspace/ComposerDialog";
import { NotificationDialogs } from "./workspace/NotificationDialogs";
import { LegacyEntryDialog } from "./workspace/LegacyEntryDialog";
import { LegacyEntryTable } from "./workspace/LegacyEntryTable";
import { UpdateNotice } from "@/pwa/UpdateNotice";
import { WorkspaceTop } from "./workspace/WorkspaceTop";
import { PageHeading } from "./workspace/PageHeading";
import { MobileTabBar } from "@/components/navigation/MobileTabBar";
import { CardsScreen } from "./cards/CardsScreen";
import { InvoicePanel, InvoicePending } from "./workspace/InvoiceScreen";
import { applyPorquinho } from "./porquinho/commands";
import type { Undo } from "./porquinho/PorquinhoQuick";
import { EntryTabs } from "@/components/navigation/EntryTabs";
import { RefundsSummary } from "./workspace/RefundsSummary";
import { ImportDialogs } from "./workspace/ImportDialogs";
import { FirstAccess } from "./first-access/FirstAccess";
import { isNewBase } from "./first-access/setup";
import { SettingsPage } from "./settings/SettingsPage";
import { MoreScreen } from "./more/MoreScreen";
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
// Only the sync laboratory carries this code.
// Só o site de testes carrega este código.
const DemoButton = typeof __FINLY_DEMO__ === "boolean" && __FINLY_DEMO__ ? lazy(() => import("../experimental/DemoData")) : null;
const SyncRunner = typeof __FINLY_SYNC__ === "boolean" && __FINLY_SYNC__ ? lazy(() => import("./sync/ui/SyncRunner")) : null;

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
  const [theme, setTheme] = useState<Theme>(savedTheme),
    [appearance, setAppearance] = useState(savedAppearance),
    [error, setError] = useState(""),
    [editing, setEditing] = useState<Entry | null | undefined>(undefined),
    [importing, setImporting] = useState(false),
    [intelligentImport, setIntelligentImport] = useState<{ guide: boolean }>(),
    [importManagement, setImportManagement] = useState<"history" | "preferences">(),
    [notifications, setNotifications] = useState(false);
  const { s, raw, newerData, refreshRequired, acceptConfirmed, acceptImportReceipt, commit, receive, undoDelete } =
    useFinanceState(initial, setError);
  const {
    screen,
    period,
    tab: settingsTab,
    cardId: settingsCardId,
    porquinhoId,
    setScreen,
    setCard,
    setPeriod,
    setTab,
    openNewCard,
  } = useNavigation();
  const [editingDashboard, setEditingDashboard] = useState(false);
  const dashboardTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (screen !== "overview") setEditingDashboard(false);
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

  const [composer, setComposer] = useState<ComposerRequest>();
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
  const [importFile, setImportFile] = useState<File>();
  const setNotice = notify;
  useEffect(() => { if (initialNotice) notify(initialNotice); }, [initialNotice]);
  const [legacyImport, setLegacyImport] = useState<string | undefined>();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme =
      theme === "light" ? "light" : "dark";
    try { localStorage.setItem(PREF_KEY, theme); }
    catch { setError("Não foi possível salvar o tema"); }
  }, [theme]);
  const { remove, quickDelete, toggle } = entryActions({ s, commit, editEntry, undoDelete, setError });
  const m = useMemo(() => metrics(s, period), [s, period]);
  const entries = useMemo(
    () => s.transactions.filter((x) => x.period === period),
    [s.transactions, period],
  );
  const showEntryViews = screen === "entries" || screen === "refunds";
  const views = useMemo(() => showEntryViews ? entryViews(s) : [], [s, showEntryViews]);
  const notificationCenter = useNotifications(s);
  // Primeiro acesso: abre sozinho só numa base nova. Quem já tem dados recebe os lembretes padrão, sem perguntas.
  const [legacyBase] = useState(() => {
    try { return { readable: true, raw: localStorage.getItem("saldoclaro-v1") }; }
    catch { return { readable: false, raw: null }; }
  });
  const newBase = legacyBase.readable && isNewBase(s, legacyBase.raw);
  const [firstAccess, setFirstAccess] = useState(!notificationCenter.local.onboarded && newBase);
  function finishFirstAccess() {
    setFirstAccess(false);
    if (!notificationCenter.local.onboarded) notificationCenter.configure(notificationCenter.local.preferences);
  }
  useEffect(() => {
    if (!firstAccess && !notificationCenter.local.onboarded) notificationCenter.configure(notificationCenter.local.preferences);
  }, []);
  function restoreBackup() {
    setLegacyImport(undefined);
    setRecoveryRaw(undefined);
    setImporting(true);
  }
  function openNotificationSource(source: Source) {
    setNotifications(false);
    if (source.kind === "operation") { editOperation(source.id); return; }
    const month = source.period ?? period;
    if (source.kind === "card") window.location.hash = routeHref("settings", month, "financeiro", source.id);
    else if (source.kind === "porquinho") window.location.hash = routeHref("porquinho", month, "financeiro", source.id);
    else if (source.kind === "backup") window.location.hash = routeHref("settings", month, "backup");
    else if (source.kind === "invoice")
      window.location.hash = routeHref("invoice", month, "financeiro", s.entryLedger?.invoices.find(i => i.id === source.id)?.cardId);
    else window.location.hash = routeHref(source.kind, month);
  }
  const [bringGoal, setBringGoal] = useState<string>();
  useEffect(() => { if (screen !== "porquinho") setBringGoal(undefined); }, [screen]);
  const latest = useRef({ s, commit });
  latest.current = { s, commit };
  async function undoPorquinho(undo: Undo) {
    try {
      if (await latest.current.commit(applyPorquinho(latest.current.s, { type: "restore", ...undo }))) setNotice("Desfeito.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  }
  function openCalendarEvent(event: FinancialEvent) {
    if (event.source.kind === "operation") editOperation(event.source.id);
    else if (event.source.kind === "porquinho")
      window.location.hash = routeHref("porquinho", event.period ?? period, "financeiro", event.source.id);
    else if (event.source.kind === "card")
      window.location.hash = routeHref("settings", period, "financeiro", event.source.id);
    else if (event.source.kind === "invoice")
      window.location.hash = routeHref("invoice", event.period ?? event.date.slice(0, 7), "financeiro",
        s.entryLedger?.invoices.find(i => i.id === event.source.id)?.cardId);
    else window.location.hash = routeHref("planning", event.period ?? event.date.slice(0, 7));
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
  function rows(es: Entry[], emptyMessage?: string) {
    return (
      <LegacyEntryTable es={es} emptyMessage={emptyMessage} screen={screen}
        onEdit={editEntry} onRemove={remove} onToggle={toggle} onNew={newEntry} />
    );
  }
  return (
    <AppMotion.Provider value={reduceMotion}>
    <SidebarProvider className="finly-shell finance-app" expandOnHover={appearance.sidebarHover}>
      <RaysBackdrop theme={theme} enabled={appearance.lightRays} />
      <FinanceSidebar screen={screen} onNavigate={setScreen} period={period} />
      <div className="content">
        <WorkspaceTop screen={screen} titles={title} notificationsOpen={notifications}
          unread={notificationCenter.unread} onOpenNotifications={() => setNotifications(true)} />
        <UpdateNotice />
        <main className={screen === "overview" ? "overview-page" : inEntries(screen) ? "entries-page" : undefined}>
          <PageHeading screen={screen} titles={title} period={period} onPeriod={setPeriod}
            onNewEntry={newEntry} onImport={() => setIntelligentImport({ guide: false })}
            dashboardTrigger={dashboardTrigger} editingDashboard={editingDashboard}
            onToggleDashboard={() => setEditingDashboard(value => !value)} />
          {(inEntries(screen) || inInvestments(screen)) && <EntryTabs screen={screen} period={period} onNavigate={setScreen} />}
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
          {SyncRunner && (
            <Suspense fallback={null}>
              <SyncRunner state={s} stale={newerData || refreshRequired} apply={receive}
                onOpen={() => setTab("sincronizacao")} />
            </Suspense>
          )}
          {screen === "more" && <MoreScreen period={period} onNavigate={setScreen} />}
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
                restore: restoreBackup,
                setup: newBase ? () => setFirstAccess(true) : undefined,
                demo: DemoButton && <Suspense fallback={null}><DemoButton state={s} commit={commit} setError={setError} /></Suspense>,
              }}
              editingDashboard={editingDashboard}
              onCloseDashboard={closeDashboard}
              reduceMotion={reduceMotion}
              widgetData={{
                state: s, period, metrics: m, notifications: notificationCenter, navigate: setScreen,
                openNotifications: () => setNotifications(true), openEvent: openCalendarEvent,
                openSubscriptions: () => setScreen("recurrences"),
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
          {screen === "entries" && (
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
            <CardsScreen
              state={s}
              period={period}
              cardId={settingsCardId}
              onCard={setCard}
              onCommit={commit}
              onEdit={(operationId) =>
                composer ? setComposerMinimized(false) : setComposer({
                  type: s.entryLedger!.operations.find((o) => o.id === operationId)!.type,
                  operationId,
                })
              }
              onNewCard={openNewCard}
              legacy={<InvoicePanel s={s} period={period} entries={entries} commit={commit} rows={rows} />}
            />
          )}
          {(screen === "installments" || screen === "recurrences") && (
            <InstallmentsWorkspace
              key={screen}
              tab={screen === "recurrences" ? "recurrences" : "purchases"}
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
            <RefundsSummary s={s} views={views} rows={rows} />
          )}{" "}
          {screen === "porquinho" && (
            <Suspense fallback={<PanelSkeleton label="Carregando Porquinho…" className="category-panel" />}>
              <PorquinhoPage state={s} period={period} selectedId={porquinhoId} bringGoal={bringGoal} snapshot={raw.current}
                onSaved={(next, serialized, notice) => {
                  acceptConfirmed(next, serialized);
                  setError("");
                  setNotice(notice ? { text: notice.text, actionLabel: "Desfazer", action: () => void undoPorquinho(notice.undo) } : "Porquinho atualizado.");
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
              onOpenPorquinho={(id) => { window.location.hash = routeHref("porquinho", period, "financeiro", id); }}
              onBringGoal={(id) => { setBringGoal(id); setScreen("porquinho"); }}
              onNotice={setNotice}
            />
          )}
          {screen === "settings" && (
            <SettingsPage
              s={s}
              commit={commit}
              legacyRaw={raw}
              settingsTab={settingsTab}
              setTab={setTab}
              period={period}
              settingsCardId={settingsCardId}
              panelRef={settingsPanel}
              onSearchTarget={setSearchTarget}
              theme={theme}
              setTheme={setTheme}
              appearance={appearance}
              changeAppearance={changeAppearance}
              systemReducedMotion={systemReducedMotion}
              preparingCatalog={preparingCatalog}
              setPreparingCatalog={setPreparingCatalog}
              setError={setError}
              setIntelligentImport={setIntelligentImport}
              setImportManagement={setImportManagement}
              onBackupImport={({ legacy, recovery, file }) => {
                setImportFile(file);
                setLegacyImport(legacy);
                setRecoveryRaw(recovery);
                setImporting(true);
              }}
              notificationCenter={notificationCenter}
            />
          )}{" "}
          {screen === "invoice" && s.pending.length > 0 && (
            <InvoicePending s={s} period={period} commit={commit} />
          )}
          {composer && (
            <ComposerDialog s={s} composer={composer} screen={screen} period={period} commit={commit}
              minimized={composerMinimized} setMinimized={setComposerMinimized}
              onClose={() => setComposer(undefined)}
              onLegacy={(kind) => {
                setNewKind(kind);
                setEditing(null);
              }} />
          )}
          {editing !== undefined && (
            <LegacyEntryDialog s={s} editing={editing} duplicating={duplicating} newKind={newKind}
              screen={screen} period={period} filters={filters} commit={commit}
              onClose={() => {
                setEditing(undefined);
                setDuplicating(false);
              }}
              onSaved={(openEntries) => {
                setEditing(undefined);
                if (openEntries) setScreen("entries");
                setDuplicating(false);
              }} />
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
              file={importFile}
              onClose={() => {
                setRecoveryRaw(undefined);
                setImportFile(undefined);
                setImporting(false);
              }}
              onRestored={(next, serialized) => {
                setRecoveryRaw(undefined);
                setImportFile(undefined);
                acceptConfirmed(next, serialized);
                setImporting(false);
                setNotice(
                  `Backup importado com sucesso. ${next.transactions.length + (next.entryLedger?.operations.length ?? 0)} lançamentos restaurados.`,
                );
              }}
            />
          )}
          <ImportDialogs s={s} commit={commit} intelligentImport={intelligentImport}
            importManagement={importManagement}
            onCloseWizard={() => setIntelligentImport(undefined)}
            onCloseManagement={() => setImportManagement(undefined)}
            onPrepareCatalog={(keepOpen) => {
              if (!keepOpen) setIntelligentImport(undefined);
              setScreen("settings");
              setTab("financeiro");
              setPreparingCatalog(true);
            }}
            onEntries={() => { setIntelligentImport(undefined); setScreen("entries"); }}
            onReceipt={acceptImportReceipt} />
          {firstAccess && (
            <FirstAccess state={s} legacyRaw={legacyBase.raw} commit={commit} onClose={finishFirstAccess}
              onFirstEntry={() => { finishFirstAccess(); newEntry("out"); }}
              onRestore={() => { finishFirstAccess(); restoreBackup(); }}
              onConnect={syncEnabled ? () => { finishFirstAccess(); setTab("sincronizacao"); } : undefined} />
          )}
          <NotificationDialogs center={notificationCenter} open={notifications}
            onClose={() => setNotifications(false)} onSource={openNotificationSource}
            sourceExists={notificationSourceExists}
            onSettings={() => { setNotifications(false); setTab("notificacoes"); }} />
        </main>
      </div>
      <MobileTabBar screen={screen} period={period} onNavigate={setScreen}
        onNewEntry={() => newEntry(screen === "refunds" ? "reimbursement" : screen === "invoice" ? "credit" : "out")} />
    </SidebarProvider>
    </AppMotion.Provider>
  );
}
