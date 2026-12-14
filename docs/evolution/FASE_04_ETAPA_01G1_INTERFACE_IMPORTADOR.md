# Finly Evolution · 4.1G.1 · Revisão assistida do Importador

## Interface

- Os controles com impedimentos recebem borda semântica e `aria-invalid`. A edição atualiza a lista de impedimentos com o validador de campos usado na prévia financeira. Avisos da origem continuam disponíveis como evidência.
- A seção de inconsistências agrupa por mensagem e gravidade, conta cada candidato uma vez por grupo e oferece paginação com acesso direto à edição. A lista inclui candidatos ainda fora da seleção.
- A edição pode abrir somente o cadastro de conta de caixa ou categoria. Os formulários e comandos de Configurações são reutilizados no mesmo assistente. As opções são atualizadas após salvar. Um cadastro compatível preenche um campo ainda pendente e as escolhas explícitas permanecem.
- A ação de copiar a data exige situação liquidada, data de operação válida até o dia da revisão, modalidade compatível e ausência de data efetiva na origem ou na edição. O usuário confirma que a liquidação ocorreu naquele dia.

## Autoridade e revisão financeira

Os cadastros pelo Importador usam o comando financeiro de Configurações e exigem um snapshot atual, token correspondente e perfil de laboratório autorizado sem adoção. Uma gravação invalida o relatório anterior e exige preparar novamente o impacto. O rascunho, os arquivos e a seleção continuam na sessão. A preparação obtém a base e o token atuais, e a confirmação continua verificando o token e o consentimento.

Os impedimentos por campo são imediatos. Duplicidade, conciliação, vínculo entre transferências, saldo, capacidade e efeito na base completa são revistos na preparação financeira. A cópia da data altera somente o rascunho e não cria uma liquidação sem confirmação final.

## Revisão Unslop

As mudanças se concentram no assistente. As ações usam os botões existentes, a diferenciação de gravidade tem rótulo textual, e os campos mantêm tipografia, superfícies e grade existentes. O retorno do cadastro devolve o foco ao controle que o abriu. O fluxo de homologação HTTPS final permanece no roadmap.

## Resultados sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Agrupamento e navegação | 114 linhas com a mesma conta ausente | Agrupar as 114 ocorrências e localizar uma linha após a primeira página | 114 ocorrências em cinco páginas. O acesso direto abriu a linha 26. | Aprovado |
| Validação imediata e temas | Conta e data efetiva ausentes em tela de 390 px | Marcar campos, retirar a marcação após correção e manter a página sem rolagem horizontal | Borda semântica nos três temas e retirada do impedimento após preenchimento. O cancelamento da cópia manteve o campo vazio. | Aprovado |
| Cadastros e autoridade | Conta e categoria novas em laboratório, com descrição e data editadas | Preservar o rascunho, atualizar opções e gravar apenas cadastros | Duas atualizações do snapshot sem nova movimentação. O rascunho manteve descrição e data. | Aprovado |
| Preparação e confirmação | Despesa de 1.234 centavos com liquidação confirmada em 20/11/2026 | Preparar contra o snapshot atualizado e gravar só a despesa confirmada | Uma despesa de 1.234 centavos, uma liquidação na data confirmada e um avanço de sequência. No perfil estável, a prévia ficou disponível e a base permaneceu idêntica. | Aprovado |
| Regressões | Fixtures de duplicidade, concorrência, quota, recibo, formatos e histórico | Preservar as regras e controles anteriores | Regressões do Importador no Chromium estável e no laboratório, integração financeira e gerenciamento de cadastros aprovados. | Aprovado |

`npm run check`, `npm run build`, build experimental, `npm run test:static`, suíte rápida de 39 scripts e verificações de agentes e publicação passaram. O ensaio em navegador usou Chromium local. Lotes maiores e ensaios no deployment HTTPS permanecem no planejamento de homologação.
