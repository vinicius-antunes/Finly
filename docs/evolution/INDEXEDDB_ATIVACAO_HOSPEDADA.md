# Finly Evolution · Preparação da ativação hospedada do IndexedDB

Planejamento sobre o commit `882f1b3`. A 4.1F validou o Importador no laboratório local com dados sintéticos. A homologação HTTPS e o corte estável dependem de aprovações separadas. [Validação da autoridade](FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md) · [Validação do Importador](FASE_04_ETAPA_01F_VALIDACAO_FINAL_IMPORTADOR.md)

## Estado auditado

| Área | Comportamento atual |
| --- | --- |
| Build e origem | `vite.config.ts` só aceita `FINLY_EXPERIMENT_INDEXEDDB=1` com build em modo `experimental` e origem exata `http://127.0.0.1:4174` ou `http://localhost:4174`. A lista experimental mais ampla permite builds sem autoridade, incluindo `finly-evolution.pages.dev`. Em execução, `profile.ts` compara `location.origin` com a origem embutida. |
| Perfil e inicialização | `profile.ts` usa o prefixo `finly-lab-v1:` e rejeita backup de outro perfil. `FinanceApp.tsx` seleciona `AuthorityRoot` quando a autoridade está habilitada. Sem snapshot nem v2 da origem, a raiz atual inicializa o Seed e pode preparar suas notificações. Com v2 presente, abre a prévia de adoção. O build comum segue a inicialização estável. |
| Migração e recuperação | `persistence/migration/` verifica estado, perfil, origem, backup equivalente, comprovantes e consentimento explícito. A adoção mantém o v2 de origem e registra sua impressão. Uma divergência posterior bloqueia o acesso pela autoridade. O schema 2 conserva a autoridade e os recibos e acrescenta o armazenamento dos comprovantes. A falta de um binário referenciado impede abrir a base como íntegra. |
| Gravação | `runtime.ts` e `persistence/index.ts` verificam token e origem. Dados, recibo e arquivos afetados participam da transação. Uma intenção sem desfecho fica registrada na sessão para consulta e impede novas gravações nessa sessão. A janela atual mantém 128 recibos. O perfil com autoridade recusa alterações diretas na chave financeira do LocalStorage. |
| Importador | `integration/index.ts` e `integration/reversal.ts` exigem autoridade habilitada, token vigente e autorização explícita. Uma base adotada na própria origem anterior continua inelegível para confirmação e reversão. Históricos antigos sem evidência de reversão continuam disponíveis para consulta. |

## Homologação HTTPS proposta

Provisionar, após autorização, um projeto Cloudflare Pages separado com um hostname HTTPS canônico reservado para a autoridade. Verificar o histórico do projeto, de DNS e dos deploys com o responsável antes do primeiro build. Se a procedência da origem for incerta, escolher outro hostname. Separar o ambiente atual `finly-evolution.pages.dev`, os aliases de preview e o projeto estável. Uma URL de preview ou um alias fora da lista deve falhar na verificação de origem mesmo quando entrega o mesmo bundle. Restringir o acesso à homologação e conferir a cobertura da política em cada endereço ainda roteável.

| Componente | Mudança futura proposta |
| --- | --- |
| Vite e proteção em execução | Autorizar somente o hostname HTTPS aprovado, mantendo os dois loopbacks exatos. Rejeitar variáveis vazias, origem com caminho, protocolo ou porta divergente e tentativas de ativação em previews. A proteção em execução deve rodar antes de ler ou escrever as chaves financeiras. |
| Cloudflare Pages | Usar `codex/finly-evolution`, Node 24, `npm run build -- --mode experimental` e saída `dist`. No ambiente canônico aprovado, definir `FINLY_EXPERIMENT_ORIGIN` com a origem HTTPS exata e `FINLY_EXPERIMENT_INDEXEDDB=1`. O perfil de prévias e o projeto hospedado atual ficam sem o opt-in. |
| Entrega HTTP | Preservar CSP e demais cabeçalhos do Finly. Exigir HTTPS válido, conferir `build-info.json` com o commit e a branch esperados e revalidar HTML e metadados em cada deploy. Verificar cache e eventual service worker no navegador. O controle do cache ajuda a distribuir versões novas. Uma aba já carregada pode continuar com o código antigo. |
| Dados de teste | Usar perfis descartáveis e dados sintéticos. Gerar o backup na origem experimental compatível e restaurá-lo localmente pelo navegador. Manter backups e comprovantes fora do GitHub, do Pages e de logs. |

