# Cartões · A: tela por cartão no lugar de "Fatura do cartão" (17/12)

Primeira de três etapas da tela Cartões. Esta etapa só trata do funcionamento: o visual do cartão vem na B (CSS, três temas) e o efeito reflexivo na C. O protótipo aprovado está em <https://claude.ai/artifact/F8f6AQvs9mwWrmXmo49q6n>.

## Plano

- **A (esta):** tela Cartões com seleção, fatura, limite, próximas faturas e lançamentos por cartão.
- **B:** cartão visual em CSS nos temas Dark Aurora, Escuro Padrão e Claro (também é o fallback da C).
- **C:** efeito reflexivo adaptado do React Bits Reflective Card só no cartão selecionado, sem webcam nem vídeo, com ícones lucide e pausa fora da tela.

## O que mudou

- O menu "Fatura do cartão" virou **Cartões** e o endereço passou a ser `#/cartoes`. O endereço antigo `#/fatura` continua abrindo a mesma tela (atalhos, notificações e links salvos).
- O cartão escolhido fica no endereço (`&cartao=<id>`), então voltar, recarregar e trocar o mês mantêm a escolha. Abrir uma fatura pelo calendário ou por uma notificação já abre o cartão dela.
- Tela nova em `src/finance/cards/CardsScreen.tsx`:
  - seleção de cartões (ativos, arquivados que têm fatura no mês e o "Cartão principal" do formato antigo quando há lançamentos nele);
  - fechamento, vencimento, limite, limite usado e disponível, com barra (`cardCommitted`, o mesmo cálculo da Visão geral);
  - fatura do mês com total, créditos (quando houver), pago, pendente e "Gerenciar pagamentos da fatura" (mesmo diálogo de antes);
  - próximas 4 faturas a partir do mês escolhido, pelas parcelas já lançadas;
  - lançamentos com data, categoria e número da parcela, mais os pagamentos da fatura, com filtros Todos, Compras, Parcelas e Créditos e pagamentos;
  - base sem cartão: aviso com o botão "Cadastrar cartão" (abre Configurações › Financeiro).
- O bloco da fatura saiu de `OperationsManager.tsx`, que agora só cuida de Lançamentos e Parcelas.
- O painel do formato antigo (`InvoicePanel`, com "Status da fatura") e as pendências sem mês continuam iguais.

## O que não mudou

- Nenhum dado gravado, contrato, migração ou cálculo de fatura e saldo. A tela é só leitura, exceto os pagamentos, que usam o diálogo existente.
- Layout do restante do app. A Visão geral continua chamando o indicador de "Fatura do cartão", porque ele mostra o valor da fatura.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_cards_screen_browser.py` (novo) | Contrato de R$ 100,00 em 3 parcelas, crédito de R$ 15,00 e pagamento de R$ 10,00 em dez/2026, limite R$ 500,00 | Total 18,33, créditos -15,00, pago 10,00, pendente 8,33; limite usado 75,00 e disponível 425,00; próximas faturas 18,33 / 33,34 / 0,00; filtros com 3, 1, 2 e 0 linhas; `#/fatura` abre a tela; cartão no endereço sobrevive ao recarregar; privacidade oculta valores; nada gravado | Conforme esperado | Aprovado |
| Mesmo teste, base sem cartão (390 px) | Ledger sem cartões | Aviso "Nenhum cartão cadastrado", botão leva a Configurações, sem rolagem lateral | Conforme esperado | Aprovado |
| Testes antigos que procuravam o título "Fatura do cartão" | Fixtures existentes | Procuram "Cartões" e seguem passando | Conforme esperado; `check_card_credit_browser.py` passou a abrir `&cartao=second-card` (o crédito está no segundo cartão) e `check_navigation_ux.py` confere `/cartoes` no endereço | Aprovado |
| `tsc -b`, `vite build`, suíte completa (`tests/run.py all`) | Fixtures existentes | Sem regressão | 115/117 na primeira rodada; as 2 falhas eram os ajustes de teste acima, que depois passaram sozinhos | Aprovado |

Conta das parcelas: R$ 100,00 / 3 = 33,33 + 33,33 + 33,34 (o centavo extra fica na última). Limite usado = pendente de nov (33,33) + dez (33,33 − 15,00 − 10,00 = 8,33) + jan (33,34) = 75,00.
