# Finly Evolution · 4.1G.4B · Etapa 1 · Linha de base

Medição do estado atual antes das alterações da 4.1G.4B. Nenhum código de aplicação ou de teste foi alterado nesta etapa. Commit medido: `2e5cea3`. Data: 13/12/2026.

## Ambiente

- Container Linux, 4 núcleos, 15 GiB de RAM, Node 22, Chromium 158 (Playwright 1.63).
- Build de laboratório gerado com `vite build --mode experimental`, origem `http://127.0.0.1:4174`, IndexedDB ativo e Seed padrão.
- Os tempos são de uma execução única em máquina virtual; servem como referência de ordem de grandeza, não como meta.

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Suíte crítica (`tests/run.py critical`, 12/12) | Fixtures permanentes | Todos os scripts aprovados | 63 de 63 após ajuste de ambiente (Chromium em `/usr/bin/chromium`); `check_navigation_cards.py` intermitente | Aprovado com ressalva |
| Perfil de laboratório do Importador (`FINLY_IMPORTER_LAB_DIST`) | Cenários de 114 linhas, cartão, lote misto XLSX/XLS/CSV/OFX | Confirmação, recibo, reversão, reimportação e lote misto sem divergência | Todos os cenários aprovados em 122 s; confirmação sintética em 219 ms; lote misto com 5 operações e 12.652 centavos | Aprovado |
| Edição coletiva em volume (`FINLY_IMPORTER_BULK_VOLUMES`) | CSV de 1.000 e 10.000 linhas | Prévia, aplicação e desfazer sem alterar a base | Prévia de 500 alterações em 76 ms e de 5.000 em 126 ms; base intacta | Aprovado |
| Desempenho da revisão (`FINLY_IMPORTER_PERFORMANCE`) | CSV de 100 a 40.000 linhas, 3 colunas | Fluxo completo até a preparação | Falha na etapa "Selecionar registros filtrados": o botão fica desabilitado porque as linhas sem conta não são aptas desde a 4.1G.3B/4.1G.4A. O script está desatualizado em relação à regra atual | Reprovado (script) |
| Desempenho da revisão, cópia temporária sem seleção e preparação | Mesmo CSV | Medir leitura, interpretação, busca, filtro e edição | Medido (tabela abaixo). A cópia foi apagada e não entrou no repositório | Executado |
| Ensaio transacional (`FINLY_AUTHORITY_SUITE=import-volume`) | 100, 1.000 e 10.000 despesas de 1.234 centavos | Gravar, conferir IDs e centavos, reverter e restaurar a base | Aprovado nos três volumes (tabela abaixo) | Aprovado |
| Ensaio transacional, 11.000 linhas (cópia temporária) | 11.000 despesas | Revelar o limite de gravação | Bloqueado: "A base proposta ultrapassa o limite de 4 MiB do backup"; base proposta com 4.516.899 bytes | Executado, limite confirmado |
| Ensaio transacional, 40.000 linhas (cópia temporária) | 40.000 linhas, 8 colunas | Revelar o limite de leitura | Zero candidatos: 320.000 células passam do limite de 150.000 por arquivo | Executado, limite confirmado |

### Revisão no Chromium (ms)

| Candidatos | Heap na revisão (MiB) | Ler | Interpretar | Ler, interpretar e renderizar | Buscar | Filtrar | Editar |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 9,2 | 23 | 35 | 222 | 55 | 109 | 186 |
| 1.000 | 11,3 | 25 | 124 | 310 | 166 | 107 | 175 |
| 10.000 | 45,2 | 76 | 727 | 1.010 | 49 | 706 | 246 |
| 40.000 | 362,8 | 181 | 3.158 | 6.626 | 80 | 119 | 330 |

### Gravação transacional IndexedDB (ms)

| Linhas | Ler e interpretar | Preparar | Confirmar | Preparar reversão | Reverter | Base proposta (bytes) | Heap depois (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 17 | 25 | 25 | 6 | 17 | 47.595 | 6,3 |
| 1.000 | 88 | 125 | 109 | 29 | 39 | 413.897 | 21,9 |
| 10.000 | 454 | 1.170 | 764 | 280 | 271 | 4.103.899 | 183,3 |
| 11.000 | 479 | 1.244 | bloqueado | n/a | n/a | 4.516.899 | 95,1 |

## Achados

1. **Teto real de gravação em torno de 10.200 lançamentos.** Cada lançamento importado ocupa cerca de 410 bytes na base serializada. A checagem de capacidade (`importer/integration/capacity.ts`) recusa a gravação acima de 4 MiB. Tratamento aprovado em 12/12: checar o espaço do IndexedDB na importação e escolher ZIP automaticamente no backup (etapa 2).
2. **Limite de células por arquivo.** Com 150.000 células, uma planilha de 8 colunas aceita no máximo 18.750 linhas. Um arquivo de 40.000 linhas só é lido com até 3 colunas. O teste de 40.000 existente usa 3 colunas e não representa planilhas reais.
3. **Memória cresce mais que o volume na revisão.** De 10.000 para 40.000 candidatos (4 vezes), o heap foi de 45 MiB para 363 MiB (8 vezes). Investigar na etapa 3 antes de declarar suporte a 40.000 em celulares.
4. **Script de desempenho desatualizado.** `test_performance` ainda seleciona todos os registros filtrados, o que deixou de ser possível para linhas bloqueadas. Precisa ser atualizado para usar dados aptos (com conta) e voltar a medir a preparação.
5. **Testes com caminho fixo do Chromium** e um teste intermitente de hover continuam pendentes de ajuste.

## Não executado nesta etapa

- Homologação no deployment HTTPS e roteiro `experimental_hosted_authority_browser.py`.
- Firefox, WebKit e dispositivo móvel real.
- Suíte `all` completa.
- Cenário manual de 114 registros com os cadastros de teste do usuário.

## Comandos

```bash
FINLY_EXPERIMENT_ORIGIN=http://127.0.0.1:4174 FINLY_EXPERIMENT_INDEXEDDB=1 \
  node_modules/.bin/vite build --mode experimental --outDir /tmp/finly-lab
FINLY_IMPORTER_LAB_DIST=/tmp/finly-lab python3 tests/check_importer_ui_browser.py
FINLY_IMPORTER_BULK_VOLUMES=1 python3 tests/check_importer_ui_browser.py
FINLY_IMPORTER_PERFORMANCE=1 python3 tests/check_importer_ui_browser.py
FINLY_AUTHORITY_DIST=/tmp/finly-lab FINLY_AUTHORITY_SUITE=import-volume python3 tests/check_financial_authority_browser.py
```
