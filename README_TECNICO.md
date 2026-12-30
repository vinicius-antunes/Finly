# Finly — Controle financeiro pessoal

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-design/kit-final/logotipos/horizontal-white.svg">
  <img alt="Finly — assinatura Intervalo" src="docs/logo-design/kit-final/logotipos/horizontal-light.svg" width="168">
</picture>

O Finly contém a aplicação React, as sete fases de **Novo lançamento** e as melhorias do experimento Unslop. A branch `main` é a referência estável; novas mudanças seguem por pull request.

## Instalação e execução

Requisitos: Git, Node.js 24 (com npm) e um navegador moderno. Não é necessário instalar um banco de dados ou configurar um servidor de aplicação. Confira a versão com `node --version` e `npm --version`.

### 1. Baixar o projeto

No terminal do VS Code ou PowerShell, escolha uma das branches:

```powershell
# Versão em desenvolvimento (Evolution)
git clone --single-branch --branch codex/finly-evolution https://github.com/vinicius-antunes/Finly.git Finly-Evolution
cd Finly-Evolution
npm.cmd ci
```

Para a versão estável, em uma pasta separada:

```powershell
git clone --single-branch --branch main https://github.com/vinicius-antunes/Finly.git Finly
cd Finly
npm.cmd ci
```

Em Linux/macOS ou no Prompt de Comando, use `npm` em vez de `npm.cmd`. O uso de `npm.cmd` no PowerShell evita depender da política de execução de scripts do npm. Se já tiver um clone na branch desejada, confira `git status`, preserve alterações locais e execute `git pull --ff-only` e `npm.cmd ci` para atualizar.

### 2. Executar localmente — modo comum

```powershell
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Abra http://127.0.0.1:5173. Para encerrar, use Ctrl+C. Uma instalação nova no modo comum começa vazia; a inicialização não substitui dados existentes. Na Evolution, este modo permite revisar importações, mas não confirmar sua gravação.

Para gerar e testar o build de produção:

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Abra http://127.0.0.1:4173. A saída do build é `dist/`.

### 3. Laboratório Evolution — IndexedDB e Importador

Use **a branch `codex/finly-evolution`** e um perfil descartável do navegador em uma origem local exclusiva, sem dados ou builds anteriores. Este modo usa Seed Data fictício e permite testar a confirmação transacional do Importador. Não use backups pessoais para o ensaio.

PowerShell:

```powershell
$env:FINLY_EXPERIMENT_ORIGIN = "http://127.0.0.1:4174"
$env:FINLY_EXPERIMENT_INDEXEDDB = "1"
npm.cmd run build -- --mode experimental --outDir dist-lab --emptyOutDir
npm.cmd run preview -- --host 127.0.0.1 --port 4174 --strictPort --outDir dist-lab
```

Linux/macOS:

```sh
FINLY_EXPERIMENT_ORIGIN=http://127.0.0.1:4174 FINLY_EXPERIMENT_INDEXEDDB=1 npm run build -- --mode experimental --outDir dist-lab --emptyOutDir
npm run preview -- --host 127.0.0.1 --port 4174 --strictPort --outDir dist-lab
```

Abra exatamente http://127.0.0.1:4174 (não troque por localhost nem por outro endereço). O modo experimental exige build e preview; não use `npm run dev -- --mode experimental`. Em **Lançamentos → Importar** ou **Configurações → Financeiro → Importador Inteligente**, teste com arquivos sintéticos.

Para testar a autoridade com uma instalação vazia em um perfil descartável, adicione `FINLY_EXPERIMENT_SEED=0` ao comando de build. A configuração atua na inicialização e conserva qualquer base já existente.

Se houver uma base legada nessa origem, siga a migração explícita e o backup verificado; a confirmação do Importador permanece bloqueada para bases adotadas na origem antiga. Não apague o armazenamento para contornar o bloqueio. Consulte [Seed Data e laboratório](docs/evolution/SEED_DATA_TEMPORARIO.md) e [validação IndexedDB](docs/evolution/FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md).

Após encerrar o laboratório, remova as variáveis no PowerShell antes de gerar builds comuns:

```powershell
Remove-Item Env:FINLY_EXPERIMENT_ORIGIN, Env:FINLY_EXPERIMENT_INDEXEDDB -ErrorAction SilentlyContinue
Remove-Item Env:FINLY_EXPERIMENT_SEED -ErrorAction SilentlyContinue
```

Não versionar `dist-lab/`, arquivos financeiros, extratos ou backups.

## Publicar no Cloudflare Pages

No painel do Cloudflare, crie ou selecione um projeto Pages conectado ao repositório `vinicius-antunes/Finly`. Mantenha o projeto estável e o laboratório em projetos separados. Em configurações de build, use:

| Campo | Finly estável (`finly-app`) | Laboratório (`finly-lab-indexeddb`) |
| --- | --- | --- |
| Branch de produção | `main` | `codex/finly-evolution` |
| Framework preset | Vite (ou None, com os comandos abaixo) | Vite (ou None, com os comandos abaixo) |
| Root directory | raiz do repositório (em branco) | raiz do repositório (em branco) |
| Build command | `npm run build` | `npm run build -- --mode experimental` |
| Build output directory | `dist` | `dist` |
| Variável `NODE_VERSION` | `24` | `24` |
| Variável `FINLY_EXPERIMENT_ORIGIN` | não definir | `https://finly-lab-indexeddb.pages.dev` |
| Variável `FINLY_EXPERIMENT_INDEXEDDB` | não definir | `1` |
| Variável `FINLY_EXPERIMENT_SEED` | não definir | `0` |
| Deploys de preview | desligados | desligados |

