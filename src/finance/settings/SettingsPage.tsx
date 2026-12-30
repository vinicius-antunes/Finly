import { Suspense, lazy, useEffect, useId, useRef, useState, type RefObject } from "react";
import { authorityEnabled } from "../../experimental/profile.ts";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { usePrivacy } from "@/finance/privacy";
import type { Theme } from "@/theme/theme";
import type { Appearance } from "@/theme/appearance";
import { AdvancedBackup } from "../backup-advanced/AdvancedBackup";
import { protectAuthorityReplacement, protectReplacement } from "../backup-advanced/local";
import { Diagnostics } from "../diagnostics/Diagnostics";
import { Activation } from "../entry-system/ui/Activation";
import { activateEntryLedger, isEmptyEntryInstallation } from "../entry-system/state";
import { profileStorage } from "../../experimental/profile.ts";
import { CatalogSettings } from "../entry-system/ui/CatalogSettings";
import { entryViews } from "../entry-system/ui/views";
import { cents, csv, empty, type Settings, type State } from "../model";
import { tabLabels, type SettingsView } from "../navigation";
import { SettingsHome } from "./SettingsHome";
import { ChevronRight, Download } from "lucide-react";
import { NotificationSettings } from "../notifications/Controls";
import type { NotificationCenter } from "../notifications/useNotifications";
import { authorityToken, type FinancialCommit } from "../persistence/runtime";
import { StoragePanel } from "../receipts/StoragePanel";
import { allReceipts } from "../receipts/model";
import { download } from "../storage";
import { LegacyBackupOption } from "../workspace/LegacyBackupOption";
import { Field, SettingInput } from "../workspace/ui";
import { downloadBackup } from "./download-backup";
import { legacyCardLabels, settingsHelp, settingsLabels } from "./labels";
import type { Setting } from "./search";
import { version } from "../../../package.json";

const SettingsSearch = lazy(() => import("./SettingsSearch"));
// Só o site de testes carrega este código.
const DemoButton = typeof __FINLY_DEMO__ === "boolean" && __FINLY_DEMO__ ? lazy(() => import("../../experimental/DemoData")) : null;
// Only the sync laboratory carries this code.
const SyncPanel = typeof __FINLY_SYNC__ === "boolean" && __FINLY_SYNC__ ? lazy(() => import("../sync/ui/SyncPanel")) : null;

/** Linha com nome, explicação curta e chave de ligar. */
export function SettingSwitch({ label, note, setting, checked, onChange, className = "" }: {
  label: string; note?: string; setting: string; checked: boolean; onChange: (value: boolean) => void; className?: string;
}) {
  return <label className={"setting-row " + className}><span>{label}{note && <small>{note}</small>}</span>
    <input type="checkbox" role="switch" aria-label={label} data-setting={setting} checked={checked} onChange={event => onChange(event.target.checked)} /></label>;
}

function SettingLink({ label, note, setting, icon, onClick }: { label: string; note: string; setting?: string; icon?: boolean; onClick: () => void }) {
  const id = useId();
  return <button type="button" className="setting-row" data-setting={setting} aria-labelledby={id} aria-describedby={id + "-note"} onClick={onClick}>
    <span><span id={id}>{label}</span><small id={id + "-note"}>{note}</small></span>
    {icon ? <Download aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}</button>;
}

