# Fase 3 · Ajustes adicionais · Etapa 2

## Rascunho minimizável

O Novo lançamento mantém a instância do formulário e seus comprovantes pendentes em memória ao minimizar ou navegar. O botão flutuante restaura o formulário. O botão Novo lançamento também restaura o rascunho ativo. O clique externo minimiza, e os controles do cabeçalho permitem maximizar e retornar ao tamanho anterior.

Ao fechar com alterações pendentes, o usuário pode continuar editando, manter o rascunho minimizado ou descartar. Ao salvar ou descartar, o indicador deixa de aparecer. Durante validação de arquivos e gravação, a minimização é bloqueada. O rascunho pertence à sessão da página e não cria uma nova chave de armazenamento.

A integração do diálogo mantém o conteúdo montado quando minimizado, retira a sobreposição e permite acessar a navegação. Enquanto aberto, a navegação por Tab percorre os controles do modal. O indicador e as ações possuem rótulos acessíveis e a animação do indicador respeita movimento reduzido.

## Salvamento direto

Lançamentos novos sem avisos ou impactos excepcionais são preparados, validados e salvos na primeira ação. Alterações de registros existentes, avisos de possível duplicidade, vínculos de planejamento e impactos em faturas pagas mantêm a conferência e as confirmações pertinentes. O código conserva o controle contra reenvio e os mecanismos existentes de revisão do estado e gravação coordenada de comprovantes. Erros mantêm o formulário disponível. A notificação existente informa o salvamento concluído.

## Revisão e testes

A revisão Unslop considerou os controles de janela, rótulos, foco, movimento reduzido, alinhamento, contraste e responsividade. Foram inspecionadas capturas sintéticas do formulário maximizado no desktop e do estado normal em celular. O teste de rascunho verificou os três temas em 390 px.

Os testes dirigidos exercitaram botão e clique externo, navegação, restauração pelo botão Novo lançamento, máscara reversa, modo privacidade, comprovante pendente, maximização e o salvamento único. As suítes de comprovantes e integração verificam as cinco modalidades, parcelas, recorrências, reembolsos e preservação de confirmação para fatura paga, concorrência e ZIP. A suíte de formulários cobre teclado, revisão de edição e persistência.

- `npm run test:quick` passou com 21/21 scripts e TypeScript.
- `npm run test:critical` passou com 33/33 scripts e 2/2 verificações de preparação, incluindo o build de produção.
- Os testes de integração, formulários e comprovantes mantiveram as verificações financeiras e foram adaptados ao salvamento direto e à confirmação de descarte. O teste dedicado de rascunho está incluído na suíte crítica.

Os arquivos principais alterados são `FinanceApp.tsx`, `EntryComposer.tsx`, `EntryDialog.tsx` e `entry.css`, além dos testes e deste relatório. A inicialização protegida de instalações com dados legados continua seguindo seu fluxo próprio.
