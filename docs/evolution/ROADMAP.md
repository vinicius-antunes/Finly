# Finly Evolution — Roadmap

Este é o planejamento do próximo ciclo sobre a versão estável com Unslop, infraestrutura de agentes e identidade Intervalo. Cada fase passa por validação própria. O [roadmap v1.2](../ROADMAP_v1.2.md) permanece como referência histórica.

| Fase | Escopo aprovado | Dependência e saída esperada |
| --- | --- | --- |
| **1 · Fundação técnica** | Arquitetura, segurança e privacidade, testes automatizados e diagnóstico interno. | Definir limites entre módulos, proteger os contratos atuais e estabelecer verificações reproduzíveis antes de ampliar a aplicação. A [Etapa 1.1](FASE_01_ETAPA_01_ARQUITETURA.md) cobre arquitetura, a [Etapa 1.2](FASE_01_ETAPA_02_SEGURANCA.md), segurança e privacidade, a [Etapa 1.3](FASE_01_ETAPA_03_TESTES.md), testes automatizados, e a [Etapa 1.4](FASE_01_ETAPA_04_DIAGNOSTICO.md), diagnóstico interno. [Validação final da Fase 1](FASE_01_VALIDACAO_FINAL.md) |
| **2 · Proteção e estabilidade** | Backup avançado, desempenho e modo privacidade. | Usar o diagnóstico e a linha de base da Fase 1 para medir as mudanças. A [Etapa 2.1](FASE_02_ETAPA_01_BACKUP.md) cobre backup criptografado, recuperação local e formatação monetária (AJ-001). A [Etapa 2.2](FASE_02_ETAPA_02_DESEMPENHO.md) mede desempenho e reduz o trabalho na Visão Geral e em Lançamentos. A restauração deve preservar dados e anexos ou abortar com informação suficiente para recuperação. |
| **3 · Experiência financeira** | Calendário financeiro, central de notificações e dashboard personalizável. | Reutilizar as leituras dos módulos financeiros. Manter as datas de compra, vencimento, pagamento e mês de referência distintas. |
| **4 · Expansão financeira** | Importador inteligente de planilhas e extratos com estruturas variadas, reconhecimento de campos, classificação, detecção de duplicidades e revisão humana. Investimentos com poupança, CDB, renda fixa, simuladores e indicadores econômicos atualizados. | Validar e apresentar a prévia do importador antes da gravação. Em investimentos, distinguir simulações, dados externos datados e valores efetivamente registrados. |
| **5 · PWA** | Aplicativo instalável, funcionamento offline e atualizações seguras. | Validar o ciclo de atualização preservando os dados locais e a capacidade de recuperação. |

Cada entrega deve confirmar a integridade dos cálculos, dos dados, dos backups e do fluxo de uso vigente. Qualquer mudança futura no armazenamento exige uma decisão explícita sobre compatibilidade, validação e recuperação. O ciclo começa pela auditoria arquitetural da Etapa 1.1.
