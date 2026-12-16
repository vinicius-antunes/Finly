# Organização · B: tela de Configurações fora do FinanceApp.tsx (16/12)

Segunda de quatro etapas para dividir o `src/finance/FinanceApp.tsx`. Nada muda na tela: o bloco da tela de Configurações foi movido inteiro para um componente próprio.

## O que mudou

- Novo `src/finance/settings/SettingsPage.tsx` com a busca de configurações, as abas e todos os painéis (Aparência, Privacidade, Financeiro, Categorias, Notificações, Backup, Diagnóstico, Sobre).
- O `FinanceApp.tsx` só renderiza `<SettingsPage />` e continua dono do estado (tema, aparência, base, modais).
- Únicos ajustes de código, sem efeito na tela:
  - Os três botões que abrem a restauração de backup agora chamam `onBackupImport({ legacy, recovery })`, que faz no `FinanceApp.tsx` as mesmas três chamadas de antes.
  - `setNotice` virou `notify` (era só um apelido para a mesma função).
- `FinanceApp.tsx` passou de 1.554 para 1.209 linhas.

## Testes

| Teste | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|
| `tsc -b` e `vite build` | Sem erros | Sem erros | Aprovado |
| Conferência linha a linha | Só as linhas citadas acima diferem do original | Conforme esperado | Aprovado |
| Suíte completa (`tests/run.py all`) | Sem regressão | 112/112 | Aprovado |
