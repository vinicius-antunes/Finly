# Importador nos Investimentos · Etapa 9E · Validação

## Roteiro manual no lab (Vinicius)

Endereço: `finly-lab-indexeddb.pages.dev`. Planilha sintética: `tests/fixtures/importador-investimentos.csv` (3 linhas: aplicação R$ 300,00, resgate R$ 100,00 e uma despesa comum de R$ 45,90).

| Passo | O que fazer | Resultado esperado |
|---|---|---|
| 1 | Em Investimentos, crie um CDB com início em 01/12/2026 ou antes | Aparece na lista com saldo R$ 0,00 |
| 2 | Importe a planilha. Em "Configurar por origem", associe "Conta Teste" a uma conta sua do lab | As duas primeiras linhas aparecem como "Aplicação ou resgate" |
| 3 | Abra a linha do resgate antes de escolher o investimento | Pede "Escolha o investimento"; "Aplicação ou resgate" já vem como Resgate |
| 4 | Use a ação coletiva "Investimento" e escolha o CDB | As duas linhas recebem o CDB |
| 5 | Prepare o impacto | Mostra "Investimentos: +R$ 200,00"; a despesa de R$ 45,90 é a única despesa |
| 6 | Confirme a importação e abra Investimentos | CDB com aplicação R$ 300,00 e resgate R$ 100,00; saldo R$ 200,00 |
| 7 | Importe a mesma planilha de novo | As linhas aparecem como "Duplicidade comprovada" |
| 8 | Em Histórico de importações, desfaça a importação | CDB volta a R$ 0,00; conta e despesas voltam ao que eram |
| 9 (opcional) | Importe de novo, registre um saldo do extrato no CDB e tente desfazer | Desfazer recusado, com o nome do CDB e o motivo |

## Testes automatizados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Suíte completa (`tests/run.py all`) | Fixtures permanentes | Todas aprovadas | 107 de 107 (antes da correção abaixo) | Executado e aprovado |
| Suíte crítica depois da correção | Fixtures permanentes | Todas aprovadas | 79 de 79 | Executado e aprovado |
| Planilha do roteiro (`check_importer_investments.mjs`) | `tests/fixtures/importador-investimentos.csv` | Investimentos +R$ 200,00 e despesa R$ 45,90, apta | Aprovado | Executado e aprovado |
| `check_importer_investments.mjs` | CSV de 5 linhas, CDB com saldo | Revisão, gravação, duplicidade, desfazer e bloqueios | Aprovado | Executado e aprovado |
| Roteiro manual acima | Planilha sintética | Tabela acima | Homologado pelo Vinicius no lab em 15/12: impacto, confirmar (CDB com aplicação R$ 300, resgate R$ 100, saldo R$ 200), duplicidade e desfazer corretos | Executado e aprovado (manual) |

## Defeito encontrado e corrigido

Ao montar o roteiro, a conferência do resgate olhava só o saldo informado do investimento. Num investimento novo, um resgate logo depois de uma aplicação do mesmo arquivo era bloqueado sem motivo. A conferência agora roda sobre o arquivo inteiro, em ordem de data, contando as aplicações (`investmentBatchProblems`). O caso ficou coberto no teste "mesmo arquivo".

## Resumo 9A a 9E

| Etapa | Entrega | Commit |
|---|---|---|
| 9A | Diagnóstico (só leitura) | 408ec2f |
| 9B | Revisão: tipo "Aplicação ou resgate", campo Investimento, ação coletiva, bloqueios | f34d771 |
| 9C | Gravação no investimento, histórico v3, prévia, duplicidade | 809d4a0 |
| 9D | Desfazer que devolve o investimento ao estado anterior | bd23997 |
| 9E | Suíte completa e roteiro manual | este commit |
