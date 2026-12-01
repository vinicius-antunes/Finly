# Galeria visual

Os cards da Biblioteca e de Favoritos mostram a prévia associada ao ID original de cada item. Clique na imagem ou no nome para abrir a ampliação, conferir a descrição, a licença, a atribuição e os links oficiais. Demonstrações integradas podem ser adicionadas ao playground pelo card ou pela ampliação. A comparação também mostra as imagens disponíveis. Use o filtro **Com prévia incluída** para navegar pelas imagens que acompanham o catálogo.

Sem imagem disponível ou se o arquivo falhar, o card e a ampliação mostram **Prévia indisponível**. O link oficial continua acessível. As imagens incluídas ficam no próprio site em dois tamanhos WebP. Os cards usam o tamanho de 480 px com carregamento sob demanda. A ampliação pede a versão de até 960 px. A galeria continua limitada a 24 cards por página.

A opção **Anexar imagem personalizada** salva a imagem em IndexedDB, vinculada ao ID do item. Ela substitui a prévia naquele navegador e pode ser removida para voltar à imagem de origem. O laboratório aceita PNG, JPG, WebP, GIF ou AVIF de até 10 MB e 40 megapixels, converte uma imagem estática para WebP e limita o lado maior a 1280 px. Essas imagens ficam no navegador e não fazem parte da exportação do design.

## Cobertura inicial

| Biblioteca | Com imagem | Sem imagem | Demonstrações interativas |
|---|---:|---:|---:|
| shadcn/ui | 5 | 60 | 3 |
| Magic UI | 3 | 256 | 3 |
| Recharts | 7 | 65 | 7 |
| TweakCN | 36 | 0 | 0 |
| React Bits | 0 | 1.278 | 0 |
| Aceternity | 0 | 3 | 0 |
| **Total** | **51** | **1.662** | **13** |

As 51 prévias incluem 13 capturas das demonstrações locais, 36 amostras produzidas com os tokens oficiais claro e escuro de cada tema TweakCN e duas imagens oficiais do shadcn/ui para Calendar e SidebarMenu. A amostra de tema é uma composição do laboratório. As duas imagens oficiais vêm de documentação com links diretos aos arquivos e à licença MIT na revisão registrada. Para as demais referências, a revisão não encontrou um arquivo individual com correspondência e permissão confirmadas. Os exemplos do Recharts que estão apenas catalogados são distintos dos sete modelos locais e mantêm seus próprios IDs. Imagens pessoais não entram na contagem. [Relatório gerado por biblioteca](gallery-coverage.json)

## Atualização automática

Com as dependências do projeto instaladas, prepare Playwright e Pillow e execute:

```sh
python3 -m pip install playwright Pillow
python3 -m playwright install chromium
npm run sync:catalog
npm run gallery:update
```

O gerador usa Chromium instalado em `/usr/bin/chromium` quando disponível. Ele inicia temporariamente o Vite e captura cada demonstração identificada na página de desenvolvimento. A página de captura fica fora do build de produção. Use `--local-only` para atualizar demos e temas sem downloads, `--official-only` para atualizar os arquivos oficiais ou `--id ID` para selecionar um item. É possível repetir `--id`.

Para acrescentar uma imagem oficial, registre seu ID exato em `scripts/gallery-official.json`, com a URL pública do arquivo fixada a um commit, a documentação que demonstra a correspondência, a licença aplicável e a atribuição. O gerador aceita arquivos de imagem do repositório oficial revisado e dispensa redirecionamentos. Ele transcodifica a imagem para WebP e registra sua origem em `src/data/gallery-images.json`. Se o download ou a captura falhar, o comando informa o ID, preserva a última imagem válida e retorna erro para permitir nova tentativa.

A sincronização do catálogo recalcula a cobertura a partir do manifesto e dos arquivos locais. O manifesto fica separado do índice regenerável e mantém associações de itens temporariamente ausentes. Na interface, o ID, a biblioteca e o identificador original precisam coincidir para que a imagem apareça. Revise o manifesto e as imagens geradas antes do commit.

## Verificação

`npm run test:e2e` inclui Playwright para associação correta de miniaturas, paginação, abertura e foco, imagens com falha, arquivo inválido, persistência e remoção após recarregar, adicionar ao playground e layout em 1440, 768, 390 e 360 px. Os testes unitários também verificam o formato e a unicidade dos arquivos WebP, além da cobertura das demonstrações e dos temas.

[Galeria desktop](evidence/gallery-desktop.png) · [Ampliação no celular](evidence/gallery-detail-mobile.png)