O build estável aceita IndexedDB somente com `FINLY_STABLE_INDEXEDDB=1` e `FINLY_STABLE_AUTHORITY_ORIGIN`. O endereço também precisa constar em `approvedStableAuthorityOrigins`, e não pode haver nenhuma variável `FINLY_EXPERIMENT_*`. O endereço aprovado é `https://finly-app.pages.dev`, um projeto Pages próprio na branch `main`. [Detalhes](docs/evolution/FASE_04_ETAPA_01G4B8B_INDEXEDDB_ESTAVEL.md)

Salve as configurações e execute o deploy. No laboratório, abra o [endereço canônico](https://finly-lab-indexeddb.pages.dev); URLs de preview por commit têm hostname diferente e são recusadas pela proteção de origem. Confira a branch e o commit publicados em `/build-info.json`.

**Importante:** o laboratório `finly-lab-indexeddb.pages.dev` é onde testes e melhorias da `codex/finly-evolution` são validados antes de irem para a `main`. Ele exige IndexedDB, inicia sem Seed Data (o botão "Carregar dados fictícios" preenche por escolha, [detalhes](docs/evolution/DADOS_FICTICIOS_NO_LABORATORIO.md)) e usa uma base separada da produção. O antigo projeto `finly-evolution` (só leitura, com Seed Data) foi removido em dezembro de 2026. A homologação depende de conferir o deployment no Pages. [Roteiro de homologação HTTPS e recuperação](docs/evolution/INDEXEDDB_ATIVACAO_HOSPEDADA.md)

A sincronização entre aparelhos está ativa no `finly-app`, com o banco D1 `finly-sync`, ligado pelo nome `FINLY_SYNC_DB`. O projeto de testes `finly-lab-sync` e o banco dele foram removidos em dezembro de 2026; os testes da sincronização rodam no build local. O servidor em `functions/` e `server/sync/` só responde em projetos com o banco e o código de ativação. A tela Sincronização, em Configurações, só existe no build com `FINLY_EXPERIMENT_SYNC=1` no laboratório local ou `FINLY_STABLE_SYNC=1` no estável, que também libera a câmera e a conexão com o próprio endereço. A junção das mudanças está em `src/finance/sync/` e entra em uso quando a sincronização está ligada. [Projeto](docs/evolution/SINCRONIZACAO_1_PROJETO_DE_TESTES.md), [servidor](docs/evolution/SINCRONIZACAO_2_SERVIDOR.md), [conexão](docs/evolution/SINCRONIZACAO_4_CONEXAO.md), [atualização automática](docs/evolution/SINCRONIZACAO_5_AUTOMATICA.md), [comprovantes](docs/evolution/SINCRONIZACAO_6_COMPROVANTES.md) e [produção](docs/evolution/SINCRONIZACAO_7_PRODUCAO.md)

Não há login, integração bancária ou telemetria. O único backend é o da sincronização, opcional e desligada por padrão. Sem ela, os dados financeiros são locais ao perfil e à origem do navegador; trocar porta, hostname, domínio, navegador ou dispositivo não transfere os registros. Exporte e verifique um backup antes de mudar de origem.

## Funcionalidades disponíveis

- Central de notificações local com avisos financeiros, histórico e preferências. [Central de notificações](docs/evolution/FASE_03_ETAPA_02_NOTIFICACOES.md)
- Configurações com busca por opção, prévias dos temas e preferências locais de aparência e privacidade. [Aparência e busca](docs/evolution/FASE_03_AJUSTES_05B.md)
- Calendário financeiro mensal, semanal e em lista, com filtros e acesso à origem. [Datas e limites](docs/evolution/FASE_03_ETAPA_01_CALENDARIO.md) · [Fechamento, vencimento e melhor dia estimado dos cartões](docs/evolution/FASE_03_AJUSTES_04A.md)

- Visão Geral compacta com nove widgets iniciais e galeria de 18. Use o ícone de ajustes no cabeçalho para organizar, redimensionar e salvar o layout nesta instalação. [Dashboard personalizável](docs/evolution/FASE_03_ETAPA_03_DASHBOARD.md)
- Sidebar com navegação por hover, fixação e teclado, além do drawer em dispositivos touch.
- Investimentos em duas abas, Porquinhos e Aplicações. Porquinhos: guardar, resgatar, atualizar saldo, meta ligada, histórico, conciliação e comparação de projeções pelo CDI. [Porquinhos](docs/evolution/PORQUINHO_EM_INVESTIMENTOS.md)
- Aplicações: cadastro de poupança, CDB, LCI/LCA e Tesouro, aplicações e resgates a partir de uma conta e saldo informado pelo extrato, rendimento estimado com IR, IOF e custódia, simulador comparando os produtos, total na Visão geral e bloqueio de aplicação ou resgate como receita ou despesa no Importador. [Cadastro](docs/evolution/FASE_04_ETAPA_02B_CADASTRO_INVESTIMENTOS.md), [rendimento](docs/evolution/FASE_04_ETAPA_02C_RENDIMENTO_INVESTIMENTOS.md), [simulador](docs/evolution/FASE_04_ETAPA_02D_SIMULADOR_INVESTIMENTOS.md), [integração](docs/evolution/FASE_04_ETAPA_02E_INTEGRACAO_INVESTIMENTOS.md)
- Novo lançamento com cinco abas: Despesa, Receita, Cartão, Reembolso e Transferência; campos contextuais, prévias e proteção contra descarte.
- Contas, cartões e categorias personalizados; base nova já começa com [24 categorias prontas](docs/evolution/CATEGORIAS_PRONTAS.md); sugestões da última origem válida e campos desconhecidos mantidos como desconhecidos. [Cadastros, padrões por modalidade e limite opcional](docs/evolution/FASE_03_AJUSTES_05A.md)
- Pagamentos/recebimentos parciais, identificação salarial explícita, transferências neutras e histórico de estornos/correções.
- Contratos de cartão com fechamento/vencimento, centavos finais exatos, entrada, estimativas de juros, total contratado e ajustes individuais de parcelas/competências.
- Tela Cartões com limite, próximas faturas, cor e edição do cartão, e crédito ou estorno na fatura. [Tela](docs/evolution/CARTOES_A_TELA.md) · [Cor e edição](docs/evolution/CARTOES_D_COR_E_EDICAO.md)
- Lançamentos com as abas Geral, Parcelas, Recorrências e Reembolsos. [Abas](docs/evolution/LANCAMENTOS_COM_ABAS.md)
- Tutorial de primeiro acesso, só em base nova. [Regras](docs/evolution/PRIMEIRO_ACESSO_TUTORIAL.md)
- Recorrências mensais/anuais, previsão sob comando explícito, alteração de valor, pausa, retomada e cancelamento sem pagamentos automáticos.
- Reembolsos por responsável, vários cronogramas e recebimentos, sem confundir promessa com dinheiro recebido.
- Planejamentos com aportes manuais, histórico, simulação e uso confirmado da reserva em uma única gravação financeira.
- Projeção de gastos por categoria, só leitura: recorrências, parcelas que faltam e média dos meses fechados. [Regras](docs/evolution/PROJECAO_DE_GASTOS.md).
- Comprovantes locais em IndexedDB, miniaturas/download, integridade, diagnóstico de órfãos e backup completo ZIP.
- Lançamentos paginados com busca, totais e CSV sobre **todos os resultados filtrados**, preservando o contexto da edição.
- Importador Inteligente em Lançamentos e Configurações, com leitura local de XLSX, XLS, ODS, CSV e OFX. A revisão por exceção seleciona os aptos, distingue ressalvas de impedimentos e permite preparar o lote parcial. A edição coletiva é opcional. Permite associar várias contas, cartões e categorias em uma prévia com contagens por regra e memorizar escolhas autorizadas para origens compatíveis. A situação da compra no cartão pode ser resolvida em conjunto com autorização explícita. Reconhece cabeçalhos comuns de outras ferramentas (como `total_parcelas`), trata "1 de 1" como à vista e oferece, com autorização, usar a fatura calculada pelo cartão e agrupar parcelas completas da mesma compra, com valor à vista pela coluna da origem ou calculado pela taxa de juros informada. Reembolsos informados na planilha podem ser registrados como valores a receber, ligados à compra, com autorização. A prévia financeira e a confirmação final continuam obrigatórias para gravar. [Correções da homologação](docs/evolution/FASE_04_ETAPA_01G4A_CORRECOES_HOMOLOGACAO.md) · [Integração e associações](docs/evolution/FASE_04_ETAPA_01G3C_INTERFACE_INTEGRACAO.md) · [Revisão por exceção](docs/evolution/FASE_04_ETAPA_01G3B_APRENDIZADO_REVISAO.md) · [Automação financeira](docs/evolution/FASE_04_ETAPA_01G3A_AUTOMACAO_FINANCEIRA.md) · [Edição coletiva](docs/evolution/FASE_04_ETAPA_01G2_EDICAO_EM_MASSA.md) · [Histórico e aprendizado](docs/evolution/FASE_04_ETAPA_01E_HISTORICO_APRENDIZADO.md)
- Graphite Green, Escuro Padrão e Claro, com preferências locais, efeitos de luz opcionais e movimento reduzido.

O novo motor é preparado **explicitamente** em Novo lançamento, com exportação, prévia e confirmação. Registros anteriores mantêm edição compatível; não são recriados nem convertidos silenciosamente.

## Dinheiro registrado, projeção e reservas

Valores são calculados e persistidos em centavos inteiros. Compra, parcela, pagamento da fatura, reembolso e transferência são entidades distintas. A quitação não cria outra despesa; transferências e aportes não criam receitas/despesas. Salário recebido identificado substitui a referência da competência, inclusive quando parcial, conforme a regra aprovada.

**Saldo atual registrado** é a variação líquida dos eventos efetivos do período, não o saldo bancário: não são inventados saldos de abertura. No legado sem data efetiva, somente situações explicitamente recebidas/pagas são consideradas na competência conhecida. **Saldo projetado** segue as regras aprovadas de compromissos e previsão; não representa dinheiro disponível no banco. Referência geral de reserva e saldos dos cofrinhos aparecem separadamente; o Finly não presume que sejam valores adicionais ou sobrepostos.

O gráfico mostra seis competências de despesas registradas e compras confirmadas. Não inclui quitação, transferência, receita ou reembolso como despesa, nem contém exemplos financeiros na instalação pública.

## Backup e proteção dos dados

Em **Configurações → Backup**:

1. **JSON:** dados financeiros e metadados dos comprovantes, sem binários. Aceita backups v1/v2 com prévia e confirmação.
2. **Backup completo ZIP:** dados, comprovantes e manifesto SHA-256; valida todos os arquivos antes de restaurar. Não realiza mesclagem silenciosa.
3. **Backup criptografado (.finly):** inclui os mesmos dados e arquivos do ZIP. Na restauração, escolha o arquivo no importador, informe a senha, confira a prévia e confirme. Sem a senha, o Finly não consegue recuperar o arquivo.
4. **Histórico, lembretes e ponto local:** o Finly registra até dez exportações iniciadas, oferece lembretes em Configurações e tenta guardar os registros anteriores a uma substituição ou limpeza. Guarde também um backup externo para proteger os arquivos dos comprovantes.
5. **Armazenamento local:** quantidade, espaço, quota estimada, integridade, ausências e órfãos. Limpeza definitiva exige confirmação.

Limites iniciais: 10 MiB por arquivo, 200 vínculos, 100 MiB de comprovantes locais, 4 MiB por JSON e 106 MiB por ZIP. Com a autoridade IndexedDB (`finly-app` e laboratório), a base aceita até 32 MiB (cerca de 80 mil lançamentos importados) e o backup acima de 4 MiB é gerado em ZIP comprimido automaticamente. JPG/PNG/WebP têm prévia; PDF usa download sem interpretador ativo incorporado. Gravação coordenada de arquivos requer IndexedDB, Web Crypto, Web Locks e contexto seguro (HTTPS ou localhost).

Guarde backups privados fora do repositório. Limpar o navegador, trocar de domínio/dispositivo ou o descarte de armazenamento pelo navegador pode remover dados. A criptografia por senha se aplica apenas ao arquivo .finly. JSON, ZIP e os dados neste navegador continuam no formato original. O hash do ZIP verifica a integridade dos arquivos. A chave antiga `saldoclaro-v1` permanece intacta. [Backup avançado e recuperação](docs/evolution/FASE_02_ETAPA_01_BACKUP.md)

## Verificação e relatórios

```sh
npm run test:quick     # TypeScript, testes Node e verificações estáticas Python
npm run test:critical  # verificações rápidas, build e fluxos críticos no navegador
npm run test:all       # verificações rápidas, build e todos os testes de navegador
```

Testes Chromium usam Python Playwright, Pillow e Chromium; `axe-core` é dependência somente de teste. A matriz completa, as demais suítes, medições, capturas e o parecer técnico estão na [Fase 7](docs/new-entry/PHASE_7.md).

O experimento Unslop registra a [auditoria visual](docs/unslop/ETAPA_01_AUDITORIA.md), a [implementação dos ajustes da Visão Geral](docs/unslop/ETAPA_02_IMPLEMENTACAO.md), a [estabilização dos fluxos e testes](docs/unslop/ETAPA_03_ESTABILIZACAO.md), o [refinamento de Lançamentos](docs/unslop/ETAPA_04_LANCAMENTOS.md), o [refinamento de Planejamentos](docs/unslop/ETAPA_05_PLANEJAMENTOS.md), o [refinamento das telas restantes](docs/unslop/ETAPA_06_TELAS_RESTANTES.md) e a [validação final e o parecer de integração](docs/unslop/ETAPA_07_VALIDACAO_FINAL.md).

[Fundamentos e migração](docs/new-entry/PHASE_1.md) · [Motor financeiro](docs/new-entry/PHASE_2.md) · [Cartões e recorrências](docs/new-entry/PHASE_3.md) · [Reembolsos e cofrinhos](docs/new-entry/PHASE_4.md) · [Formulário](docs/new-entry/PHASE_5.md) · [Comprovantes e ZIP](docs/new-entry/PHASE_6.md).

## Identidade visual

O experimento Logo Design foi concluído com a identidade **Intervalo**, aplicada ao favicon e à marca da sidebar expandida e do menu móvel. O kit cobre Graphite Green, Escuro Padrão e Claro.

[Manual de identidade](docs/logo-design/kit-final/documentacao/MANUAL.md) · [Instalação da skill](docs/logo-design/ETAPA_01_INSTALACAO.md) · [Conceitos](docs/logo-design/ETAPA_02_CONCEITOS.md) · [Refinamento](docs/logo-design/ETAPA_03_REFINAMENTO_B.md) · [Kit final](docs/logo-design/ETAPA_04_IDENTIDADE_VISUAL.md) · [Integração e validação](docs/logo-design/ETAPA_05_INTEGRACAO.md)

## Finly Evolution

A [base fictícia temporária](docs/evolution/SEED_DATA_TEMPORARIO.md) usa um build e armazenamento separados para avaliação visual. Os testes automatizados mantêm [fixtures sintéticas permanentes](docs/TESTES_SINTETICOS.md).

O ciclo Finly Evolution começa pela fundação técnica. Consulte o [roadmap](docs/evolution/ROADMAP.md), a [auditoria de arquitetura da Etapa 1.1](docs/evolution/FASE_01_ETAPA_01_ARQUITETURA.md), a [auditoria de segurança e privacidade da Etapa 1.2](docs/evolution/FASE_01_ETAPA_02_SEGURANCA.md) e a [organização dos testes na Etapa 1.3](docs/evolution/FASE_01_ETAPA_03_TESTES.md).

Em **Configurações → Diagnóstico**, execute verificações somente de leitura e copie ou exporte um relatório técnico sanitizado. [Diagnóstico](docs/evolution/FASE_01_ETAPA_04_DIAGNOSTICO.md) · [Validação final da Fase 1](docs/evolution/FASE_01_VALIDACAO_FINAL.md)

A Etapa 2.2 mede abertura, navegação, filtros e backup em builds de produção com bases sintéticas. [Relatório e reprodução](docs/evolution/FASE_02_ETAPA_02_DESEMPENHO.md)

O **Modo privacidade** no cabeçalho mascara valores e oculta gráficos monetários. Use **Revelar valor** para editar um campo individual. A preferência fica neste navegador e os arquivos exportados conservam os valores. [Modo privacidade](docs/evolution/FASE_02_ETAPA_03_PRIVACIDADE.md) · [Validação final da Fase 2](docs/evolution/FASE_02_VALIDACAO_FINAL.md)

O Importador Inteligente tem leitores locais, interpretação e contratos para revisar candidatos e calcular o impacto financeiro. A adoção do IndexedDB exige prévia, backup verificável e confirmação explícita. A confirmação transacional e a reversão de lotes comprovados funcionam nos builds com IndexedDB: o `finly-app` e o laboratório. O build comum, sem `FINLY_STABLE_INDEXEDDB=1`, conserva o LocalStorage e permite só a revisão. Modelos e regras aprendidas permanecem neste navegador, fora dos backups financeiros. [Leitores](docs/evolution/FASE_04_ETAPA_01A_FUNDACAO_IMPORTADOR.md) · [Interpretação](docs/evolution/FASE_04_ETAPA_01B_INTERPRETACAO_IMPORTADOR.md) · [Integração e prévia](docs/evolution/FASE_04_ETAPA_01C_INTEGRACAO_IMPORTADOR.md) · [Fundação IndexedDB](docs/evolution/FASE_04_ETAPA_01C2A_FUNDACAO_INDEXEDDB.md) · [Adoção e recuperação](docs/evolution/FASE_04_ETAPA_01C2B_MIGRACAO_INDEXEDDB.md) · [Validação e ativação experimental](docs/evolution/FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md)

## Legado e planejamento futuro

`public/legacy/` preserva no repositório a aplicação HTML de referência v1.1.1, usada pelos testes; nenhum build a publica, e a CSP não libera script inline. `index.html` é a entrada da aplicação React, que lê os dados antigos de `saldoclaro-v1` para importação. Os relatórios da Fase 7 e dos experimentos Unslop e Logo Design registram suas respectivas entregas. O [roadmap v1.2](docs/ROADMAP_v1.2.md) inclui outros recursos planejados e não deve ser confundido com a entrega destas sete fases. Não há conexão bancária automática nem OCR.

## Desenvolvimento assistido

As quatro skills do Finly e os agentes de revisão são documentados em [docs/AGENT_WORKFLOW.md](docs/AGENT_WORKFLOW.md). O agente principal é o padrão; delegação é opcional e limitada a uma thread concorrente.

## Privacidade e licenças

Nunca publique dados reais, credenciais, comprovantes, extratos, backups ou capturas privadas. Veja [segurança e privacidade](docs/SECURITY_PRIVACY.md). As dependências e componentes externos mantêm suas [licenças e atribuições](docs/licenses/). Os efeitos adaptados do React Bits (Light Rays, Magic Bento e Reflective Card, este na tela Cartões) seguem a licença MIT + Commons Clause em [docs/licenses/react-bits.txt](docs/licenses/react-bits.txt): uso dentro do Finly permitido, sem revender ou redistribuir os componentes isolados. O código do Finly usa a [licença MIT](LICENSE).
