# Sincronização · Etapa 3 · Junção das mudanças

Data: 22/12/2026. Branch: `codex/finly-sync`. A junção ainda não é chamada pelo aplicativo: não há rede, tela nem gravação nova nesta etapa.

## Como funciona

`mergeStates` compara três cópias: a última em que os dois aparelhos concordaram (`base`), a deste aparelho (`local`) e a que veio do outro (`remote`). O resultado é uma base pronta ou uma lista de perguntas. Enquanto houver pergunta sem resposta, nenhuma base é devolvida.

| Situação | O que acontece |
|---|---|
| Lançamentos novos nos dois | Todos ficam. Se parecerem iguais, ficam e geram um aviso |
| Só um aparelho mudou o item | A mudança é usada |
| Os dois mudaram o mesmo item | Pergunta |
| Um apagou, o outro editou ou usou | Pergunta. Categoria, conta, cartão ou meta ainda em uso continua, com aviso |
| Um pagou a fatura, o outro mudou valor, mês ou situação da parcela | Pergunta uma vez pelo grupo inteiro |
| Os dois pagaram a mesma conta ou fatura | Pergunta. "Ficar com os dois" só aparece quando cabe no valor devido |
| Os dois geraram a mesma fatura ou recorrência | Fica uma só |
| Recorrência alterada em um, novas ocorrências no outro | Pergunta |
| Mesma planilha importada nos dois | Pergunta: a de um, a do outro ou as duas |
| Importação desfeita em um, lançamento dela editado no outro | Pergunta pela importação |
| Movimentações de meta, Porquinho ou investimento nos dois | Soma por data. Saldo negativo, mês confirmado duas vezes e extrato novo perguntam |
| Categoria de mesmo nome criada nos dois | Vira uma só, com aviso |
| Backup restaurado em um aparelho | Pergunta pela base inteira. Quem chama precisa informar a restauração |
| Avisos lidos | Junta sozinho |

- **Grupos:** compra, parcelas, entrada, reembolsos, pagamentos e correções ligados entre si são tratados juntos.
- **Dependências:** o que veio de aparelhos diferentes é conferido em pares. Se um registro depende de outro que mudou, os dois entram na mesma pergunta.
- **Escolhas:** cada pergunta tem um identificador ligado ao conteúdo. Se uma das versões mudar, a escolha antiga não vale mais.
- **Validação final:** o resultado passa por `validate`. Se for reprovado, nada é usado e a pessoa escolhe uma das cópias inteiras.

## Arquivos

- `src/finance/sync/merge.ts`: regras, perguntas e escolhas.
- `src/finance/sync/records.ts`: separa a base em registros e monta de novo.
- `src/finance/sync/histories.ts`: metas, Porquinho e investimentos.
- `src/finance/sync/compare.ts`: comparação de conteúdo.
- `tests/check_sync_merge.mjs`, `tests/check_sync_merge_random.mjs` e `tests/fixtures/sync-merge.mjs`: testes.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Casos da tabela acima | Base fictícia com compra, fatura, recorrência, reembolso, meta, Porquinho e CDB | Regra de cada linha | 12 grupos aprovados | Executado e aprovado |
| Combinações aleatórias, 3 sementes | 12.000 pares de mudanças feitas com os comandos do Finly | Nada perdido ou repetido; saldos iguais em centavos | 8.940 juntaram sozinhas e 3.060 perguntaram; nenhuma falha | Executado e aprovado |
| Mesmo resultado nos dois aparelhos | As mesmas combinações, com os lados trocados | Bases iguais | Aprovado | Executado e aprovado |
| Trocas alternadas com períodos sem internet | 60 trocas por semente | Os dois aparelhos terminam iguais | Aprovado | Executado e aprovado |
| Erros plantados de propósito na junção | 5 alterações no código, em cópia descartável | Os testes acusam | Os 5 foram acusados | Executado e aprovado |
| Volume | 5 mil e 20 mil despesas pagas | Sem travar | 0,3 s e 1,0 s no ambiente de testes | Executado e aprovado |

A conferência das combinações não usa o código da junção. Ela compara registro por registro e soma a variação de cada conta.

## Observações

- O tempo em um celular real ainda não foi medido. Fica para a etapa 5, quando a junção entrar no aplicativo.
- Para perguntas, "ficar com os dois" só é avaliado quando há até 10 grupos em conflito. Acima disso, as opções são as duas versões.
- Etapa 5: guardar a base em comum em cada aparelho, informar quando um backup foi restaurado e mostrar as perguntas na tela.
- Comprovantes: aqui só entram os dados do arquivo. O envio do arquivo em si é da etapa 6.
