# Finly · Etapa 1 — Auditoria visual com Unslop

**1 de dezembro de 2026 · Visão Geral · Graphite Green**

A auditoria tomou como base o commit `d0ddc50fb109bd7e03f642b4186e5ae83cc2b76d` da branch `codex/finly-unslop-experimento`.

## Diagnóstico geral

A Visão Geral já tem uma base coerente. O saldo projetado domina a leitura, a reserva tem um espaço próprio e os nove blocos financeiros ficam visíveis em 1440 × 900. O que aproxima a tela de um painel genérico é a repetição de superfícies, intensidades e chamadas à ação em blocos com propósitos diferentes. As prioridades mais imediatas são tornar os meses do gráfico legíveis e alinhar as ações do seletor ao que a interface realmente permite.

A identidade Graphite Green funciona. A iluminação verde entra pelo canto superior direito, permanece atrás do conteúdo e mantém a área dos valores sobre grafite sólido. O verde já comunica a ação principal e a posição ativa na navegação. A evolução deve preservar essa iluminação, a composição compacta, a expansão da Sidebar por hover e a paleta de verde, preto e grafite.

## Método e evidências

O Codex reconheceu o Unslop como skill habilitada no repositório. A leitura do método e dos sinais de interface serviu para comparar hierarquia, superfície e interação com as decisões já aprovadas do Finly. Unslop é de Damir Sokolovsky, sob CC BY 4.0. [Skill](../../.agents/skills/unslop/SKILL.md) · [Sinais visuais](../../.agents/skills/unslop/references/signs.md)

A Visão Geral abriu em um servidor Vite local, com Chromium controlado pelo Playwright. As três larguras receberam o mesmo mês de referência e a mesma base sintética, construída a partir da fixture existente de reembolsos e ampliada para ter seis meses no gráfico. Os contextos de navegador eram descartáveis e as solicitações externas foram bloqueadas. O teste verificou que o armazenamento financeiro sintético permaneceu idêntico ao final de cada sessão. [Fixture](../../tests/fixtures/reimbursement-ledger.mjs) · [Medições de interface](evidence/medicoes.json)

![Visão Geral Graphite Green em 1440 px, com menu recolhido e nove blocos financeiros](evidence/home-desktop-1440.png)

| Contexto | Estado registrado | Capturas |
| --- | --- | --- |
| 1440 × 900, mouse e teclado | Tela completa, menu por hover, seletor e gráfico com tooltip aberto por teclado | [Home](evidence/home-desktop-1440.png) · [Menu](evidence/sidebar-hover-1440.png) · [Seletor](evidence/seletor-desktop-1440.png) · [Gráfico](evidence/grafico-teclado-1440.png) |
| 768 × 1024, toque emulado | Dois indicadores principais lado a lado, gráfico de largura inteira e controles do mês na segunda linha do cabeçalho | [Home](evidence/home-tablet-768.png) · [Menu](evidence/sidebar-toque-768.png) |
| 390 × 844, toque emulado | Ações empilhadas, primeiros indicadores em coluna e quatro indicadores secundários em grade de duas colunas | [Home](evidence/home-mobile-390.png) · [Menu](evidence/sidebar-toque-390.png) · [Seletor](evidence/seletor-mobile-390.png) |

### O que funciona e merece continuidade

- **Cabeçalho e mês.** Em 1440 e 768 px, o seletor e o botão Novo lançamento têm 42 px de altura e a mesma coordenada vertical. Em 390 px, ambos ocupam a largura útil em linhas próprias. Escape fechou o seletor e devolveu o foco ao botão nas três larguras. [Desktop](evidence/seletor-desktop-1440.png) · [Mobile](evidence/seletor-mobile-390.png)
- **Hierarquia principal.** O saldo projetado em 32 px, a reserva em 28 px e os valores secundários em 24 px no desktop criam uma gradação útil. A distinção textual entre saldo projetado, saldo registrado, margem e reserva ajuda a interpretar os números. A Plus Jakarta Sans e o traço dos ícones Lucide mantêm a leitura consistente entre conteúdo e navegação. [Home desktop](evidence/home-desktop-1440.png)
- **Interação com dados e navegação.** O gráfico tem uma tabela para leitores de tela e abre o tooltip com as setas do teclado. O menu desktop abriu de 60 para 288 px por hover e manteve o item ativo identificável. O painel de toque ofereceu sete destinos em 768 e 390 px. No celular, fechou após navegar para Lançamentos, mantendo o mês. [Gráfico](evidence/grafico-teclado-1440.png) · [Menu desktop](evidence/sidebar-hover-1440.png) · [Menu móvel](evidence/sidebar-toque-390.png)
- **Superfícies, efeitos e responsividade.** As bordas finas dão contorno ao grafite, com separação suficiente para dispensar mais sombras nos cards. O efeito usou um canvas no desktop e tablet, caiu para o fundo estático em 390 px e desligou o canvas ao emular movimento reduzido no desktop. Nenhum dos três layouts teve rolagem horizontal. [Medições](evidence/medicoes.json) · [Camada de iluminação](../../src/components/visual/RaysBackdrop.tsx)

