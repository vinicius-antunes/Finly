# Finly Evolution · 4.1G.4B · Etapa 4 · Homologação HTTPS

Laboratório: `https://finly-lab-indexeddb.pages.dev`. Use somente dados fictícios.

## Parte automatizada (13/12/2026)

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Versão publicada | `build-info.json` do laboratório | Commit da etapa 2 ou posterior, branch `codex/finly-evolution`, modo experimental | `dea16663d925…`, branch e modo corretos, build de 13/12 03:34 UTC. O commit seguinte (`0238989`) só mudou testes e documentação; o código servido é o mesmo. Após a etapa 5, a publicação automática passou a servir `f4b1267`, build de 13/12 04:27 UTC | Aprovado |
| Roteiro hospedado em loopback (`experimental_hosted_authority_browser.py`) | Build de laboratório sem Seed em `127.0.0.1:4174`, alias `localhost:4174` | Inicialização vazia, isolamento, IndexedDB indisponível sem fallback, backup, confirmação, reversão e reimportação | Todos aprovados no commit `0238989` | Aprovado |
| Roteiro contra o deployment real | Mesmo roteiro com `--origin https://finly-lab-indexeddb.pages.dev` | Igual ao anterior | Não executado: o ambiente de testes não alcança o domínio do laboratório | Não executado |
| Cabeçalhos (CSP) no deployment real | Leitura de `/` | CSP presente | Não executado: o navegador usado não permitiu ler os cabeçalhos | Não executado |

## Parte manual (para o usuário)

Antes de começar: abra o laboratório em uma janela anônima ou em um perfil do navegador sem uso, para começar com a base vazia. Tenha em mãos `Finly_Lab_Cadastros_Teste.json` e **um** dos arquivos `Finly_importacao.xlsx` ou `.csv`. Para a seção C2, tenha também `finly_gastos_teste.xlsx` (185 linhas, gerada por outra ferramenta) e `cadastros-planilha-gastos-teste.json`.

Anote em cada item: OK, Falhou (com print) ou Não testado.

### A. Abertura e versão

1. Abra `https://finly-lab-indexeddb.pages.dev/build-info.json`. **Esperado:** `commit` começando com `f4b1267` ou mais novo e `branch` `codex/finly-evolution`.
2. Abra o laboratório. **Esperado:** Visão Geral zerada, sem dados fictícios automáticos.
3. Troque os três temas em Configurações. **Esperado:** layout igual ao de antes, sem textos cortados.

### B. Cadastros

4. Configurações → Backup → Importar o `Finly_Lab_Cadastros_Teste.json`. **Esperado:** prévia mostra os cadastros e nenhum lançamento; restauração conclui.
5. Confira em Configurações: conta corrente, cartão principal (limite R$ 5.000, fecha dia 25, vence dia 5) e as categorias. **Esperado:** tudo como no arquivo.
6. Abra uma categoria usada em compras no cartão. **Esperado:** ela vale para "Cartão" além de "Despesa". Se não valer, anote: as compras no cartão com essa categoria vão ficar com pendência de categoria.

### C. Importação dos 114 lançamentos

7. Lançamentos → Importar → selecione o arquivo → Ler arquivos. **Esperado:** 114 candidatos reconhecidos, motor financeiro ativo (sem aviso de Preparar cadastros).
8. Anote as contagens de aptos, com ressalvas e bloqueados, e quantos ficaram selecionados. **Esperado:** selecionados igual a aptos.
9. Use a edição coletiva para moeda BRL e datas efetivas, como no primeiro teste. **Esperado:** prévia com contagens, botão Desfazer funcionando.
10. Nas compras no cartão, use a ação coletiva de situação da compra (confirmada). **Esperado:** pede autorização, mostra prévia, não cria pagamento de fatura.
11. Abra a compra "Combustível" (R$ 87,17, 09/07/2026). **Esperado:** cartão principal, conta vinculada do cartão, fatura com vencimento em 05/08/2026.
12. Prepare o impacto financeiro. **Esperado:** nenhuma saída de caixa para compras no cartão; totais por mês coerentes com a planilha.
13. Autorize e confirme. **Esperado:** "Importação confirmada" com a quantidade de linhas importadas.

### C2. Planilha fora do padrão (185 linhas, etapa 5)

Faça numa janela anônima nova, separada das seções C a G, para começar com a base vazia.

