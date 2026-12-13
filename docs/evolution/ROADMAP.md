# Finly Evolution — Roadmap

Este é o planejamento do próximo ciclo sobre a versão estável com Unslop, infraestrutura de agentes e identidade Intervalo. Cada fase passa por validação própria. O [roadmap v1.2](../ROADMAP_v1.2.md) permanece como referência histórica.

| Fase | Escopo aprovado | Dependência e saída esperada |
| --- | --- | --- |
| **1 · Fundação técnica** | Arquitetura, segurança e privacidade, testes automatizados e diagnóstico interno. | Definir limites entre módulos, proteger os contratos atuais e estabelecer verificações reproduzíveis antes de ampliar a aplicação. A [Etapa 1.1](FASE_01_ETAPA_01_ARQUITETURA.md) cobre arquitetura, a [Etapa 1.2](FASE_01_ETAPA_02_SEGURANCA.md), segurança e privacidade, a [Etapa 1.3](FASE_01_ETAPA_03_TESTES.md), testes automatizados, e a [Etapa 1.4](FASE_01_ETAPA_04_DIAGNOSTICO.md), diagnóstico interno. [Validação final da Fase 1](FASE_01_VALIDACAO_FINAL.md) |
| **2 · Proteção e estabilidade** | Backup avançado, desempenho e modo privacidade. | Usar o diagnóstico e a linha de base da Fase 1 para medir as mudanças. A [Etapa 2.1](FASE_02_ETAPA_01_BACKUP.md) cobre backup criptografado, recuperação local e formatação monetária (AJ-001). A [Etapa 2.2](FASE_02_ETAPA_02_DESEMPENHO.md) mede desempenho e reduz o trabalho na Visão Geral e em Lançamentos. A [Etapa 2.3](FASE_02_ETAPA_03_PRIVACIDADE.md) acrescenta a máscara visual e a revelação de campos. [Validação final da Fase 2](FASE_02_VALIDACAO_FINAL.md) |
| **3 · Experiência financeira** | Calendário financeiro, central de notificações e dashboard personalizável, Porquinho e rendimentos CDI. | A [Etapa 3.1](FASE_03_ETAPA_01_CALENDARIO.md) entrega o calendário com fonte compartilhada de eventos de leitura. A [Etapa 3.2](FASE_03_ETAPA_02_NOTIFICACOES.md) entrega a Central de notificações local. A [Etapa 3.3](FASE_03_ETAPA_03_DASHBOARD.md) entrega a galeria e a personalização local da Visão Geral. A Etapa 3.4, **Porquinho e rendimentos CDI**, está aprovada. A [preparação](FASE_03_ETAPA_04_PREPARACAO.md) entrega somente o módulo de consulta ao CDI e o padrão de testes sintéticos. A [3.4A](FASE_03_ETAPA_04A_PORQUINHO.md) entrega a fundação financeira e a [3.4B](FASE_03_ETAPA_04B_RENDIMENTOS.md) entrega o motor matemático. A [3.4C](FASE_03_ETAPA_04C_INTERFACE.md) entrega a página do Porquinho, movimentações, simulação e conciliação. A [3.4D](FASE_03_ETAPA_04D_INTEGRACOES.md) integra destinações, contribuições, calendário, avisos e widget. Reutilizar as leituras dos módulos financeiros. Manter as datas de compra, vencimento, pagamento e mês de referência distintas. |
| **4 · Expansão financeira** | Importador inteligente de planilhas e extratos com estruturas variadas, reconhecimento de campos, classificação, detecção de duplicidades e revisão humana. Investimentos com poupança, CDB, renda fixa, simuladores e indicadores econômicos atualizados. | Validar e apresentar a prévia do importador antes da gravação. Em investimentos, distinguir simulações, dados externos datados e valores efetivamente registrados. |
| **5 · PWA** | Aplicativo instalável, funcionamento offline e atualizações seguras. | Validar o ciclo de atualização preservando os dados locais e a capacidade de recuperação. |
| **6 · Integração bancária inteligente** | Conexões opcionais somente leitura, consulta de movimentações e conciliação com o Importador Inteligente. | Depois da PWA, validar viabilidade gratuita e uso individual autorizado, segurança, consentimentos e isolamento. |

Cada entrega deve confirmar a integridade dos cálculos, dos dados, dos backups e do fluxo de uso vigente. Qualquer mudança futura no armazenamento exige uma decisão explícita sobre compatibilidade, validação e recuperação. O ciclo começa pela auditoria arquitetural da Etapa 1.1.

