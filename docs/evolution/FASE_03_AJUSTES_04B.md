# Fase 3 · Ajustes adicionais · Subetapa 4B · AJ-009

## Campos padronizados

- Novo lançamento e edição usam o DatePicker nas datas da operação, compra, previsão de receita ou reembolso, entrada, pagamento ou recebimento confirmado e término opcional de recorrência. A transferência usa o mesmo campo de data da operação.
- As datas dos reembolsos vinculados e de seus cronogramas, das alterações de recorrência, dos pagamentos e recebimentos e dos pagamentos, antecipações e estornos de parcelas também usam o componente.
- Os planejamentos usam DatePicker na data desejada da meta e na data de movimentação do cofrinho.
- O filtro por mês de referência e os demais campos de mês e ano continuam usando MonthPicker. Os dias habituais de fechamento e vencimento continuam numéricos. O calendário financeiro continua utilizando sua navegação existente.

## Componente e revisão Unslop

`src/components/ui/date-picker.tsx` reutiliza as superfícies, botões, ícones, tipografia, animação com suporte a movimento reduzido e estilos do MonthPicker em `src/components/ui/month-picker.css`. A grade de sete colunas, o indicador de hoje, o dia selecionado e as datas fora do intervalo usam os tokens existentes. A inspeção passou pelo modal em desktop e celular, com verificação de foco, alinhamento e legibilidade. Os campos mantêm as alturas da entrada e do planejamento.

As datas são exibidas em `dd/mm/aaaa`. O valor do campo nativo, mantido fora da interação visual, continua em `YYYY-MM-DD` e conserva `FormData`, validação de obrigatoriedade e limites. A aritmética do calendário opera sobre dias civis. Os cálculos financeiros e a persistência permanecem com os contratos anteriores.

Setas movem o foco entre dias. Home e End percorrem a semana. Page Up e Page Down trocam o mês, e Shift com essas teclas troca o ano. A ativação por Enter ou Espaço confirma a data. Escape fecha o calendário e devolve o foco ao campo dentro do modal. O seletor usa a API Popover, já adotada pelo MonthPicker.

## Arquivos

- Componentes compartilhados em `src/components/ui/date-picker.tsx` e `src/components/ui/month-picker.css`.
- Integração nos formulários `EntryComposer.tsx`, `PeopleFields.tsx`, `OperationsManager.tsx`, `Payments.tsx`, `InstallmentPayments.tsx`, `GoalForm.tsx` e `Movements.tsx`.
- Regressões em `tests/check_date_picker_browser.py` e `tests/date_picker_helpers.py`. Os testes de lançamento, rascunho, recorrência, integração, parcelas e comprovantes passaram a selecionar datas pelo controle visível.

## Validação

- `npm run test:quick` aprovou 24/24 scripts e TypeScript. O build de produção e a verificação estática concluíram com sucesso.
- O componente isolado no Chromium confirmou mínimo e máximo, preenchimento obrigatório nativo, teclado, FormData e redefinição de formulário.
- O teste dirigido verificou fevereiro comum e bissexto, viradas de mês e ano, seleção e edição, limpeza opcional, foco, Escape, uso no modal minimizável e FormData no Planejamento. O calendário passou pelo axe e pela validação de responsividade em 1440, 768 e 390 px, nos três temas.
- `npm run test:critical` passou em 37/38 scripts e em TypeScript e build. O único erro ocorreu no teste novo, que tentou abrir Planejamentos com o modal de lançamento ainda aberto. A versão corrigida do teste passou isoladamente no mesmo build, incluindo a gravação de data e valor de aporte. As verificações dirigidas de Novo lançamento, horizonte de recorrência e MonthPicker também passaram.
- Duas verificações extras já falhavam no commit `07d7053`. `check_entry_ui_management.py` espera a confirmação de conferência em um fluxo de salvamento direto. `check_planning_browser.py` diverge na asserção do saldo do cofrinho após retirada. A comparação foi executada em um checkout temporário sem a AJ-009. O teste novo de meta e aporte confirmou as datas ISO e o valor em centavos gravados pelo build atual.
