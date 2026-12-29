# Aviso ao fechar um lançamento (29/12/2026)

Pedido do Vinicius: ao clicar no X do lançamento, o aviso tinha três opções e confundia. Ficaram duas.

- O aviso agora é o mesmo do resto do Finly: "Descartar as alterações não salvas?", com **Continuar editando** e **Descartar**.
- "Manter rascunho" saiu porque fazia exatamente o mesmo que o botão de minimizar (–), que continua no topo da janela. Clicar fora da janela também minimiza. Nos três casos o rascunho fica só na memória: fechar ou recarregar o Finly apaga.
- Sem nada preenchido, o X fecha direto. Antes, trocar o tipo (Despesa para Receita, por exemplo) ou a conta única entrar sozinha já contava como alteração. Preencher e apagar também volta a fechar direto.
- Ao cancelar uma confirmação, o foco do teclado volta para o botão de onde ela saiu. Vale para todas as confirmações do app.

Teste: `check_entry_draft_browser.py`.