A [validação final da Fase 3](FASE_03_VALIDACAO_FINAL.md) consolidou 77 scripts aprovados, os testes do Seed Data e a revisão Unslop. A fase foi integrada à main em `a637cdf`. A conferência do endereço publicado e da comunicação real com a API do CDI ficou limitada pela rede do ambiente de testes.

A [4.1A](FASE_04_ETAPA_01A_FUNDACAO_IMPORTADOR.md) concluiu os leitores XLSX, XLS, CSV e OFX e a leitura local em lote. A [4.1B](FASE_04_ETAPA_01B_INTERPRETACAO_IMPORTADOR.md) entrega interpretação em worker, candidatos com evidências, agrupamento cronológico e reprocessamento de mapeamentos. A [4.1C](FASE_04_ETAPA_01C_INTEGRACAO_IMPORTADOR.md) integra validação, deduplicação, prévia financeira e metadados compatíveis com backups. A confirmação usa a autoridade IndexedDB no laboratório local autorizado. A [4.1D](FASE_04_ETAPA_01D_INTERFACE_IMPORTADOR.md) entrega o assistente em Lançamentos e Configurações. A [4.1E](FASE_04_ETAPA_01E_HISTORICO_APRENDIZADO.md) entrega histórico, reversão transacional, modelos e aprendizado local. A [4.1F](FASE_04_ETAPA_01F_VALIDACAO_FINAL_IMPORTADOR.md) consolida a validação das 18 funcionalidades, a auditoria de reversão e as medições de volume na Evolution.

A [4.1C.1](FASE_04_ETAPA_01C1_PROTECAO_TRANSACIONAL.md) confirmou uma sobrescrita entre edição manual e pagamento de parcela no protocolo atual. A mudança arquitetural para IndexedDB foi aprovada. A prévia permanece disponível com a confirmação bloqueada.

| Subetapa | Estado |
| --- | --- |
| **4.1C.2A · Fundação transacional** | Implementada e validada em uma camada isolada. [Relatório](FASE_04_ETAPA_01C2A_FUNDACAO_INDEXEDDB.md) |
| **4.1C.2B · Migração segura** | Mecanismo isolado implementado e validado com dados sintéticos. Inclui backup restaurável, adoção explícita, recuperação e diagnóstico de divergência. [Relatório](FASE_04_ETAPA_01C2B_MIGRACAO_INDEXEDDB.md) |
| **4.1C.2C · Integração** | Integração implementada com opt-in no laboratório local. A confirmação pública do Importador permanece bloqueada. [Relatório](FASE_04_ETAPA_01C2C_INTEGRACAO_INDEXEDDB.md) |
| **4.1C.2D · Validação e liberação** | Confirmação transacional habilitada no laboratório local. O corte remoto depende de uma origem HTTPS exclusiva autorizada e verificada. [Relatório](FASE_04_ETAPA_01C2D_VALIDACAO_INDEXEDDB.md) |

