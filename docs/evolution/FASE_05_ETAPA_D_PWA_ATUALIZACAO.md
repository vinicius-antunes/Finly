# Fase 5 · Etapa 5D · Atualização segura e armazenamento persistente

> Atualizado em 28/12: o aviso virou uma faixa no topo e a versão nova também entra ao abrir. Veja [AVISO_NOVA_VERSAO.md](AVISO_NOVA_VERSAO.md).

## O que foi entregue

- **Aviso de versão nova** (`src/pwa/UpdateNotice.tsx`, no mesmo estilo dos outros avisos). A versão nova baixa em segundo plano e fica esperando. Aparece "Nova versão disponível · Salve o que estiver editando antes de atualizar" com o botão **Atualizar**.
- **Troca só no clique.** O service worker só assume quando recebe `finly-activate`, enviado pelo botão. A aba que clicou recarrega sozinha. As outras abas abertas mostram "Finly atualizado em outra aba · Recarregar", para duas versões não continuarem trabalhando juntas sem aviso. O cache antigo é apagado quando a versão nova assume.
- **Procura de versão nova:** ao abrir, ao voltar para o app (aba visível de novo) e a cada hora.
- **Armazenamento persistente:** no app instalado, o Finly pede `navigator.storage.persist()`, para o navegador não apagar os dados quando faltar espaço. O pedido só é feito no app instalado, onde nenhum navegador mostra uma pergunta.
- **Diagnóstico:** duas linhas novas, "Abrir sem internet" e "Armazenamento persistente".

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| `check_pwa_update_browser.py` | `entry-ledger`; site copiado e `sw.js` trocado no meio do uso | Duas abas abertas mostram o aviso. Nada muda antes do clique. "Atualizar" recarrega e assume a versão nova. A outra aba pede "Recarregar". Fica só o cache novo, os dados não mudam e o Diagnóstico mostra "Abrir sem internet: Operacional" | Conferido | Executado e aprovado |
| Primeira instalação | Mesmo teste | Sem aviso na primeira visita | Conferido. Um defeito encontrado no próprio teste (a aba que instalou primeiro não recarregava) foi corrigido | Executado e aprovado |
| `check_diagnostics_browser.py` | Fixtures do diagnóstico | Seis linhas "Não verificado" antes de executar; as novas com status válido | Ajustado e aprovado | Executado e aprovado |
| Suíte crítica | Fixtures permanentes | Todas aprovadas | 76 de 77; a falha era a contagem do Diagnóstico, ajustada e repetida | Executado e aprovado |
| Revisão visual | Captura do aviso | Mesmo estilo dos avisos atuais, com botão legível | Conferido | Executado e aprovado |
| Atualização real no celular e no PC | Aparelhos do Vinicius | Aviso ao publicar uma versão nova | Não executado | Dependente de homologação manual (5E) |
