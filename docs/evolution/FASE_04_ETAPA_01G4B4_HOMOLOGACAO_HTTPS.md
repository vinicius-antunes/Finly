# Finly Evolution · 4.1G.4B · Etapa 4 · Homologação HTTPS

Laboratório: `https://finly-lab-indexeddb.pages.dev`. Use somente dados fictícios.

## Parte automatizada (13/12/2026)

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Versão publicada | `build-info.json` do laboratório | Commit da etapa 2 ou posterior, branch `codex/finly-evolution`, modo experimental | `dea16663d925…`, branch e modo corretos, build de 13/12 03:34 UTC. O commit seguinte (`0238989`) só mudou testes e documentação; o código servido é o mesmo | Aprovado |
| Roteiro hospedado em loopback (`experimental_hosted_authority_browser.py`) | Build de laboratório sem Seed em `127.0.0.1:4174`, alias `localhost:4174` | Inicialização vazia, isolamento, IndexedDB indisponível sem fallback, backup, confirmação, reversão e reimportação | Todos aprovados no commit `0238989` | Aprovado |
| Roteiro contra o deployment real | Mesmo roteiro com `--origin https://finly-lab-indexeddb.pages.dev` | Igual ao anterior | Não executado: o ambiente de testes não alcança o domínio do laboratório | Não executado |
| Cabeçalhos (CSP) no deployment real | Leitura de `/` | CSP presente | Não executado: o navegador usado não permitiu ler os cabeçalhos | Não executado |

## Parte manual (para o usuário)

Antes de começar: abra o laboratório em uma janela anônima ou em um perfil do navegador sem uso, para começar com a base vazia. Tenha em mãos `Finly_Lab_Cadastros_Teste.json` e **um** dos arquivos `Finly_importacao.xlsx` ou `.csv`.

Anote em cada item: OK, Falhou (com print) ou Não testado.

### A. Abertura e versão

1. Abra `https://finly-lab-indexeddb.pages.dev/build-info.json`. **Esperado:** `commit` começando com `dea1666` ou mais novo e `branch` `codex/finly-evolution`.
2. Abra o laboratório. **Esperado:** Visão Geral zerada, sem dados fictícios automáticos.
3. Troque os três temas em Configurações. **Esperado:** layout igual ao de antes, sem textos cortados.

### B. Cadastros

4. Configurações → Backup → Importar o `Finly_Lab_Cadastros_Teste.json`. **Esperado:** prévia mostra os cadastros e nenhum lançamento; restauração conclui.
5. Confira em Configurações: conta corrente, cartão principal (limite R$ 5.000, fecha dia 25, vence dia 5) e as categorias. **Esperado:** tudo como no arquivo.
6. Abra uma categoria usada em compras no cartão. **Esperado:** ela vale para "Cartão" além de "Despesa". Se não valer, anote: as compras no cartão com essa categoria vão ficar com pendência de categoria.

### C. Importação dos 114 lançamentos

7. Lançamentos → Importar → selecione o arquivo → Ler arquivos. **Esperado:** 114 candidatos reconhecidos, motor financeiro ativo (sem aviso de Preparar cadastros).
8. Anote as contagens de aptos, com ressalvas e bloqueados, e quantos ficaram selecionados. **Esperado:** selecionados igual a aptos.
9. Use a edição coletiva para moeda BRL e datas efetivas, como no primeiro teste. **Esperado:** prévia com contagens, botão Desfazer funcionando.
10. Nas compras no cartão, use a ação coletiva de situação da compra (confirmada). **Esperado:** pede autorização, mostra prévia, não cria pagamento de fatura.
11. Abra a compra "Combustível" (R$ 87,17, 09/07/2026). **Esperado:** cartão principal, conta vinculada do cartão, fatura com vencimento em 05/08/2026.
12. Prepare o impacto financeiro. **Esperado:** nenhuma saída de caixa para compras no cartão; totais por mês coerentes com a planilha.
13. Autorize e confirme. **Esperado:** "Importação confirmada" com a quantidade de linhas importadas.

### D. Conferência dos valores

14. Em Lançamentos, dezembro/2026, anote receitas recebidas, despesas totais, pagas e pendentes. Compare com a soma da planilha para o mesmo mês.
15. Confira a fatura de agosto/2026 do cartão. **Esperado:** inclui a compra de combustível; nenhum pagamento de fatura criado pela importação.
16. Confira o saldo da conta corrente. **Esperado:** só receitas e despesas pagas fora do cartão alteram o saldo.

### E. Persistência, abas e reimportação

17. Recarregue a página (F5). **Esperado:** tudo continua igual.
18. Abra o laboratório em uma segunda aba. Cadastre uma despesa manual de R$ 1,00 na aba 1. **Esperado:** a aba 2 mostra a despesa sem recarregar ou após recarregar, sem duplicar.
19. Na aba 2, tente editar algo que a aba 1 acabou de alterar. **Esperado:** aviso de que a base mudou, sem sobrescrever.
20. Importe o mesmo arquivo de novo. **Esperado:** os lançamentos já importados aparecem como duplicidade comprovada; nada é gravado de novo.

### F. Reversão

21. Configurações → botão **Histórico de importações** → desfaça a importação do passo 13. **Esperado:** prévia da reversão, confirmação, e os valores voltam ao que eram antes da importação (a despesa manual do passo 18 continua).
22. Importe outra vez. **Esperado:** volta a aceitar, porque a importação anterior foi desfeita.

### G. Backups

23. Exportar backup JSON. **Esperado:** arquivo `.json` (a base é pequena).
24. Em Configurações → Backup, use **Conferir backup completo** para baixar o ZIP e o **Backup criptografado por senha** para o `.finly`.
25. Abra uma janela anônima nova no laboratório e restaure o ZIP. **Esperado:** mesmos lançamentos, contas e totais. Repita com o `.finly` e a senha.

### H. Celular

26. Abra o laboratório no celular e repita os passos 2, 7 e 17. **Esperado:** abre, lê o arquivo e mantém os dados após recarregar.

## Resultado da parte manual

Pendente. Registrar aqui as anotações do usuário.
