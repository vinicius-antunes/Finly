# Finly Evolution · Etapa 3.4D · Integrações do Porquinho

## Regras financeiras

As destinações são registros versionados no Porquinho e referenciam metas existentes. Um porquinho pode distribuir seu saldo entre várias metas. O saldo livre é o saldo registrado menos o total destinado. O progresso da meta considera sua reserva no cofrinho e os valores destinados no Porquinho. O total do cofrinho, a reserva protegida e as operações de compra seguem as regras anteriores. Para usar dinheiro destinado, o usuário resolve a destinação antes de retirar ou estornar. Arquivar o porquinho ou concluir, cancelar ou arquivar a meta mantém a destinação até sua liberação explícita. A exclusão definitiva de uma meta vinculada exige liberar a destinação primeiro.

As contribuições planejadas têm vigência mensal, dia e status. A referência pode ser valor fixo, salário declarado em Configurações ou salário identificado e liquidado no mês de referência. O percentual usa duas casas decimais, e o resultado é arredondado ao centavo. O dia é limitado ao último dia do mês. Uma referência ausente fica identificada. A soma realizada reúne os depósitos no mês, desconta estornos no mês de origem e fica separada da previsão. O plano preserva o saldo até o registro real do depósito.

## Calendário, notificações e Dashboard

O Calendário tem um evento voluntário por porquinho e mês com origem navegável. Os estados mostram contribuição prevista, parcial, realizada ou pendente. O prazo de uma meta continua sendo um evento separado. O plano do porquinho não é classificado como obrigação nem despesa.

A Central usa os tipos de aviso de contribuição, progresso de metas e lembrete de conciliação. Para contribuições, cada estado de lembrete tem identidade por porquinho e mês. Os marcos de metas são 50% e 100%, com identidade por meta e marco. A conciliação é configurável e parte da última conferência, inclusive quando o saldo informado coincide. As preferências e o histórico existentes são reutilizados.

A galeria tem 18 widgets. O Porquinho começa oculto. A versão compacta destaca o saldo registrado, a intermediária acrescenta rendimentos confirmados e a maior mostra reservas individuais e a evolução registrada no mês. O simulador apresenta estimativas separadas. O modo privacidade mascara valores e desmonta o gráfico.

## Base temporária

A primeira inicialização do build de laboratório usa os comandos financeiros existentes para gerar dados fictícios. O perfil isolado separa dados, preferências, agenda local de notificações, recuperação e comprovantes. Consulte o [procedimento de build, publicação e remoção](SEED_DATA_TEMPORARIO.md). Os testes financeiros permanentes continuam independentes.

## Resultados sintéticos

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
| --- | --- | --- | --- | --- |
| Destinações e retirada | R$ 2.500,00 no Porquinho e R$ 1.500,00 comprometidos | R$ 1.000,00 livres, excedente e retirada acima do livre rejeitados | Saldo livre de R$ 1.000,00 e erros de validação | Aprovado |
| Previsão mensal | Salário de R$ 3.500,00 e 20% | R$ 700,00 sem alteração de saldo | R$ 700,00 e saldo preservado | Aprovado |
| Aportes e estorno | Dois aportes totalizando R$ 300,00, aporte adicional de R$ 400,00 e seu estorno | R$ 400,00 restantes, zero após complemento e R$ 400,00 após estorno | Estados e totais iguais às referências | Aprovado |
| Vínculos e ciclo de vida | Meta arquivada com destinação existente | Preservar destinação e permitir liberar | Valor mantido, aumento bloqueado e liberação aprovada | Aprovado |
| Calendário e Central | Contribuição com prazo fixo, depósitos e lembretes | Um evento mensal, status correto e avisos com IDs únicos | Estados e identidades conferidos, preferências respeitadas | Aprovado |
| Backups | Destinações, planos e depósitos em JSON, ZIP e .finly | Restauração com os mesmos registros | Estado integral igual nos três formatos, e backup anterior aceito | Aprovado |
| Widget | Três porquinhos da base experimental | Igualdade com o total da página, 18 opções e widget oculto por padrão | R$ 6.031,30 nas duas leituras e gráfico exibido após expandir | Aprovado |
| Inicialização | Duas abas na primeira abertura, 117 operações e 14 faturas sintéticas | Um estado validado, sem duplicação nem gravações posteriores ao recarregar | Ambas as abas leram o mesmo estado e os mesmos totais | Aprovado |
| Conteúdo experimental | Duas contas de cartão, três metas, três porquinhos, despesas categorizadas e previsões | Listas, compromissos, notificações e gráfico derivados dos registros | Seis barras e listas de lançamentos, faturas, metas, porquinhos, contribuição e avisos conferidas | Aprovado |
| Edição e exclusão | Nome de reserva atualizado e lançamento avulso excluído | Edição persistente e exclusão sem recriação | Os dois resultados persistiram após recarregar | Aprovado |
| Isolamento | Base pessoal sintética válida, legado e preferências pré-existentes na mesma origem | Preservar chaves pessoais e usar banco experimental separado | Chaves pessoais intactas, IndexedDB experimental acessado e chave legada sem leitura pelo app do laboratório | Aprovado |
| Fronteiras de perfil | Build comum vazio, build experimental em origem diferente e backups dos dois perfis | Build comum sem seed, execução experimental bloqueada fora da origem e rejeição cruzada de backups | Condições verificadas em Chromium | Aprovado |

Passaram **32/32 scripts rápidos**, TypeScript, build estável, build experimental e verificação estática. Também passaram o teste financeiro dirigido, o navegador experimental e as regressões de Porquinho, dashboard personalizável e notificações em Chromium. O teste experimental tem execução dirigida porque exige os dois artefatos e a origem dedicada. Com o build local do guia, execute `python3 tests/experimental_seed_browser.py`.

## Revisão Unslop e evidências

A revisão manteve superfícies, tipografia e controles existentes. A linha da meta ganhou a identificação explícita do cofrinho e uma linha própria para a destinação no Porquinho, evitando confundir o valor gastável com o progresso combinado. O widget mantém informações proporcionais ao espaço, e o gráfico usa somente datas registradas. Em Chromium, a página do Porquinho foi conferida em 1440, 768 e 390 px nos três temas, com axe nas três combinações capturadas. As capturas mostram a mesma base fictícia com indicadores derivados dos registros.

[Capturas de Porquinho, dashboard, lançamentos, faturas, metas, calendário, avisos e widget](porquinho-integracoes-evidencias/)

## Limitações

A origem de laboratório validada foi `http://127.0.0.1:4174`. O guia descreve a publicação em um projeto Cloudflare Pages dedicado. As projeções usam o motor já existente. A tentativa de consulta real ao CDI no Chromium retornou indisponibilidade e o proxy devolveu HTTP 403 na conexão direta. A validação local da interface e respostas simuladas não confirmam CORS nem disponibilidade do SGS. O build principal mantém o aviso de tamanho do Vite.
