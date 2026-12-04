# Finly Evolution · Fase 2 · Etapa 2.2 — Desempenho

## Método

Comparação da base `bd32406` com a Etapa 2.2. Node.js 24.22.1 e Chromium 156 em modo headless. O mesmo script serviu cada build com os cabeçalhos de produção, usando contextos descartáveis, viewport de 1440 × 900, locale pt-BR, tema padrão e movimento reduzido. Cada mediana no navegador usa três contextos novos. No Node, cada mediana usa 25 amostras após três aquecimentos para cada operação. Nenhuma métrica usa dados financeiros reais.

As bases contêm operações de despesas, receitas e reembolsos e uma parte de lançamentos legados, distribuídos em seis meses, com liquidações sintéticas no ledger. A prévia e a restauração do arquivo criptografado foram cronometradas separadamente. A restauração ocorreu em outro perfil vazio e o resultado foi comparado com o estado original. Os anexos e a proteção de bases existentes foram verificados nas regressões funcionais existentes.

A medição de início vai da navegação até o primeiro título e até o SVG do gráfico. O volume de JS é o conteúdo descomprimido solicitado até o gráfico. A memória é uma amostra do heap JS via DevTools, sujeita ao momento da coleta de lixo. As interações incluem automação, atualização do DOM e, quando aplicável, dois quadros. As contagens de commits são da raiz React e não indicam quantos componentes renderizaram. O Node mede funções do Finly com um substituto em memória para o LocalStorage. O navegador mede separadamente o custo das operações brutas de leitura e gravação.

## Alterações e decisões

- **Lançamentos.** `FinanceApp.tsx` conserva a projeção de linhas enquanto o estado financeiro permanece estável. `EntriesWorkspace.tsx` reaproveita seleção, totais, categorias e índices ao paginar ou abrir controles. `entries.ts` normaliza os critérios uma vez e reutiliza a comparação pt-BR. A tabela continua mostrando até 50 linhas por página. Ordenação, totais e CSV continuam considerando os resultados pertinentes.
- **Visão Geral.** O cálculo por mês é compartilhado com a composição principal e a consulta de reembolsos usa o índice de liquidações existente, incluindo estornos. O formatador monetário pt-BR é reutilizado nos pontos que já o usavam.
- **Carregamento.** O experimento com chunks adicionais retirou 61.682 bytes do JS carregado até o gráfico, mas aumentou a primeira abertura de Planejamentos de 48 para 821 ms com 10.000 registros e de 54 para 831 ms com 1.000. O primeiro formulário também ficou mais lento. Os chunks experimentais foram descartados. O gráfico, Light Rays e o processamento ZIP mantêm o carregamento sob demanda existente.
- **Escopo.** A paginação existente limita os nós da tabela e foi mantida. Virtualização, mudanças de persistência e novos workers foram avaliados e ficaram fora desta etapa. Os custos de leitura, validação e backup continuam separados dos ganhos de filtro e de renderização. A criptografia e os limites existentes foram preservados.

## Limites

O JSON compacto tem 301.033 bytes para 1.000 registros e 3.005.183 bytes para 10.000. Ambos foram gravados no Chromium. O cenário de 50.000 gera 15.063.583 bytes e foi rejeitado pelo validador de `operations` antes do teste de navegador. A coleção do ledger admite até 20.000 operações e o vetor legado requer menos de 20.000 lançamentos. O limite de importação JSON de 4 MiB continua vigente. A quota real do LocalStorage depende do navegador e da origem, e o tamanho do arquivo depende dos textos, vínculos e liquidações.

## Resultados

O build completo passou de 1.358.817 para 1.359.270 bytes. O JS do React passou de 1.096.334 para 1.096.787 bytes, ou de 342.564 para 342.686 bytes com gzip. Até o gráfico, o navegador carregou 1.059.711 e 1.060.164 bytes de JS, respectivamente. Após descartar os chunks, o aumento do JS inicial foi de 453 bytes.

### Chromium

