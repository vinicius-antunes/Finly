# Dois testes instáveis (28/12/2026)

Nos dois casos o defeito estava no teste. Nenhum arquivo de `src/` mudou.

## `check_financial_authority_browser.py` (falhava sempre)
- **Causa:** o teste comparava o backup restaurado com o original como texto, e o texto depende da ordem dos campos. Desde a auditoria de segurança (f70731a, 17/12), `knownState` descarta campos desconhecidos na restauração e remonta o estado em ordem própria. O conteúdo da falha foi comparado campo a campo: é igual.
- **Correção:** a comparação ignora a ordem dos campos e continua exigindo os mesmos valores e a mesma ordem nas listas.
- **Efeito colateral da falha:** o teste parava ali, e as etapas seguintes (falta de espaço, gravação interrompida, recuperação, comprovante corrompido) não rodavam. Agora rodam e passam.

## `check_entries_browser.py` (falhava às vezes)
- **Causa:** o aviso de sucesso cobria o botão "Mais ações" da linha. O Playwright rolava a página e clicava no mesmo instante. O menu fecha com qualquer rolagem, então o evento atrasado fechava o menu recém-aberto.
- **Correção:** `click_uncovered`, em `tests/entries_helpers.py`, espera o aviso sair e a rolagem terminar antes de clicar. `check_receipts_browser.py` usava a mesma espera frágil e passou a usar essa função.

## Verificação no GitHub
Os dois só rodavam na suíte completa (`run.py all`), por isso a falha não travava nenhum PR. Agora fazem parte da suíte crítica, que o GitHub executa a cada envio.

## Testes
| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_financial_authority_browser.py` | Fixtures existentes | Todas as etapas até o fim | 4 de 4 execuções | Aprovado |
| Comparação do backup | Valor, campo, tipo, ordem de lista e item diferentes | Recusar os 5 | 5 recusados | Aprovado |
| `check_entries_browser.py`, 4 em paralelo | Fixtures existentes | Sem falha intermitente | 20 de 20 (antes, 6 falhas em 8 na mesma carga) | Aprovado |
| `check_receipts_browser.py` | Fixtures existentes | Sem regressão | 3 de 3 | Aprovado |
