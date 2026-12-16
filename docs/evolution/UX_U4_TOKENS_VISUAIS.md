# UX · U4: cores fixas viram tokens de tema (16/12)

Quarta etapa das correções da auditoria de UX (item 10). Mudança visual mínima, conferida em prints de antes e depois.

## O que mudou

| Antes | Agora |
|---|---|
| Fundo escurecido dos diálogos em 4 tons fixos: `#0009` (diálogos gerais), `rgb(0 0 0/.62)` (formulário de lançamento), `.52` (widgets), `bg-black/50` (menu lateral no celular) | Um token `--overlay` por tema: 0,45 no Claro e 0,6 nos escuros |
| Sombras fixas `#0006`, `#0004`, `#0001` no formulário, no seletor de mês e no botão do rascunho | Tokens `--shadow-dialog`, `--shadow-popover` e `--shadow-floating`, mais leves no Claro; `--shadow-xs` no detalhe do formulário |

## Decisões

- Cor dos raios do Dark Aurora (`RaysBackdrop.tsx`) continua fixa: os raios só existem nesse tema.
- Contorno de foco verde do menu no Escuro Padrão: o Vinicius viu os prints e escolheu manter (16/12).
- `text-white` do botão destrutivo e cores do modo impressão ficam como estão.

Arquivos: `theme/tweakcn-tokens.css`, `styles.css`, `entry-system/ui/entry.css`, `dashboard/dashboard.css`, `components/ui/month-picker.css`, `components/ui/sheet.tsx`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| Suíte completa (`run.py all`) | Fixtures permanentes | Todas aprovadas | 110 de 110 | Executado e aprovado |
| Prints antes/depois | `syntheticLedgerState`, formulário de lançamento aberto | Diferença só no tom do fundo e da sombra | Conferido no Claro e no Dark Aurora; menu do Escuro Padrão | Conferido |
