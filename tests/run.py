"""Run Finly's standalone suites and keep browser artifacts outside the checkout."""
import argparse
import os
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic

ROOT = Path(__file__).resolve().parents[1]
STATIC = {"check_agent_setup.py", "check_public_release.py"}
CRITICAL = {
    "check_entry_draft_browser.py",
    "check_importer_ui_browser.py",
    "check_calendar_browser.py",
    "check_dashboard_customization_browser.py",
    "check_notifications_browser.py",
    "check_catalog_settings_browser.py",
    "check_settings_search_browser.py",
    "check_settings_help_browser.py",
    "check_date_picker_browser.py",
    "check_installment_payments_browser.py",
    "check_privacy_browser.py",
    "check_persistence_browser.py",
    "check_persistence_migration_browser.py",
    "check_porquinho_browser.py",
    "check_investments_browser.py",
    "check_quick_delete_browser.py",
    "check_cards_screen_browser.py",
    "check_ux_feedback_browser.py",
    "check_ux_first_use_browser.py",
    "check_home_attention_browser.py",
    "check_entries_list_browser.py",
    "check_contracts_visual_browser.py",
    "check_planning_goals_browser.py",
    "check_first_access_browser.py",
    "check_entry_type_tabs_browser.py",
    "check_ux_empty_states_browser.py",
    "check_ux_confirm_browser.py",
    "check_pwa_install_browser.py",
    "check_pwa_offline_browser.py",
    "check_pwa_update_browser.py",
    "check_pwa_open_update_browser.py", "check_pwa_mixed_deploy_browser.py", "check_pwa_hard_reload_browser.py",
    "check_pwa_mobile_browser.py",
    "check_backup_advanced_browser.py", "check_accessibility.py", "check_backup_browser.py", "check_backup_large_browser.py", "check_integration_browser.py",
    "check_diagnostics_browser.py", "check_navigation_cards.py", "check_sidebar_motion_browser.py", "check_receipts_browser.py", "check_security_browser.py",
    "check_startup.py", "check_stable_indexeddb_browser.py", "check_sync_browser.py", "check_sync_auto_browser.py", "check_sync_receipts_browser.py", "check_sync_stable_browser.py",
    "check_ready_categories_browser.py", "check_demo_data_browser.py", "check_spending_projection_browser.py",
    "check_entries_browser.py", "check_financial_authority_browser.py",
}


def run(name, command, cwd=ROOT):
    start = monotonic()
    result = subprocess.run(command, cwd=cwd, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, errors="replace")
    print(f'{"PASS" if result.returncode == 0 else "FAIL"} {name} ({monotonic() - start:.1f}s)', flush=True)
    if result.returncode:
        print(result.stdout, flush=True)
        if os.environ.get("GITHUB_ACTIONS") == "true":
            # Keep CI annotations useful even when the external log store is unavailable.
            frames = re.findall(r'File "[^"]*/(check_[a-z_]+\.py)", line (\d+)', result.stdout)
            where = f" ({frames[-1][0]}:{frames[-1][1]})" if frames else ""
            print(f"::error::Falha em {name}{where}. Consulte a saída da suíte.", flush=True)
    return result.returncode == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scope", choices=("quick", "critical", "all"))
    scope = parser.parse_args().scope
    start = monotonic()
    node = sorted((ROOT / "tests").glob("check_*.mjs"))
    python = sorted((ROOT / "tests").glob("check_*.py"))
    for check in STATIC | CRITICAL:
        if not (ROOT / "tests" / check).is_file():
            parser.error(f"Suíte cadastrada ausente: {check}")

    checks = [run("TypeScript", ["npm", "run", "check"])]
    results = [run(p.name, ["node", str(p)]) for p in node]
    results.extend(run(p.name, ["python3", str(p)]) for p in python if p.name in STATIC)
    build_ok = True
    if scope != "quick":
        build_ok = run("Build", ["npm", "run", "build"])
        checks.append(build_ok)
    if not build_ok:
        print("Suítes de navegador não executadas por falha no build.")
    if scope != "quick" and build_ok:
        browser = [p for p in python if p.name not in STATIC and (scope == "all" or p.name in CRITICAL)]
        with TemporaryDirectory(prefix="finly-tests-") as folder:
            snapshot = Path(folder)
            for name in ("tests", "src", "public", "docs"):
                shutil.copytree(ROOT / name, snapshot / name, ignore=shutil.ignore_patterns("__pycache__"))
            for name in ("dist", "node_modules"):
                (snapshot / name).symlink_to(ROOT / name, target_is_directory=True)
            with ThreadPoolExecutor(max_workers=3 if scope == "all" else 1) as pool:
                def run_browser(path):
                    # This suite builds an isolated lab that embeds the actual git identity.
                    cwd = ROOT if path.name in ("check_financial_authority_browser.py", "check_stable_indexeddb_browser.py", "check_sync_browser.py", "check_sync_auto_browser.py", "check_sync_receipts_browser.py", "check_sync_stable_browser.py", "check_ready_categories_browser.py", "check_demo_data_browser.py") else snapshot
                    return run(path.name, ["python3", f"tests/{path.name}"], cwd)

                results.extend(pool.map(run_browser, browser))
    print(f"{sum(results)}/{len(results)} scripts aprovados, {len(results) - sum(results)} reprovados; "
          f"{sum(checks)}/{len(checks)} verificações de preparação; {monotonic() - start:.1f}s")
    return 0 if all(checks) and all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
