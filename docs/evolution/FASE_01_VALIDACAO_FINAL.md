# Finly Evolution · Validação da Fase 1

A Fase 1 prepara a fundação técnica do Finly local-first. Os quatro resultados estão disponíveis na branch `codex/finly-evolution` para revisão da `main`.

| Etapa | Entrega |
| --- | --- |
| 1.1 · Arquitetura | Limites de módulo documentados e remoção de um ciclo de tipos entre estado, comprovantes e planejamento. [Relatório](FASE_01_ETAPA_01_ARQUITETURA.md) |
| 1.2 · Segurança e privacidade | Recuperação legada, proteções em exportação e renderização, entrada de URL defensiva, CSP e testes sintéticos. [Relatório](FASE_01_ETAPA_02_SEGURANCA.md) |
| 1.3 · Testes automatizados | Execuções rápida, crítica e completa. Restauração concorrente coberta com duas abas reais. [Relatório](FASE_01_ETAPA_03_TESTES.md) |
| 1.4 · Diagnóstico | Instalação, armazenamento e integridade sob demanda, com relatório local sanitizado. [Relatório](FASE_01_ETAPA_04_DIAGNOSTICO.md) |

## Validação local

| Execução | Resultado |
| --- | --- |
| `npm run test:critical` | 26/26 scripts e 2/2 verificações de preparação em 143,3 s. |
| `npm run test:all` | 50/50 scripts e 2/2 verificações de preparação em 434,8 s. Nenhuma falha. |
| Acessibilidade | 42 auditorias axe-core sem violações, incluindo Diagnóstico nos três temas. |
| Teste dirigido de diagnóstico | Metadados do build e campos indisponíveis, CSP, teclado, tema, cópia e exportação, dados inválidos, falhas de APIs, arquivo ausente, órfão e ausência de gravações financeiras passaram em Chromium. |

O build, TypeScript, publicação, infraestrutura de agentes e as regressões financeiras, de segurança, navegação, persistência e backup integram as contagens acima. Firefox e WebKit continuam sem validação neste ambiente.

## Parecer

A Fase 1 está pronta para revisão. A aplicação permanece local, com os contratos financeiros e de backup preservados. O relatório técnico oferece uma leitura pontual e não substitui teste de escrita nem comprova uma conexão com a internet. A execução remota e a publicação do preview ficam vinculadas às verificações do pull request. A Fase 2 depende de aprovação.

Na revisão remota, o teste de enquadramento assumia que todo Chromium representava um frame bloqueado como `contentDocument === null`. A regressão passou a esperar o evento de violação de CSP e a verificar a ausência da interface legada no frame. O teste dirigido passou após o ajuste. O executor também passa a identificar o script reprovado nas anotações do GitHub Actions.
