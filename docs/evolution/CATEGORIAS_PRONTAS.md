# Categorias prontas em base nova

Data: 28/12/2026. Branch: `codex/finly-evolution`. Substitui a decisão de 15/12 (UX U2) de só cadastrar categorias por botão, e apenas para base nova.

## O que mudou

| Antes | Agora |
|---|---|
| Duas listas: 9 categorias no botão e outra no campo Categoria do lançamento | Uma lista só, `READY_CATEGORIES` em `src/finance/entry-system/catalog.ts` |
| Base nova começava sem nenhuma categoria | Os cadastros já são criados com as 24 categorias |
| Botão só para quem não tinha nenhuma | "Adicionar as que faltam" aparece quando falta alguma e mostra quais são |

- **Gastos (despesa e cartão):** Alimentação, Mercado, Moradia, Aluguel, Energia, Água, Internet, Transporte, Saúde, Educação, Lazer, Viagens, Compras, Vestuário, Eletrônicos, Assinaturas e Outros.
- **Receitas:** Salário, Estágio, Renda extra, Comissão, Bonificação, Venda e Outras receitas.
- **Recorrente mensal por padrão, como já era pelo nome:** Aluguel, Energia, Água, Internet, Assinaturas, Salário e Estágio. O padrão fica salvo na categoria, então continua valendo se ela for renomeada.
- **Reembolso:** as sugestões do lançamento de reembolso continuam iguais e fora da lista pronta. As categorias de gasto prontas não vêm marcadas para Reembolso; dá para marcar em Gerenciar categorias.

## Regras

- Quem já tem cadastros não muda sozinho. Base com dados do formato antigo segue pela preparação com backup e começa sem categorias, com o botão disponível.
- O botão ignora acentos e maiúsculas e não repete nomes em uso, arquivados ou antigos (categoria renomeada). As categorias existentes não são alteradas.
- Uma categoria pronta excluída não volta sozinha, só pelo botão ou ao ser escolhida em um lançamento.

## Sincronização

As categorias prontas têm identificador fixo, igual em todos os aparelhos. Se dois aparelhos conectados criarem a lista antes de se falarem, ela junta sem duplicar. Se só um editou uma delas, a edição vale; se os dois editaram a mesma de formas diferentes, o Finly pergunta. Categoria própria com o mesmo nome de uma pronta continua virando uma só.

## Tela Gerenciar categorias

A pedido do Vinicius, cada linha mostra só o nome e os tipos. "Editar" abre ali mesmo os tipos, o padrão de cada um, Renomear, Arquivar, Reclassificar e Excluir, uma categoria por vez. Nenhuma função saiu. Mensagens de erro, que ficam depois da lista, agora rolam até aparecer. Conferida nos três temas, em 1440 e 390 px, com os testes de navegador da tela, acessibilidade, Importador, primeiro acesso e confirmações aprovados.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_ready_categories.mjs` (novo) | Base vazia, categorias próprias, renomeada, arquivada e excluída; pares de aparelhos | Lista aprovada, completar sem repetir, junção sem duplicar e pergunta quando os dois editam | Conforme esperado | Executado e aprovado |
| `check_ready_categories_browser.py` (novo, na crítica) | PC e dois celulares simulados, com servidor local de sincronização | 24 categorias em todos, criadas e completadas sem internet nos dois lados | Conforme esperado | Executado e aprovado |
| `check_catalog_settings_browser.py`, `check_ux_first_use_browser.py`, `check_empty_activation.mjs` e `check_empty_activation_browser.py` (ajustados) | Base vazia | Categorias prontas na ativação; excluída volta só pelo botão | Conforme esperado | Executado e aprovado |
| Suíte completa (`run.py all`) | Fixtures permanentes | Sem regressão | 127 de 130. `check_empty_activation_browser.py` ainda esperava zero categorias e foi ajustado; `check_settings_help_browser.py` falhou em paralelo e passou sozinho. `check_financial_authority_browser.py` falha igual na versão anterior (7075ca8) | 129 aprovados após o ajuste, 1 falha anterior |
| Conferência visual | Botão visível, 1440 e 390 px | Sem rolagem lateral, no padrão da tela | Dark Aurora no PC e Escuro Padrão no celular conferidos | Conferido |
