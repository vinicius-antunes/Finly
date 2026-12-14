# Finly Evolution · AJ-002 e AJ-003 · Movimentação dos widgets

Em **Visão Geral → Personalizar dashboard**, arraste o próprio card a partir de uma área sem controles. O cursor indica quando o card pode ser arrastado e quando está em movimento. Os botões, links, campos, controles focáveis e o redimensionador de canto ficam fora do gesto de arraste. Com o corpo do card em foco, use as setas para mover e Shift + setas para redimensionar. **Salvar alterações** grava a posição e as dimensões para a largura de tela em edição.

`WidgetGrid.tsx` usa os mecanismos existentes do React Grid Layout para arraste, colisões, redimensionamento e persistência. `dashboard.css` mantém o botão de ocultar no canto superior direito após a retirada do ícone de nove pontos. A revisão Unslop conferiu o alinhamento dos cards, o indicador de foco e a instrução de teclado, preservando os espaçamentos e os três temas.

## Validação

Os testes do dashboard, do Seed Data experimental e da medição de desempenho usam o foco no card. Os dados e as fixtures vieram dos cenários sintéticos existentes.

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Arraste por mouse e toque | Layout padrão e galeria do dashboard | Mover pelo card apenas durante a personalização | Cursor, encaixe, movimento e persistência após recarregar conferidos em Chromium | Aprovado |
| Controles e teclado | Widgets de saldo, entradas e reserva | Redimensionar com o canto ou Shift + setas, mover com setas, ocultar e acionar botões | Foco mantido, ação interna abriu Lançamentos e arraste iniciado no botão não moveu o card | Aprovado |
| Temas e responsividade | 1440 × 900, 1366 × 768, 768 × 1024 e 390 × 844 | Suportar os três temas sem rolagem horizontal e respeitar movimento reduzido | 12 combinações passaram. Axe passou em 768 × 1024 no Escuro Padrão e em 390 × 844 no Claro | Aprovado |
| Persistência e integridade | Base sintética e falha de quota simulada | Gravar preferências no layout correspondente e preservar a base financeira | Layouts por largura independentes, edição disponível após falha de quota e estado financeiro idêntico | Aprovado |
| Regressão de desempenho | 1.000 e 10.000 lançamentos | Abrir o editor, mover e redimensionar com os atalhos | Cenário completo passou com uma repetição por volume | Aprovado |
| Seed Data | Build experimental autorizado em localhost e build estável | Preservar o isolamento e o acesso ao widget Porquinho | Isolamento, operações, backup, widget, alertas e nove combinações visuais verificados | Aprovado |

Também passaram `npm run check`, `npm run build`, `npm run test:static`, `check_agent_setup.py`, `check_public_release.py`, o teste do modelo do dashboard e os testes de privacidade e inicialização no navegador. A validação de toque usou Chromium em emulação móvel. Dispositivos físicos, Safari e Firefox ficaram fora dessa rodada.
