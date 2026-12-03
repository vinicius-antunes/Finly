# Desenvolvimento assistido do Finly

A infraestrutura foi recuperada da branch codex/infra-agentes-skills e atualizada para a aplicação React/TypeScript/Vite na main após Unslop. Nenhum código de aplicação, motor financeiro, armazenamento ou dependência é alterado pela consolidação.

## Uso e economia

AGENTS.md contém as regras permanentes. Skills em .agents/skills/ são procedimentos acionados conforme o escopo: finly-financial-invariants, finly-safe-migration, finly-browser-qa e finly-public-release. Unslop e futuras skills coexistem.

Os papéis em .codex/agents/ são finance_architect, frontend_reviewer, test_analyst e privacy_reviewer. O principal implementa; revisores apenas analisam. Não delegue tarefas simples. A configuração limita a concorrência a uma thread de subagente, sem impor modelo ou esforço de raciocínio. Limite de concorrência não é limite total de tokens. Não reduza permissões ou segurança para contornar bloqueios.

## Validação

```sh
python3 tests/check_agent_setup.py
python3 tests/check_public_release.py
npm run check
npm run build
npm run test:static
```

O workflow Validate agent infrastructure usa Python para validar os arquivos de desenvolvimento. As verificações React e de publicação existentes continuam independentes. A validação estática não comprova que um cliente Codex descobriu ou executou agentes. Em uma nova sessão confiável na raiz, confirme as skills disponíveis e os papéis antes de usá-los; se indisponíveis, use as instruções como checklist manual. Use a documentação oficial: https://learn.chatgpt.com/docs/agent-configuration/subagents e https://learn.chatgpt.com/docs/config-file/config-reference.

Use dados sintéticos e preserve backups privados. Entregue alterações pequenas em branch codex/... com PR e revisão, sem merge automático. Não publique credenciais ou dados financeiros.
