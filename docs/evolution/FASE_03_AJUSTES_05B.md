# Fase 3 · Ajustes adicionais · Subetapa 5B · AJ-008

## Aparência e privacidade

- As prévias de Graphite Green, Escuro Padrão e Claro usam os tokens dos próprios temas. A escolha do tema continua na chave `finly-react-theme`, com a leitura das preferências anteriores preservada.
- A chave local `finly-react-appearance` guarda as escolhas de Light Rays, hover do menu lateral e animações. Os padrões mantêm os efeitos e o hover ativos. Desativar o hover preserva a expansão pelo atalho e pelo foco de teclado, além do menu móvel acionado pelo botão.
- A redução de movimento vale quando selecionada no Finly ou solicitada pelo sistema. Ela reduz as transições, os efeitos de ponteiro e as animações dos gráficos. Com Light Rays ativos, o Graphite Green usa iluminação estática quando o movimento está reduzido, a tela é pequena ou o navegador sinaliza economia de dados.
- A aba Privacidade usa o mesmo estado do botão no cabeçalho e a mesma preferência local existente. Ela explica o escopo visual do modo. Os controles existentes de revelação individual continuam disponíveis.

## Busca

A busca indexa apenas títulos e rótulos de opções da interface e suas descrições e palavras-chave. O catálogo estático é carregado ao entrar em Configurações. Os resultados mostram a subaba e ignoram caixa e acentuação.

Enter abre o primeiro resultado. Tab e as setas permitem percorrer as opções. Escape e **Limpar busca** esvaziam o campo. Ao escolher um resultado, o Finly abre as seções necessárias e posiciona o foco. Opções condicionais levam ao controle que permite habilitá-las. A ação de busca preserva as rotas das subabas e o caminho **Ver cartão** vindo do Calendário.

## Arquivos e revisão Unslop

- Preferências e tokens em `src/theme/`, com integração na sidebar, Light Rays, Magic Card e gráficos.
- Busca, catálogo de opções e foco em `src/finance/settings/`, com marcadores nos formulários e nas seções existentes.
- Controles em `FinanceApp.tsx` e estilos em `remaining-screens.css` e `styles.css`.
- Testes novos em `check_settings_search.mjs` e `check_settings_search_browser.py`. O teste da etapa 5A passou a verificar a nova opção real de privacidade.

A revisão verificou as três amostras de cor, a legibilidade dos resultados, os rótulos das preferências, os indicadores de foco e a centralização dos controles. A busca usa um único comando de limpeza. Foram mantidos os painéis, a tipografia e a estrutura das subabas.

## Validação

- Os testes rápidos passaram em 26/26 scripts, incluindo TypeScript. Build de produção e scaffold passaram. A busca é distribuída em um chunk separado carregado sob demanda.
- O Chromium verificou seleção e persistência dos temas, Light Rays estático e animado conforme as preferências, hover, controle manual da sidebar, reação à preferência de movimento do sistema, privacidade e revelação individual, expansão de seções e foco pela busca, ausência de resultados e limpeza. A verificação com axe passou nos três temas em 1440, 768 e 390 px. O drawer também foi testado com toque.
- Os testes dirigidos cobriram o catálogo de contas, cartões e categorias, o Calendário e seu acesso ao cartão de origem, modo privacidade, navegação, widgets e backup avançado. O teste de configurações confirmou que as operações realizadas mantiveram `finly-v2` intacto.
- As falhas preexistentes fora desse recorte, registradas nas subetapas anteriores, continuam documentadas.
