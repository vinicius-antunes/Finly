# UX · U5: avisos com o Sonner (16/12)

Quinta etapa das correções da auditoria de UX (item 11). O aviso continua com a mesma aparência; o que muda é o mecanismo por trás.

## O que mudou

| Antes | Agora |
|---|---|
| Aviso próprio (`SuccessToast` em `FinanceApp.tsx`), um por vez: um aviso novo apagava o anterior | `sonner` 2.0.8 (padrão do shadcn/ui) em `components/ui/sonner.tsx`, desenhado com o mesmo card, ícone e botão "Fechar aviso". Até 3 avisos empilhados; passar o mouse pausa o tempo; dá para arrastar para fechar no celular |
| Aviso some em 5 s, inclusive o com "Ver na lista" | 5 s para avisos simples e 8 s para avisos com ação |
| Aviso só existia dentro do `FinanceApp` | `<Toaster />` global em `App.tsx`; qualquer tela chama `notify()` |

Comportamento novo a saber: com o mouse em cima, o aviso não some (pausa do Sonner). Para clicar em algo atrás dele, feche no X.

Erros continuam na faixa fixa no topo da tela (`warning-banner`), sem toast, porque um erro financeiro não deve sumir sozinho. O aviso de nova versão da PWA (`UpdateNotice`) não mudou.

Política de segurança: o Sonner injeta CSS em `<style>`, permitido por `style-src 'unsafe-inline'` que já existia; nada de script inline ou conexão nova. Licença MIT em `docs/licenses/sonner.txt`.

Arquivos: `components/ui/sonner.tsx` (novo), `App.tsx`, `FinanceApp.tsx`, `styles.css`, `package.json`.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_header.py` | Backup sintético | Aviso de backup aparece e "Fechar aviso" remove | Aprovado sem mudança | Executado e aprovado |
| `check_ux_feedback_browser.py` | Exclusão, meta e aporte em sequência | Cada aviso presente (agora empilhados) | Aprovado; asserções passaram a filtrar pelo texto | Executado e aprovado |
| `check_ux_first_use_browser.py` | Base vazia | "Ver na lista" no aviso leva à lista | Aprovado sem mudança | Executado e aprovado |
| `check_date_picker_browser.py` | Meta criada e cofrinho | Clique em "Gerenciar cofrinho" logo após criar a meta | Falhou na 1ª rodada: o item do Sonner ocupava 420 px e bloqueava cliques ao lado do aviso (corrigido no CSS), e o aviso pausa com o mouse em cima, então o teste fecha o aviso antes de clicar atrás dele | Executado e aprovado após o ajuste |
| Suíte completa (`run.py all`) | Fixtures permanentes | Todas aprovadas | 110 de 110 | Executado e aprovado |
| Conferência visual | Meta criada | Mesmo visual do aviso anterior | Conferido no Claro, Dark Aurora (1280) e Escuro Padrão (390) | Conferido |
