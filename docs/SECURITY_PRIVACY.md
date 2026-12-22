# Privacidade e preparação para GitHub público

## O que foi removido nesta base

- Valores reais e descrições de despesas pré-cadastradas.
- Histórico personalizado, previsões de assinaturas e datas de faturas anteriores.
- Exemplos ligados a situações financeiras específicas.

O projeto público carrega lista vazia em uma instalação nova, mas **não apaga** backups ou dados já existentes na origem do navegador. O identificador legado `saldoclaro-v1` foi mantido para compatibilidade.

## O que nunca deve ir ao repositório

- JSON exportado com dados reais, CSV bancário, notas de compra, comprovantes, PDFs, prints de aplicativos e dados de contas.
- Senhas, tokens, client secrets, `.env`, cookies e chaves.
- Dados pessoais em README, testes, screenshots, exemplos e mensagens de commit.

`.gitignore` reduz o risco, mas **não impede** um upload manual pelo site, nem limpa arquivos que já tenham entrado no histórico Git.

## Checklist antes do primeiro push

1. Inspecionar `git status`, `git diff --cached --stat` e `git diff --cached`.
2. Procurar descrições privadas, valores e nomes próprios em todo o projeto.
3. Confirmar que nenhum JSON real foi adicionado, inclusive em `docs/` e `tests/`.
4. Manter backups privados fora da pasta do projeto. Nunca usar o repositório como backup financeiro.
5. Se informações privadas já foram publicadas em commits anteriores, criar histórico limpo ou reescrever o histórico adequadamente. Apagar apenas o último arquivo não elimina commits anteriores.
6. Confirmar um teste de primeiro acesso com o navegador em perfil limpo.

## Modelo de ameaças resumido

- **GitHub Pages:** hospeda apenas arquivos estáticos da aplicação; os dados de usuário ficam no navegador e não são protegidos por senha no `localStorage`.
- **Dispositivo compartilhado:** quem usa o mesmo perfil de navegador pode acessar os dados persistidos. Não usar em máquinas públicas.
- **Falhas ou limpeza do navegador:** informações podem ser perdidas; exportar backup privado regularmente.
- **Importação de terceiros:** validar formato e tamanho, nunca executar código de um JSON/CSV, escapar valores em HTML.
- **Comprovantes v1.2:** armazenamento local de arquivos e backup privado; validar tipo e tamanho; apagar metadados sensíveis quando possível, sem prometer criptografia inexistente.

## Proteções verificadas no Finly Evolution

- Use a versão hospedada em HTTPS. O build estático inclui cabeçalhos contra enquadramento e interpretação indevida de conteúdo, limita permissões desnecessárias e restringe scripts e conexões. A prévia local de comprovantes e os downloads permanecem disponíveis.
- Os dados financeiros e os comprovantes ficam no perfil do navegador. A origem não oferece bloqueio por senha nem criptografia em repouso. Os hashes do backup verificam consistência e não identificam quem produziu o arquivo.
- Se a base legada estiver ilegível, exporte os dados brutos em Ajustes antes de restaurar um JSON válido. A abertura do legado preserva os bytes existentes. Guarde JSON, ZIP e comprovantes em local privado.
- A sincronização entre aparelhos é opcional, vem desligada e depende de código de ativação. Quem liga envia ao servidor uma cópia dos dados e dos comprovantes, criptografada no aparelho com AES-GCM. A chave não vai para o servidor. Ele conhece o tamanho, o horário, a quantidade de comprovantes e o endereço de internet, que só é guardado como hash em tentativas recusadas. Quem tiver o código de recuperação ou um aparelho conectado consegue ler os dados. Remover um aparelho troca a chave, mas não apaga o que já está nele. [Conexão](evolution/SINCRONIZACAO_4_CONEXAO.md) e [comprovantes](evolution/SINCRONIZACAO_6_COMPROVANTES.md)
- O CSV neutraliza prefixos comuns de fórmulas. Ao abrir exportações ou arquivos de terceiros, mantenha campos textuais como texto, especialmente ao editar e reexportar em planilhas.

O [relatório da Etapa 1.2](evolution/FASE_01_ETAPA_02_SEGURANCA.md) registra a auditoria, os testes e os limites do modelo local.

## Licenças

Não foi incluída licença de código: autor deve escolher antes de conceder permissão de reutilização. Se incorporar código de outros projetos, conferir as licenças, sobretudo AGPL.
