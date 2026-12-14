# Finly Evolution · 4.1G.3C · Interface, segurança e integração

## Fluxo e decisões

Ao ler os arquivos, o Importador reconhece a origem, reaplica preferências locais compatíveis e seleciona os candidatos aptos. O usuário pode revisar as exceções, preparar o impacto dos selecionados e autorizar a gravação. A edição coletiva permanece opcional.

- **Origem.** Arquivo, planilha e região aparecem como escolhas distintas quando afetam conjuntos diferentes de linhas elegíveis. Uma única origem efetiva é selecionada automaticamente.
- **Associações.** É possível configurar vários vínculos de conta, cartão e categoria em uma prévia. Cada regra mostra quantas movimentações alterou. Repetir o mesmo vínculo tem efeito único. Dois destinos para a mesma identificação no mesmo campo bloqueiam a aplicação da prévia.
- **Evidências.** A edição preserva campos comprovados, escolhas manuais e revisões concluídas. Controles de moeda, situação, data efetiva e vínculos aparecem conforme a origem e os campos pendentes. Uma nova escolha de situação ou data efetiva exige renovar a autorização de liquidação. No modo automático, a etapa existente de validação reavalia os aptos após aplicar ou desfazer o rascunho.
- **Memória.** Só as associações efetivamente aplicadas e capturadas com autorização podem ser lembradas para uma origem compatível. Cancelar a prévia descarta a edição. Desfazer restaura o rascunho; o gerenciamento de preferências em Configurações permite desativar ou apagar vínculos já memorizados.
- **Gravação.** O botão de confirmação exige consentimento explícito. O motor existente verifica o token da base e valida o lote na transação IndexedDB.

## Validação sintética

Foram reutilizadas as 114 movimentações da 4.1G.3A e da 4.1G.3B. A variação desta etapa troca identificações de entrada para exercitar vínculos distintos e preserva os valores, datas e naturezas. Uma das duas associações de cartão aponta para uma fatura que já tem pagamentos.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Prévia conjunta | 114 candidatos, oito regras, uma despesa revisada manualmente | Ajustar 67 linhas preservando a edição manual. Contagens por regra de 15, 16, 8, 8, 15, 16, 20 e 0 | 67 linhas alteradas na prévia. Os oito números coincidiram e a despesa revisada manteve sua conta | Aprovado |
| Conflito | Dois destinos para a mesma identificação de conta | Bloquear a prévia até corrigir a regra | Um conflito identificado e zero mudanças aplicáveis | Aprovado |
| Reavaliação financeira | Lote de 114 com 52 movimentações de caixa e oito compras direcionadas a fatura com pagamentos | Selecionar 60 aptos e deixar 54 fora. Manter 110.688 centavos em liquidações de caixa e zero novos pagamentos de fatura | 60 aptos, 54 fora da seleção e oito compras impedidas pela proteção da fatura. Total de liquidações de 110.688 centavos e zero novos pagamentos de fatura | Aprovado |
| Memória autorizada | Reabrir a mesma origem com os vínculos memorizados e uma revisão prévia | Recompor as associações e reproduzir a seleção, preservando a revisão | As associações reproduziram os mesmos 60 aptos e 54 bloqueios. A conta da revisão manual foi preservada | Aprovado |

| Cancelamento e desfazer | 114 despesas sintéticas e lotes menores com múltiplos vínculos | Cancelar sem alterar o rascunho. Desfazer a aplicação conjunta e recalcular as exceções | Cancelamento devolveu o foco à ação de origem. Desfazer voltou de dois aptos para zero e preservou as revisões individuais | Aprovado |
| Importação parcial | Duas despesas em BRL e uma movimentação em EUR | Confirmar só a despesa selecionada, com 1.234 centavos na conta associada | O laboratório manteve a base intacta até a confirmação e registrou uma única despesa com valor e conta esperados. O estável bloqueou a gravação | Aprovado |

As alterações se concentram em `src/finance/importer/integration/bulk.ts`, no assistente e painel de edição coletiva em `src/finance/importer/ui/` e nos testes dirigidos `tests/check_importer_automation.mjs` e `tests/check_importer_ui_browser.py`.

## Revisão Unslop

O diálogo mantém a hierarquia, as superfícies, a tipografia e os tokens do Finly. O campo de seleção mantém o controle nativo de teclado e toque e exibe o valor atual com quebra de linha. O painel usa rótulos curtos, oferece somente os controles aplicáveis e identifica conflitos junto aos campos e na prévia. No Chromium, os nomes extensos ficaram legíveis e os controles funcionaram por teclado e toque em Graphite Green, Escuro Padrão e Claro, a 1440 × 900 e 390 × 844. O axe não detectou violações WCAG AA no painel nos seis cenários verificados.

## Resultado das suítes

- TypeScript, build de produção, verificações estáticas, infraestrutura de agentes e publicação passaram.
- A suíte rápida aprovou 41/41 scripts em 27,4 s. A crítica aprovou 63/63 scripts em 349,4 s, incluindo a regressão Chromium do Importador e os testes de backup e acessibilidade.
- O build experimental e a suíte dirigida no laboratório IndexedDB passaram. O laboratório validou escrita parcial, concorrência, quota, recibos, reversão, reimportação e um lote misto de XLSX, XLS, CSV e OFX.

## Limites

A validação usa o build estável e o laboratório IndexedDB local com dados sintéticos. A homologação HTTPS e as novas medições de grande volume pertencem às etapas seguintes.
