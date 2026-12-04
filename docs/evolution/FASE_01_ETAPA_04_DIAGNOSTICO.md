# Finly Evolution · Fase 1 · Etapa 1.4 — Diagnóstico interno

A subaba **Configurações → Diagnóstico** executa a verificação sob demanda. O mesmo painel fica disponível na tela de recuperação quando a base financeira impede a inicialização normal. O painel distingue presença da API de leitura bem-sucedida. Exibe **Não verificado** antes da execução e usa **Operacional**, **Atenção**, **Erro** e **Indisponível** conforme o resultado.

## Instalação e verificações

- O Vite escreve os mesmos metadados em `build-info.json` e no HTML. O painel lê os metadados do documento, preservando a CSP com `connect-src 'none'`. A data UTC é a do build. Campos ausentes aparecem como indisponíveis. No desenvolvimento, a data de build está ausente.
- A instalação mostra a família do navegador e do sistema quando identificável, indicação de conexão do navegador, HTTPS e contexto seguro separadamente. Loopback é um exemplo de contexto seguro sem HTTPS. A indicação de conexão não testa acesso à internet.
- O diagnóstico usa a validação vigente de `finly-v2` e o mecanismo de integridade de comprovantes. Conta entradas por tipo, operações, transferências, faturas, pendências, metas e comprovantes. Verifica arquivos físicos, ausentes, inválidos, órfãos e diários pendentes. Sem base válida, a comparação de vínculos fica indisponível. A consulta IndexedDB é de leitura e aborta a criação da estrutura se ela ainda não existe.
- Uso e quota são estimativas da origem, e o tamanho dos arquivos vem do catálogo físico local. Os testes não sondam capacidade de gravação, não descartam arquivos e não modificam dados pessoais.

## Compartilhamento

Os botões de cópia e exportação entregam o mesmo JSON, identificado por `reportVersion`. A saída inclui metadados do build, disponibilidade de APIs, estados, contagens, uso estimado e limitações. Os erros são códigos fixos da última execução, sem pilhas ou mensagens copiadas do navegador. O relatório exclui valores, identificadores de operações, descrições, nomes de comprovantes, bytes de arquivos e string completa de agente do navegador. A cópia depende da permissão da área de transferência. A exportação permanece disponível como alternativa.

[Implementação do relatório](../../src/finance/diagnostics/report.ts) · [Teste no navegador](../../tests/check_diagnostics_browser.py) · [Consolidação da Fase 1](FASE_01_VALIDACAO_FINAL.md)
