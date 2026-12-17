# AGENTS.md — Finly

## Objetivo
Finly é um aplicativo local-first de controle financeiro pessoal. A aplicação atual usa React, TypeScript e Vite (Node.js 24); o HTML v1.1.1 em `public/legacy/` é uma referência independente, mantida só no repositório (não é publicada). Consulte o README e os relatórios vigentes para distinguir funcionalidades entregues e planejadas. Não apresente recursos planejados como implementados.

## Antes de alterar código
- Leia `README.md` e apenas os contratos/documentos pertinentes: migração, aceitação, privacidade e relatórios em `docs/new-entry/` e `docs/unslop/`, conforme o escopo.
- Implemente uma fase por vez. Preserve funcionamento local, sem servidor, login, integração bancária, telemetria ou serviço pago obrigatório.
- Use `codex/finly-evolution` como ambiente de desenvolvimento e homologação: implemente, execute testes sintéticos, avalie experimentos e registre evidências nessa branch. `main` é exclusivamente a versão estável aprovada; não desenvolva funcionalidades diretamente nela.
- Promova entregas aprovadas por pull request, sem merge automático. Valide o build público comum, instalação nova vazia, preservação de registros existentes, backups e regressões antes de publicar. Não habilite Seed Data, perfil experimental ou opt-in IndexedDB de laboratório na produção.
- Preserve as fixtures, regressões e verificações essenciais no código-fonte para auditoria e CI; não distribua arquivos de teste ou dados fictícios no build público. Testes de desenvolvimento e cenários experimentais são executados prioritariamente na Evolution. A main executa apenas verificações necessárias à publicação e manutenção da estabilidade.
- Preserve o build estático (`npm run build`, saída `dist/`) e a leitura dos dados legados (`saldoclaro-v1`) pelo React. O HTML legado não entra no `dist/` (decisão de 17/12/2026).

## Regras financeiras inegociáveis
- No modelo v2 use valores em centavos inteiros (`amountCents`), nunca float para cálculo e armazenamento.
- Distinga data da compra, competência da fatura, vencimento, pagamento e situação de confirmação.
- Separe compra, parcela, lançamento, fatura, pagamento, transferência, reembolso e previsão. Quitar fatura ou transferir entre contas não cria segunda despesa.
- Parcelamento: a soma das parcelas deve igualar o total contratado, incluindo ajuste de centavos finais quando aplicável. Preserve meses originais, IDs e números de parcelas; não recrie parcelas ausentes.
- Reembolso prometido não é dinheiro recebido. Assinatura cancelada mantém histórico e não cria novas cobranças posteriores ao fim.
- Não invente transações, datas, saldos ou cartões durante migração; sinalize informações incertas.

## Dados e privacidade
- Nunca publique dados financeiros reais, e-mails pessoais, extratos, backups, capturas privadas, comprovantes reais ou credenciais. Use somente dados sintéticos nos testes.
- Preserve a chave legada `saldoclaro-v1`, sem alterá-la ou apagá-la. Preserve `finly-v2` existente; a migração de dados legados exige confirmação explícita e validação integral.
- Antes de migrar, ofereça backup, prévia e confirmação. Compare IDs, quantidade de registros, totais por período, faturas e reembolsos. A migração deve ser idempotente.
- Anexos devem permanecer locais; valide tipo/tamanho dos arquivos e não execute conteúdo de arquivos importados.

## Testes sintéticos
- Use dados sintéticos proporcionais às novas funcionalidades. Reutilize as fixtures existentes e acrescente apenas casos necessários para cobrir o risco.
- Isole os testes de registros reais usando perfis descartáveis, armazenamentos de teste e respostas externas sintéticas. Não importe dados de instalações reais.
- Fixe datas, fusos relevantes e taxas em testes automatizados. Valide resultados financeiros com cálculos independentes, em centavos inteiros quando aplicável, e preserve as validações financeiras existentes.
- Registre os resultados com as colunas **Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status**. Consulte os [exemplos](docs/TESTES_SINTETICOS.md).

- A base fictícia temporária para avaliação visual pertence ao build experimental e pode ser removida ao final da Fase 5. Preserve as fixtures e as regressões sintéticas permanentes. [Procedimento de isolamento e remoção](docs/evolution/SEED_DATA_TEMPORARIO.md)

## Qualidade e entrega
- Execute testes pertinentes, `npm run check`, `npm run build`, `npm run test:static` e `python3 tests/check_public_release.py` conforme o escopo; mudanças de regras financeiras exigem regressões específicas.
- Não remova testes para esconder defeitos. Documente decisões, limitações e atualize README e documentação.
- Ao finalizar cada fase, informe alterações, resultados dos testes e riscos. **Envie commits ao GitHub e abra pull request para `main`**; aguarde revisão antes do merge.

## Agentes e skills
- O agente principal implementa. Não delegue tarefas simples; use no máximo um revisor especializado por vez, somente quando o risco justificar. Revisores não editam.
- Use a skill pertinente: finly-financial-invariants (cálculos), finly-safe-migration (dados), finly-browser-qa (interface), finly-public-release (entrega); preserve Unslop para refinamento visual quando solicitado.
- Antes de PR, valide a infraestrutura com `python3 tests/check_agent_setup.py` e revise o diff por dados privados. Não force modelos ou permissões.
- Consulte [fluxo de agentes](docs/AGENT_WORKFLOW.md). Diferencie configuração estática de execução efetiva no Codex.

## Diretriz permanente — Unslop

- Preserve o layout e a identidade visual existentes do Finly.
- Priorize melhorias funcionais e de lógica, reutilizando componentes e estilos existentes.
- Antes de finalizar cada implementação, revise os componentes afetados seguindo as orientações do Unslop. Confira tipografia, espaçamentos, alinhamentos, acessibilidade, consistência e UX Microcopy.
- Corrija somente inconsistências relacionadas ao escopo implementado. Não use o Unslop para redesenhar interfaces aprovadas.
- Em alterações exclusivamente lógicas, faça uma revisão visual proporcional ao escopo.
- Mantenha os testes técnicos e financeiros além da revisão visual.
