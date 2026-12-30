import { Suspense, lazy, useEffect, useRef, useState, type RefObject } from "react";
import { authorityEnabled } from "../../experimental/profile.ts";
import { Button } from "@/components/ui/button";
import { notify } from "@/components/ui/sonner";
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
import { setSkipImportGuide } from "../importer/ui/preferences";
import { cents, csv, empty, type Settings, type State } from "../model";
import { tabLabels, type SettingsView } from "../navigation";
import { SettingsHome } from "./SettingsHome";
import { ArrowLeft } from "lucide-react";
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

const SettingsSearch = lazy(() => import("./SettingsSearch"));
// Só o site de testes carrega este código.
const DemoButton = typeof __FINLY_DEMO__ === "boolean" && __FINLY_DEMO__ ? lazy(() => import("../../experimental/DemoData")) : null;
// Only the sync laboratory carries this code.
const SyncPanel = typeof __FINLY_SYNC__ === "boolean" && __FINLY_SYNC__ ? lazy(() => import("../sync/ui/SyncPanel")) : null;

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
    <Suspense fallback={null}>
      <SettingsSearch onSelect={setting => {
        onSearchTarget(setting);
        setTab(setting.tab);
      }} />
    </Suspense>
    {settingsTab === "inicio" ? (
      <SettingsHome period={period} onOpen={setTab} />
    ) : (
    <>
    <div className="settings-section-bar">
      <a
        className="settings-back"
        href={"#/configuracoes?competencia=" + encodeURIComponent(period)}
        onClick={(e) => { e.preventDefault(); setTab("inicio"); }}
      >
        <ArrowLeft aria-hidden="true" /> Voltar
      </a>
    </div>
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
            <h2>Referências financeiras</h2>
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
                  notify("As orientações aparecerão na próxima importação.");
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
                  onClick={() => void downloadBackup(s, setError)}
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
              onRecovery={(raw) => onBackupImport({ recovery: raw })}
            />
            <section className="backup-settings-group">
              <h3>Recuperar meus dados</h3>
              <p>
                Restaure lançamentos e configurações de um backup
                Finly em JSON, ZIP ou .finly. A substituição só acontece
                após sua confirmação.
              </p>
              <Button data-setting="backup-import"
                onClick={() => onBackupImport({})}
              >
                Importar backup JSON ou ZIP
              </Button>
              <LegacyBackupOption
                onSelect={(raw) => onBackupImport({ legacy: raw })}
              />
            </section>
            {DemoButton && (
              <section className="backup-settings-group">
                <h3>Dados fictícios</h3>
                <p>Só no site de testes: troca os dados deste navegador por uma base de exemplo.</p>
                <Suspense fallback={null}><DemoButton state={s} commit={commit} setError={setError} /></Suspense>
              </section>
            )}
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
                        else { protectReplacement(legacyRaw.current, "limpeza"); await commit(empty()); }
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
      {settingsTab === "sincronizacao" && SyncPanel && (
        <Suspense fallback={<p role="status">Abrindo sincronização…</p>}>
          <SyncPanel state={s} commit={commit} setError={setError} onRestoreCopy={file => onBackupImport({ file })} />
        </Suspense>
      )}
      {settingsTab === "diagnostico" && <Diagnostics />}
      {settingsTab === "sobre" && (
        <section className="category-panel">
          <h2 data-setting="about" tabIndex={-1}>Sobre o Finly</h2>
          <p>
            Finanças pessoais com armazenamento local.{" "}
            {SyncPanel
              ? "Os dados ficam neste navegador. Se você ligar a sincronização, uma cópia criptografada fica no servidor."
              : "Os dados ficam neste navegador; não há sincronização automática."}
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
