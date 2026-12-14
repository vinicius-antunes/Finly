# Finly Evolution · 4.1G.4B · Etapa 6C · Atalhos na revisão

O botão "Editar candidatos deste problema" abria só a ação do problema escolhido. Para usar a fatura calculada e o agrupamento de parcelas, era preciso ir em "Configurar por origem".

Agora, ao abrir pelos problemas de situação da compra, de competência da fatura ou de parcelamento, a edição coletiva mostra as três ações do cartão juntas: situação da compra, fatura calculada pelo cartão e agrupamento de parcelas. Cada uma continua com a sua confirmação. Os demais problemas continuam abrindo só a própria ação. Sem mudança de layout.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Atalho pelo problema do cartão | Planilha de 185 linhas do usuário (fora do repositório), problema "Confirme a situação da compra no cartão" | Mostrar as três ações do cartão e não mostrar a conta | Situação, fatura e parcelas visíveis; conta oculta | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 66 de 66 | Executado e aprovado |
