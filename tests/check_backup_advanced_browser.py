"""Production backup and monetary entry regressions, with synthetic fixture data."""
from notification_test_helpers import after_notification_setup
from functools import partial
from http.server import ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import subprocess
from threading import Thread

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pages_headers import PagesHandler

ROOT = Path(__file__).resolve().parents[1]
PASSWORD = "senha-de-teste-finly"


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(PagesHandler, directory=ROOT / "dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import {empty} from './src/finance/model.ts';const s=empty();s.revision=4;s.settings.salary=12345;console.log(JSON.stringify(s))"],
        cwd=ROOT, text=True,
    )
    photo = BytesIO()
    Image.new("RGB", (8, 8), (40, 120, 90)).save(photo, "PNG")
    try:
        with sync_playwright() as tool:
            chromium = Path("/usr/bin/chromium")
            browser = tool.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
            source = browser.new_context()
            source.add_init_script(f"if(!localStorage.getItem('finly-v2'))localStorage.setItem('finly-v2',{json.dumps(raw)})")
            page = after_notification_setup(source.new_page())
            page.goto(url + "/#/configuracoes/backup")
            page.get_by_text("Histórico e lembretes", exact=True).click()
            page.get_by_label("Lembrar de exportar").select_option("7")
            expect(page.get_by_text("Lembrete de backup: exporte uma cópia atual.")).to_be_visible()
            page.evaluate("""async bytes => {
              const db = await new Promise((resolve, reject) => {
                const r = indexedDB.open('finly-receipts', 1);
                r.onupgradeneeded = () => {
                  r.result.createObjectStore('files', {keyPath:'hash'});
                  r.result.createObjectStore('journal', {keyPath:'id'});
                };
                r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
              });
              const png = Uint8Array.from(bytes);
              const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', png))]
                .map(n=>n.toString(16).padStart(2,'0')).join('');
              const tx = db.transaction('files', 'readwrite');
              tx.objectStore('files').put({hash, blob:new Blob([png], {type:'image/png'})});
              await new Promise((resolve, reject) => {tx.oncomplete=resolve;tx.onabort=reject;});
              const state = JSON.parse(localStorage.getItem('finly-v2'));
              state.transactions.push({id:'synthetic-out',description:'Despesa sintética',amountCents:1200,
                period:'2026-11',legacyKind:'out',accountId:'legacy-cash',category:'',owner:'self',
                status:'planned',confirmed:true,note:''});
              state.receipts=[{id:'synthetic-image',target:{kind:'legacy',id:'synthetic-out'},name:'sintetico.png',
                mime:'image/png',size:png.length,sha256:hash}];
              localStorage.setItem('finly-v2',JSON.stringify(state));
              db.close();
            }""", list(photo.getvalue()))
            page.reload()
            expected = json.loads(page.evaluate("localStorage.getItem('finly-v2')"))
            page.get_by_text("Backup criptografado por senha", exact=True).click()
            page.get_by_label("Senha para criptografar", exact=True).fill(PASSWORD)
            page.get_by_label("Confirme a senha", exact=True).fill(PASSWORD)
            with page.expect_download() as result:
                page.get_by_role("button", name="Exportar backup criptografado", exact=True).click()
            encrypted = Path(result.value.path()).read_bytes()
            assert encrypted.startswith(b"FINLYBK") and PASSWORD.encode() not in encrypted
            assert b"sintetico.png" not in encrypted
            page.get_by_text("Histórico e lembretes", exact=True).click()
            expect(page.get_by_label("Lembrar de exportar")).to_have_value("7")
            expect(page.get_by_text("Lembrete de backup: exporte uma cópia atual.")).to_have_count(0)

            target = browser.new_context()
            other = after_notification_setup(target.new_page())
            other.goto(url + "/#/configuracoes/backup")
            other.get_by_role("button", name="Importar backup JSON ou ZIP", exact=True).click()
            dialog = other.get_by_role("dialog")
            dialog.get_by_label("Selecionar arquivo JSON ou ZIP", exact=True).set_input_files({
                "name": "sintetico.finly", "mimeType": "application/octet-stream", "buffer": encrypted,
            })
            before = other.evaluate("localStorage.getItem('finly-v2')")
            dialog.get_by_label("Senha do backup", exact=True).fill("senha-incorreta")
            dialog.get_by_role("button", name="Desbloquear backup").click()
            expect(dialog.get_by_role("alert")).to_contain_text("Senha incorreta")
            assert other.evaluate("localStorage.getItem('finly-v2')") == before
            dialog.get_by_label("Senha do backup", exact=True).fill(PASSWORD)
            dialog.get_by_role("button", name="Desbloquear backup").click()
            expect(dialog.get_by_text("Arquivo válido. Você pode continuar.")).to_be_visible()
            assert other.evaluate("localStorage.getItem('finly-v2')") == before
            dialog.get_by_role("button", name="Continuar").click()
            dialog.get_by_role("button", name="Continuar").click()
            dialog.get_by_role("button", name="Restaurar dados").click()
            expect(dialog).to_be_hidden()
            assert json.loads(other.evaluate("localStorage.getItem('finly-v2')")) == expected
            assert other.evaluate("""async () => {
              const db = await new Promise((resolve, reject) => {
                const r = indexedDB.open('finly-receipts', 1);
                r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
              });
              const count = await new Promise((resolve, reject) => {
                const r = db.transaction('files').objectStore('files').count();
                r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
              });
              db.close(); return count;
            }""") == 1
            other.once("dialog", lambda confirmation: confirmation.accept())
            other.get_by_role("button", name="Limpar dados v2").click()
            other.get_by_role("button", name="Verificar integridade", exact=True).click()
            other.once("dialog", lambda confirmation: confirmation.accept())
            other.get_by_role("button", name="Limpar arquivos órfãos", exact=True).click()
            expect(other.get_by_text("Limpeza concluída. Arquivos do ponto de recuperação foram preservados.")).to_be_visible()
            other.get_by_text("Ponto de recuperação local", exact=True).click()
            other.get_by_role("button", name="Conferir ponto de recuperação").click()
            dialog = other.get_by_role("dialog")
            expect(dialog.get_by_text("Arquivo válido. Você pode continuar.")).to_be_visible()
            expect(dialog.get_by_text("0 referências ausentes ou com problemas.", exact=False)).to_be_visible()
            assert not json.loads(other.evaluate("localStorage.getItem('finly-v2')"))["transactions"]
            dialog.get_by_role("button", name="Continuar").click()
            dialog.get_by_role("button", name="Continuar").click()
            acknowledgment = dialog.get_by_role("checkbox")
            if acknowledgment.count():
                acknowledgment.check()
            dialog.get_by_role("button", name="Restaurar dados").click()
            expect(dialog).to_be_hidden()
            assert json.loads(other.evaluate("localStorage.getItem('finly-v2')")) == expected

            money_context = browser.new_context()
            page = after_notification_setup(money_context.new_page())
            page.goto(url + "/#/lancamentos?competencia=2026-11")
            page.get_by_role("button", name="Novo lançamento", exact=True).click()
            dialog = page.get_by_role("dialog")
            dialog.get_by_role("tab", name="Despesa", exact=True).click()
            value = dialog.get_by_label("Valor (R$)", exact=True)
            for digit, expected_value in [
                ("1", "R$ 0,01"), ("2", "R$ 0,12"),
                ("3", "R$ 1,23"), ("4", "R$ 12,34"),
                ("5", "R$ 123,45"),
            ]:
                value.press_sequentially(digit)
                expect(value).to_have_value(expected_value)
            value.press("Control+a")
            value.press_sequentially("120000")
            expect(value).to_have_value("R$ 1.200,00")
            value.press("Backspace")
            expect(value).to_have_value("R$ 120,00")
            money_context.grant_permissions(["clipboard-read", "clipboard-write"])
            page.evaluate("navigator.clipboard.writeText('R$ 1.200,50')")
            value.press("Control+a")
            value.press("Control+v")
            expect(value).to_have_value("R$ 1.200,50")
            page.evaluate("navigator.clipboard.writeText('2,00')")
            value.evaluate("e => e.setSelectionRange(5, 6)")
            value.press("Control+v")
            expect(value).to_have_value("R$ 120.000,50")
            value.press("Control+a")
            value.press("Backspace")
            expect(value).to_have_value("")

            for theme, width in [("graphite", 1440), ("dark", 390), ("light", 390)]:
                other.set_viewport_size({"width": width, "height": 844})
                other.evaluate("theme => localStorage.setItem('finly-react-theme', theme)", theme)
                other.reload()
                expect(other.locator("html")).to_have_attribute("data-theme", theme)
                other.get_by_text("Backup criptografado por senha", exact=True).click()
                expect(other.get_by_label("Senha para criptografar", exact=True)).to_be_visible()
                assert other.evaluate("document.documentElement.scrollWidth === innerWidth")
            browser.close()
        print("PASS: backup criptografado completo, senha, prévia, comprovantes, ponto, lembrete, edição e colagem monetária")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
