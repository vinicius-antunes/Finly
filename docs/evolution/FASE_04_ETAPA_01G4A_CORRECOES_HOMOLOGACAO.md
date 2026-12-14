# Finly Evolution · 4.1G.4A · Correções da homologação manual

## Correções

- O Importador lê a forma de pagamento em campo separado. Em uma compra com cartão identificado, usa o vínculo do cadastro ativo quando a conta está ausente ou quando a identificação corresponde inequivocamente ao próprio cartão. Uma conta divergente ou sem correspondência exige uma decisão individual. A revisão oferece a escolha explícita da conta vinculada ao cartão.
- Os rótulos “Pago” e “Pendente” ficam disponíveis como evidência de origem. Para compras no cartão, a seleção de compra confirmada ou prevista exige evidência própria ou uma escolha explícita. Pagamentos reais de fatura continuam usando a conciliação existente, com vínculo e data efetiva.
- O painel contextual oferece somente ações aplicáveis ao impedimento. A resolução coletiva da situação de compras exige autorização específica, usa prévia e permite desfazer. Parcelas, duplicidades, faturas protegidas e divergências explícitas continuam sujeitas às validações existentes.
- O cálculo de competência e vencimento usa o fechamento e o vencimento cadastrados, pelo motor existente. Divergências entre datas explícitas e calculadas continuam em revisão.
- A análise sem candidatos aptos ainda consulta duplicidades em modo de leitura. A seleção automática acompanha os aptos atuais e preserva as desmarcações manuais. A preparação exige motor ativo e ao menos um candidato selecionado.
- O atalho **Preparar cadastros** abre a ativação existente. O aviso orienta a reler os arquivos após preparar o motor.

## Validação sintética

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Leitura e seleção | 114 linhas, com 67 despesas aptas, 46 compras com “Pago” ou “Pendente” e uma despesa sem data efetiva | Selecionar 67 e deixar 47 para revisão | 67 aptas e 47 bloqueadas | Aprovado |
| Reimportação | O mesmo arquivo após simular a gravação das 67 despesas | Zero aptos e 67 duplicidades comprovadas | Zero aptos, 114 bloqueados e 67 duplicidades comprovadas | Aprovado |
| Consentimento e calendário | 46 compras de 2.500 centavos em 13/10/2026, fechamento dia 25, vencimento dia 5 | Zero alterações sem autorização. Após autorização, somar 115.000 centavos, com competência novembro e vencimento em 05/11, sem liquidações ou pagamentos de fatura | 46 compras confirmadas na simulação, com as datas e o total esperados. Zero saídas de caixa adicionais | Aprovado |
| Conta divergente | Compra confirmada com cartão conhecido e conta de caixa explícita | Bloquear para revisar o vínculo | Compra bloqueada com aviso de conta divergente | Aprovado |
| Motor desativado | Navegador descartável com base sem motor ativo | Abrir a preparação existente e bloquear a prévia vazia | Modal **Preparar cadastros** aberto, com ativação ainda pendente de confirmação | Aprovado |

## Revisão Unslop

Os controles existentes foram mantidos no diálogo. O aviso de seleção vazia explica por que a ação está desabilitada, e o grupo de impedimentos sem ação coletiva orienta a revisão das linhas de origem. A escolha de situação e sua confirmação aparecem juntas somente para compras elegíveis.

## Verificações

TypeScript, builds estável e experimental, verificações estáticas, testes dirigidos de automação, interpretação e integração e as verificações de agentes e publicação passaram. As regressões do Importador no Chromium passaram nos perfis estável e IndexedDB, incluindo concorrência, recibos, reversão e reimportação. O Chromium também cobriu teclado, mobile e os três temas. Os cenários de homologação e seleção foram repetidos sobre os builds finais. O script existente de interpretação também executou sua fixture interna de 40.000 linhas. A matriz dedicada de desempenho e homologação da 4.1G.4B ficou pendente.

## Limites

Os resultados são de fixtures sintéticas e laboratório local. A homologação do deployment HTTPS e os testes de grande volume continuam reservados às etapas seguintes.
