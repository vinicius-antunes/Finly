# F7 · Liquid Glass no iPhone (facelift do celular)

Data: 18/12/2026 · Branch: `codex/finly-evolution` · Aprovado por Vinicius ("ok F7").

## Objetivo

Dar ao iPhone/iPad o visual de vidro translúcido (estilo Liquid Glass) na barra de
abas de baixo, no topo e nas janelas, sem mudar cores, temas ou o PC.

## O que mudou

- `src/pwa/platform.ts` (novo): `detectPlatform()` identifica iOS (inclusive iPadOS,
  que se apresenta como Mac com toque), Android ou outro, só localmente pelo user
  agent. `applyPlatform()` grava em `<html data-platform>`; chamado em `src/main.tsx`.
  A F8 (Android) reaproveita o mesmo atributo.
- `src/styles.css` (bloco F7, só até 600 px e só com `data-platform="ios"`):
  - barra de baixo, topo e janelas (`.finance-dialog`, `.entry-dialog`) com
    `backdrop-filter: blur(22px) saturate(180%)`, fundo do `--card` translúcido
    (58% na barra e topo, 82% nas janelas, para manter a leitura dos formulários),
    borda clara fina e brilho interno;
  - o topo (`.workspace-top`) fica fixo ao rolar, com respiro para a área do relógio
    (`env(safe-area-inset-top)`);
  - tema Claro com fundo um pouco mais opaco e brilho branco;
  - sem suporte a `backdrop-filter` ou com "reduzir transparência" tudo fica sólido.

## Referência

Vinicius indicou o componente Liquid Glass da Aceternity UI. A própria página diz
que a refração (filtro SVG como backdrop-filter) só funciona em navegadores
Chromium; Safari e Firefox mostram vidro fosco, e com "reduzir transparência" fica
opaco. Como o alvo é o iPhone (Safari/WebKit), a F7 segue o mesmo caminho do
componente nesse navegador: vidro fosco com CSS puro, sem dependência nova.

## Validação

| Verificação | Dados | Esperado | Resultado | Situação |
|---|---|---|---|---|
| `check_pwa_mobile_browser.py` | Fixture sintética | iPhone com vidro e topo fixo; Pixel sem vidro | ok | Aprovado |
| `check_header_alignment.py`, `check_accessibility.py`, `check_navigation_ux.py` | Fixtures | Sem regressão | ok | Aprovado |
| `tests/run.py critical` | Fixtures | Sem regressão | 89/89 | Aprovado |
| Prints 3 temas (iPhone 13 emulado) | `buildSeed` | Texto legível sob o vidro | ok | Aprovado |

Pendente: conferência no iPhone real (o navegador emulado não reproduz 100% o
desfoque do Safari).

## F7.1 · Vidro mais líquido (pedido do Vinicius: "tem como deixar mais liquido?")

- Fundo mais transparente (34% do `--card`; 46% no Claro) e desfoque menor (14 px)
  com mais saturação, para o conteúdo aparecer mais através do vidro.
- Borda de lente (brilho interno em cima, sombra embaixo), reflexo de luz na barra,
  aba ativa como gota de vidro e "+" com acabamento brilhante.
- Janelas mantêm o vidro mais opaco (82%) para leitura dos formulários.
- Validação: `check_pwa_mobile_browser.py` e `check_header_alignment.py` ok; prints nos 3 temas.