C2.1. Configurações → Backup → importe `cadastros-planilha-gastos-teste.json`. **Esperado:** Conta corrente, cartões Nubank e Inter (fecham dia 25, vencem dia 5) e 11 categorias; nenhum lançamento.
C2.2. Lançamentos → Importar → `finly_gastos_teste.xlsx` → Ler arquivos. **Esperado:** 185 candidatos; em Mapeamento de tabelas, as colunas `total_parcelas`, `parcela_atual` e `forma_pagamento` aparecem reconhecidas. Ainda 0 aptos, porque faltam conta e situação.
C2.3. **Configurar por origem** e preencha de uma vez: Conta a aplicar = Conta corrente; Situação financeira = Liquidada; Regra da data efetiva = Mesma data de cada operação; Situação da compra = Confirmada; Fatura das compras no cartão = Usar a fatura calculada pelo cartão; Parcelas da mesma compra = Agrupar parcelas completas e somar o valor. Marque as quatro confirmações. **Esperado:** o botão Revisar só libera depois das confirmações. Prévia: 185 alterados; Conta 115; Situação da compra 70; Fatura do cartão 67; Compra parcelada 13; Situação financeira e Data efetiva 110 (se fizer o teste entre 13/12 e 17/12/2026).
C2.4. Aplique ao rascunho. **Esperado:** 179 aptos e 6 bloqueados: o Jantar aniversário com valor 0 e 5 despesas com data futura (Farmácia, Cinema e Shopee de 18/12, Farmácia de 27/12 e 28/12).
C2.5. Inconsistências e avisos → "Confirme se a movimentação está pendente ou liquidada" → Editar candidatos deste problema → Situação = Pendente. **Esperado:** 184 aptos e 1 bloqueado (o Jantar com valor 0).
C2.6. Prepare o impacto financeiro, autorize e confirme. **Esperado:** 184 lançamentos importados; nenhum pagamento de fatura criado.
C2.7. Confira os valores. **Esperado:**
- Saldo da Conta corrente: **R$ 15.739,53** (receitas de R$ 39.200,00 menos despesas pagas de R$ 23.460,47).
- Dezembro/2026 fora do cartão: receitas R$ 3.200,00; despesas R$ 1.807,91, sendo R$ 1.541,08 pagas e R$ 266,83 pendentes.
- Compras no cartão: Nubank R$ 6.464,66 e Inter R$ 4.412,30 no total.
- Notebook: uma compra de R$ 4.262,30 em 10 parcelas, faturas de abril/2026 a janeiro/2027. Passagem aérea: uma compra de R$ 1.200,00 em 3 parcelas, faturas de julho a setembro/2026.
- Faturas de dezembro/2026: Nubank R$ 512,52 e Inter R$ 426,23. Faturas de janeiro/2027: Nubank R$ 245,01 e Inter R$ 576,23. Faturas de agosto/2026: Nubank R$ 774,59 e Inter R$ 426,23.
C2.8. Juros (`juros_pct`) e reembolso (`reembolso_valor`) da planilha **não** são lidos nesta versão. **Esperado:** nenhum reembolso criado.

Se fizer o teste depois de 17/12/2026, as despesas de 18/12 já não são futuras: passo C2.4 mostra 182 aptos e 3 bloqueados, e os valores pagos e pendentes de dezembro mudam. Os totais de saldo também mudam conforme a data.

### D. Conferência dos valores

14. Em Lançamentos, dezembro/2026, anote receitas recebidas, despesas totais, pagas e pendentes. Compare com a soma da planilha para o mesmo mês.
15. Confira a fatura de agosto/2026 do cartão. **Esperado:** inclui a compra de combustível; nenhum pagamento de fatura criado pela importação.
16. Confira o saldo da conta corrente. **Esperado:** só receitas e despesas pagas fora do cartão alteram o saldo.

### E. Persistência, abas e reimportação

17. Recarregue a página (F5). **Esperado:** tudo continua igual.
18. Abra o laboratório em uma segunda aba. Cadastre uma despesa manual de R$ 1,00 na aba 1. **Esperado:** a aba 2 mostra a despesa sem recarregar ou após recarregar, sem duplicar.
19. Na aba 2, tente editar algo que a aba 1 acabou de alterar. **Esperado:** aviso de que a base mudou, sem sobrescrever.
20. Importe o mesmo arquivo de novo. **Esperado:** os lançamentos já importados aparecem como duplicidade comprovada; nada é gravado de novo.

### F. Reversão

