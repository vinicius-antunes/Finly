# Finly Evolution · 4.1G.4B · Etapa 6E · Associações mais simples

Pedido do usuário: os blocos Conta, Cartão e Categoria da edição coletiva confundiam. Era preciso escolher a identificação da origem num menu, o destino em outro e clicar em "Adicionar associação" para cada valor.

## O que mudou

- Quando a planilha não informa o campo, aparece um único menu: "Conta para todas as linhas" (ou Cartão, Categoria).
- Quando informa, o Finly lista cada valor encontrado, com "Na planilha" à esquerda e o menu "No Finly" à direita.
- Se o nome da planilha for igual a um cadastro ativo, o menu já vem com ele escolhido. Nada é aplicado sem Revisar e Aplicar.
- Saíram os menus "na origem", "Escolher identificação" e os botões "Adicionar associação" e "Remover associação".
- Como cada valor tem um único menu, não existe mais o conflito de dois destinos para o mesmo valor. A verificação de conflito no motor continua.
- As regras, a prévia com contagens, a memória de associações e o desfazer continuam iguais.

## Resultados

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Associações por valor | `associacoes.csv`: duas contas e duas categorias da origem | Um menu por valor; 2 alterados, 1 ignorado; 4 contagens | Conforme esperado | Executado e aprovado |
| Campo único | 114 linhas sem conta na origem | Menu "Conta para todas as linhas" | Conforme esperado | Executado e aprovado |
| Texto extenso e acessibilidade | Origem com nome longo, três temas, 1440 e 390 px | Quebra de linha sem rolagem horizontal; axe sem violações | Conforme esperado | Executado e aprovado |
| Memória de associações | Origem de caixa fictícia → conta A | Regra salva só após aplicar | Conforme esperado | Executado e aprovado |
| Suíte crítica e laboratório | Fixtures permanentes | Todas aprovadas | 66 de 66; perfil de laboratório aprovado | Executado e aprovado |

O teste antigo de conflito entre dois destinos foi removido da interface porque a nova tela não permite mais esse caso.
