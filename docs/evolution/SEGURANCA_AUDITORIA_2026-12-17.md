# Auditoria de segurança (17/12/2026)

Revisão só de leitura da `codex/finly-evolution` (1cb395f), seguida das correções aprovadas. Relatório completo: https://claude.ai/artifact/6R8M118zmzMsVqMd5pEabJ

Resultado: nenhuma falha grave ou alta; `npm audit` sem falhas conhecidas.

## Correções

| Etapa | Achado | Correção | Commit |
|---|---|---|---|
| 1 | `check_security_browser.py` chegava ao Banco Central real e falhava às vezes no CI | Todo `api.bcb.gov.br` é respondido no contexto antes da primeira página | 4ff68a0 |
| 2 | Restauração gravava campos desconhecidos; cabeçalho `constructor` lia propriedade herdada | `knownState()` no `prepareBackup`; abreviações em `Map`; aba `__proto__` recusada | f70731a |
| 3 | HTML legado publicado na mesma origem, com hash na CSP | `dist/legacy` removido em todo build; `script-src 'self'` (decisão do Vinicius) | 4835764 |
| 4 | `@e965/xlsx` é espelho não oficial do SheetJS | Mantido: o `package-lock` fixa o hash da versão 0.20.3; trocar pelo CDN oficial tornaria o build do Cloudflare dependente dele | — |

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| check_security_browser.py | Cotação simulada do SGS | Passa sem rede externa, 10 rodadas | 10/10 | Ok |
| check_security.mjs | Backup com `__proto__` e `settings.theme` extras | Campos descartados, protótipo intacto | Descartados | Ok |
| check_security.mjs | CSV com cabeçalhos `constructor;toString;__proto__` | 1 lançamento lido, descrição correta | Correto | Ok |
| check_security.mjs | xlsx com abas `__proto__` e `constructor` | `__proto__` recusada; `constructor` lida inteira | Correto | Ok |
| check_pwa_offline_browser.py | Build de produção | Cache sem `/legacy/`, app abre offline | Ok | Ok |
| check_react_visual.py | Build de produção | `/legacy/` não servido | Ok | Ok |
| tests/check_*.mjs (52) | Fixtures existentes | Todos passam | 52/52 | Ok |
