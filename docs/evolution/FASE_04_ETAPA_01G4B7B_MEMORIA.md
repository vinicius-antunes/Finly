# Fase 4 · Etapa 4.1G.4B · 7B · Redução de memória do Importador

## Causa

A medição da 7A mostrou que a prévia somava cerca de 165 MiB com 40 mil linhas. A prévia guardava:

- uma cópia completa da interpretação (`structuredClone` da requisição), feita para garantir que a confirmação usasse exatamente a seleção revisada;
- o texto JSON inteiro da base, usado só para conferir se a base mudou.

## Correção

Arquivo: `src/finance/importer/integration/index.ts`.

- A prévia guarda a requisição por referência, mais uma impressão digital SHA-256 dela.
- O texto da base também virou uma impressão digital SHA-256.
- Na confirmação, as duas impressões são recalculadas. Se a base mudou, a mensagem continua "A base mudou desde a prévia". Se a seleção foi alterada depois da prévia, a confirmação é recusada com "A seleção mudou depois da prévia. Prepare novamente."
- Layout, telas e resultados financeiros não mudaram.

Não foi preciso enxugar as linhas interpretadas: a meta de 40% foi batida só com essa troca.

## Medição (heap vivo após coleta de lixo, MiB)

| Linhas | Fase | Antes (7A) | Depois (7B) |
| --- | --- | --- | --- |
| 10 mil | prévia | 71,0 | 34,0 |
| 10 mil | confirmar | 74,9 | 37,9 |
| 40 mil | prévia | 276,1 | 127,7 |
| 40 mil | confirmar | 291,8 | 143,4 |
| 40 mil | fechar | 9,4 | 9,4 |

O pico com 40 mil linhas caiu 51%. Comando: `FINLY_AUTHORITY_SUITE=import-volume FINLY_IMPORT_MEMORY=1 FINLY_IMPORT_COUNTS=10000,40000 python3 -u tests/check_financial_authority_browser.py`.

## Testes

| Teste | Dados | Resultado | Status |
| --- | --- | --- | --- |
| Medição de memória 10 mil e 40 mil | Sintéticos | Tabela acima | Executado e aprovado |
| `tests/check_importer_integration.mjs` | Sintéticos | Base alterada, concorrência e cancelamento continuam recusados | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | 66 de 66 | Executado e aprovado |
| Lab HTTPS com planilha real | Manual | Não executado | Dependente de homologação manual |
