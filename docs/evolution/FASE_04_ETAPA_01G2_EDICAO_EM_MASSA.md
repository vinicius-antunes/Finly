# Finly Evolution · 4.1G.2 · Edição coletiva do Importador

## Uso

- **Configurar por origem** limita as regras a um arquivo, planilha ou região da sessão. Conta, cartão e categoria podem ser associados a um rótulo exato da origem. A opção sem identificação se aplica aos campos sem rótulo. O padrão de moeda aceita BRL para valores sem moeda identificada.
- **Editar selecionados** inclui escolhas de todas as páginas. **Editar resultados do filtro** usa o filtro completo. A seção **Inconsistências e avisos** abre os candidatos de um problema, inclusive fora da página exibida.
- A prévia conta linhas alteradas, preservadas e incompatíveis. A aplicação afeta o rascunho. O cancelamento mantém a sessão como estava, e **Desfazer última edição coletiva** restaura a última aplicação nas linhas que ainda não foram editadas individualmente depois dela.

## Regras de preservação

Valores de origem já resolvidos, campos corrigidos manualmente e candidatos confirmados são protegidos. Uma associação explícita usa o rótulo selecionado e o cadastro compatível. Valores em moeda estrangeira ficam fora da edição coletiva. Compra simples pode receber um cartão ativo com a conta de crédito correspondente. Transferências, faturas, estornos, reembolsos e parcelas permanecem em revisão individual.

A situação coletiva preenche campos ainda pendentes de definição. Para liquidar, o usuário precisa confirmar a ocorrência da liquidação. A data efetiva deve ser compatível com a operação e o dia da revisão. Usar a data da própria operação depende de evidência segura. A regra preserva datas comprovadas ou corrigidas.

A revisão em lote exige que o usuário confira explicitamente as evidências. Somente receitas e despesas comuns com evidências suficientes seguem para a checagem financeira automática. A simulação usa o validador e o índice de duplicidades existentes, recusa linhas semelhantes ou relacionadas a uma duplicidade na seleção e mantém as exceções para revisão. As prévias anteriores são invalidadas ao aplicar ou desfazer. A preparação financeira seguinte lê a base atual, e a gravação continua exigindo consentimento, token vigente e transação IndexedDB.

O fluxo reutiliza o diálogo, os filtros e os controles do Importador. As regras coletivas vivem no rascunho da sessão. A integração das regras aos modelos e a homologação final HTTPS seguem as etapas posteriores do roadmap.

## Validação

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Regras em lotes de 114, 1.000 e 10.000 | Contas distintas, categoria compatível apenas com despesas, correções manuais, BRL e EUR | Separar alterações, preservações e incompatibilidades sem modificar base, moeda explícita ou valores | Respectivamente 38/38/38, 334/333/333 e 3.334/3.333/3.333. Associações e base intacta conferidas. | Aprovado |
| Escopos e desfazer | CSV com 114 despesas e uma revisão manual após a leitura | Conferir os escopos de região, problema, filtro e seleção que atravessa páginas. Cancelar e desfazer sem gravar. | Os quatro acessos abriram a edição com o escopo correto. A prévia em dois candidatos separou uma alteração e uma preservação. O cancelamento e o desfazer conservaram os dados e filtros. | Aprovado |
| Paginação em volume | CSV de 1.000 e 10.000 candidatos, com filtro para metade de cada lote | Prévia de 500 e 5.000 alterações e retorno à mesma página | Chromium aplicou e desfez 500 e 5.000 alterações, preservando o filtro, a página e a base. Tempo observado até a prévia de edição de 321 ms e 183 ms, respectivamente, nas condições do ensaio. | Aprovado |
| Data efetiva | Compra, despesas pendentes ou pagas, data comprovada e data futura | Exigir autorização, aplicar só às elegíveis e preservar a data existente | O motor recusou data futura, preservou a data explícita e bloqueou a situação pendente. O UI exigiu a autorização antes da prévia. | Aprovado |
| Evidências e duplicidade | Despesa de 1.234 centavos, duas linhas semelhantes e uma data ambígua | Confirmar evidências só da despesa elegível, sem transformar as demais em revisadas | Uma linha aceita, três para revisão individual. A simulação final mostrou uma despesa de 1.234 centavos e zero liquidações. | Aprovado |
| Concorrência e gravação | Lote com dois candidatos revisados e uma gravação concorrente no laboratório | Sem alteração em IndexedDB ao editar, aplicar e preparar. Recusar confirmação com snapshot obsoleto. | O snapshot permaneceu idêntico até a gravação da outra aba. Só a operação vencedora avançou a sequência. A tentativa obsoleta preservou o rascunho. | Aprovado |
| Unslop e acessibilidade | Chromium em 390 px nos três temas | Manter os padrões visuais, foco, Escape e acesso às ações | A captura mobile foi conferida. Os três temas passaram a verificação de largura, foco da etapa, cancelamento por Escape e retorno ao acionador. | Aprovado |

A frase explícita “pagamento de fatura” passou a ser reconhecida como pagamento de fatura, assim como “pagamento da fatura”, para que ambas fiquem fora da revisão coletiva.

TypeScript, builds estável e experimental, verificações estáticas, infraestrutura de agentes e verificação de publicação passaram. A suíte rápida registrou 40/40 scripts e a crítica, 62/62. Após o ajuste final que mantém o filtro quando uma linha já recebeu foco por revisão individual, os cenários afetados foram reexecutados no Chromium estável e no laboratório IndexedDB.
