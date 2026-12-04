# Fase 3 · Ajustes adicionais · Etapa 1

A AJ-002 aplica entrada reversa em centavos com formatação BRL pt-BR. Digitar 120000 apresenta R$ 1.200,00. A máscara conserva seleção, edição, exclusão e colagem. A colagem de texto monetário formatado interpreta seus separadores. Valores previamente salvos são apresentados com seu valor original. A conversão usa centavos inteiros e mantém o limite numérico seguro.

A máscara compartilhada cobre Novo lançamento, edição anterior, parcelas, pagamentos, recorrências, reembolsos, transferências, metas, aportes, simulador, filtros por valor e referências financeiras em Configurações. O modo privacidade continua exigindo revelação individual. Taxas, datas e quantidades conservam seus controles. O projeto não possui campo de saldo bancário ou limite de cartão editável neste modelo.

A AJ-006 atualiza a descrição existente do Novo lançamento conforme a aba. A descrição de edição continua específica para a revisão de alterações. O AGENTS.md registra a revisão Unslop para as próximas implementações.

## Revisão e verificações

A revisão Unslop considerou os controles afetados, tipografia, alinhamentos, espaçamento, textos, foco e responsividade. A suíte de formulário verificou os três temas em desktop e celular com dados sintéticos. As capturas Graphite no desktop e Claro no celular foram inspecionadas visualmente. A estrutura visual e estilos existentes foram mantidos.

- Testes dirigidos de navegador cobriram digitação reversa, colagem completa e parcial, exclusão, privacidade, cinco descrições e backup.
- As suítes de lançamento e integração conferiram cadastro, edição, centavos, parcelas, transferências, reembolsos, recorrências, planejamento e persistência. Entradas monetárias inteiras dessas suítes foram ajustadas à nova semântica, mantendo os mesmos resultados financeiros.
- O teste de formato verifica os exemplos, colagem monetária e o limite de centavos seguro. Os testes usam somente dados sintéticos.
- `npm run test:quick` passou com 21/21 scripts e TypeScript. `npm run test:critical` passou com 31/31 scripts e 2/2 verificações de preparação. O teste novo de centavos e a colagem parcial passaram em execução dirigida após a suíte crítica. O build de produção passou.
- Arquivos de implementação alterados incluem `privacy.tsx`, `entry-system/ui/currency.ts`, `fields.tsx`, `EntryComposer.tsx`, `FinanceApp.tsx`, `EntriesWorkspace.tsx` e os formulários em `planning/`. As suítes de backup, privacidade, lançamento e integração receberam regressões ou entradas compatíveis com a nova máscara.
