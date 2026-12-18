# M7: cadastros ativados sem backup em base nova (18/12)

Achado na revisão do celular: no finly-app (base nova), criar cartão só ficava disponível depois de "Preparar cadastros", que pedia exportar um backup e confirmar. Esse passo protege dados do formato antigo, mas aparecia também em base sem nada para proteger.

## O que mudou

- **Regra de "sem dados antigos"** (`isEmptyEntryInstallation` em `src/finance/entry-system/state.ts`): o backup continua obrigatório quando houver lançamentos ou pendências antigas, status de fatura, contas legadas alteradas, comprovantes, migração em andamento, chave desconhecida ou o Finly antigo (`saldoclaro-v1`). Planejamentos, porquinhos, investimentos e referências financeiras (como a reserva) deixam de bloquear, porque a ativação só acrescenta cadastros vazios e não altera nenhum deles. A chave `investments` entrou na lista de chaves conhecidas.
- **Configurações > Financeiro/Categorias:** sem cadastros e sem dados antigos, a ativação acontece sozinha ao abrir a aba ("Preparando cadastros…" por um instante) e já aparecem Gerenciar contas e Gerenciar cartões. Uma tentativa por revisão; se não salvar, volta o botão "Preparar cadastros".
- **Com dados antigos:** nada muda. O botão "Preparar cadastros" segue com exportar backup, validar e confirmar.
- O "Novo lançamento" já ativava sozinho em base vazia e passa a usar a mesma regra.

## Testes

| Teste | Dados sintéticos | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| `check_empty_activation.mjs` (ampliado) | `empty()` com variações | Pendência, status de fatura, chave desconhecida, contas legadas alteradas e Finly antigo bloqueiam; planejamento, reserva, porquinho e investimento não bloqueiam; investimento preservado após ativar | Conforme esperado | Aprovado |
| `check_porquinho.mjs` (ajustado) | Porquinho sem cadastros | Base só com porquinho conta como sem dados antigos | Conforme esperado | Aprovado |
| `check_catalog_settings_browser.py` (ampliado) | Base vazia; base com meta e reserva; base com 1 lançamento antigo | Vazia e meta/reserva ativam sozinhas, sem botão, preservando meta e reserva; com lançamento antigo o botão aparece e nada é ativado | Conforme esperado | Aprovado |
| `check_importer_ui_browser.py` (ajustado) | Base com lançamento antigo | Importador continua levando à preparação protegida, sem ativar | Conforme esperado | Aprovado |
| `tsc -b`, `vite build`, `tests/run.py quick` e `critical` | Fixtures existentes | Sem regressão | 54/54 e 89/89 | Aprovado |
