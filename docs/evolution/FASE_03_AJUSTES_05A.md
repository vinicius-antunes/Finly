# Fase 3 · Ajustes adicionais · Subetapa 5A · AJ-008

## Configurações

As subabas seguem a ordem Financeiro, Categorias, Aparência, Privacidade, Backup, Diagnóstico e Sobre. A aba Categorias utiliza o mesmo gerenciador da AJ-005 e mantém o acesso a ele em Novo lançamento. A aba Privacidade indica o comando de privacidade já disponível no cabeçalho. Backup, Diagnóstico e Sobre mantêm seus fluxos.

Financeiro permite cadastrar, editar, arquivar e reativar contas. A edição mantém o identificador e o tipo da conta. Configurações sem o novo motor ativo oferecem a preparação existente. Instalações vazias começam com catálogos vazios e instalações com histórico mantêm a etapa protegida de backup, validação e confirmação.

Cartões permitem editar nome, fechamento, vencimento e regra de compra no dia do fechamento. O limite de crédito é opcional, armazenado como `limitCents` em centavos inteiros e exibido com a privacidade visual aplicada. Esse campo não entra nos saldos, nos pagamentos ou nos cálculos financeiros. Editar o cartão conserva o ID, a conta vinculada e os registros já gravados.

A próxima data estimada de compra usa a regra e o cálculo compartilhados com o Calendário da AJ-007. Os vencimentos registrados nas operações são preservados no calendário de faturas. Quando não existe data registrada, o calendário mantém a estimativa baseada no dia cadastrado. **Ver cartão** continua abrindo o cadastro na aba Financeiro.

Na aba Categorias, as modalidades podem ser ativadas ou desativadas, mantendo os padrões já cadastrados e os vínculos históricos. As categorias continuam aceitando lançamento único e recorrência mensal ou anual conforme a modalidade. Para reembolso, o padrão continua sendo único. Também foram preservados o histórico de nomes e as proteções de categorias em uso.

## Revisão Unslop

A revisão se limitou às subabas e aos campos editados. A navegação e os painéis usam os estilos existentes. O catálogo usa os campos, botões e máscara do projeto. O Chromium verificou navegação por teclado, foco no cartão de origem, legibilidade e ausência de rolagem horizontal em 1440, 768 e 390 px nos três temas.

## Validação

- `check_catalog_settings.mjs` verifica edição com IDs estáveis, preservação das operações, faturas e pagamentos, validação do limite e restauração de JSON e ZIP com registros sintéticos. A leitura do backup anterior continua válida com cartões sem o novo campo.
- `check_catalog_settings_browser.py` cobre subabas, cadastro, edição, arquivamento, reativação, estimativa de compra, limite e privacidade, integração com o calendário e primeira utilização.
- As duas falhas preexistentes registradas na AJ-009 continuam reservadas para tratamento antes da integração à main.
- `npm run test:quick` aprovou 25/25 scripts e TypeScript. Build de produção e scaffold também passaram.
- `check_categories_browser.py` e `check_calendar_browser.py` passaram com os fluxos existentes da AJ-005 e AJ-007. O catálogo passou pela verificação automatizada de acessibilidade com axe.
- Os testes dirigidos de backup, diagnóstico e pagamentos de parcelas também passaram.
- Em `check_navigation_ux.py`, a navegação pelas sete subabas, o foco e as verificações de rota passaram. A etapa seguinte divergiu do valor esperado ao editar uma receita legada. A mesma asserção falhou no commit anterior, `fc1ea98`, com o teste original. A verificação monetária permanece ativa.
