# Finly Evolution · Etapa 3.4A · Fundação do Porquinho

O estado financeiro v2 pode conter `porquinhos: { version: 1, items }`. Cada cadastro guarda a instituição, o saldo inicial na data de referência, o estado de arquivo e a remuneração por vigência. O percentual `null` representa reserva sem remuneração. O histórico de movimentações aceita lançamentos em ordem cronológica, com a ordem de registro como desempate na mesma data. Arquivar preserva posição e histórico. Reativar volta a permitir movimentações.

## Saldos e vínculos

- O saldo é o valor inicial mais os efeitos assinados das movimentações confirmadas, com estornos incluídos na data efetiva. Não há saldo derivado persistido. As somas usam centavos inteiros e são validadas em cada passo do histórico. O saldo inicial é uma posição declarada e não cria lançamento de receita.
- Guardar ou retirar com conta vinculada grava uma única movimentação. Seu efeito oposto na conta é derivado pela leitura `accountVariation(ledger, id, mês, state.porquinhos)`. Nenhuma segunda transferência é gerada no ledger. Sem vínculo, a movimentação altera só o Porquinho. O ledger registra variações de conta e não fornece um saldo bancário contra o qual validar aportes.
- O Porquinho tem posição própria. Cofrinhos, Planejamentos e reserva protegida seguem seus contratos atuais. A Visão Geral mantém o agregado existente nesta etapa. Para futuras visões consolidadas, o saldo do Porquinho e a variação das contas precisam ser apresentados com suas bases distintas, sem somá-los automaticamente à reserva protegida ou aos cofrinhos.
- Rendimentos brutos e líquidos confirmados entram só no Porquinho. Impostos exigem vínculo e taxas vinculadas só podem referenciar rendimento bruto ou retirada. Deduções vinculadas não podem exceder o valor da origem. Taxas independentes são próprias da reserva. Rendimento líquido não aceita nova dedução vinculada. Ajustes exigem justificativa. Projeções do motor de rendimentos ficam fora do saldo registrado.
- A identidade de cada evento é única no conjunto. Uma repetição com o mesmo ID falha. O consumidor futuro deve reutilizar o ID ao reenviar o mesmo evento. Estornos preservam o valor e a referência originais. Para estornar uma origem com deduções ativas, estorne primeiro as deduções. Operações que deixem o saldo negativo são rejeitadas.

## Persistência

`applyPorquinho` prepara e valida o estado. `savePorquinho` usa a mesma trava Web Locks da restauração protegida e compara o snapshot bruto antes de escrever `finly-v2` uma única vez. A revisão do estado é incrementada no comando. Uma falha de quota conserva os dados anteriores. A API nova rejeita snapshots concorrentes perdedores e exige a trava disponível. Os outros escritores do aplicativo conservam seus mecanismos anteriores.

A propriedade opcional permite validar backups antigos sem migração. JSON, ZIP e .finly carregam o estado completo pelos fluxos existentes, com validação dos vínculos na importação. Um Porquinho existente exige a confirmação de substituição e entra no ponto de recuperação local, mesmo quando for o único registro financeiro. O cache de taxas permanece separado do estado e dos backups.

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Saldo principal | 250.000 + 30.000 − 15.000 + 2.500 − 500 centavos | 267.000 centavos | 267.000 centavos | Aprovado |
| Consolidação e limite | Dois porquinhos de 100.000 e 50.000 centavos, retirada de 60.000 no segundo saldo | 150.000 centavos, retirada rejeitada | 150.000 centavos e erro de saldo insuficiente | Aprovado |
| Transferência vinculada | Aporte de 30.000, resgate parcial e estorno em outro mês | Variações opostas na conta e no Porquinho, métricas de receitas e despesas iguais | Variações conferidas, métricas, ledger e Planejamentos preservados | Aprovado |
| Rendimento líquido | Crédito de 2.000 centavos e tentativa de dedução vinculada | Acréscimo de 2.000 e dedução rejeitada | Saldo de 52.000 e dedução rejeitada | Aprovado |
| Estorno, estimativa e ajuste | Aporte de 10.000, projeção de 5.000 e ajuste separado de 1 centavo | Voltar a 50.000, manter saldo na projeção e ajustar para 50.001 | Três valores conferidos | Aprovado |
| Validação e remuneração | IDs repetidos, vínculos e datas inválidos, taxas negativas, arquivo e mudança de 110% para sem rendimento | Rejeitar registros inválidos e preservar vigências e histórico | Validação, arquivo e vigências conferidos | Aprovado |
| Persistência e backups | Snapshots concorrentes, quota, ponto local, JSON, ZIP e .finly | Uma gravação concorrente, integridade anterior e restauração fiel | Segundo escritor rejeitado, quota sem alteração, três formatos restaurados com 267.000 centavos | Aprovado |

A concorrência da nova API foi exercitada com trava e armazenamento sintéticos. Os testes rápidos cobriram 31/31 scripts, incluindo Porquinho, CDI, rendimentos, Planejamentos e backups. TypeScript, build e verificação estática passaram. Também passaram em Chromium as regressões de backup JSON, backup criptografado e integração financeira (`check_backup_browser.py`, `check_backup_advanced_browser.py` e `check_integration_browser.py`). Esses testes exercitam os fluxos existentes. Os registros específicos do Porquinho foram validados pelo teste dirigido. O aviso de tamanho do pacote principal permanece.

A revisão Unslop abrangeu a clareza dos nomes e dos estados do contrato. A integração futura pode consumir as leituras por conta, histórico e saldo consolidado sem alterar a representação dos dados.
