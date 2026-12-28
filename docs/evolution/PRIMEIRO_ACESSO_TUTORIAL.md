# Tutorial de primeiro acesso (28/12)

Pedido do Vinicius: na primeira vez, a pessoa cria uma ou mais contas, um cartão e informa só o dado pessoal necessário. Prévia aprovada antes do código.

## O que mudou

| Antes | Agora |
|---|---|
| A primeira janela só perguntava seis tipos de lembrete | Tutorial: boas-vindas, contas, cartão, renda mensal e resumo. Os lembretes vêm ligados e continuam em Configurações |
| Cartão exigia criar antes uma "Conta de cartão" | O tutorial cria a conta de cartão e o cartão juntos, com o mesmo nome |
| Base vazia oferecia lançamento, planilha e backup | "Primeiros passos" ganhou "Cadastrar contas e cartão", só enquanto a base é nova |

## Regras

- Abre sozinho só em base nova: sem contas, cartões, lançamentos, metas, porquinhos, investimentos ou renda, e sem dados do Finly antigo no navegador. Categorias prontas não contam.
- Quem já tem dados não vê janela nenhuma e recebe os lembretes padrão.
- "Já uso o Finly em outro aparelho" leva à sincronização (onde ela está ligada) ou à restauração de backup, sem cadastrar nada.
- Tudo é gravado uma vez, em "Concluir". Sair antes, com algo preenchido, pede confirmação e não grava nada.
- Uma conta é obrigatória. Cartão, dias, limite e renda são opcionais. Sem os dias, cada compra pede o mês da fatura.
- Compra no dia do fechamento vai para a próxima fatura (mesmo padrão do cadastro).
- Não pede saldo da conta: o Finly não guarda saldo inicial.

Arquivos: `src/finance/first-access/` (`setup.ts`, `FirstAccess.tsx`, `first-access.css`), `FinanceApp.tsx`, `HomeOverview.tsx`, `NotificationDialogs.tsx`, `notifications/Controls.tsx`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_first_access.mjs` | 2 contas, 2 cartões, renda de R$ 2.500,50 | Cadastros válidos, centavos exatos na previsão, base com dados recusada | Conforme esperado | Executado e aprovado |
| `check_first_access_browser.py` (crítica) | Instalação vazia, 390, 360 e 1366 px, um tema em cada | Uma gravação só, erros no lugar, sair sem gravar, não reabre, retorno por Primeiros passos | Conforme esperado | Executado e aprovado |
| Suíte completa (`run.py all`), junto com as categorias prontas | Fixtures permanentes | Todas aprovadas | 131 de 132. `check_financial_authority_browser.py` falha igual em 0f7613b, sem o tutorial | Falha anterior, sem relação |
| `check_notifications_browser.py` | Base com lançamentos | Sem janela inicial e lembretes ligados | Conforme esperado | Executado e aprovado |
| Build com IndexedDB e sincronização | Instalação vazia, 390 px | "Conectar ao outro aparelho" abre a sincronização; tutorial grava e não reabre | Conforme esperado | Conferido em navegador simulado |
