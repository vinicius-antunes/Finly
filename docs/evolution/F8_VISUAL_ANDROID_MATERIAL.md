# F8 · Visual Android (Material) (facelift do celular)

Data: 18/12/2026 · Branch: `codex/finly-evolution` · Aprovado por Vinicius ("F8 Material").

## Objetivo

No Android, a barra de abas segue o padrão Material do sistema em vez do vidro do
iPhone, para o Finly não destoar dos outros apps. PC e iPhone não mudam.

## O que mudou

- `src/components/navigation/MobileTabBar.tsx`: ícones dentro de
  `.mobile-tabbar-icon` (onde fica a pílula da aba ativa) e texto "Novo" no "+"
  (`.mobile-tabbar-add-label`, visível só no Android; o nome acessível continua
  "Novo lançamento").
- `src/styles.css` (bloco F8, até 600 px, `html[data-platform="android"]`, detectado
  pela F7 em `src/pwa/platform.ts`):
  - barra sólida de ponta a ponta, encostada embaixo, 80 px + área de gestos
    (`env(safe-area-inset-bottom)`), fundo do `--card` com leve tom do `--primary`;
  - 4 abas (Início, Lançamentos, Cartões, Mais) com pílula 64×32 atrás do ícone ativo;
  - "Novo" como botão flutuante estendido (56 px, cantos 16 px) no canto direito,
    16 px acima da barra;
  - `--tabbar-space` maior no Android, para avisos e rascunho ficarem acima do botão.
- Sem vidro no Android (decisão do Vinicius: Material em vez da refração da Aceternity,
  que pesaria na rolagem).

## Validação

| Verificação | Dados | Esperado | Resultado | Situação |
|---|---|---|---|---|
| `check_pwa_mobile_browser.py` | Fixture sintética | Pixel: barra encostada, "Novo" acima dela; iPhone: barra flutuante com vidro | ok | Aprovado |
| `check_header_alignment.py`, `check_navigation_ux.py`, `check_accessibility.py` | Fixtures | Sem regressão | ok | Aprovado |
| `tests/run.py critical` | Fixtures | Sem regressão | 89/89 | Aprovado |
| Prints 3 temas (Pixel 7) e 320 px (Galaxy S9+) | `buildSeed` | Sem rolagem lateral | ok | Aprovado |

Pendente: conferência num Android real (só emulado aqui).
