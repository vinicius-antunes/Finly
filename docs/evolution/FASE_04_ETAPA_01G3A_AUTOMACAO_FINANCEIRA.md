# Finly Evolution · 4.1G.3A · Reconhecimento e automação financeira

## Decisões

- O mapeamento reconhece variações de cabeçalhos de transação, liquidação e compra. Em uma tabela com modelo salvo, o editor compara a estrutura e a instituição e destaca os modelos compatíveis. Um único modelo compatível já aparece selecionado para aplicação explícita.
- Nomes equivalentes por normalização e apelidos exatos usam o cadastro correspondente. Nomes apenas semelhantes e categorias inferidas pela descrição permanecem sugestões. O editor pede uma ação explícita para preencher uma sugestão. Um padrão de BRL autorizado na edição coletiva continua válido para a sessão. Moeda estrangeira continua bloqueada.
- Uma data efetiva inequívoca em coluna de data reconhecida ou mapeada explicitamente permite reconhecer uma receita, despesa ou pagamento de fatura como liquidado quando a situação está ausente. Rótulos genéricos, como “Pagamento”, continuam pedindo confirmação de situação. Uma data efetiva junto de situação pendente gera impedimento. Data da operação, data bancária e vencimento mantêm significados próprios.
- Compras com estado comprovado podem participar da revisão coletiva. O motor confere valor, cartão, competência, vencimento, duplicidades e dependências. Uma indicação genérica de pendência de cartão exige revisão individual, assim como parcelas, transferências, estornos e reembolsos.
- Uma quitação explicitamente identificada usa a conciliação de faturas existente. Com cartão conhecido, o vencimento documentado pode identificar a competência pelo dia configurado. O motor confere o vínculo e o saldo. Pagamentos de fatura mantêm a conferência individual e geram somente a liquidação da fatura.

O resumo do assistente acompanha as pendências de campos após correções. O painel de evidências identifica dados de origem, sugestões e escolhas registradas. A análise de impactos e duplicidades continua na prévia financeira. A gravação usa a confirmação explícita e o token da autoridade IndexedDB. O fluxo utiliza os painéis e controles atuais e mantém a seleção automática de aptos e o aprendizado em lote fora desta subetapa.

## Comparação com 114 movimentações

A mesma fixture sintética foi executada no commit-base `d98906e` e nesta revisão, com os mesmos cadastros, datas e verificações. O lote inclui receitas, despesas, compras, quitações, moedas incompatíveis, duplicidades, parcelas, datas ambíguas e divergências de situação. A comparação não reproduz os arquivos pessoais do ensaio manual.

| Medida | Antes | Depois |
| --- | ---: | ---: |
| Candidatos reconhecidos | 114 | 114 |
| Linhas aptas na primeira prévia financeira | 3 | 71 |
| Linhas bloqueadas na primeira prévia financeira | 111 | 43 |
| Revisões elegíveis no fluxo coletivo | 0 | 68 |
| Linhas fora da revisão coletiva | 114 | 46 |

As três linhas aptas que excedem as 68 revisões coletivas são as primeiras ocorrências de pares semelhantes contabilizadas na prévia geral. A verificação coletiva preserva a revisão individual dos dois lados desses pares. A seleção com impedimentos continua indisponível para confirmação.

## Testes sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Receitas, despesas e cartão | 32 despesas de 1.234 centavos, 20 receitas de 3.560 e 16 compras de 2.500 | 68 operações, 52 liquidações em caixa e 16 compras sem liquidação de caixa | 68 operações, 52 liquidações na data comprovada e 16 compras na competência informada. Total das liquidações de 110.688 centavos. | Aprovado |
| Quitação | Fatura existente com saldo de 4.000 centavos, quatro pagamentos e vencimento comprovado | Quitar a fatura sem nova despesa e recusar vencimento divergente | Quatro pagamentos encerraram o saldo. Zero operações ou liquidações de lançamento adicionais. Divergência bloqueada. | Aprovado |
| Sugestões e modelos | Conta e categoria semelhantes, modelo estrutural e modelo vinculado a instituição | Manter sem vínculo até escolha e sugerir modelo apenas em contexto compatível | Sugestões de conta e categoria mantiveram os campos efetivos em branco. Cabeçalho ou instituição divergente não produziu sugestão de modelo. | Aprovado |
| Exceções | Pares semelhantes, moeda estrangeira, datas ambíguas, parcelas e situação contraditória | Proteger contra confirmação coletiva indevida | 46 linhas continuaram fora da revisão coletiva. A fixture original e o snapshot foram preservados sem escrita. | Aprovado |
| Fórmulas | Planilha XLSX com datas efetivas em fórmulas, com e sem situação declarada | Preservar o conteúdo para revisão e impedir qualificação automática | Nenhuma das duas linhas foi qualificada para revisão coletiva ou ficou apta sem conferência. | Aprovado |
| Interface e IndexedDB | Despesa e compras de cartão comprovada e ambígua em perfil descartável | Mostrar situações reconhecidas, sugerir modelo compatível, separar a exceção e gravar só com consentimento | Duas linhas na prévia, snapshot intacto até a confirmação e uma única gravação no laboratório. A despesa recebeu liquidação de 1.234 centavos. A compra de 2.501 centavos ficou vinculada ao cartão, sem saída de caixa adicional. | Aprovado |

## Revisão Unslop

A revisão no Chromium a 390 px conferiu os rótulos de situação de compra, a sinalização do modelo, a prévia financeira e o conteúdo de evidências. Os ajustes reutilizam tipografia, temas, grade, diálogo e estilos existentes. A homologação no deployment HTTPS segue no roteiro das etapas posteriores.

TypeScript, builds estável e experimental e verificações estáticas, de agentes e de publicação passaram. A suíte rápida aprovou 41/41 scripts e a crítica aprovou 63/63, incluindo as regressões de personalização dos widgets. Após restringir o reconhecimento automático de datas genéricas e de fórmulas, a suíte rápida, os builds e os cenários dirigidos nos dois perfis Chromium foram repetidos.
