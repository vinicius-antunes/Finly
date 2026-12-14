# Finly Evolution · 4.1E · Histórico, reversão e aprendizado local

## Uso

Em **Configurações → Financeiro → Importador Inteligente**, **Histórico de importações** mostra horário local, sessão, arquivos, movimentações e situação. A busca aceita sessão ou data. Os filtros usam o mês registrado e o estado do lote. Os detalhes mostram registros criados, vínculos anteriores e o total ignorado. Lotes antigos exibem somente os períodos, arquivos e linhas que seus metadados comprovam.

**Modelos e aprendizado** organiza as preferências do navegador. Crie um modelo no mapeamento de uma tabela com cabeçalhos e aplique-o explicitamente em uma tabela compatível. Os modelos registram colunas relativas à região, formato de data e separador. O gerenciador permite editar os campos, o nome da instituição e as sugestões de conta, cartão e categoria. A comparação usa os cabeçalhos da origem, considerando sua estrutura e posição relativa. Se o modelo especificar uma instituição e a tabela informar outra, a aplicação fica bloqueada.

O aprendizado começa desativado. Ele só guarda uma regra quando o usuário corrige uma conta, cartão ou categoria, confere a linha e escolhe aprender com a correção. A regra usa um hash da descrição normalizada e do contexto de origem. O usuário pode editar as sugestões, desativar uma regra, desligar o aprendizado ou excluir regras e modelos. O botão da revisão propõe valores para conferência, priorizando o modelo aplicado sobre a regra aprendida. Campos já editados mantêm prioridade. Os níveis de confiança e as validações originais continuam valendo.

## Reversão e integridade

O histórico financeiro versão 2 guarda a sessão, os alvos criados e vinculados, períodos e uma impressão SHA-256 do estado dos registros e grupos financeiros afetados após a importação. O hash é uma evidência de igualdade na própria base. Os backups com histórico versão 1 continuam válidos e seus lotes permanecem sem evidência suficiente para reversão.

A prévia confere o mesmo conjunto de registros, pagamentos, liquidações e faturas. Depois verifica se a remoção deixaria dependências em lançamentos, parcelas, reembolsos, planejamentos, comprovantes ou outros módulos. Somente IDs comprovadamente criados são removidos. Faturas anteriores permanecem com seus vínculos originais. Mudanças posteriores nos registros ou grupos financeiros afetados bloqueiam a operação. Alterações em registros independentes ficam preservadas.

O Finly apresenta o impacto calculado pelo motor existente. A confirmação exige autorização explícita e revalida o lote no token do IndexedDB. Histórico e alterações financeiras são gravados atomicamente. Falha de quota mantém a base anterior, prévia obsoleta exige nova preparação e uma resposta incerta usa a recuperação de recibo. A deduplicação ignora a proveniência desfeita e continua comparando os registros restantes. No ambiente estável, o histórico fica disponível para consulta. A gravação permanece limitada ao laboratório autorizado.

Modelos e regras ficam nas preferências isoladas do perfil local. O histórico e a reversão viajam nos backups financeiros. As preferências ficam neste navegador, fora dos backups. O modelo guarda a geometria da tabela e o hash dos cabeçalhos. As regras guardam somente chaves de correspondência, rótulos e IDs internos da aplicação.

## Revisão Unslop e validação

A revisão preservou a navegação e concentrou os controles no painel existente do Importador. Foram reutilizados o diálogo do Finly, os filtros, a tabela e a prévia de impacto. A interface distingue lote antigo, reversão concluída e operação indisponível. A edição de modelos mantém o mapeamento recolhido até ser solicitado.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Reversão e reimportação | Despesa de R$ 12,34 em 2026-11 | Impacto de −R$ 12,34, ledger original e uma linha após reimportar | Valor, ID da sessão, mês, registro único e histórico de reversão verificados no IndexedDB | Aprovado |
| Concorrência, quota e recuperação | Duas abas, quota simulada e resposta interrompida após o commit | Uma reversão vencedora, nenhuma gravação na falha de quota e recuperação sem repetir | Prévia perdedora rejeitada. Após recarregar, o recibo confirmou a reversão interrompida com uma única gravação | Aprovado |
| Faturas e dependências | Compra de R$ 200,01, pagamento de R$ 40, reembolso parcial, transferência, planejamento e comprovante | Preservar vínculos anteriores e impedir remoção insegura | Conferidos em centavos. Pagamento posterior, alteração da compra, planejamento e comprovante bloquearam o desfazer | Aprovado |
| Compatibilidade dos backups | Histórico versão 1 e lote desfeito | Abrir backup antigo, bloquear sua reversão e preservar o histórico novo | JSON, ZIP e `.finly` reabriram com estado equivalente | Aprovado |
| Modelos e aprendizado | Extrato e correção de conta sintéticos | Sugerir somente após autorização, validar cabeçalhos e contexto, manter edição e exclusão | Validação lógica e fluxo no navegador executados | Aprovado |

- TypeScript, build estável, builds experimentais com e sem autoridade, verificações estáticas e a suíte rápida (38/38) passaram. `npm audit --omit=dev` registrou zero vulnerabilidades.
- `npm run test:critical` aprovou 60/60 scripts e as duas verificações de preparação. A recuperação de recibo da reversão também passou em um ensaio dirigido no laboratório.
- A regressão da autoridade IndexedDB passou com cópia de backup, migração de esquema, comprovantes, conflitos, falhas e recuperação. Seed Data passou no build estável e no experimental. A regressão de personalização confirmou AJ-002 e AJ-003.
- O axe não encontrou violações nos diálogos de histórico e preferências no Chromium, nos três temas, em 1440 × 900 e 390 × 844. Escape devolveu o foco aos acionadores. Leitores de tela e outros navegadores ficaram fora da validação desta etapa.

A reversão bloqueia lotes antigos, compras ou liquidações que mudaram e alterações que deixariam vínculos pendentes. Modelos exigem cabeçalhos reconhecíveis. O aprendizado usa correspondências exatas de texto normalizado e contexto, com revisão humana. A implantação hospedada não foi usada para gravar dados nesta etapa.