| Medida | 1 mil antes | 1 mil depois | 10 mil antes | 10 mil depois |
| --- | ---: | ---: | ---: | ---: |
| Primeiro título (ms) | 223,3 | 210,0 | 225,2 | 219,1 |
| Primeiro gráfico (ms) | 521,1 | 507,5 | 536,7 | 535,4 |
| Heap JS após o gráfico (MiB) | 9,37 | 9,38 | 20,53 | 20,11 |
| Navegar a Lançamentos (ms) | 187,0 | 154,5 | 220,0 | 177,9 |
| Busca em todos os meses (ms) | 160,3 | 110,7 | 493,3 | 160,2 |
| Próxima página (ms) | 189,0 | 139,6 | 339,6 | 160,1 |
| Primeira abertura do formulário (ms) | 260,0 | 154,6 | 396,3 | 191,7 |
| Primeira abertura de Planejamentos (ms) | 53,9 | 50,1 | 48,4 | 48,2 |
| Escrita bruta no LocalStorage (ms) | 2,0 | 2,6 | 10,8 | 8,8 |
| Leitura bruta no LocalStorage (ms) | 0,1 | 0,0 | 0,2 | 0,2 |
| Exportar .finly (ms) | 153,9 | 143,3 | 305,6 | 267,0 |
| Desbloquear .finly e preparar prévia (ms) | 227,1 | 242,3 | 225,6 | 227,3 |
| Confirmar restauração .finly (ms) | 131,9 | 123,4 | 1.133,0 | 1.151,5 |

O cenário de 10 mil caiu 68% no filtro e 53% na troca de página. Os commits React permaneceram em sete até o gráfico e em dois durante o filtro. O ganho ocorreu no trabalho por atualização. A prévia .finly foi 15,3 ms mais lenta com 1.000 registros e a confirmação foi 18,5 ms mais lenta com 10.000. Como o fluxo de backup não mudou e a amostra é pequena, esses resultados registram variação observada.

### Funções medidas no Node.js

| Medida | 1 mil antes | 1 mil depois | 10 mil antes | 10 mil depois |
| --- | ---: | ---: | ---: | ---: |
| Cálculo financeiro mensal (ms) | 0,08 | 0,09 | 0,89 | 0,97 |
| Projetar linhas de lançamentos (ms) | 0,25 | 0,25 | 1,50 | 1,54 |
| Listar e ordenar todos os registros (ms) | 5,98 | 0,89 | 48,85 | 9,60 |
| Filtrar e ordenar por texto (ms) | 4,10 | 3,59 | 45,58 | 36,80 |
| Formatar 50 valores (ms) | 1,28 | 0,02 | 1,22 | 0,02 |
| Montar série do gráfico (ms) | 0,52 | 0,50 | 2,24 | 2,22 |
| Ler, analisar e validar (ms) | 3,45 | 3,46 | 34,26 | 34,64 |
| Validar e serializar para gravação (ms) | 2,72 | 2,41 | 30,36 | 31,17 |
| Serializar JSON para exportação (ms) | 0,75 | 0,73 | 8,92 | 9,19 |
| Preparar a prévia JSON (ms) | 4,44 | 4,17 | 41,19 | 43,43 |

## Reprodução

Com um build da revisão desejada e Playwright instalado, execute:

```sh
npm run build
python3 tests/measure_performance.py dist
node tests/measure_performance.mjs 1000
node tests/measure_performance.mjs 10000
node tests/measure_performance.mjs 50000
```

Execute as medições sem builds ou suítes de navegador concorrentes. Os tempos são diagnósticos locais e os testes funcionais não dependem de um limite de latência.

## Validação funcional

- `check_entries.mjs` passou com nova cobertura para critérios acentuados e espaços, ordenação estável por ID e busca vazia.
- `check_entries_browser.py` e `check_entry_ui_browser.py` passaram no Chromium. Cobrem filtros e edição, cinco tipos de entrada, persistência, teclado, desktop, celular e temas. A formatação pt-BR e a recuperação do backup criptografado também passaram no teste dedicado da Etapa 2.1.
- `npm run test:static` passou. Foram usados somente dados sintéticos.
- `npm run test:critical` passou com 28 de 28 scripts e 2 de 2 verificações de preparação (TypeScript e build), em 181,2 s. A validação incluiu diagnóstico, CSP, comprovantes, cálculos financeiros, backup criptografado, acessibilidade, navegação e os três temas. Os invariantes e formatos persistidos foram preservados.