### Procedimento de ensaio

1. Na origem que contém os dados, interromper novas movimentações e fechar outras abas. Exportar ZIP com comprovantes ou `.finly` se precisar de proteção por senha. JSON serve quando a base dispensa binários. Guardar a cópia fora do navegador e validar abertura, senha quando aplicável, manifesto e integridade. Registrar apenas contagens e totais sintéticos.
2. Na origem canônica de homologação, conferir commit, perfil, APIs disponíveis e ausência de estado anterior inesperado. Usar **Configurações → Backup** para abrir a prévia, comparar o estado de destino e confirmar a restauração. Se o destino contiver o Seed, registrar que ele é descartável e substituí-lo pelo backup sintético compatível. Uma base de outro perfil deve ser recusada.
3. Comparar IDs, contagens, centavos por mês, saldos, parcelas, pagamentos, reembolsos, planejamentos, Porquinho, histórico de importação e comprovantes por conteúdo. Em duas abas, conferir o token da operação vencedora e o estado observado pela perdedora. Exercitar confirmação, reversão, reimportação, falha de quota, aborto, conexão antiga bloqueando atualização, recarga depois de resposta incerta e fontes com divergência.
4. Verificar que aberturas repetidas conservam a base restaurada. Confirmar que o build atual hospedado, o estável, aliases e perfis diferentes permanecem isolados. Registrar resultados em Chromium, Firefox e WebKit nos navegadores suportados, além de um dispositivo móvel. Validar navegação e provedores de armazenamento indisponíveis sem escrita financeira de fallback.

## Evolução estável proposta

**Preferência técnica:** publicar o futuro build aprovado da `main` em uma nova origem canônica estável, sem histórico de builds financeiros. Essa escolha evita dois escritores no mesmo espaço do navegador. A troca de endereço exige exportação e restauração iniciadas pelo usuário, sem transferência automática. Primeiro, publicar separadamente um aviso com acesso ao exportador na origem anterior. Manter essa origem disponível para exportação e conferência até o encerramento do corte. Depois da restauração, orientar o usuário a registrar novas movimentações somente na origem escolhida como autoridade.

A implementação futura deve separar três decisões hoje acopladas em `profile.ts` e `AuthorityRoot.tsx`: origem autorizada, autoridade habilitada e Seed. Na `main`, usar modo de produção com controles próprios aprovados, perfil de backup estável, inicialização vazia e exclusão do Seed e de suas notificações do artefato. Manter a leitura de backups estáveis anteriores. Preservar as chaves legadas na origem antiga. Uma base somente v1 deve passar pela conversão explícita já prevista e pela conferência do v2 antes do corte. Testar comprovantes ausentes, senha incorreta, compatibilidade de ZIP e `.finly`, e restauração sem regravar lançamentos.

No projeto estável, manter Node 24, `npm run build`, saída `dist` e branch `main`. Propor `FINLY_STABLE_AUTHORITY_ORIGIN` e `FINLY_STABLE_INDEXEDDB` como controles de build exclusivos da futura origem canônica. Esses nomes são uma proposta para a implementação e hoje não têm efeito. A configuração de produção deve rejeitar os opt-ins experimentais, manter o perfil estável e falhar se o opt-in vier sem a origem aprovada.

Se for indispensável conservar a origem estável atual, tratar isso como um corte distinto. A permanência de abas antigas, cache ou versões offline exige um procedimento de bloqueio verificável e testes de concorrência entre versões. Fechar abas por orientação ao usuário e invalidar cache não garantem exclusividade. Enquanto um build antigo puder escrever na mesma base, manter a ativação bloqueada. Qualquer evolução da guarda que hoje bloqueia o Importador em uma base adotada exige teste e aprovação próprios.

## Critérios de aprovação e retorno

