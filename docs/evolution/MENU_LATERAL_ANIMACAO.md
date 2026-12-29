# Animação do menu lateral no PC (29/12/2026)

Relato do Vinicius, com vídeo: ao passar o mouse, o menu parecia quebrado e uma barra de rolagem aparecia no rodapé dele.

- **Causa:** o menu tinha dois desenhos diferentes. Ao abrir, marca, linha e "Seu espaço" surgiam de uma vez e empurravam os itens 162 px para baixo. Eles não cabiam nos 60 px do começo, e o navegador mostrava uma barra de rolagem horizontal de 15 px por alguns quadros. Ao fechar, os ícones iam para o centro da barra ainda larga e voltavam.
- **Correção:** o menu tem o mesmo desenho aberto e fechado, e a largura só o revela. Os itens não mudam de altura, os nomes têm a largura final desde o começo (não aparece mais "Lan...") e surgem com esmaecido.
- **O que muda parado:** fechado, o símbolo do Finly fica no topo e os ícones ficam na altura do menu aberto. Aberto, fica igual.
- **Clique rápido:** abre o item que estava sob o mouse. Antes, os itens desciam e o clique podia abrir outra tela.
- **Janela baixa (até 620 px):** espaços menores, para os sete itens caberem.
- **Sem mudança:** abertura pelo mouse, teclado e Ctrl+B, larguras (60, 240 e 288 px), 220 ms, menu do celular e o conteúdo da página, que continua acompanhando a largura.
- **Movimento reduzido:** abre e fecha de uma vez.

Substitui, em `docs/graphite/SIDEBAR_HOVER.md`, a regra de o cabeçalho não ocupar espaço com o menu fechado.

Teste: `check_sidebar_motion_browser.py`, que mede cada quadro nos 3 temas. Ele falha na versão anterior.

Validação em 29/12: suíte completa 139/139.