21. Configurações → botão **Histórico de importações** → desfaça a importação do passo 13. **Esperado:** prévia da reversão, confirmação, e os valores voltam ao que eram antes da importação (a despesa manual do passo 18 continua).
22. Importe outra vez. **Esperado:** volta a aceitar, porque a importação anterior foi desfeita.

### G. Backups

23. Exportar backup JSON. **Esperado:** arquivo `.json` (a base é pequena).
24. Em Configurações → Backup, use **Conferir backup completo** para baixar o ZIP e o **Backup criptografado por senha** para o `.finly`.
25. Abra uma janela anônima nova no laboratório e restaure o ZIP. **Esperado:** mesmos lançamentos, contas e totais. Repita com o `.finly` e a senha.

### H. Celular

26. Abra o laboratório no celular e repita os passos 2, 7 e 17. **Esperado:** abre, lê o arquivo e mantém os dados após recarregar.

## Resultado da parte manual

Executado pelo usuário em 13/12/2026 no laboratório HTTPS, versão `f4b1267` (código igual a `bbac321`).

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| C2.1 a C2.2 · Cadastros e leitura | `cadastros-planilha-gastos-teste.json` e planilha de 185 linhas | 185 candidatos, 0 aptos antes da edição coletiva | 185 candidatos, 0 aptos, 185 bloqueados, 8 tipos | Aprovado |
| C2.3 a C2.4 · Edição coletiva | Conta, liquidação, situação da compra, fatura calculada, agrupar parcelas | 179 aptos e 6 bloqueados | 179 e 6. Na primeira tentativa, as opções do cartão não foram aplicadas e a prévia mostrou 110 aptos e faturas zeradas; depois de aplicá-las, o resultado bateu | Aprovado |
| C2.5 · Datas futuras como pendentes | 5 despesas de 18/12, 27/12 e 28/12 | 184 aptos e 1 bloqueado | 184 aptos | Aprovado |
| C2.6 · Confirmação | Lote de 184 linhas | 184 importadas, nenhum pagamento de fatura | 184 importadas, 2 ignoradas, 0 pagamentos de fatura, 110 liquidações | Aprovado |
| C2.7 · Valores | Totais calculados de forma independente | Caixa R$ 15.739,53; receitas R$ 39.200,00; despesas R$ 23.727,30; cartão R$ 10.876,96 (Nubank R$ 6.464,66 + Inter R$ 4.412,30) | Caixa R$ 15.739,53; receitas R$ 39.200,00; despesas R$ 23.727,30; faturas R$ 10.055,72 em 2026 e R$ 821,24 em 2027, soma R$ 10.876,96 | Aprovado |
| D · Conferência de valores e faturas de dezembro | Mesma base | Valores conforme o roteiro | "Tudo certo", segundo o usuário | Aprovado |
| E (17) · F5 | Mesma base | Dados mantidos após recarregar | "Tudo certo", segundo o usuário | Aprovado |
| E (18 e 19) · Duas abas | Despesa manual de R$ 1,00 | Segunda aba sem duplicar nem sobrescrever | A despesa manual não foi cadastrada | Não executado |
| E (20) · Reimportação | Mesma planilha de 185 linhas | Duplicidade comprovada; nada gravado de novo | 184 linhas bloqueadas com "A linha ou o identificador bancário já foi importado"; a linha de valor zero, nunca importada, segue bloqueada pelo valor. Com a seleção automática desligada, as linhas marcadas manualmente continuam selecionadas, mas ficam impedidas na preparação | Aprovado |
| F (21) · Reversão | Lote de 184 linhas | Valores voltam ao estado anterior | Visão geral de dezembro/2026 zerada: saldo, fatura e despesas fora do cartão em R$ 0,00. A preservação de um lançamento manual não foi testada, porque o passo 18 não foi feito | Aprovado |
| F (22) · Importar de novo após desfazer | Mesma planilha | Aceitar de novo | Aguardando o usuário | Não executado |
| G · Backups | JSON, ZIP e `.finly` | Restauração com os mesmos totais | Aguardando o usuário | Não executado |
| H · Celular | Passos 2, 7 e 17 | Abre, lê e mantém os dados | Aguardando o usuário | Não executado |

Encerramento: o usuário encerrou a homologação manual em 13/12/2026 para seguir com melhorias. Os itens marcados como "Não executado" (importar de novo após desfazer, duas abas, backups e celular) ficam pendentes. Esta homologação não aprova esses itens.

Observação: o botão "Editar candidatos deste problema" abre só as opções do problema escolhido. Para as ações do cartão, use "Configurar por origem".
