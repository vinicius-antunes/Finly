# Finly Evolution · Preparação da Etapa 3.4

O [AGENTS.md](../../AGENTS.md) passa a exigir dados sintéticos proporcionais, isolamento dos registros reais, comparação financeira independente, fixtures reutilizadas e datas e taxas determinísticas. O [guia de testes sintéticos](../TESTES_SINTETICOS.md) inclui exemplos do formato de registro.

## Consulta compartilhada do CDI

`src/finance/indicators/cdi.ts` disponibiliza `cdi.get()` e `cdi.refresh()`. O retorno identifica a fonte, a data de referência individual e o instante da coleta. As taxas são percentuais em texto decimal, com a precisão devolvida pelo SGS. A série anualizada é consultada diretamente.

| Série SGS | Unidade esperada | Endpoint |
| --- | --- | --- |
| 12 | % a.d. | [Última observação](https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados/ultimos/1?formato=json) |
| 4389 | % a.a., base 252 dias úteis | [Última observação](https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json) |

O módulo valida formato, data civil e taxa decimal. Só substitui `finly-cdi-sgs-v1` após validar as duas respostas. Consultas simultâneas compartilham a mesma operação. A consulta normal espera uma hora e a manual pode revalidar após um minuto. O limite de tempo é de cinco segundos. Uma falha usa a última resposta válida como desatualizada, quando disponível. A resposta também é desatualizada após 24 horas sem coleta ou a partir de cinco dias corridos de idade de uma das observações, pela data de Brasília. O prazo de idade é uma regra do cliente e não representa um calendário de publicação do SGS.

A CSP permite conexões apenas a `https://api.bcb.gov.br`. As requisições omitem credenciais e referenciador e rejeitam redirecionamentos. O módulo usa somente os endpoints públicos. Preferências financeiras e arquivos de backup ficam fora da consulta e do cache. A aplicação não carrega o módulo em nenhuma tela nesta preparação.

## Verificação

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Leitura das duas séries | Datas fixas de 03 e 04/12/2026 e taxas textuais 10.92 e 0.041234 | Preservar datas, unidades e taxas | Campos e valores iguais às respostas da fixture | Aprovado |
| Controle de frequência | Relógio fixo e chamadas simultâneas | Compartilhar consulta e respeitar intervalos | Cache, chamadas agrupadas e atualização manual confirmados | Aprovado |
| Falha e recuperação | 503, cache válido, cache corrompido e quota | Sinalizar falha, preservar a última cotação válida ou retornar indisponível | Cache recuperado na nova instância e nenhuma taxa gerada sem resposta válida | Aprovado |
| Respostas inválidas e antigas | JSON inválido, coleção vazia, datas impossíveis ou futuras e taxas inválidas | Rejeitar respostas inválidas e sinalizar observações antigas | Cache preservado e estados diferenciados | Aprovado |
| Timeout | Requisição sintética pendente até o aborto | Retornar timeout | Requisição abortada e timeout sinalizado | Aprovado |
| Navegador e hospedagem estática | Build com os cabeçalhos do Pages e duas respostas CORS interceptadas | Permitir SGS e manter as demais regras CSP | Chromium recebeu os dados sintéticos e bloqueou a conexão fora da política | Aprovado |

Passaram `node tests/check_cdi.mjs`, `node tests/check_security.mjs`, `python3 tests/check_security_browser.py`, `npm run check`, `npm run build`, `npm run test:static` e as verificações de agentes e publicação. O aviso de tamanho do pacote principal permanece.

A revisão Unslop foi proporcional ao escopo técnico, verificando o diff de interface, os rótulos técnicos e a consistência dos estados. A etapa não introduz uma interface.

O proxy respondeu HTTP 403 ao acesso ao catálogo e à API oficiais. Os metadados e o CORS reais do SGS ainda precisam de confirmação ao vivo. O cenário aprovado em Chromium usa respostas interceptadas e os cabeçalhos de produção locais, sem implantação no Cloudflare nesta etapa. [Catálogo BCB, série 12](https://dadosabertos.bcb.gov.br/dataset/12-taxa-de-juros---cdi) · [Catálogo BCB, série 4389](https://dadosabertos.bcb.gov.br/dataset/4389-taxa-de-juros---cdi-anualizada-base-252)