## Achados e recomendações

### Prioridade alta

| Localização | Problema e evidência | Impacto | Solução recomendada | Risco |
| --- | --- | --- | --- | --- |
| **A1 · Gastos mensais, eixo horizontal** | Os meses quase desaparecem sobre o card. O Chromium retornou preenchimento `#666666` para os rótulos. Comparado à cor sólida computada do card, o contraste nominal é **2,73:1**, abaixo de 4,5:1 para texto normal. [Desktop](evidence/home-desktop-1440.png) · [Gráfico](../../src/finance/MonthlySpendingChart.tsx) | A forma das barras chama a atenção, mas fica difícil identificar o mês de cada barra, sobretudo na largura móvel. | Aplicar ao eixo um token textual temático e confirmar o contraste no estado de repouso, foco e hover. O texto secundário dos cards, por comparação, mediu aproximadamente 6:1 sobre a mesma cor sólida. | **Baixo.** O estilo pode ficar restrito ao eixo. Verificar as abreviações com valores longos e nas três paletas. |
| **A2 · Seletor global, ação Limpar** | Clicar em **Limpar** fecha o seletor e mantém Novembro de 2026 no campo e na URL. O seletor compartilhado exibe a ação para campos opcionais, mas o cabeçalho só aceita períodos preenchidos. [Seletor](evidence/seletor-desktop-1440.png) · [Cabeçalho](../../src/finance/FinanceApp.tsx) · [MonthPicker](../../src/components/ui/month-picker.tsx) | A ação sugere que o período foi apagado, mas não dá retorno dessa limitação. Como o cabeçalho é compartilhado, a dúvida se repete ao navegar. | Representar o período obrigatório no uso do componente pelo cabeçalho. Preservar **Mês atual** e a possibilidade de limpar seletores que realmente aceitam ausência de valor. | **Baixo.** Evitar mudanças no controle de mês, nos filtros e nos demais campos. |

### Prioridade média

| Localização | Problema e evidência | Impacto | Solução recomendada | Risco |
| --- | --- | --- | --- | --- |
| **M1 · Gráfico, identificação e leitura do período** | As seis barras recebem o mesmo degradê. Novembro só é reconhecido pela ordem e pelo rótulo no eixo. A grade não informa escala e valores exatos ficam no tooltip ou na tabela acessível. [Home desktop](evidence/home-desktop-1440.png) · [Tooltip](evidence/grafico-teclado-1440.png) | A tendência geral aparece rapidamente. Para saber qual barra pertence ao mês em foco ou qual a ordem de grandeza, o usuário precisa cruzar rótulos ou interagir. | Atenuar as barras históricas e marcar o mês de referência com cor e peso no rótulo. Testar uma leitura compacta do valor do período com a série atual, mantendo a tabela e o tooltip acessíveis. | **Moderado.** Preservar os seis meses e a comparação proporcional. Conferir mês zerado, valores grandes e o tooltip em mobile. |
| **M2 · Indicadores secundários e ações** | Fatura, despesas, entradas e reembolsos usam o mesmo perímetro e o texto visível **Ver detalhes**. Em 390 px, os cards têm 170 px de largura e a segunda linha chega a 242 px de altura, com quebras de título e explicação. [Mobile](evidence/home-mobile-390.png) · [HomeOverview](../../src/finance/HomeOverview.tsx) | A grade fica regular, mas a diferença entre indicadores informativos e assuntos pendentes depende de ler cada rodapé. A ação é difícil de identificar isoladamente pela legenda visível. | Manter a grade compacta no desktop. Usar verbos e destinos curtos e específicos, e reservar a ênfase de estado para pendências já calculadas. Testar se o conteúdo móvel fica mais escaneável com menos espaço entre valor e contexto, mantendo alvos confortáveis. | **Baixo a moderado.** A mudança de texto é local. Testar quebras de texto e alinhamento com estados variados e valores longos. |
| **M3 · Atenção do mês, distribuição vertical** | No desktop há cerca de 100 px entre o topo do card e o início das ações. O título e as ações ficam separados por uma área vazia, enquanto o bloco vizinho usa o espaço para explicar valor, percentual e barra. [Home desktop](evidence/home-desktop-1440.png) · [Estilos](../../src/styles.css) | Duas pendências importantes ficam menos visíveis ao escanear a parte inferior da tela. | Aproximar as ações do título e dar a cada destino uma linha própria ou um marcador discreto de pendência, reaproveitando os estados existentes. Manter o alinhamento externo dos dois cards. | **Baixo.** Conferir os estados sem pendências e com textos em duas linhas. |
| **M4 · Sidebar desktop, deslocamento do painel** | Ao abrir, a borda esquerda do cabeçalho vai de 110,4 para 338,4 px. A reserva passa a quebrar o trecho de cofrinhos em duas linhas e a faixa de indicadores cresce em altura. [Home desktop](evidence/home-desktop-1440.png) · [Menu por hover](evidence/sidebar-hover-1440.png) | Uma interação rápida com a navegação reposiciona números e pode deslocar a leitura de quem apenas passou pelo menu. | Manter a expansão por hover e foco. Testar uma largura expandida ajustada à largura disponível ou reservar espaço dentro dos cards mais sensíveis à mudança. Escolher pela estabilidade do gráfico e pela leitura dos nomes da navegação. | **Moderado.** Validar hover, foco, transições de toque e a altura do painel em desktops de menor resolução. |

