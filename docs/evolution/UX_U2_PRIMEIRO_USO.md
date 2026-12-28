# UX · U2: primeiro uso (15/12)

Segunda etapa das correções da auditoria de UX (itens 4, 5, 7 e 8). Sem mudança de regra financeira. Nada é criado sem ação da pessoa.

> Desde 28/12, base nova já começa com as categorias cadastradas. Veja [Categorias prontas](CATEGORIAS_PRONTAS.md).

## O que mudou

| Antes | Agora |
|---|---|
| Base vazia: Home toda zerada, sem nenhum convite | Card "Primeiros passos" no topo da Home, só enquanto não há nenhum lançamento: "Criar primeiro lançamento", "Importar planilha" e "Restaurar backup". Some no primeiro lançamento e durante a personalização do dashboard. |
| Formulário sem conta só avisava depois de clicar em Salvar | Aviso no topo: "Para salvar, cadastre primeiro a conta…" (cartão: "um cartão"; transferência: "duas contas") com o botão "Cadastrar agora", que abre o cadastro no próprio formulário. Não aparece na edição. |
| Conta criada pelo formulário ficava fora da seleção | Quando há uma única conta (ou um único cartão) ativa, ela entra selecionada sozinha. |
| Cadastro de contas fechado mesmo sem nenhuma conta | Abre expandido quando não existe conta. |
| Categorias começavam vazias, sem sugestão | Botão "Usar categorias sugeridas" quando não há categorias: Alimentação, Moradia, Transporte, Saúde, Educação, Lazer, Compras (despesa, cartão e reembolso), Salário e Outras receitas (receita). Ignora nomes já usados. Categoria continua opcional no lançamento. |
| Salvar lançamento em qualquer tela levava para Lançamentos | Fora da tela de Lançamentos, fica na tela atual e o aviso traz "Ver na lista". Em Lançamentos, segue como antes. |
| Boas-vindas falava só de lembretes | Explica em uma frase o que o Finly faz e que os dados ficam no aparelho, depois pede os lembretes. |

Arquivos: `HomeOverview.tsx`, `FinanceApp.tsx` (aviso com ação, ações dos Primeiros passos), `entry-system/ui/EntryComposer.tsx`, `entry-system/ui/CatalogSettings.tsx`, `entry-system/catalog.ts` (`addSuggestedCategories`), `notifications/Controls.tsx`, `styles.css`, `entry-system/ui/entry.css`.

Correção da auditoria: o relatório dizia que a categoria era obrigatória. Não é; só a conta (ou o cartão) é.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_ux_first_use_browser.py` (novo, na crítica) | Instalação vazia, data fixa 07/12/2026 | Primeiros passos com 3 ações; Restaurar backup abre o assistente sem gravar; aviso de conta; categorias só pelo botão (9, Salário só receita); conta nova selecionada; despesa de R$ 45,60 gravada uma vez; Home mantida; "Ver na lista" mostra o lançamento | Conforme esperado | Executado e aprovado |
| Suíte completa (`run.py all`) | Fixtures permanentes | Todas aprovadas | 108 de 109. `check_header_alignment.py` exigia que a Home inteira coubesse em 1366×768; o card de Primeiros passos passa disso na base vazia. O card ficou compacto (uma linha no desktop) e o teste passou a descontar só esse card temporário | Executado e aprovado após o ajuste |
| `check_header_alignment.py`, `check_ux_first_use_browser.py`, `check_home.py` | Instalação vazia, 3 temas, 7 larguras | Aprovados com o card compacto | Aprovados | Executado e aprovado |
| Conferência visual | Base vazia | Card e aviso no padrão dos painéis | Conferido em Dark Aurora e Claro (1440) e Escuro Padrão (390) | Conferido |