| Risco | Evidência exigida antes de avançar |
| --- | --- |
| Origem errada, artefato antigo ou dados experimentais em produção | Rejeição de origens não autorizadas, identificação do build, inspeção dos artefatos da main e instalação nova comprovadamente vazia. |
| Perda de vínculos ou comprovantes | Backup validado e restaurado em origem isolada, resultados equivalentes em centavos e IDs, arquivos íntegros e recuperação repetível. |
| Duas autoridades ou duplicação | Uma gravação por intenção sob concorrência, recusa de snapshot obsoleto, conservação das duas cópias em divergência e recuperação por recibo. |
| Modo privado, quota, schema incompatível ou corrupção | Mensagem clara, estado anterior preservado e exportação ou recuperação segura quando disponível. |
| Procedência da dependência Excel | Comparação upstream e resultado da verificação de assinatura revistos antes do corte público. Uma eventual exceção exige decisão explícita. |

**Antes de gravar na nova origem**, um problema de deploy permite interromper o piloto e conservar o backup e a origem anterior. **Após a primeira gravação**, a versão anterior não é uma cópia atualizada. Suspender novas escritas, manter a origem do IndexedDB acessível com um build compatível em modo de consulta/exportação e exportar o último snapshot confirmado com seus binários antes de qualquer troca. Uma reversão do deploy para um build que só lê LocalStorage seria insuficiente para recuperar as movimentações novas.

Se uma transação tiver resposta incerta, reabrir no mesmo perfil e consultar o recibo da intenção antes de repetir. Se houver duas cópias divergentes, exportar ambas e conferir IDs, competências e centavos antes de escolher o estado de recuperação. Se a cópia mais recente estiver ilegível, restaurar a última versão verificada em origem isolada e registrar a janela que precisa de reconciliação. Manter as duas origens e os comprovantes acessíveis durante a recuperação. Aprovar o plano de retorno em ensaio sintético antes de qualquer promoção.

## Procedência upstream do SheetJS

A nova conferência confirmou que o tarball de `@e965/xlsx@0.20.3` coincide com o SHA-512 do lockfile e com os digests das declarações npm de publicação e proveniência SLSA. A licença instalada coincide com a cópia Apache-2.0 do Finly. `npm audit` retornou zero vulnerabilidades conhecidas. A declaração aponta para o publicador do espelho, no commit `1c8cc59fc6d62f5893f9d20564996ecc50d8eaa8`. [Atestações npm](https://registry.npmjs.org/-/npm/v1/attestations/@e965%2fxlsx@0.20.3)

A inspeção do código desse commit esclareceu o processo: o publicador consulta as tags do repositório Git upstream, clona a tag selecionada, troca o README, altera o nome e a URL do repositório em `package.json` e publica com `npm publish --provenance`. Para esse commit, a evidência disponível descreve um empacotamento a partir da tag Git. A atestação do espelho não autentica o artefato oficial da SheetJS por si só. [Código do publicador](https://github.com/e965/sheetjs-npm-publisher/blob/1c8cc59fc6d62f5893f9d20564996ecc50d8eaa8/index.js) · [Workflow](https://github.com/e965/sheetjs-npm-publisher/blob/1c8cc59fc6d62f5893f9d20564996ecc50d8eaa8/.github/workflows/try-publish.yml)

Os acessos diretos ao CDN, à documentação e ao Git upstream retornaram HTTP 403 no proxy. `npm audit signatures` também retornou HTTP 403. A comparação upstream continua pendente. Em ambiente autorizado, obter a tag/commit oficial e o tarball 0.20.3, registrar as evidências públicas disponíveis e comparar os conteúdos descompactados. Conferir em particular o ESM usado pelo Finly, os artefatos de distribuição, os tipos e a licença. Separar diferenças esperadas do reempacotamento e investigar diferenças executáveis antes de aceitar a dependência para o corte. Reexecutar a validação da cadeia de assinaturas. A dependência permanece fixada nesta preparação.

## Verificações desta preparação

Os links relativos da documentação, `git diff --check`, `python3 tests/check_public_release.py` e `python3 tests/check_agent_setup.py` passaram. As verificações de restauração, isolamento e retorno em HTTPS permanecem como critérios da homologação futura.
