# Finly — Controle financeiro pessoal

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-design/kit-final/logotipos/horizontal-white.svg">
  <img alt="Finly — assinatura Intervalo" src="docs/logo-design/kit-final/logotipos/horizontal-light.svg" width="168">
</picture>

O Finly contém a aplicação React, as sete fases de **Novo lançamento** e as melhorias do experimento Unslop. A branch `main` é a referência estável; novas mudanças seguem por pull request.

## Executar a aplicação React

Requer Node.js 24 e npm.

```sh
npm ci
npm run dev -- --port 5173
```

Abra o endereço informado pelo Vite. Para hospedagem estática, execute `npm run build` e publique `dist/`. Não há backend, login, integração bancária, telemetria ou sincronização automática. Uma instalação nova começa vazia; dados existentes nunca são substituídos durante a inicialização.

## Funcionalidades disponíveis

- Central de notificações local com avisos financeiros, histórico e preferências. [Central de notificações](docs/evolution/FASE_03_ETAPA_02_NOTIFICACOES.md)
- Configurações com busca por opção, prévias dos temas e preferências locais de aparência e privacidade. [Aparência e busca](docs/evolution/FASE_03_AJUSTES_05B.md)
- Calendário financeiro mensal, semanal e em lista, com filtros e acesso à origem. [Datas e limites](docs/evolution/FASE_03_ETAPA_01_CALENDARIO.md) · [Fechamento, vencimento e melhor dia estimado dos cartões](docs/evolution/FASE_03_AJUSTES_04A.md)

- Visão Geral compacta com nove widgets iniciais e galeria de 18. Use o ícone de ajustes no cabeçalho para organizar, redimensionar e salvar o layout nesta instalação. [Dashboard personalizável](docs/evolution/FASE_03_ETAPA_03_DASHBOARD.md)
- Sidebar com navegação por hover, fixação e teclado, além do drawer em dispositivos touch.
- Porquinho com reservas, histórico, conciliação, consulta ao CDI e comparação de projeções. [Porquinho](docs/evolution/FASE_03_ETAPA_04C_INTERFACE.md)
- Novo lançamento com cinco abas: Despesa, Receita, Cartão, Reembolso e Transferência; campos contextuais, prévias e proteção contra descarte.
- Contas, cartões e categorias personalizados; sugestões da última origem válida e campos desconhecidos mantidos como desconhecidos. [Cadastros, padrões por modalidade e limite opcional](docs/evolution/FASE_03_AJUSTES_05A.md)
- Pagamentos/recebimentos parciais, identificação salarial explícita, transferências neutras e histórico de estornos/correções.
- Contratos de cartão com fechamento/vencimento, centavos finais exatos, entrada, estimativas de juros, total contratado e ajustes individuais de parcelas/competências.
- Recorrências mensais/anuais, previsão sob comando explícito, alteração de valor, pausa, retomada e cancelamento sem pagamentos automáticos.
- Reembolsos por responsável, vários cronogramas e recebimentos, sem confundir promessa com dinheiro recebido.
- Planejamentos com aportes manuais, histórico, simulação e uso confirmado da reserva em uma única gravação financeira.
- Comprovantes locais em IndexedDB, miniaturas/download, integridade, diagnóstico de órfãos e backup completo ZIP.
- Lançamentos paginados com busca, totais e CSV sobre **todos os resultados filtrados**, preservando o contexto da edição.
- Importador Inteligente em Lançamentos e Configurações, com leitura local de XLSX, XLS, CSV e OFX, revisão editável e prévia do impacto. A confirmação está disponível no laboratório local isolado com IndexedDB. [Interface do Importador](docs/evolution/FASE_04_ETAPA_01D_INTERFACE_IMPORTADOR.md)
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

Limites iniciais: 10 MiB por arquivo, 200 vínculos, 100 MiB de comprovantes locais, 4 MiB por JSON e 106 MiB por ZIP. JPG/PNG/WebP têm prévia; PDF usa download sem interpretador ativo incorporado. Gravação coordenada de arquivos requer IndexedDB, Web Crypto, Web Locks e contexto seguro (HTTPS ou localhost).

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

O Importador Inteligente tem leitores locais, interpretação e contratos para revisar candidatos e calcular o impacto financeiro. A adoção do IndexedDB exige prévia, backup verificável e confirmação explícita. A confirmação transacional do Importador está disponível pela API no laboratório local autorizado em origem isolada. A versão estável e o laboratório hospedado atual conservam o LocalStorage e o bloqueio da confirmação. [Leitores](docs/evolution/FASE_04_ETAPA_01A_FUNDACAO_IMPORTADOR.md) · [Interpretação](docs/evolution/FASE_04_ETAPA_01B_INTERPRETACAO_IMPORTADOR.md) · [Integração e prévia](docs/evolution/FASE_04_ETAPA_01C_INTEGRACAO_IMPORTADOR.md) · [Fundação IndexedDB](docs/evolution/FASE_04_ETAPA_01C2A_FUNDACAO_INDEXEDDB.md) · [Adoção e recuperação](docs/evolution/FASE_04_ETAPA_01C2B_MIGRACAO_INDEXEDDB.md) · [Validação e ativação experimental](docs/evolution/FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md)

## Legado e planejamento futuro

`public/legacy/` preserva a aplicação HTML de referência v1.1.1; `index.html` é a entrada da aplicação React. Ela pode ser aberta separadamente e mantém seu próprio armazenamento. Os relatórios da Fase 7 e dos experimentos Unslop e Logo Design registram suas respectivas entregas. O [roadmap v1.2](docs/ROADMAP_v1.2.md) inclui outros recursos planejados e não deve ser confundido com a entrega destas sete fases. Não há importação bancária CSV, integração automática, OCR ou serviço de nuvem implementado.

## Desenvolvimento assistido

As quatro skills do Finly e os agentes de revisão são documentados em [docs/AGENT_WORKFLOW.md](docs/AGENT_WORKFLOW.md). O agente principal é o padrão; delegação é opcional e limitada a uma thread concorrente.

## Privacidade e licenças

Nunca publique dados reais, credenciais, comprovantes, extratos, backups ou capturas privadas. Veja [segurança e privacidade](docs/SECURITY_PRIVACY.md). As dependências e componentes externos mantêm suas [licenças e atribuições](docs/licenses/). O projeto não concede uma licença própria de reutilização neste estágio.