### Prioridade baixa

| Localização | Problema e evidência | Impacto | Solução recomendada | Risco |
| --- | --- | --- | --- | --- |
| **B1 · Visão Geral, tipografia do cabeçalho** | O breadcrumb repete **Visão geral** logo acima do H1, seguido de **Resumo das suas finanças**, em 11 px no celular. [Home mobile](evidence/home-mobile-390.png) · [Cabeçalho](../../src/finance/FinanceApp.tsx) | A primeira leitura usa três textos para apresentar a mesma página antes de chegar ao mês e aos números. | Preservar o contexto de navegação no cabeçalho compartilhado. Na Home, substituir o subtítulo genérico por uma frase curta que explique a leitura do saldo e da reserva, caso os títulos dos indicadores ainda precisem desse contexto. Manter a fonte e calibrar o texto de apoio com os demais rótulos. | **Baixo.** Conferir o espaço vertical e a consistência com as demais páginas. |
| **B2 · Iluminação, superfícies e movimento** | O fundo global funciona como atmosfera. Em áreas com muitas barras verdes, saldo em destaque e botão primário, há pouco espaço para um brilho adicional ter significado. [Desktop](evidence/home-desktop-1440.png) · [Magic Card](../../src/components/visual/MagicCard.tsx) | Intensidades semelhantes reduzem a diferença entre uma indicação de estado, uma ação e um efeito decorativo. | Manter o Light Rays ambiente e o fallback atual. Usar brilho local principalmente para indicar interação e ajustar a intensidade das barras históricas primeiro. Harmonizar bordas existentes antes de acrescentar sombras ou animações. | **Baixo.** Comparar antes e depois no mesmo quadro e manter movimento reduzido. |

## Direção visual

**Product** · Um painel financeiro local para fechar o mês distinguindo o que já foi registrado, o que ainda pesa no orçamento e o que está protegido na reserva.

**Character** · Sereno, preciso e próximo, com valores em primeiro plano e explicações curtas onde o usuário pode tomar uma decisão.

**World** · Uma mesa de fechamento mensal em grafite, com separações finas e luz verde suave que mantém o entorno visível.

**Moments** · A primeira leitura combina saldo projetado e reserva protegida. A segunda liga o mês de referência ao histórico de gastos e às pendências.

**Signature** · O mês em foco recebe a mesma marca verde discreta no seletor e no rótulo do gráfico, acompanhada de ênfase tipográfica legível.

Usar Linear como referência para níveis de texto, Mercury para leitura de valores e superfícies, Raycast para foco e resposta à interação e Ramp para hierarquia entre estado e ação. No Finly, a unidade vem da relação entre o mês escolhido, o valor projetado e as pendências que pedem ação.

## Proposta para a Etapa 2

1. **Corrigir os pontos de maior impacto e menor risco.** Tratar contraste do eixo e ação Limpar no cabeçalho. Validar abreviações, seleção do mês, Escape, retorno do foco e comportamento nos campos opcionais. Preservar o alinhamento de 42 px medido nos controles.
2. **Refinar a leitura da Home em um conjunto curto de mudanças.** Marcar o mês no gráfico, aproximar as ações de Atenção do mês do seu título e tornar os destinos dos indicadores específicos. Comparar tela vazia, mês com despesas e mês com pendências usando dados sintéticos.
3. **Revisar densidade e interação antes do acabamento.** Comparar 1440 × 900, 1366 × 768, 768 × 1024 e 390 × 844. Verificar a estabilidade da grade ao abrir e recolher o menu, a navegação por teclado e toque, os três temas e o movimento reduzido. Só ajustar os brilhos locais se os estados ainda competirem com os dados após essa revisão.

O critério de aceite visual é ler o mês e os valores sem depender de brilho ou hover, reconhecer as ações pelo destino e conservar a composição compacta em desktop. Cada comparação deve usar a mesma base sintética e confirmar a integridade dos registros e da seleção de período. A implementação fica para a Etapa 2 após revisão da direção visual.

## Validação e limites

- Playwright verificou os três layouts, seletor, tooltip por teclado, hover, navegação móvel e fallback para movimento reduzido. Nenhum erro JavaScript foi registrado nas três sessões e houve zero gravações financeiras após preparar a fixture.
- O axe-core reportou zero violações nas verificações WCAG A/AA executadas. O contraste ficou inconclusivo no teste automático para 43 elementos no desktop e seis em cada largura de toque, incluindo o eixo do gráfico. A relação de 2,73:1 foi verificada separadamente a partir das cores computadas, sem contar o brilho de hover. [Medições](evidence/medicoes.json)
- Tablet e celular foram emulados no Chromium. A amostra visual é Graphite Green. Os outros temas e dispositivos físicos ficam na matriz proposta para a implementação.
- `npm run check`, `npm run test:static` e `python3 tests/check_public_release.py` concluíram com sucesso.