/** Tela de Configurações: abas, aparência, privacidade, cadastros, backup e sobre. */
export function SettingsPage({
  s,
  commit,
  legacyRaw,
  settingsTab,
  setTab,
  period,
  settingsCardId,
  panelRef,
  onSearchTarget,
  theme,
  setTheme,
  appearance,
  changeAppearance,
  systemReducedMotion,
  preparingCatalog,
  setPreparingCatalog,
  setError,
  setIntelligentImport,
  setImportManagement,
  onBackupImport,
  notificationCenter,
}: {
  s: State;
  commit: FinancialCommit;
  legacyRaw: RefObject<string | null>;
  settingsTab: SettingsView;
  setTab: (tab: SettingsView) => void;
  period: string;
  settingsCardId?: string;
  panelRef: RefObject<HTMLDivElement | null>;
  onSearchTarget: (setting: Setting) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  appearance: Appearance;
  changeAppearance: <K extends keyof Appearance>(key: K, value: Appearance[K]) => void;
  systemReducedMotion: boolean;
  preparingCatalog: boolean;
  setPreparingCatalog: (open: boolean) => void;
  setError: (message: string) => void;
  setIntelligentImport: (value: { guide: boolean }) => void;
  setImportManagement: (view: "history" | "preferences") => void;
  onBackupImport: (source: { legacy?: string; recovery?: string; file?: File }) => void;
  notificationCenter: NotificationCenter;
}) {
  const privacy = usePrivacy();
  const catalogTab = settingsTab === "financeiro" || settingsTab === "categorias";
  const emptyBase = !s.entryLedger && isEmptyWithoutThrow(s);
  // Base sem dados do formato antigo: os cadastros são ativados sem o passo do backup,
  // que só protege dados antigos. Uma tentativa por revisão; se falhar, volta o botão.
  const tried = useRef(-1);
  const [autoFailed, setAutoFailed] = useState(false);
  useEffect(() => {
    if (!catalogTab || !emptyBase || tried.current === s.revision) return;
    tried.current = s.revision;
    void (async () => {
      try {
        const legacy = profileStorage.getItem("saldoclaro-v1");
        if (!isEmptyEntryInstallation(s, legacy)) return;
        if (!await commit(await activateEntryLedger(s, null, { emptyInstallation: true, legacyRaw: legacy })))
          setAutoFailed(true);
      } catch {
        setAutoFailed(true); // Mantém "Preparar cadastros" disponível.
      }
    })();
  }, [catalogTab, emptyBase, s, commit]);
  return (
    <>
    {settingsTab === "inicio" ? (
      <>    <Suspense fallback={null}>
      <SettingsSearch onSelect={setting => {
        onSearchTarget(setting);
        setTab(setting.tab);
      }} />
    </Suspense>
      <SettingsHome period={period} onOpen={setTab} /></>
    ) : (
    <>
    <div
      ref={panelRef}
      role="region"
      className="settings-panel"
      id={"panel-" + settingsTab}
      aria-label={"Configurações: " + tabLabels[settingsTab]}
    >
      {settingsTab === "aparencia" && (
        <>
          {" "}
          <section className="category-panel" aria-label="Aparência">
            <h2>Tema</h2>
            <div className="theme-cards" role="group" aria-label="Tema">
              {(["graphite", "dark", "light"] as Theme[]).map((t, i) => <button key={t} type="button" data-setting={"theme-" + t}
                aria-pressed={t === theme} onClick={() => setTheme(t)}>
                <span aria-hidden="true" data-theme={t} className="theme-sample"><i /><b /><b /><em /></span>
                {["Dark Aurora", "Escuro Padrão", "Claro"][i]}</button>)}
            </div>
          </section>
          <section className="category-panel setting-rows" aria-label="Efeitos">
            <h2>Efeitos</h2>
            <SettingSwitch label="Efeitos de luz" note="Brilho no fundo da tela" setting="light-rays"
              checked={appearance.lightRays} onChange={value => changeAppearance("lightRays", value)} />
            <SettingSwitch className="desktop-only" label="Expandir menu lateral ao passar o mouse" note="Mostra o nome das telas" setting="sidebar-hover"
              checked={appearance.sidebarHover} onChange={value => changeAppearance("sidebarHover", value)} />
            <SettingSwitch label="Reduzir animações" note={systemReducedMotion ? "O sistema já está reduzindo o movimento" : "Troca de telas sem movimento"} setting="reduce-motion"
              checked={appearance.reduceMotion} onChange={value => changeAppearance("reduceMotion", value)} />
          </section>
        </>
      )}
      {settingsTab === "privacidade" && (
        <section className="category-panel setting-rows">
          <SettingSwitch label="Modo privacidade" note="Esconde os valores na tela. É o mesmo botão do olho, no topo." setting="privacy"
            checked={privacy.hidden} onChange={privacy.toggle} />
          <p className="muted">Os dados ficam neste navegador sem criptografia. Quem usa este aparelho consegue abrir o Finly.</p>
        </section>
      )}
      {(settingsTab === "financeiro" || settingsTab === "categorias") && (
        <section className="category-panel">
          {s.entryLedger ? (
            <CatalogSettings key={settingsTab} state={s} onCommit={commit}
              section={settingsTab === "categorias" ? "categories" : "finance"} focusCardId={settingsCardId} />
          ) : (
            emptyBase && !autoFailed ? <p role="status">Preparando cadastros…</p>
              : <Button variant="outline" data-setting="prepare-catalog" onClick={() => setPreparingCatalog(true)}>Preparar cadastros</Button>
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
            <h2>Referências do mês</h2>
            <form
              className="finance-form settings-references"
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
                    "installmentCap",
                  ] as const)
                    next[k] = cents(f.get(k));
                  if (next.installmentCap <= 0)
                    throw Error("O teto de parcelas deve ser maior que zero.");
                  if (f.has("dueDay")) next.dueDay = Number(f.get("dueDay"));
                  if (f.has("cardLabel")) next.cardLabel = String(f.get("cardLabel")).trim();
                  next.includeExpectedRefunds = f.has(
                    "includeExpectedRefunds",
                  );
                  commit({ ...s, settings: next });
                } catch (e) {
                  setError(String(e));
                }
              }}
            >
              {Object.entries({
                ...settingsLabels,
                ...(s.transactions.some(x => x.legacyKind === "credit") ? legacyCardLabels : {}),
              }).map(([key, label]) => (
                <Field key={key} label={label} setting={key} help={settingsHelp[key as keyof Settings]}>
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
              <Button type="submit">Salvar</Button>
            </form>
          </section>
          <section className="category-panel finance-stack">
            <h2>Importador Inteligente</h2>
            <p className="muted">Traga planilhas e extratos, e confira tudo antes de entrar no Finly.</p>
            <div><Button data-setting="intelligent-import" onClick={() => setIntelligentImport({ guide: false })}>Iniciar importação</Button></div>
            <div className="setting-rows">
              <SettingLink label="Histórico de importações" note="Veja ou desfaça uma importação" onClick={() => setImportManagement("history")} />
              <SettingLink label="Modelos e aprendizado" note="O que o Finly já sabe sobre seus arquivos" onClick={() => setImportManagement("preferences")} />
              <SettingLink label="Ver orientações" note="Passo a passo, com opção de mostrar sempre" onClick={() => setIntelligentImport({ guide: true })} />
            </div>
          </section>
        </>
      )}
      {settingsTab === "backup" && (
        <>
          {" "}
          <StoragePanel state={s} onCommit={commit} copies={<>
            <SettingLink icon label="Exportar backup JSON" note="Só os dados, sem os comprovantes" setting="backup-json" onClick={() => void downloadBackup(s, setError)} />
            <SettingLink icon label="Exportar lançamentos CSV" note="Para abrir em planilha" setting="backup-csv"
              onClick={() => download(csv(entryViews(s)), "Finly-lancamentos.csv", "text/csv;charset=utf-8")} />
            <SettingLink label="Imprimir" note="A tela atual, em papel ou PDF" setting="backup-print" onClick={() => window.print()} />
          </>}>
          <section className="category-panel finance-stack">
            <h2>Recuperar meus dados</h2>
            <p className="muted">Abra um backup em JSON, ZIP ou .finly. Você confere antes de trocar os dados atuais.</p>
            <div><Button variant="outline" data-setting="backup-import" onClick={() => onBackupImport({})}>Importar backup JSON ou ZIP</Button></div>
            <LegacyBackupOption onSelect={(raw) => onBackupImport({ legacy: raw })} />
            <AdvancedBackup state={s} onRecovery={(raw) => onBackupImport({ recovery: raw })} />
          </section>
          </StoragePanel>
          <section className="category-panel finance-stack">
            {DemoButton && (
              <section className="backup-settings-group">
                <h3>Dados fictícios</h3>
                <p>Só no site de testes: troca os dados deste navegador por uma base de exemplo.</p>
                <Suspense fallback={null}><DemoButton state={s} commit={commit} setError={setError} /></Suspense>
              </section>
            )}
            <div className="danger-block">
              <h2>Apagar tudo</h2>
              <p className="muted">Remove todos os seus registros. Salve uma cópia antes.</p>
              <div className="finance-actions">
                <Button
                  variant="outline"
                  className="danger-button"
                  data-setting="backup-clear"
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: "Limpar todos os dados?",
                        description: `Salve uma cópia antes. Todos os registros e ${allReceipts(s).length} vínculos de comprovantes serão removidos. Os arquivos dos comprovantes ficam recuperáveis até você usar "Limpar arquivos órfãos".`,
                        confirmLabel: "Limpar dados",
                        destructive: true,
                      })
                    )
                      try {
                        if (authorityEnabled) await commit(empty(), { recovery: protectAuthorityReplacement(s, "limpeza") });
                        else { protectReplacement(legacyRaw.current, "limpeza"); await commit(empty()); }
                      } catch (e) {
                        setError(
                          e instanceof Error ? e.message : "Não foi possível limpar os dados.",
                        );
                      }
                  }}
                >
                  Limpar todos os dados
                </Button>
              </div>
            </div>
          </section>
        </>
      )}
      {settingsTab === "notificacoes" && <NotificationSettings center={notificationCenter} />}
      {settingsTab === "sincronizacao" && SyncPanel && (
        <Suspense fallback={<p role="status">Abrindo sincronização…</p>}>
          <SyncPanel state={s} commit={commit} setError={setError} onRestoreCopy={file => onBackupImport({ file })} />
        </Suspense>
      )}
      {settingsTab === "diagnostico" && <Diagnostics />}
      {settingsTab === "sobre" && (
        <section className="category-panel">
          <h2 data-setting="about" tabIndex={-1}>Finly</h2>
          <p className="muted">Finanças pessoais que ficam no seu aparelho.</p>
          <dl className="about-list">
            <div><dt>Versão</dt><dd>{version}</dd></div>
            <div><dt>Onde ficam os dados</dt><dd>{SyncPanel ? "Neste navegador. Com a sincronização ligada, uma cópia criptografada fica no servidor." : "Só neste navegador"}</dd></div>
            <div><dt>Licença</dt><dd>MIT, código aberto</dd></div>
            <div><dt>Código</dt><dd><a href="https://github.com/vinicius-antunes/Finly" target="_blank" rel="noreferrer">github.com/vinicius-antunes/Finly</a></dd></div>
          </dl>
        </section>
      )}
    </div>
    </>
    )}
    </>
  );
}

function isEmptyWithoutThrow(s: State) {
  try {
    return isEmptyEntryInstallation(s, profileStorage.getItem("saldoclaro-v1"));
  } catch {
    return false;
  }
}
