# Finly · Etapa 6 — Refinamento das telas restantes

**2 de dezembro de 2026 · Branch `codex/finly-unslop-experimento` · Base `64ce1ab`**

## Auditoria e ajustes

| Tela | Achado e ajuste |
| --- | --- |
| Cartões e faturas | Os totais, pagamentos e pendências de cada cartão dividiam a mesma linha. Passaram a ter rótulos próprios e destaque no valor pendente. A fatura legada mostra o total uma vez, junto do vencimento e da situação. O mês sem lançamentos de cartão tem mensagem específica. |
| Contas e configurações | A lista de cartões mostra situação, fechamento, vencimento e regra do dia de fechamento em campos separados. A gestão de contas mantém seus controles e identifica a lista vazia. Em telas estreitas, as quatro abas de Configurações ocupam duas colunas. Aparência usa um único título. |
| Parcelas e recorrências | Os indicadores ocupam uma superfície contínua, com divisórias e valores alinhados. A aba ativa é a entrada do teclado. A tabela de parcelas ganhou uma região com nome acessível e foco para rolagem. |
| Reembolsos | O resumo distingue a receber e recebido, com rótulos e valores separados. As listas vazias exibem mensagem. Os acordos continuam com a estrutura da tela anterior. |
| Backup e Sobre | As ações e a disposição dos respectivos painéis foram preservadas. |

A direção do Unslop foi tratar a interface como uma consulta financeira calma e precisa, usando superfícies neutras, tipografia tabular e separadores discretos. A assinatura visual é o destaque do tema no valor pendente da fatura. [Unslop, de Damir Sokolovsky, CC BY 4.0](../../.agents/skills/unslop/SKILL.md) · [Etapa 4](ETAPA_04_LANCAMENTOS.md) · [Etapa 5](ETAPA_05_PLANEJAMENTOS.md)

## Evidências comparativas

Capturas com o tema Graphite Green, novembro de 2026 e os mesmos dados sintéticos nos dois builds. [Fixture](../../tests/fixtures/credit-ledger.mjs)

| Tela | Antes | Depois |
| --- | --- | --- |
| Fatura · 1440 × 900 | [Captura](evidence/etapa-06/fatura-1440-antes.webp) | [Captura](evidence/etapa-06/fatura-1440-depois.webp) |
| Parcelas · 390 × 844 | [Captura](evidence/etapa-06/parcelas-390-antes.webp) | [Captura](evidence/etapa-06/parcelas-390-depois.webp) |
| Configurações financeiras · 390 × 844 | [Captura](evidence/etapa-06/financeiro-390-antes.webp) | [Captura](evidence/etapa-06/financeiro-390-depois.webp) |

## Arquivos

- Faturas, reembolsos e Configurações. [FinanceApp.tsx](../../src/finance/FinanceApp.tsx) · [remaining-screens.css](../../src/finance/remaining-screens.css)
- Resumo de faturas por cartão e cadastros financeiros. [OperationsManager.tsx](../../src/finance/entry-system/ui/OperationsManager.tsx) · [CreditActivity.tsx](../../src/finance/entry-system/credit/CreditActivity.tsx) · [CatalogSettings.tsx](../../src/finance/entry-system/ui/CatalogSettings.tsx)
- Parcelas e recorrências. [InstallmentsWorkspace.tsx](../../src/finance/InstallmentsWorkspace.tsx) · [installments.css](../../src/finance/installments.css)
- A asserção de reembolso continua exigindo o total pendente de R$ 50,00, agora no campo do resumo. [check_reimbursements_browser.py](../../tests/check_reimbursements_browser.py)

## Validação

- TypeScript, build de produção e verificações estáticas passaram.
- No Chromium, as cinco áreas verificadas ficaram dentro da largura disponível nos três temas e nas quatro resoluções solicitadas. A navegação preservou os dados sintéticos byte a byte. As seis auditorias axe-core da versão final da fatura, combinando os três temas com desktop e celular, registraram zero violações nas regras executadas. [Matriz visual](evidence/etapa-06/validacao.json)
- Os testes dirigidos de crédito e reembolsos cobriram cartões independentes, operações, parcelas, recorrências, backup, recarga e vínculos de compra. Os perfis de celular e tablet foram emulados no Chromium. As tabelas largas podem ter rolagem interna.
- Em um perfil móvel descartável, adicionei uma conta sintética, recarreguei a página e comparei todo o ledger. A nova conta e a revisão foram as alterações esperadas. Conferi também Total, Pago e Pendente da fatura sintética e a troca de abas por teclado.
- **46/46 scripts aprovados.** Os 15 scripts Node e os 31 scripts Python passaram. `check_entries_browser.py` passou na primeira execução desta etapa. A auditoria geral registrou zero violações em 39 execuções axe-core, com seis verificações adicionais da fatura no build final.

## Testes manuais

A versão está pronta para revisão manual na branch experimental. Com o build de produção servido localmente, use `/#/fatura`, `/#/parcelas` e `/#/configuracoes/financeiro`. Um perfil descartável com registros de teste permite conferir pagamentos, persistência e troca de temas com dados isolados. Os testes móveis usaram emulação de toque.
