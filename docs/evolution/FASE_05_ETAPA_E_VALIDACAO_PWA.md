# Fase 5 · Etapa 5E · Validação final da PWA

## Roteiro manual (Vinicius)

Use o Finly Lab (`finly-lab-indexeddb.pages.dev`) antes do PR. Depois do merge, repita os passos 1 a 3 no `finly-app.pages.dev`.

| Passo | iPhone (Safari) | Android (Chrome) | PC (Chrome ou Edge) | Resultado esperado |
| --- | --- | --- | --- | --- |
| 1. Instalar | Compartilhar → "Adicionar à Tela de Início" | Menu ⋮ → "Instalar app" | Ícone de instalar na barra de endereço | Ícone verde do Finly e nome "Finly Lab" (no estável, "Finly") |
| 2. Abrir instalado | Tocar no ícone | Tocar no ícone | Abrir pelo menu Iniciar ou pela área de trabalho | Abre em tela cheia, sem a barra do navegador |
| 3. Dados | Restaurar um backup (no iPhone, o app instalado tem base própria, separada do Safari) | Os dados do navegador já aparecem | Os dados do navegador já aparecem | Lançamentos e totais iguais aos do backup |
| 4. Sem internet | Modo avião → fechar e abrir o app | Modo avião → fechar e abrir | Desligar o Wi-Fi → recarregar | Abre normalmente; Investimentos mostra "Estimativa indisponível" |
| 5. Diagnóstico | Configurações → Sobre → Diagnóstico → Executar verificações | Igual | Igual | "Abrir sem internet: Operacional"; "Armazenamento persistente" informado |
| 6. Atualização | Ao publicar uma versão nova, fechar e abrir o app | Igual | Voltar para a janela | Aparece "Nova versão disponível · Atualizar"; nada muda antes do clique |
| 7. Duas janelas (PC) | — | — | Abrir duas janelas e atualizar em uma | A outra mostra "Finly atualizado em outra aba · Recarregar" |

## Limitações conhecidas

- **iPhone:** o app instalado guarda os dados separados do Safari. O iOS pode apagar dados de sites que ficam semanas sem uso. Por isso o pedido de armazenamento persistente e os backups continuam importantes.
- **Primeira visita:** sem internet, o app só abre depois de ter sido aberto uma vez com internet.
- **Indicadores do Banco Central:** sem internet, mostram a última cotação guardada ou "indisponível". Nunca inventam valor.

## Resumo da Fase 5

| Etapa | Entrega | Commit |
| --- | --- | --- |
| 5A | Diagnóstico | cb936bb |
| 5B | Instalável: manifesto, ícones, iPhone, `manifest-src` | b59c028 |
| 5C | Abre sem internet: service worker gerado no build | ec44799 |
| 5D | Atualização só no clique e armazenamento persistente | 5e0aa0c |
| 5E | Validação final e roteiro manual | este commit |

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Suíte completa (`tests/run.py all`) | Todas as fixtures | Todas aprovadas, com o service worker ativo | 105 de 105 | Executado e aprovado |
| `check_pwa_mobile_browser.py` | `entry-ledger`; iPhone 13 e Pixel 7 emulados no Chromium | Abre sem internet; aviso de atualização dentro da tela, sem rolagem lateral; "Atualizar" por toque troca de versão | Conferido 2 vezes | Executado e aprovado |
| Correção nos testes de atualização | Servidor local | O servidor de teste responde `If-Modified-Since` com precisão de 1 s, e uma versão gravada no mesmo segundo parecia igual. Os testes agora adiantam o horário do arquivo (o Cloudflare usa ETag, sem esse problema) | Conferido | Executado e aprovado |
| Instalação e offline no iPhone (Finly Lab) | Aparelho do Vinicius | Instala e abre sem internet | Aprovado por ele em 14/12 | Executado e aprovado |
| Roteiro manual no iPhone (passos 3, 5 e 6) | Aparelho do Vinicius, 15/12 | Restaurar backup, Diagnóstico e aviso de atualização funcionando | Tudo certo, segundo o Vinicius | Executado e aprovado (manual) |
| Demais passos do roteiro (Android e PC) | — | Tabela acima | Não executado | Dependente de homologação manual |
| Safari de verdade (WebKit) | iPhone do Vinicius | Instalar e abrir sem internet pelo Safari | Instalação (14/12) e passos 3, 5 e 6 (15/12) funcionaram | Executado e aprovado (manual) |
