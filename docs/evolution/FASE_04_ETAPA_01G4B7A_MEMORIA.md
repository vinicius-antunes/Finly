# Finly Evolution · 4.1G.4B · Etapa 7A · Medição de memória

Objetivo: entender os 874 MiB medidos na etapa 2 com 40 mil lançamentos antes de qualquer correção. Nenhum código do aplicativo mudou.

## Como foi medido

`FINLY_AUTHORITY_SUITE=import-volume FINLY_IMPORT_MEMORY=1 FINLY_IMPORT_COUNTS=10000,40000 python3 tests/check_financial_authority_browser.py`

O teste roda o mesmo fluxo do Importador no laboratório IndexedDB, uma fase por vez, e mede a memória viva do navegador depois de forçar a coleta de lixo. Cada fase mantém o que a tela também mantém (arquivo interpretado, prévia, confirmação). "Fechar" solta tudo, como ao sair do Importador.

## Resultados (MiB vivos)

| Linhas | Início | Ler e interpretar | Preparar prévia | Confirmar | Desfazer | Fechar |
| --- | --- | --- | --- | --- | --- | --- |
| 1.000 | 1,7 | 5,0 | 9,5 | 10,1 | 10,0 | 2,8 |
| 10.000 | 1,7 | 29,1 | 71,0 | 74,9 | 74,4 | 4,5 |
| 40.000 | 1,7 | 110,9 | 276,1 | 291,8 | 289,3 | 9,4 |

## Conclusões

- Não há vazamento: ao fechar, a memória volta a 9,4 MiB com 40 mil linhas (a base gravada fica maior, o que é esperado).
- Os 874 MiB da etapa 2 eram, na maior parte, lixo temporário ainda não coletado. A memória realmente presa no pico é de cerca de 290 MiB.
- A **prévia** é a fase mais pesada: soma 165 MiB com 40 mil linhas. Ela guarda os registros novos duas vezes (a lista da prévia e uma cópia completa dentro do estado proposto) e ainda gera o JSON da base inteira para conferir o espaço.
- A **interpretação** vem em seguida: 109 MiB, cerca de 2,8 KB por linha, porque cada campo guarda a evidência da célula de origem.
- Confirmar e desfazer quase não somam.

## Alvos sugeridos para a 7B

1. Não copiar de novo os registros que a própria importação acabou de montar ao gerar o estado proposto.
2. Soltar o JSON da base e cópias intermediárias assim que o espaço for conferido.
3. Reduzir o que cada linha interpretada guarda depois que a revisão termina, sem perder a origem exibida na tela.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Medição por fase | 1.000, 10.000 e 40.000 despesas sintéticas | Números por fase, sem mudar o app | Tabela acima | Executado e aprovado |
