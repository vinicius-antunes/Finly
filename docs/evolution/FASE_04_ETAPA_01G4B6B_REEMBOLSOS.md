# Finly Evolution · 4.1G.4B · Etapa 6B · Reembolsos em planilhas externas

Planilhas de outras ferramentas trazem quem deve parte de uma compra (`reembolso_valor`, `reembolso_pessoa`). O Importador ignorava essas colunas, e uma linha repetida com valor zero, usada só para citar uma 2ª pessoa, ficava bloqueada.

## O que mudou

- Duas colunas novas reconhecidas: **Valor do reembolso** ("reembolso valor", "valor do reembolso", "valor a reembolsar") e **Pessoa do reembolso** ("reembolso pessoa", "quem deve", "devedor", "reembolsado por").
- Nova ação na edição coletiva: **Reembolsos informados na origem → Registrar como a receber**, com confirmação própria.
- Para cada linha com valor e pessoa, a importação cria um reembolso **pendente**, nos mesmos registros que o Finly usa no cadastro manual: o lançamento a receber, o vínculo com a pessoa e o acordo. Em compras no cartão, o reembolso fica ligado à compra, na competência da primeira fatura. Em despesas fora do cartão, fica como reembolso avulso.
- Nada é marcado como recebido e o saldo não muda.
- Uma linha de **valor zero** com reembolso, mesma data, descrição e cartão (ou conta) de uma única linha com valor, passa a ser o reembolso de outra pessoa nessa compra. Ela não cria compra nem lançamento de despesa. Sem essa linha de origem única, nada é ligado e o bloqueio continua.
- A soma dos reembolsos de uma compra não pode passar do valor dela. Se passar, as linhas com reembolso ficam bloqueadas antes de qualquer registro ser montado.
- Desfazer a importação remove os reembolsos, os vínculos e os acordos que ela criou. O histórico de importações mostra o acordo como "Reembolso a receber".

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Colunas reconhecidas | `reembolso_valor;reembolso_pessoa` | Valor e pessoa mapeados | Mapeados | Executado e aprovado |
| Sem autorização | Pizza R$ 300,00 com João R$ 100,00 | Nada muda | Zero alterações | Executado e aprovado |
| Reembolsos ligados à compra | Pizza R$ 300,00 (João R$ 100,00) e linha de valor zero (Maria R$ 50,00) | Uma compra; dois reembolsos pendentes nela; nenhuma compra para a linha zero | 1 compra de 30.000; acordos João 10.000 e Maria 5.000 na mesma compra; 0 recebido | Executado e aprovado |
| Reembolso de despesa no débito | Mercado R$ 80,00 pago, Ana R$ 30,00 | Reembolso avulso; saldo só com a despesa | Acordo avulso de 3.000; conta −8.000 | Executado e aprovado |
| Excesso | Café R$ 20,00 com reembolso de R$ 30,00 | Bloquear | Bloqueado: "Os reembolsos informados excedem o valor da compra." | Executado e aprovado |
| Linha zero sem compra de origem | Bolo R$ 0,00 com Maria R$ 15,00 | Não ligar | Nada ligado; continua bloqueada | Executado e aprovado |
| Desfazer | Lote da Pizza e do Mercado | Remover tudo | Operações, vínculos, acordos e compras zerados | Executado e aprovado |
| Planilha de 185 linhas do usuário (fora do repositório) | Jantar aniversário R$ 360,00 com João R$ 120,00 e linha zero com Maria R$ 90,00 | 185 aptos no motor; dois reembolsos pendentes na compra | Motor (data 13/12): 185 aptos; João 12.000 e Maria 9.000 na compra do Jantar, competência 2026-10; desfazer removeu tudo. Navegador (relógio 25/12, sem marcar as datas futuras como pendentes): 183 aptos e 2 bloqueados | Executado e aprovado |
| Suítes | quick, critical, perfil de laboratório, volumes da edição coletiva | Todas aprovadas | critical 66/66, laboratório e volumes aprovados | Executado e aprovado |

Teste permanente: cenário 7 de `tests/check_importer_nonstandard.mjs`.

## Limitações

- Reembolso recebido continua sendo registrado pelo fluxo próprio, vinculando o recebimento ao reembolso existente.
- A pessoa é identificada pelo nome escrito na planilha. Nomes escritos de formas diferentes viram pessoas diferentes.

## Revisão visual (Unslop)

Um seletor e uma confirmação a mais na edição coletiva, nos componentes existentes, visíveis só quando a origem traz reembolsos.
