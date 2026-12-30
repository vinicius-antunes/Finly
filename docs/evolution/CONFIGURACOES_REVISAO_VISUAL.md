# Revisão visual de Configurações (30/12/2026)

Oitava etapa da revisão aba por aba e última do menu. Os dados gravados não mudaram.

1. **Topo:** cada seção mostra o próprio nome e o link para voltar. Mês de referência e "Novo lançamento" saíram de Configurações. A busca fica só na página inicial, e os cartões de lá têm duas linhas.
2. **Financeiro:** contagem de contas e cartões ativos, "Referências do mês" com botão "Salvar", e Importador com um botão principal e o resto em lista. "Reativar orientações" saiu: em "Ver orientações" basta desmarcar "Não mostrar novamente".
3. **Aparência:** miniatura de cada tema (cores fixas em `remaining-screens.css`), nome "Dark Aurora" no lugar de "Graphite Green" e chaves de ligar e desligar.
4. **Notificações:** quatro grupos. Dias, percentuais e frequência são escolhidos por toque e cada mudança salva na hora. Valores personalizados antigos continuam aparecendo entre as opções. Pelo menos uma opção fica sempre marcada.
5. **Backup e dados:** Salvar uma cópia, Recuperar meus dados, Comprovantes e espaço, Apagar tudo. "Limpar dados v2" virou "Limpar todos os dados".
6. **Sobre:** versão (lida do `package.json`), onde ficam os dados, licença e link do código.

As ajudas "?" de Planejamentos e do Calendário saíram. Elas ficam só nas Referências do mês.

Testes: `check_settings_search_browser.py` (com auditoria de acessibilidade das 8 seções nos três temas), `check_notifications_browser.py`, `check_settings_help_browser.py`, `check_catalog_settings_browser.py`, `check_navigation_ux.py`, `check_receipts_browser.py` e `check_backup_browser.py`.
