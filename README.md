# Finly

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-design/kit-final/logotipos/horizontal-white.svg">
  <img alt="Finly" src="docs/logo-design/kit-final/logotipos/horizontal-light.svg" width="168">
</picture>

Controle financeiro pessoal que roda no seu navegador. Sem cadastro e sem conta: tudo fica guardado no próprio aparelho.

**[Abrir o Finly](https://finly-app.pages.dev)**

![Visão geral do Finly no tema Dark Aurora](docs/readme/visao-geral.png)

<table>
  <tr>
    <td width="70%"><img alt="Lista de lançamentos do mês" src="docs/readme/lancamentos.png"></td>
    <td width="30%"><img alt="Visão geral no celular" src="docs/readme/celular.png"></td>
  </tr>
</table>

<sub>Imagens com dados fictícios.</sub>

## O que dá para fazer

- **Visão geral** com saldo projetado, fatura do cartão, despesas, entradas, reembolsos e gráfico dos últimos meses. Os blocos podem ser reorganizados.
- **Lançamentos** de receitas, despesas, compras no cartão, transferências e recorrências, com busca, filtros e exportação em CSV.
- **Cartões e faturas**: fechamento, vencimento, limite, parcelas e pagamento de fatura sem contar a despesa duas vezes.
- **Reembolsos** de valores que outras pessoas devem a você, com recebimento parcial.
- **Planejamentos e Porquinhos** para metas de economia, com projeção de rendimento pelo CDI.
- **Projeção de gastos** por categoria em 6 meses, 1 ano e 5 anos, dentro de Planejamentos.
- **Investimentos** com cadastro, rendimento, simulador e resgates.
- **Calendário financeiro**, central de notificações e modo privacidade para esconder valores.
- **Importador Inteligente**: lê planilhas e extratos (XLSX, XLS, ODS, CSV e OFX), reconhece contas, cartões e categorias, aponta duplicidades e mostra uma prévia antes de gravar. Uma importação pode ser desfeita.

## Instalar como aplicativo

O Finly é um PWA: pode ser instalado e funciona sem internet depois da primeira visita.

- **Android:** abra o link no Chrome, toque no menu ⋮ e escolha **Instalar app**.
- **iPhone:** abra no Safari, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
- **Computador:** abra no Chrome ou no Edge e clique no ícone de instalar na barra de endereço.

Quando sair uma versão nova, aparece uma faixa no topo com o botão **Atualizar agora**. Ao abrir ou recarregar com uma só aba, a versão já baixada entra sozinha. No iPhone, o app instalado guarda os dados separado do Safari: se já usava pelo navegador, exporte um backup lá e restaure no app.

## Seus dados

- Ficam no navegador do aparelho (IndexedDB). Não existe conta, login ou integração com banco.
- **Sincronização entre aparelhos (em testes):** opcional, vem desligada e só liga com um código de ativação. Quem liga guarda no servidor uma cópia criptografada, que só os próprios aparelhos conseguem abrir. O servidor vê tamanho, horário e endereço de internet, mas não vê valores, descrições nem comprovantes. Dá para apagar a cópia quando quiser.
- Sem a sincronização, cada navegador e cada aparelho tem a sua própria base. Limpar os dados do site apaga os registros.
- Por isso, faça backup em **Configurações → Backup**. Dá para exportar em JSON, em ZIP (com comprovantes) ou em arquivo `.finly` protegido por senha. Sem a senha, o arquivo `.finly` não pode ser recuperado.
- Evite editar os mesmos dados em duas abas ao mesmo tempo.

Mais detalhes em [backup e recuperação](docs/evolution/FASE_02_ETAPA_01_BACKUP.md) e [segurança e privacidade](docs/SECURITY_PRIVACY.md).

## Rodar no seu computador

Precisa de Git e Node.js 24.

```bash
git clone https://github.com/vinicius-antunes/Finly.git
cd Finly
npm ci
npm run dev
```

Abra o endereço que aparecer no terminal (normalmente http://localhost:5173). No PowerShell do Windows, use `npm.cmd` no lugar de `npm`.

Para gerar a versão de produção: `npm run build` (o resultado fica em `dist/`) e `npm run preview` para testar.

## Desenvolvimento

- A branch `main` é a versão estável. O desenvolvimento acontece na [codex/finly-evolution](https://github.com/vinicius-antunes/Finly/tree/codex/finly-evolution) e chega à `main` por pull request.
- Tecnologias: React, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Recharts e IndexedDB.
- Testes: `npm run test:quick`, `npm run test:critical` e `npm run test:all` (precisam de Python 3 e Playwright).
- Documentação: [README técnico](README_TECNICO.md) (inclui como publicar no Cloudflare Pages), [roadmap](docs/evolution/ROADMAP.md), [AGENTS.md](AGENTS.md) e [fluxo de agentes](docs/AGENT_WORKFLOW.md).

Nunca envie dados financeiros reais, extratos ou backups para o repositório, nem em issues.

## Licença

Código sob a [licença MIT](LICENSE). Bibliotecas e componentes de terceiros mantêm as próprias licenças, listadas em [docs/licenses](docs/licenses/).
