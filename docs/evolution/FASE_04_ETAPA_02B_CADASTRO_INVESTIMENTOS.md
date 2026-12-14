# Fase 4 · Etapa 4.2B · Cadastro de Investimentos

## O que foi entregue

- **Item "Investimentos" na barra lateral**, logo abaixo de Porquinho (`navigation.ts`, ícone `TrendingUp`). A rota é `#/investimentos`.
- **Tela** (`investments/InvestmentsPage.tsx`) no mesmo visual do Porquinho:
  - resumo com "Saldo informado" e "Aplicado líquido";
  - total por produto;
  - lista de investimentos;
  - histórico com aplicações, resgates, estornos e saldos informados.
- **Cadastro** (`InvestmentForm.tsx`):
  - nome, instituição e produto (poupança, CDB, LCI, LCA, Tesouro Selic, IPCA+ e Prefixado, outro);
  - rentabilidade (percentual do CDI, Selic + taxa, IPCA + taxa, prefixado ou regra da poupança);
  - data de início, vencimento, liquidez e imposto;
  - o imposto se ajusta ao produto: isento em poupança, LCI e LCA, tabela regressiva nos demais.
- **Aplicar e resgatar** a partir de uma conta. O resgate pode ter imposto e taxa retidos. Uma prévia mostra quanto sai ou entra na conta e lembra que não conta como receita nem despesa.
- **Saldo do extrato:** guarda o saldo informado pela instituição. Aplicações e resgates registrados depois dele são somados. Sem extrato, o saldo é o valor aplicado.
- **Estorno** de aplicação ou resgate, na data do estorno.
- **Modelo** (`investments/model.ts`): `state.investments` é opcional, então backups antigos continuam válidos. O modelo valida contas, ordem das datas, identificadores únicos (inclusive em relação ao Porquinho), retenções e resgate maior que o saldo.
- **Saldo das contas:** `accountVariation` recebe os investimentos. Aplicar reduz a conta e resgatar devolve o líquido. Receitas e despesas do mês não mudam.
- O backup conta os investimentos e a restauração mostra "Investimentos preservados".

O rendimento estimado ainda não aparece. Ele chega na 4.2C, com indicadores datados.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_investments.mjs` | `credit-ledger` + CDB de 102% do CDI | Aplicação e resgate sem mudar receitas e despesas. Conta com -1.000,00 e +497,00 líquido. Extrato de 1.012,34 prevalece. Estorno, validações e JSON de backup ok | Conferido | Executado e aprovado |
| `check_investments_browser.py` | `entry-ledger` | Item abaixo de Porquinho, cadastro, aplicação, extrato, resgate com IR, recusa acima do saldo, recarga, celular de 390 px sem rolagem lateral | Conferido | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 69 de 69 | Executado e aprovado |
| `check_public_release.py` | Build comum | Instalação vazia | OK | Executado e aprovado |
| Revisão visual (Unslop) | Capturas desktop e celular | Mesmo visual do Porquinho | Conferido. Taxa e imposto zerados deixaram de aparecer, e o resumo ficou mais curto | Executado e aprovado |
