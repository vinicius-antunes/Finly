# Finly — Controle financeiro pessoal

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-design/kit-final/logotipos/horizontal-white.svg">
  <img alt="Finly — assinatura Intervalo" src="docs/logo-design/kit-final/logotipos/horizontal-light.svg" width="168">
</picture>

Aplicação local-first para organizar receitas, despesas, cartões, parcelas, reembolsos e planejamentos. A branch `main` contém a versão estável, sem lançamentos fictícios pré-cadastrados.

**[Abrir Finly](https://finly-main.pages.dev)**

## Instalação local

Requisitos: Git, Node.js 24 com npm e navegador moderno.

No PowerShell ou terminal do VS Code:

```powershell
git clone --single-branch --branch main https://github.com/vinicius-antunes/Finly.git Finly
cd Finly
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Abra http://127.0.0.1:5173. Para encerrar, pressione Ctrl+C. Em Linux, macOS ou Prompt de Comando, use `npm` no lugar de `npm.cmd`.

Para atualizar uma instalação existente, preserve alterações locais, confira a branch e execute `git pull --ff-only` seguido de `npm.cmd ci`.

### Build de produção

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Abra http://127.0.0.1:4173. O build fica na pasta `dist/`. Use o mesmo endereço e perfil de navegador em acessos posteriores.

## Publicação no Cloudflare Pages

Conecte o repositório `vinicius-antunes/Finly` a um projeto Pages e configure:

| Campo | Valor |
| --- | --- |
| Branch de produção | `main` |
| Framework preset | Vite (ou None com os comandos abaixo) |
| Root directory | raiz do repositório (em branco) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Variável `NODE_VERSION` | `24` |

Não configure `FINLY_EXPERIMENT_ORIGIN`, `FINLY_EXPERIMENT_INDEXEDDB` nem o modo experimental na produção.

O IndexedDB na produção vale só no projeto `finly-app` (`https://finly-app.pages.dev`), com `FINLY_STABLE_INDEXEDDB=1` e `FINLY_STABLE_AUTHORITY_ORIGIN=https://finly-app.pages.dev`. O build recusa essas variáveis em outro projeto ou junto com as variáveis do laboratório. O `finly-main.pages.dev` continua com LocalStorage. [Detalhes](docs/evolution/FASE_04_ETAPA_01G4B8B_INDEXEDDB_ESTAVEL.md) Confira branch, commit e ambiente em [build-info.json](https://finly-main.pages.dev/build-info.json).

## Funcionalidades

- Visão Geral personalizável com widgets, calendário financeiro, notificações e três temas.
- Lançamentos, receitas, despesas, cartões, contas, categorias, parcelas, transferências e recorrências.
- Reembolsos, Planejamentos, Porquinhos e projeções de rendimentos CDI.
- Comprovantes locais, filtros, exportação CSV, modo privacidade e diagnóstico.
- Importador Inteligente em **Lançamentos → Importar** ou **Configurações → Financeiro → Importador Inteligente**: leitura local de XLSX, XLS, CSV e OFX, classificação, revisão, deduplicação e prévia financeira.

**Limite da versão atual:** no `finly-main.pages.dev` os dados continuam no LocalStorage (até 4 MiB) e a confirmação de importações fica bloqueada. O endereço `finly-app.pages.dev` usa IndexedDB (até 32 MiB), confirma e desfaz importações e está em homologação. Para levar seus dados, exporte um backup no endereço antigo e restaure no novo. Há uma limitação de concorrência documentada: evite editar os mesmos dados em várias abas simultaneamente. Não há integração bancária automática, OCR, login ou sincronização em nuvem implementados.

**Aplicativo instalável (PWA):** o Finly pode ser instalado no Android (Chrome → menu ⋮ → Instalar app), no computador (Chrome ou Edge → ícone de instalar na barra de endereço) e no iPhone (Safari → Compartilhar → Adicionar à Tela de Início). Depois da primeira visita, abre sem internet. Uma versão nova só entra quando você clica em **Atualizar** no aviso. No iPhone, o app instalado tem uma base separada da do Safari: restaure um backup nele. [Roteiro de validação](docs/evolution/FASE_05_ETAPA_E_VALIDACAO_PWA.md).

Valores registrados, projeções e saldos bancários são conceitos distintos. O Finly não presume saldos de abertura nem duplica despesas ao registrar pagamentos de faturas ou transferências.

## Backup e privacidade

Em **Configurações → Backup**, exporte JSON (sem binários), ZIP completo (com comprovantes e manifesto de integridade) ou backup criptografado `.finly` (com senha). Confira a prévia antes de restaurar. Sem a senha, não é possível recuperar o backup criptografado.

Dados ficam no navegador, separados por origem e perfil. A criptografia por senha se aplica ao arquivo `.finly`, não aos dados no navegador. Limpar o armazenamento ou trocar de domínio, porta, navegador ou dispositivo pode causar perda de acesso aos registros. Guarde backups externos e privados antes de atualizar ou migrar. Nunca publique informações financeiras, extratos, credenciais ou backups no GitHub.

Veja [backup e recuperação](docs/evolution/FASE_02_ETAPA_01_BACKUP.md), [segurança e privacidade](docs/SECURITY_PRIVACY.md) e [limitação de concorrência](docs/evolution/FASE_04_ETAPA_01C1_PROTECAO_TRANSACIONAL.md).

## Desenvolvimento

O desenvolvimento, os testes sintéticos e os experimentos acontecem na branch [codex/finly-evolution](https://github.com/vinicius-antunes/Finly/tree/codex/finly-evolution). Consulte o [README técnico](README_TECNICO.md), o [roadmap](docs/evolution/ROADMAP.md), [AGENTS.md](AGENTS.md) e [fluxo de agentes](docs/AGENT_WORKFLOW.md). A main recebe entregas aprovadas via pull request; as verificações essenciais são preservadas para CI.

A aplicação HTML v1.1.1 permanece como referência independente em `public/legacy/`. As dependências mantêm suas [licenças e atribuições](docs/licenses/); o projeto não concede licença própria de reutilização neste estágio.
