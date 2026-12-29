# Porquinho dentro de Investimentos (29/12/2026)

Pedido do Vinicius: levar o Porquinho para Investimentos com uma tela mais intuitiva, tendo o porquinho do Inter como referência. Prévia aprovada antes do código.

- **Investimentos** tem duas abas: **Porquinhos** (abre primeiro) e **Aplicações** (a tela anterior). O item Porquinho saiu do menu e da página "Mais". `#/porquinho` e `#/investimentos` continuam valendo.
- **Tela:** lista e detalhe lado a lado no PC; no celular, um de cada vez. Guardar, Resgatar e Atualizar saldo ficam à vista. O restante (histórico com gráfico e estorno, destinar a metas, remuneração, conciliação, arquivar) fica em "Mais opções", com os formulários de antes. O CDI foi para "Simular e comparar".
- **Criar** tem 3 passos: para quê, quanto e onde. Com valor, cria também a meta em Planejamentos.
- **Desfazer** no aviso restaura porquinhos e metas ao ponto anterior. É recusado se algum deles mudou depois.

## Regras dos dados

- `Porquinho.goalId`: o saldo inteiro conta para a meta. Não convive com `allocations` (destinação parcial), para o mesmo dinheiro não contar duas vezes. `Porquinho.icon` é só visual. Os dois são opcionais; bases antigas não mudam.
- **Cofrinho da meta** só reserva no Finly, sem tirar da conta. Nada é convertido sozinho. "Trazer" ou "Levar para um porquinho" zera o cofrinho e cria o porquinho na mesma gravação (comando `bring`). Se o dinheiro ainda está na conta, entra como depósito e a conta diminui; se já está fora, vira saldo inicial.
- O movimento que zera o cofrinho guarda `porquinhoId` e `postingId`. Ele não pode ser estornado em Planejamentos e não altera a "Disponibilidade livre" dos meses.
- Guardar ou resgatar em porquinho com meta entra na alocação do mês, como o cofrinho já entrava, e abate a contribuição planejada.
- Para comprar com dinheiro que está no porquinho, resgate antes: a compra da meta continua usando só o cofrinho.
- A Visão geral mostra o total dos porquinhos em "Reserva protegida", quando houver algum.

Testes: `check_porquinho_goals.mjs` (regras) e `check_porquinho_browser.py` (telas, 3 temas e 3 larguras).

Validação em 29/12: `run.py all` com 133/136. As 3 falhas (`check_finance_browser`, `check_navigation_ux`, `check_settings_help_browser`) foram por tempo de espera com a máquina cheia e passaram em execução isolada.

Observação, já existente antes desta mudança: com o menu do PC recolhido, passar o mouse expande o menu e desloca os itens para baixo, então um clique rápido no ícone pode abrir outra tela. Corrigido em [animação do menu lateral](MENU_LATERAL_ANIMACAO.md).

Ajuste após o teste no lab (29/12): o contorno de foco dos campos aparecia cortado porque o formulário corta o que passa da borda. O respiro foi para dentro do formulário e o contorno encosta no campo. Em tela baixa, o formulário agora rola; antes, o conteúdo de baixo ficava sem acesso por rolagem.
