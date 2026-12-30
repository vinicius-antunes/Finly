# Dados fictícios por escolha no site de testes

Pedido do Vinicius em 30/12/2026: ter dados para conferir as telas no `finly-lab-indexeddb.pages.dev`.

- O laboratório continua abrindo vazio. O botão **Carregar dados fictícios** aparece em Primeiros passos (base vazia) e em Configurações, Backup.
- Cada navegador carrega a própria base. As datas acompanham o dia em que o botão é usado.
- Com dados na base, o botão pede confirmação e guarda a base anterior no ponto de recuperação local.
- Conteúdo: `buildSeed` (contas, cartões, lançamentos, recorrências, reembolsos, metas, Porquinhos), mais uma conta perto do vencimento e três investimentos (`src/experimental/demo.ts`).
- O código só entra no build do laboratório com IndexedDB e sem preenchimento automático (`__FINLY_DEMO__`). O build comum e o do `finly-app` não recebem o botão nem os dados. O backup exportado do laboratório é recusado pelo Finly oficial.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_demo_data_browser.py` | Base fictícia em 30/12/2026, PC e iPhone 13 emulado | Abre vazio, carrega, reabre igual, cancela e confirma a troca | Conforme esperado | Aprovado |
| `check_demo_data_browser.py` | Builds comum e do endereço oficial | Sem botão e sem dados | Conforme esperado | Aprovado |
| `check_demo_data_browser.py` | Fim de mês, virada de ano e 29 de fevereiro | Base válida | Conforme esperado | Aprovado |
