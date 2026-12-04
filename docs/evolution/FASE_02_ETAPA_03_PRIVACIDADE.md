# Finly Evolution · Fase 2 · Etapa 2.3 — Modo privacidade

O botão **Modo privacidade** no cabeçalho alterna a exibição dos valores. O ícone muda e o estado é anunciado por `aria-pressed`. A preferência deste navegador fica em `finly-visual-privacy`, separada de `finly-v2` e do armazenamento legado.

`src/finance/privacy.tsx` fornece o controle global e o formatador de apresentação. Visão Geral, Lançamentos, fatura, parcelas, recorrências, reembolsos, Planejamentos e Configurações renderizam `R$ ••••••` no lugar dos valores. A mesma máscara é aplicada em notificações, confirmações e opções que apresentam valores calculados. Gráficos monetários e indicadores proporcionais do orçamento e das metas saem da apresentação enquanto o modo está ativo. As tabelas de simulação permanecem navegáveis com valores mascarados.

Campos monetários oferecem revelação individual, com foco no campo após a ação. O rascunho é preservado ao ocultar novamente. Valores já revelados podem ser ocultados no próprio campo ou ao sair do formulário. O campo compartilhado mantém o agrupamento e as casas decimais do AJ-001.

O modo atua na interface React. Dados persistidos, cálculos, arquivos baixados e exportações mantêm seus valores. O modo não autentica, não criptografa o armazenamento e não edita texto livre digitado pelo usuário em descrições ou observações. A aplicação legada é independente.

## Verificação

O teste `check_privacy_browser.py` usa um perfil isolado e 1.000 lançamentos sintéticos. Verifica o acionamento pelo teclado, o estado acessível, a persistência ao recarregar, as sete rotas, atributos de apresentação, remoção do gráfico, revelação e remascaramento no formulário, formatação monetária e igualdade exata do JSON financeiro. Está incluído nas suítes crítica e completa.
