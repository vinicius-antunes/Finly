# Finly Evolution · Fase 1 · Etapa 1.3 — Testes automatizados

**3 de dezembro de 2026 · Base `e5c13b8` · Branch `codex/finly-evolution`**

## Inventário e lacunas

Foram inventariados **49 scripts independentes**, 16 Node e 33 Python, incluindo as regressões de segurança da Etapa 1.2. A quantidade permanece 49. O novo executor organiza os scripts existentes e a suíte de backup ganhou uma cobertura mais representativa. Cada PASS/FAIL representa um script, que pode conter várias asserções; as contagens abaixo não somam asserções individuais. [Arquitetura](FASE_01_ETAPA_01_ARQUITETURA.md) · [Segurança](FASE_01_ETAPA_02_SEGURANCA.md) · [Testes](../../tests/)

| Finalidade | Cobertura reutilizada |
| --- | --- |
| Precisão e integridade | Finanças, ledger, parcelas e recorrências, cartão e fatura, reembolsos, totalizações, projeções, vínculos e planejamentos. Suítes Node e cenários de integração no Chromium. |
| Persistência e falhas | Validação inicial e ativação, quota, armazenamento bloqueado, preservação do legado, restauração JSON/ZIP, comprovantes, concorrência e recuperação. |
| Navegação, apresentação e acessibilidade | Sete rotas, teclado, toque emulado, três temas, comportamento da sidebar, Light Rays, cabeçalho, seletor de mês, gráficos, tipografia e axe-core. |
| Segurança e publicação | Campos malformados, neutralização de CSV, CSP, corrupção e recuperação no legado, integridade dos artefatos e infraestrutura de agentes. |

A cobertura de restauração concorrente alterava o armazenamento por JavaScript no próprio documento. O mesmo cenário agora abre uma segunda aba no mesmo perfil, muda a situação de uma fatura pela interface e aguarda o evento `storage` na primeira aba. A restauração deve ser recusada, mantendo a revisão e os dados gravados na segunda aba. Foram preservadas as asserções de backup e as demais regressões. [Teste de backup no navegador](../../tests/check_backup_browser.py)

As coberturas sobrepostas de backup, navegação e temas têm papéis distintos. Os testes rápidos isolam regras e dados; o navegador verifica fluxos completos, persistência e efeitos de interface. O conjunto crítico concentra os cenários de maior risco e deixa as verificações visuais especializadas e de feature para o conjunto completo.

## Comandos e GitHub Actions

| Comando | Escopo |
| --- | --- |
| `npm run test:quick` | TypeScript, 16 suítes Node e as duas verificações estáticas Python. |
| `npm run test:critical` | Verificações rápidas, build e sete suítes de navegador, em série. |
| `npm run test:all` | Verificações rápidas, build e 31 suítes de navegador, com até três em paralelo. |

Use Node.js 24 e Python 3.12. As suítes de navegador usam Playwright, Pillow e Chromium. O executor usa um diretório temporário para as suítes de navegador, evitando modificar capturas versionadas. Ele registra resultado e tempo por script e retorna falha quando uma verificação falha. [Executor](../../tests/run.py)

O workflow React passava por 19 scripts e o workflow de agentes executava mais um. O workflow React agora usa o mesmo comando crítico em todos os pull requests e roda 25 scripts, incluindo inicialização, backup, navegação e as regressões de segurança. Mantém a verificação de integridade de `dist/_headers` e dos artefatos legados. O workflow independente de agentes e as proteções da `main` foram preservados. [Workflow React](../../.github/workflows/react-check.yml) · [Workflow de agentes](../../.github/workflows/validate.yml)

## Resultados e limites

A validação foi executada com dados sintéticos e Chromium. Firefox e WebKit não estavam instalados. Revisar compatibilidade futura exige repetir os fluxos de Storage, IndexedDB, Web Locks, CSP e download nesses motores; as verificações atuais não atestam compatibilidade fora do Chromium.

| Execução local | Resultado | Tempo observado |
| --- | --- | --- |
| `npm run test:quick` | 18/18 scripts e TypeScript passaram. | 22,8 s |
| `npm run test:all` | 47/49 scripts e as duas verificações de preparação passaram na primeira rodada. | 423,1 s |
| Reexecução dos dois scripts corrigidos | Ambos passaram, totalizando 49/49 scripts aprovados após as reexecuções. | 13,8 s no `check_premium.py` e 41,6 s no `check_theme.py` |
| Reexecução dirigida de backup | Passou com a gravação em uma segunda aba e a comprovação de recebimento do evento de armazenamento. | 60,8 s |

A rodada ampla expôs dois pressupostos preexistentes. `check_premium.py` e `check_theme.py` esperavam uma chave v1 gravada pela abertura do legado, comportamento removido na Etapa 1.2 para proteger os dados locais. A preparação do primeiro teste agora usa a exportação de uma instalação vazia. O segundo confere a lista vazia pela interface. Ambos verificam que a chave continua ausente antes da primeira gravação explícita e mantêm as asserções de navegação, temas e integridade financeira.

Ambiente observado: Node.js 24.22.1, Python 3.12.14, Chromium 156, com tempos sujeitos à carga do ambiente compartilhado. O conjunto crítico usa as mesmas suítes verificadas na rodada completa. O workflow atualizado fica disponível para a execução remota em pull requests.