A [homologação HTTPS do IndexedDB](INDEXEDDB_ATIVACAO_HOSPEDADA.md#homologação-https-do-laboratório) tem autorização exclusiva para `finly-lab-indexeddb.pages.dev`, com IndexedDB obrigatório e Seed desativado. A abertura HTTPS e a inicialização vazia foram conferidas visualmente pelo usuário. A homologação completa do deployment real permanece pendente e será concluída após a 4.1G.

Durante as fases 3 a 5, use o [Seed Data temporário](SEED_DATA_TEMPORARIO.md) somente no build de laboratório. Antes da entrega definitiva, remova a inicialização automática e descarte exclusivamente o armazenamento experimental. Preserve os registros pessoais e as fixtures sintéticas permanentes.

## 4.1G — Automação e simplificação do Importador Inteligente

Escopo aprovado em 11/12/2026, antes da homologação final e da ativação em produção. A validação manual no laboratório HTTPS reconheceu 114 movimentações em duas abas, mas a prévia inicial bloqueou as 114 por informações e confirmações pendentes. O objetivo é reduzir a revisão repetitiva e manter as garantias financeiras.

| Subetapa | Escopo aprovado | Estado |
| --- | --- | --- |
| **4.1G.1 · Interface e experiência** | Destacar campos obrigatórios pendentes; atualizar avisos ao corrigir campos; cadastrar contas e categorias diretamente no Importador usando fluxos existentes; copiar data de operação para liquidação mediante confirmação quando aplicável; agrupar inconsistências por problema; diferenciar avisos de impedimentos. | Implementada. [Relatório](FASE_04_ETAPA_01G1_INTERFACE_IMPORTADOR.md) |
| **4.1G.2 · Edição e configuração em massa** | Conta e moeda padrão por arquivo ou região compatível; associação coletiva de categorias; regras de liquidação em lote; edição de múltiplas linhas; resolução coletiva de inconsistências; confirmação coletiva somente de linhas com evidências suficientes. | Implementada. [Relatório](FASE_04_ETAPA_01G2_EDICAO_EM_MASSA.md) |
| **4.1G.3A · Reconhecimento, classificação e automação financeira** | Reconhecer estruturas e modelos compatíveis, aproveitar evidências inequívocas, melhorar classificação local e sugestões de contas/cartões/categorias e moeda; reconhecer liquidações, situação de compras no cartão e pagamentos de faturas, conciliando apenas quando comprováveis. | Implementada. [Relatório](FASE_04_ETAPA_01G3A_AUTOMACAO_FINANCEIRA.md) |
| **4.1G.3B · Aprendizado e revisão por exceção** | Memorizar preferências autorizadas, reutilizar modelos e associações, integrar aprendizado ao fluxo coletivo, distinguir aptos, ressalvas e bloqueios, selecionar aptos automaticamente, explicar impedimentos remanescentes e reavaliar após correções; edição coletiva opcional. | Implementada. [Relatório](FASE_04_ETAPA_01G3B_APRENDIZADO_REVISAO.md) |
| **4.1G.3C · Interface, segurança e integração** | Selecionar origem quando inequívoca, mapear múltiplas contas/cartões e categorias em uma etapa, exibir contagens por regra, corrigir textos cortados, ocultar campos não aplicáveis e explicar controles; integrar o fluxo completo e testar proteções financeiras, acessibilidade e Unslop. | Implementada. [Relatório](FASE_04_ETAPA_01G3C_INTERFACE_INTEGRACAO.md) |
| **4.1G.4A · Correções dirigidas da homologação manual** | Corrigir associação conta/cartão, interpretação da situação de compras, resolução coletiva aplicável, seleção automática e seleção vazia, orientação de ativação do motor; testes dirigidos e regressões essenciais. | Implementada. [Relatório](FASE_04_ETAPA_01G4A_CORRECOES_HOMOLOGACAO.md) |
| **4.1G.4B · Validação final e regressões** | Testar grandes volumes, integridade financeira após edição coletiva, preservação das correções manuais, proteções IndexedDB, regressões e Unslop. | Em andamento. Etapa 1 (linha de base) concluída. [Relatório](FASE_04_ETAPA_01G4B1_LINHA_DE_BASE.md). Etapa 2 (limite de gravação) concluída. [Relatório](FASE_04_ETAPA_01G4B2_LIMITE_GRAVACAO.md). Etapa 3 (cenários financeiros) concluída. [Relatório](FASE_04_ETAPA_01G4B3_CENARIOS_FINANCEIROS.md). Etapa 4 (homologação HTTPS): parte automatizada aprovada em loopback; roteiro manual aguardando o usuário. [Roteiro](FASE_04_ETAPA_01G4B4_HOMOLOGACAO_HTTPS.md) |

**Meta da 4.1G.3:** automático por padrão, manual por exceção, sem gravação automática. No ensaio manual da edição coletiva, a prévia de 114 candidatos mostrou 103 alterados, 11 incompatíveis, 96 datas de liquidação e 40 associações de conta, mas nenhuma revisão confirmável. Em outra leitura, os impedimentos incluíram 114 confirmações de evidência, 114 categorias, 68 contas de caixa, 65 datas efetivas, 46 cartões, 46 situações de compra e 38 indicações de pagamento de fatura; as contagens se sobrepõem e não comprovam a natureza real de cada linha. Reproduzir com fixtures sintéticas, sem reutilizar dados pessoais. Não assumir que todo rótulo de cartão significa compra ou pagamento. Distinguir compra, liquidação e quitação de fatura, evitar dupla contagem e usar conciliação existente. Permitir confirmação coletiva de compras somente se cartão, valor, datas, competência, situação e demais requisitos estiverem comprovados, sem conflitos ou dependências não resolvidas. Correspondências aproximadas são sugestões, não autorização. Ressalvas não essenciais podem ser resolvidas mediante decisão explícita (por exemplo, sem categoria); não converter impedimentos financeiros em avisos nem elevar confiança por mera edição. Separar fatos da origem, escolhas autorizadas e sugestões. Medir redução de revisões sem impor uma taxa artificial de aprovação. As etapas 3A, 3B e 3C constituem a mesma 4.1G.3; a 4.1G.4 incluirá a comparação antes/depois em 114, 1.000, 10.000 e 40.000 candidatos, respeitando capacidade de gravação.

**Regras comuns:** preservar layout, identidade, três temas, acessibilidade e AJ-002/003; reutilizar componentes e comandos existentes. Não inventar valores, categorias, contas, moeda ou datas. A data de operação não é necessariamente a data de pagamento; aplicar a equivalência apenas quando o usuário confirmar que os movimentos elegíveis foram efetivamente liquidados nessa data, sem sobrescrever evidências explícitas ou correções manuais. Manter revisão de exceções, duplicidades, parcelas, transferências, faturas, reembolsos e estornos. Mostrar prévia das alterações coletivas, permitir cancelar/desfazer a edição do rascunho e revalidar pelo motor real. Modelos e regras aprendidas são locais, opt-in, contextualizados e editáveis; não substituir campos confirmados nem elevar confiança sem evidência. Manter confirmação final explícita, token vigente e gravação transacional. Cadastros novos exigem consentimento explícito e devem usar a autoridade existente, com atualização/revalidação da prévia e tratamento de falhas; não criar silenciosamente cadastros financeiros. Sem IA externa, backend, dependência paga, dados reais em testes ou redesenho.

### Achados da homologação manual — correções 4.1G.4A

Em 11/12/2026, após restauração de cadastros sintéticos no laboratório, um arquivo de 114 candidatos recebeu edição coletiva de BRL (108 linhas) e datas efetivas autorizadas (64 linhas); seis linhas foram ignoradas por incompatibilidade. A revisão apresentou 67 aptos selecionados automaticamente e 47 bloqueados. O usuário confirmou a importação parcial e a persistência após recarga; a reimportação mostrou exatamente 67 impedimentos de duplicidade comprovada, além de 47 pendências de revisão, 46 conflitos de conta/cartão, 46 situações de compra indefinidas, 38 avisos impeditivos sobre quitação e uma data efetiva ausente. As contagens se sobrepõem. O SHA efetivamente servido pelo deployment e a conferência integral do lote ainda não foram comprovados. Uma compra de combustível foi reconhecida como compra no cartão, mas apresentou situação liquidada e conta incompatível; após revisão manual, o impedimento de situação caiu de 46 para 45. A ação coletiva desse grupo abriu um diálogo sem controles aplicáveis. Na reimportação, a interface mostrou 114 selecionados, zero aptos e seleção automática marcada. Também foi possível abrir prévia vazia antes de preparar os cadastros.

Correções dirigidas, sem redesenho:

- Reproduzir em fixture sintética os rótulos de forma de pagamento Crédito, conta identificada pelo nome do cartão e status Pago/Pendente. Separar compra realizada/prevista de liquidação em caixa e pagamento de fatura. Não inferir quitação a partir de Pago; quando ambíguo, apresentar escolha explícita da interpretação e preservar evidência original. Não assumir que Pendente significa compra futura. Não gravar pagamento de fatura sem vínculo e evidência suficientes.
- Vincular conta do cartão reconhecido de maneira inequívoca quando o rótulo representa o próprio cartão, respeitando conta explicitamente divergente, escolhas manuais e cadastros ativos. Usar a configuração do cartão para calcular competência e vencimento quando aplicável, sem sobrescrever informação explícita nem adivinhar parcelas.
- Oferecer resolução coletiva contextual de situação da compra e dos vínculos elegíveis, inclusive autorização explícita para interpretar status ambíguo da origem. Exibir prévia, contagens, conflitos e desfazer; manter parcelas e operações especiais não comprovadas em revisão individual. Nunca criar pagamento de fatura ou saída de caixa por confirmar compra. Se não houver ação coletiva válida, explicar e não abrir painel vazio.
- Reproduzir e corrigir o estado de seleção automática com zero aptos; preservar desmarcações manuais e distinguir seleção explicitamente manual da automática. Desabilitar preparação de impacto com seleção vazia, com motivo visível; manter bloqueios reais do motor e validação final.
- Detectar ausência do motor financeiro antes da preparação do lote, orientar e oferecer acesso ao fluxo existente de Preparar cadastros sem ativação/migração silenciosa; preservar o rascunho quando seguro ou explicar a necessidade de reler.
- Testes dirigidos de compra confirmada e ambígua, cartão/conta, fatura paga real, parcelas, duplicidades, seleção vazia e revisão coletiva, incluindo reimportação dos 67 registros em cenário sintético equivalente. Registrar resultados sem prometer 114 aptos. Manter a 4.1G.4B e homologação completa pendentes; não iniciar grandes volumes nesta execução.

### Homologação final após a 4.1G

O usuário confirmou visualmente a abertura de `https://finly-lab-indexeddb.pages.dev`, a criação do banco IndexedDB com authority, financial-files e operations, a Visão Geral zerada e a preservação visual. Essas evidências são iniciais e não comprovam a versão exata nem a integridade das gravações. Os ensaios automatizados locais anteriores permanecem registrados; repetir os pertinentes no deployment atualizado após 4.1G.

| Verificação | Estado |
| --- | --- |
| Acesso HTTPS ao laboratório | Conferido visualmente; revalidar no deploy final |
| Inicialização do IndexedDB | Conferida visualmente; revalidar |
| Ausência de Seed Data | Conferida visualmente; revalidar |
| Preservação visual | Conferida visualmente; revalidar três temas |
| `build-info.json`: SHA exato, branch e modo experimental | Pendente |
| Persistência de lançamentos após recarga | Pendente |
| Sincronização e concorrência entre abas | Pendente |
| Importação, revisão e confirmação de arquivos | Pendente; leitura inicial reconheceu candidatos |
| Reversão de importações | Pendente |
| Reimportação sem duplicidades | Pendente |
| Backups e recuperação, incluindo ZIP com comprovantes e .finly | Pendente |
| Procedência upstream do SheetJS e assinaturas | Pendente; HTTP 403 no ambiente anterior |

Executar o roteiro `tests/experimental_hosted_authority_browser.py` com o SHA e o alias reais do deployment, complementando com os testes novos da 4.1G, cabeçalhos, isolamento, falhas, recibos, Firefox/WebKit e dispositivo móvel conforme o procedimento de homologação. Registrar limitações e não declarar aprovação sem evidências. A ativação definitiva em produção exige aprovação separada, resolução da procedência da dependência (ou decisão explícita sobre eventual exceção), ensaio de recuperação e preservação dos dados pessoais. Ordem: 4.1G.1 → 4.1G.2 → 4.1G.3A → 4.1G.3B → 4.1G.3C → 4.1G.4A → 4.1G.4B → homologação HTTPS → ativação segura em produção → 4.2 Investimentos. Não realizar merge automático.

## Fase 6 — Integração bancária inteligente

Planejamento aprovado para depois da Fase 5; nenhuma integração bancária está implementada. O Finly continua local-first e funcional sem conexão com bancos. A integração será opcional, somente leitura, com revisão humana antes da gravação financeira. Open Finance via Meu Pluggy é o candidato inicial, não uma contratação nem uma garantia de disponibilidade.

| Etapa | Escopo planejado |
| --- | --- |
| 6.1 · Pesquisa e viabilidade | Verificar documentação e termos vigentes, cobertura dos bancos, contas/cartões, histórico, limites, consentimento, custos e possibilidade de distribuição gratuita com integrações individuais. Testar primeiro com sandbox/dados sintéticos. |
| 6.2 · Arquitetura e segurança | Escolher serviço intermediário autenticado (Cloudflare Workers gratuito ou conector local, se viável), proteger credenciais, isolar usuários, minimizar dados e revisar riscos. Não expor secrets no frontend, GitHub ou backups. |
| 6.3 · Conexões bancárias | Integrar autorização, instituições, contas, cartões e consentimentos; vincular aos cadastros do Finly, renovar, revogar e desconectar. |
| 6.4 · Sincronização | Consultar histórico disponível, compras, Pix, receitas, transferências, faturas, parcelas, saldos, limites e investimentos conforme cobertura. Paginação, sincronização incremental, falhas, limites, data da última atualização. Não prometer atualização instantânea. |
| 6.5 · Integração financeira | Reutilizar o Importador Inteligente: classificação, recorrências, transferências próprias, deduplicação entre fontes, conciliação com registros manuais e gravação transacional IndexedDB após revisão. Não inventar informações nem contar despesas duas vezes. |
| 6.6 · Interface | Configurações → Financeiro → Conexões bancárias; vinculação, preferências, histórico de consultas, revisão de movimentações e identificação discreta da origem dos lançamentos. Sem novo item na sidebar ou redesenho. |
| 6.7 · Integrações complementares | Visão Geral, notificações, Planejamentos, Porquinhos e Investimentos quando houver evidência suficiente; distinguir saldos bancários consultados dos saldos registrados e projeções. |
| 6.8 · Validação final | Segurança, privacidade, isolamento, consentimento/revogação, falhas, deduplicação, integridade financeira, desempenho, backups, PWA e custo zero. |

**Condições de viabilidade e custo:** meta de R$ 0 de custo adicional, sem API paga, cobrança automática ou dependência de teste temporário. A proposta é cada usuário ter sua própria conta e credenciais Meu Pluggy, até cinco conexões pessoais por titular, sem compartilhar integração ou dados. A gratuidade e a autorização para distribuir um aplicativo que use essas integrações independentes devem ser confirmadas com o provedor na 6.1; não são garantidas pelo limite de cinco conexões. Revalidar planos, limites e cobertura antes de implementar. Se a gratuidade, os termos ou a segurança não permitirem o modelo, interromper a integração e manter importação manual, sem contratar serviço sem autorização.

**Limites:** nunca solicitar senha bancária ao usuário no Finly, iniciar Pix, efetuar pagamentos ou movimentar dinheiro. Não armazenar dados financeiros na nuvem por padrão, não enviar dados à IA externa e não incluir informações sensíveis em logs. Consultas automáticas somente com autorização e controle do usuário. A revisão humana é o padrão; eventual confirmação automática por regras aprovadas será objeto de decisão posterior. Avaliar período inicial e notificações na fase própria. Preservar os três temas, identidade visual, layout, dados e backups.

## Melhorias adicionais — backlog

| ID | Melhoria | Estado |
| --- | --- | --- |
| AJ-001 | Formatação monetária automática semelhante à de aplicativos bancários | Entregue na 2.1 |
| AJ-002 | Remover a alça visual de nove pontos para movimentar widgets no modo Personalizar da Visão Geral. | Concluído e validado. [Relatório](AJUSTES_MOVIMENTACAO_WIDGETS.md) |
| AJ-003 | Arrastar o widget pelo próprio card, exceto controles interativos. | Concluído e validado com AJ-002. [Relatório](AJUSTES_MOVIMENTACAO_WIDGETS.md) |

Backup automático e restauração seletiva continuam em avaliação.

## Fluxo de branches e publicação

- `codex/finly-evolution`: desenvolvimento e homologação, testes automatizados, fixtures sintéticas permanentes, Seed Data fictício temporário, documentação técnica e experimentos isolados.
- `main`: produção; receber somente funcionalidades aprovadas via PR. Usar build comum `npm run build`, saída `dist`, sem modo experimental ou variáveis de laboratório. Instalação nova vazia; preservar registros de usuários existentes.
- Manter verificações e fixtures essenciais no código-fonte para CI/auditoria, sem distribuir cenários de teste ou valores fictícios no aplicativo de produção. Testes de desenvolvimento prioritariamente na Evolution.
- Antes do merge, validar o head exato do PR, build público, ausência de Seed Data ativo, preservação dos dados, backups, regressões financeiras, privacidade e revisão Unslop proporcional. Não publicar com verificações pendentes ou falhas. Conferir deploy e `build-info.json` depois do merge.
- A entrega intermediária 4.1A–E libera leitura, revisão, prévia, histórico, modelos e aprendizado local. Confirmação e reversão exigem o laboratório isolado. A 4.1F registra a conclusão funcional no laboratório e as limitações de procedência da dependência. A ativação definitiva da autoridade IndexedDB exige autorização e validação na origem de destino.
- [Ativação hospedada](INDEXEDDB_ATIVACAO_HOSPEDADA.md) documenta origem exclusiva, homologação sintética, corte estável e recuperação.
- A retirada futura do Seed Data deve remover apenas a inicialização fictícia e, quando autorizado, o armazenamento experimental descartável. Nunca apagar dados pessoais ou regressões sintéticas permanentes nem desativar a autoridade IndexedDB de produção por causa dessa limpeza.
