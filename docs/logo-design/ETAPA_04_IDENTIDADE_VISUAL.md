# Finly · Logo Design · Etapa 4 de 5

**3 de dezembro de 2026 · Branch `codex/finly-logo-design`**

![Prancha do kit Intervalo com versões para os três temas, positivo, reverso, composições, favicon, ícones e simulação do README.](kit-final/apresentacoes/identidade-finly.png)

## Kit

| Finalidade | Arquivos |
| --- | --- |
| Símbolo | SVG oficial e variantes preta, branca e dos três temas. [Símbolos](kit-final/simbolos/) |
| Assinaturas | SVG horizontal aprovado, composição vertical e assinatura tipográfica, cada qual com as cinco variantes de cor. [Logotipos](kit-final/logotipos/) |
| Favicon | SVG, ICO com três quadros e PNGs de 16, 32 e 48 px. [Favicons](kit-final/favicons/) |
| Ícones | PNGs transparentes e opacos de 64, 128, 180, 192, 256, 512 e 1024 px. O maskable tem SVG e PNG de 512 px. [Ícones](kit-final/icones/) |
| Aplicações e normas | Prancha com comparação entre temas, abas, app e simulação no GitHub. Manual com paleta, contrastes, geometria, proteção e orientações de uso. [Prancha](kit-final/apresentacoes/identidade-finly.png) · [Manual](kit-final/documentacao/MANUAL.md) |

## Validação

- Apliquei diretamente o `SKILL.md` local, pois a descoberta automática segue sem confirmação. Usei `export_variants.py` para as variantes e `render_png.py` para os PNGs. A folha de `preview_sheet.py` carregou 102 imagens sem falhas em cada esquema do Chromium. A inspeção visual incluiu simulações de aba clara e escura em tamanho real.
- Validei 27 SVGs por estrutura, ausência de recursos externos e igualdade dos caminhos aos originais aplicáveis. Símbolo e assinatura horizontal oficiais são cópias byte a byte da Etapa 3. `svg_audit.py` sinalizou precisão de coordenadas e uma inclinação de 91° em um contorno da assinatura tipográfica. Preservei o contorno aprovado.
- Verifiquei dimensões e canais alfa dos 18 PNGs técnicos e equivalência, quadro a quadro, dos três tamanhos do ICO com os PNGs. Todo o desenho do maskable ficou dentro do círculo seguro central de diâmetro de 80% da tela.
- Os pares sRGB derivados dos tokens mostraram contraste de 12,91:1 no Graphite Green, 10,98:1 no Escuro Padrão e 7,49:1 no Claro. A Plus Jakarta Sans tem atribuição e licença OFL no kit. A skill upstream mantém sua licença MIT. [Etapa 1](ETAPA_01_INSTALACAO.md)
- `python3 tests/check_agent_setup.py` e `python3 tests/check_public_release.py` passaram.

A busca formal de anterioridade da marca ainda não foi realizada. Os ativos estão disponíveis para revisão antes da integração ao programa.
