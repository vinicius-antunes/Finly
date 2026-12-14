# Fase 4 · Etapa 4.2E · Integração e validação dos Investimentos

## O que foi entregue

- **Visão geral:** o cartão "Reserva protegida" mostra "Investimentos: R$ X" ao lado de "Cofrinhos" quando há investimento cadastrado. O valor é o saldo informado (último extrato mais as movimentações posteriores), o mesmo da tela Investimentos. Não muda o layout: é uma linha dentro do cartão que já existia. O "Saldo atual registrado" já descontava a aplicação da conta desde a 4.2B.
- **Importador:** linhas como "Aplicação CDB", "Resgate Tesouro Selic", "Aplic automática" e "Resgate poupança" ficam sem natureza, com o motivo "Aplicação ou resgate de investimento não é receita nem despesa. Registre em Investimentos." Isso vale mesmo quando a planilha diz "despesa" ou "receita". Se alguém escolher receita, despesa ou cartão na revisão, a linha é recusada. Transferência entre contas continua permitida. Textos parecidos que não são investimento, como "Resgate de pontos" e "Aplicativo de transporte", seguem como antes.
- **Backups:** a restauração em JSON devolve os investimentos iguais e recusa um movimento adulterado. O ZIP usa o mesmo `backup.json`. A tela de restauração já mostrava "Investimentos preservados" desde a 4.2B.

## O que ficou para depois

Criar a aplicação ou o resgate direto pelo Importador, já vinculado a um investimento e com desfazer. Isso mexe no histórico e na reversão de importações, então fica como melhoria separada, com o seu ok.

## Validação final da 4.2

| Etapa | Entrega | Commit |
| --- | --- | --- |
| 4.2A | Diagnóstico e modelo | f54a102 |
| 4.2B | Cadastro, aplicação, resgate e saldo do extrato | 0fe9b35 |
| 4.2C | Rendimento estimado com IR, IOF e custódia | c2948b7 |
| 4.2D | Simulador comparando os produtos | 45ea9b2 |
| 4.2E | Visão geral, Importador e backups | este commit |

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_investments_integration.mjs` | `credit-ledger` + CSV de 4 linhas | Visão geral com R$ 1.512,34 e caixa -R$ 1.500,00 sem nova despesa; backup JSON igual e adulteração recusada; aplicação e resgate sem natureza, recusados como receita ou despesa; "Resgate de pontos" e "Lâmpadas" normais | Conferido | Executado e aprovado |
| `check_investments_browser.py` | `entry-ledger` + respostas SGS interceptadas | "Investimentos: R$ 512,34" na Visão geral | Conferido | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 72 de 72 | Executado e aprovado |
| `check_public_release.py`, `test:static`, `check_agent_setup.py` | Build público | OK | OK | Executado e aprovado |
| Consulta real ao Banco Central | Rede | O proxy deste ambiente bloqueia `api.bcb.gov.br` | Não executado | Dependente de homologação manual |
| Uso no laboratório com dados próprios | Navegador do Vinicius | Cadastro, simulador e Visão geral | Não executado | Dependente de homologação manual |
