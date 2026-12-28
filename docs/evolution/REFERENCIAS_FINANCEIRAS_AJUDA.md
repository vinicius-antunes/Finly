# Referências financeiras: ajuda "?" e campos sem uso (28/12)

O quadro em Configurações > Financeiro não explicava o que cada valor faz, e 3 dos 8 campos quase não tinham efeito.

## O que mudou

- **Ajuda "?"** ao lado dos 5 campos em uso. No PC abre com o mouse ou com o teclado. No celular abre com um toque e fecha com outro toque nela ou fora dela.
- **"Margem pessoal" agora é "Margem de segurança"**, o mesmo nome da Visão Geral. A busca nas configurações ainda encontra pelo nome antigo.
- **Campos escondidos, sem apagar o que está salvo:**
  - "Meta à vista": nenhuma tela ou conta usa.
  - "Dia de vencimento" e "Nome do cartão": só valem para a fatura do formato antigo e aparecem apenas quando há compras nesse formato. Os cartões atuais têm nome e vencimento próprios na tela Cartões.
- "Teto mensal de parcelas" mantém o nome. A ajuda explica que ele é comparado com a fatura do mês no simulador de Planejamentos.

Nenhuma regra de cálculo mudou. Os campos escondidos continuam no backup e na sincronização.

## Código

- `src/components/ui/help-tip.tsx`: usa o Tooltip que o projeto já tinha, com abertura por toque.
- `src/finance/settings/labels.ts`: nomes, textos de ajuda e campos do formato antigo.
- `Field` (`src/finance/workspace/ui.tsx`) aceita `help`, para usar a mesma ajuda em outras telas.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| check_settings_help_browser.py (novo) | Ledger sintético e uma compra no formato antigo | Ajuda por mouse, teclado e toque nos 3 temas; 5 campos visíveis (7 com formato antigo); salvar não altera os escondidos | Conforme esperado | Aprovado |
| check_sync_auto e check_sync_stable | Ajustes trocados entre dois aparelhos | Mesmo cenário, agora pelo "Teto mensal de parcelas" | Conforme esperado | Aprovado |
| Suíte crítica, mais check_finance_browser.py e check_home.py | Todos os fixtures | Sem regressão | 101/101 | Aprovado |
