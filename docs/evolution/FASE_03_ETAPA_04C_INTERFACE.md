# Finly Evolution · Etapa 3.4C · Interface do Porquinho

O Porquinho fica ao lado de Planejamentos na sidebar. A página lista as reservas ativas e arquivadas, informa o CDI vigente de cada reserva e mostra o total efetivamente guardado. O total inclui os cadastros arquivados. O rendimento do mês soma os créditos, deduções vinculadas e estornos pelas datas registradas. O histórico permite filtrar por mês e tipo e consultar a vigência das taxas.

## Movimentações, conciliação e privacidade

A interface reutiliza os componentes de data e de moeda e grava por `savePorquinho`. Os comandos de cadastro, edição, remuneração, arquivo, movimentação e estorno preservam o histórico. A edição do cadastro altera nome e instituição. A tela bloqueia novas movimentações com data futura. Cada formulário mantém seu identificador em novas tentativas e impede reenvio simultâneo. Se o snapshot mudar, o usuário pode usar os dados atualizados e revisar o rascunho antes de gravar.

O resgate com retenção separa o bruto, o imposto, a taxa e o líquido. O Porquinho baixa o bruto e a conta vinculada recebe o líquido. O mesmo registro produz os dois efeitos, sem nova receita ou despesa. Taxas debitadas da reserva seguem o fluxo próprio. O estorno reverte as duas pontas na data do estorno. A Visão Geral considera o lado da conta na variação dos registros existentes. O saldo guardado continua na página do Porquinho.

A conciliação mostra a diferença entre o saldo registrado e o saldo informado. O usuário escolhe a classificação, informa a justificativa e confirma a prévia. O histórico e a conciliação mantêm a trilha de auditoria. A prévia do backup identifica porquinhos quando o arquivo os contém.

O simulador reutiliza o motor mensal e compara dois percentuais sob o mesmo capital, aportes, prazo e taxa-base. Aproxima o mês a 21 dias úteis. O gráfico histórico usa registros confirmados e começa na data de referência ou em uma movimentação do mês selecionado. O gráfico de projeção fica na simulação. Taxa hipotética é identificada e usada apenas na simulação. O modo privacidade mascara valores e porcentagens individuais e desmonta os gráficos.

## Resultados sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Cadastro e envio em dobro | R$ 1.000,00 e R$ 500,00, primeiro formulário enviado duas vezes no mesmo turno | Dois registros e R$ 1.500,00 | Dois registros e R$ 1.500,00 | Aprovado |
| Movimentações | 2.500 + 300 − 150 + 25 − 5 | R$ 2.670,00 | R$ 2.670,00 | Aprovado |
| Conciliação | R$ 2.670,00 registrados e R$ 2.690,00 informados | Diferença de R$ 20,00 e gravação só após confirmação | Prévia sem gravação e R$ 2.690,00 após confirmação | Aprovado |
| Resgate vinculado | Bruto R$ 100,00, imposto R$ 8,00 e taxa R$ 2,00 | R$ 90,00 na conta, saldo R$ 2.590,00 | Crédito líquido e novo saldo conferidos | Aprovado |
| Edição concorrente | Segunda aba muda a revisão durante edição | Aviso, rascunho mantido e saldo igual após salvar o nome | Revisão exigida, nome alterado e saldo preservado | Aprovado |
| Simulação | R$ 2.590,00 + seis aportes de R$ 300,00 a taxa zero | R$ 4.390,00 estimados e estado financeiro idêntico | R$ 4.390,00 e estado idêntico | Aprovado |
| Arquivo, recarga e restauração | Um porquinho arquivado com seis movimentos e backup JSON feito na interface | Saldo e histórico preservados | R$ 2.590,00 e seis movimentos após recarga e importação | Aprovado |
| Vigência, reativação e estorno | Reativação, nova taxa de 120% e estorno do ajuste de R$ 20,00 | Remuneração atualizada e saldo de R$ 2.570,00 | Taxa, histórico e saldo conferidos | Aprovado |
| CDI sintético | Cotação válida, falha e nova consulta após intervalo | Mostrar indisponibilidade ou marcar cache desatualizado e recuperar | Estados e recuperação conferidos no navegador | Aprovado |
| Privacidade e acesso por teclado | Gráficos, cabeçalho, lista e modal | Mascarar valores, ocultar gráficos e restaurar foco | Cenários passaram em Chromium | Aprovado |

A suíte rápida aprovou 31/31 scripts, incluindo TypeScript, CDI, rendimentos e Porquinho. O build de produção e a verificação estática passaram. Em Chromium, passaram o teste dirigido do Porquinho e as regressões de navegação, privacidade, backup criptografado e integração financeira. A fundação também foi revalidada com JSON, ZIP, .finly, recuperação e quota.

A página do Porquinho e seus gráficos são carregados sob demanda. O pacote principal minificado ficou em 523,97 kB, com o aviso de tamanho do Vite.

## Revisão Unslop

A revisão manteve as superfícies, fontes, botões e a sidebar do Finly. No Porquinho, a ação principal ficou no resumo. A conciliação ganhou margens alinhadas ao título do modal. Os totais passaram a usar um grupo de definição válido, apontado pelo axe, com duas colunas compactas no celular. Os gráficos ganharam legenda e as prévias passaram a explicitar líquido, bruto e diferença antes da gravação.

A matriz usou desktop 1440 × 900, tablet 768 × 1024 e celular 390 × 844 nos três temas. O foco, a largura da página e os estados foram conferidos nas nove combinações. O axe foi executado nas três combinações capturadas.

[Desktop Graphite Green](porquinho-evidencias/lista-desktop.png) · [Tablet Escuro Padrão](porquinho-evidencias/lista-tablet-escuro.png) · [Celular Claro](porquinho-evidencias/lista-celular-claro.png) · [Conciliação](porquinho-evidencias/conciliacao-desktop.png) · [Histórico](porquinho-evidencias/historico-desktop.png) · [Simulação](porquinho-evidencias/simulacao-desktop.png)

## Limitações

A consulta real foi tentada em Chromium sem interceptação e ficou indisponível. A checagem HTTP no ambiente recebeu 403 no proxy. O resultado dos testes interceptados não valida o CORS real do SGS. A projeção é bruta e não reconstitui rendimentos históricos a partir de uma cotação atual. A interface depende de Web Locks para gravar.
