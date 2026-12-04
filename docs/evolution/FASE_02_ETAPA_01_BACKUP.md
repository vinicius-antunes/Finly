# Finly Evolution · Fase 2 · Etapa 2.1

## Backup e recuperação

Em **Configurações → Backup**, abra **Backup criptografado por senha**, informe e confirme uma senha exclusiva e exporte o arquivo `.finly`. Guarde o arquivo e a senha em locais separados. O Finly não guarda a senha nem oferece redefinição. Sem ela, o arquivo pode ficar inacessível.

Para restaurar, selecione o `.finly` no importador, forneça a senha, confira o arquivo e os dados que serão substituídos e confirme. A prévia ocorre após a autenticação e a validação do ZIP interno, incluindo o manifesto e os comprovantes. O mesmo importador mantém suporte ao JSON v1/v2 e ao ZIP completo. A restauração é integral.

- O formato v1 usa prefixo `FINLYBK`, versão de um byte, sal aleatório de 16 bytes e nonce aleatório de 12 bytes. Web Crypto deriva uma chave não exportável de 256 bits com PBKDF2-SHA-256 e 600.000 iterações. AES-GCM autentica o cabeçalho e o ZIP com tag de 128 bits. Cada exportação tem sal e nonce novos. O formato exige contexto seguro e aceita senhas de 12 a 1.024 caracteres.
- O histórico guarda formato e horário das dez últimas exportações iniciadas. A confirmação de que o download chegou ao disco cabe ao usuário. O lembrete aparece em Configurações quando a cópia está pendente e pode ser configurado para 7, 30 ou 90 dias.
- Ao substituir ou limpar uma base com dados, o Finly tenta conservar um único ponto local, até 768 KiB. Se a quota ou o limite impedir a cópia, o usuário precisa confirmar que quer prosseguir sem o ponto. A conferência e a recuperação passam pelo mesmo importador. A limpeza de órfãos mantém os arquivos ainda referenciados pelo ponto. O ponto guarda os registros e as referências em claro e depende dos arquivos que ainda estiverem neste navegador. Uma base ilegível continua com a opção de baixar seu conteúdo bruto antes da substituição.
- A restauração reutiliza o mecanismo de gravação coordenada e a comparação da revisão armazenada. Os arquivos do ZIP são conferidos antes da substituição financeira. Uma interrupção antes da gravação financeira pode deixar arquivos sem vínculo para inspeção, com a base anterior preservada.

Backup em segundo plano e restauração seletiva foram avaliados. A gravação confiável de arquivos fora de uma interação do usuário varia por navegador, e restaurações parciais precisam validar dependências financeiras entre entidades e anexos. A etapa oferece exportação sob demanda e restauração integral. A criptografia atua no arquivo exportado e nenhum dado é enviado para fora do navegador.

## AJ-001 · Valor em Lançamentos

O campo compartilhado agrupa milhares ao digitar e completa duas casas decimais ao sair. Digitar `1200` resulta em `1.200,00`, digitar ou colar `1250,50` resulta em `1.250,50` e digitar `10000` resulta em `10.000,00`. A formatação acompanha o cursor e a seleção. Os contratos, a representação em centavos e as regras financeiras permanecem vigentes.

## Arquivos e verificações

- `src/finance/backup-advanced/` concentra criptografia, metadados locais e painel.
- `BackupImport.tsx`, `FinanceApp.tsx`, `storage.ts` e os módulos de comprovantes integram as operações aos fluxos existentes.
- `entry-system/ui/fields.tsx` e `money.ts` implementam a formatação de apresentação.
- `tests/check_backup_advanced.mjs` e `tests/check_backup_advanced_browser.py` cobrem regressões com registros sintéticos. O runner crítico inclui o teste de navegador.

### Regressões verificadas

- A suíte nova verifica senha incorreta, adulteração do cabeçalho e do conteúdo, versão incompatível, limite de tamanho, quota e revisão concorrente.
- No Chromium com a CSP de produção, a exportação e restauração recuperaram os registros e um comprovante PNG sintético. A base ficou intacta até a confirmação. O teste conferiu o ponto local após a limpeza, a retenção do comprovante durante a remoção de órfãos, o lembrete, o cursor e a colagem completa e parcial. O painel foi verificado em Graphite Green a 1440 px e nos temas Escuro Padrão e Claro a 390 px.
- `check_entry_ui_browser.py` e `check_entries_browser.py` passaram em execução dirigida. Cobrem criação, edição, acessibilidade, filtros, valores persistidos, reabertura e navegação.
- A verificação existente da CSP passou a observar as mesmas violações com avaliação via DevTools. O Chromium do ambiente bloqueava a avaliação dinâmica usada pelo próprio `wait_for_function`. O teste continua exigindo os bloqueios de script, conexão e frame, sem alterações nas diretivas de produção.
- `npm run test:critical` concluiu com 28 de 28 scripts e 2 de 2 verificações de preparação (TypeScript e build) em 195,8 s. A suíte inclui os testes estáticos e de navegador para backup, comprovantes, CSP, acessibilidade e integração.
