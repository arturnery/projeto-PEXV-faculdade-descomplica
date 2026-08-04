# Venda do Dia

[![testes](https://github.com/arturnery/projeto-PEXV-faculdade-descomplica/actions/workflows/testes.yml/badge.svg)](https://github.com/arturnery/projeto-PEXV-faculdade-descomplica/actions/workflows/testes.yml)
[![licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)
[![PWA](https://img.shields.io/badge/PWA-offline--first-0f766e.svg)](manifest.json)
[![sem dependências](https://img.shields.io/badge/deps%20em%20produ%C3%A7%C3%A3o-0-blue.svg)](package.json)

Controle de vendas diárias para a Mercearia do Fábio: registra a venda em dois toques, separa dinheiro/cartão/fiado, controla quem está devendo e fecha o caixa do dia. Roda inteiro no navegador do celular, funciona sem internet e não custa nada para manter.

Desenvolvido como Projeto de Extensão (PEX V) do curso de Análise e Desenvolvimento de Sistemas da faculdade Descomplica, e depois reescrito para uso real no balcão.

**Aplicação no ar:** https://arturnery.github.io/projeto-PEXV-faculdade-descomplica/

---

## O problema

O Fábio controlava as vendas num caderno. Dois problemas concretos apareceram na conversa inicial:

1. **O fechamento do dia não batia.** Somar o caderno à mão no fim do expediente dava divergência com o dinheiro da gaveta.
2. **O fiado era o pior pedaço.** O caderno registrava quem levou fiado, mas responder *"quanto a Dona Maria me deve hoje?"* exigia folhear semanas de páginas.

As soluções de mercado (ERP para pequeno comércio) resolvem isso, mas cobram mensalidade e pressupõem internet estável — duas coisas que não existiam no cenário.

## Restrições do projeto

Estas restrições vieram do usuário, não da minha preferência técnica, e explicam praticamente todas as decisões abaixo:

| Restrição | De onde veio |
|---|---|
| Custo zero de operação | Não há orçamento para mensalidade nem para servidor |
| Precisa abrir sem internet | O sinal na mercearia cai com frequência |
| Celular Android antigo | É o aparelho que fica no balcão |
| Operado com uma mão só, em pé | O dono atende e registra ao mesmo tempo |

## Demonstração

[ADICIONAR AQUI: screenshot atualizado das três abas — Hoje, Fiado e Histórico. O print antigo do README mostrava a v1 e não vale mais.]

## Funcionalidades

- **Registro em dois toques** — escolhe o produto do catálogo, o valor é calculado, toca na forma de pagamento
- **Catálogo editável pelo dono** — cadastra produto e corrige preço pela própria interface, sem depender de mim
- **Produto fora do catálogo** — campo livre para o que não está cadastrado
- **Fechamento do dia** — total geral e quebra por dinheiro, cartão e fiado
- **Controle de fiado** — quem deve, quanto, desde quando, com quitação por item ou por cliente
- **Histórico** — todos os dias registrados, com acumulado
- **Exportação CSV** — abre direto no Excel, em UTF-8 e com `;` como separador
- **Relatório no WhatsApp** — fechamento do dia e resumo do histórico, com limpeza opcional do aparelho depois do envio
- **Lembretes por estado** — cobra o envio do resumo antes de fechar e avisa quando há dias acumulados
- **Instalável e offline** — vira ícone na tela inicial e abre sem rede

## Stack

Sem framework, sem bundler, sem passo de build. O que está no repositório é exatamente o que o navegador executa.

- **HTML5 + CSS3** — layout mobile-first, custom properties, tema claro/escuro automático
- **JavaScript (ES Modules)** — servidos nativamente pelo navegador
- **Web Storage API** — persistência local
- **Service Worker + Web App Manifest** — instalação e funcionamento offline
- **Vitest + jsdom** — 136 testes automatizados
- **GitHub Actions** — os testes rodam a cada push
- **GitHub Pages** — hospedagem estática gratuita

### Arquitetura

O domínio é isolado do DOM e do storage. É isso que permite testar as regras de negócio sem navegador e sem mock pesado.

```mermaid
flowchart TD
    A["index.html<br/>marcação estática"] --> B["app.js<br/>interface e eventos"]
    B --> C["dom.js<br/>criação de elementos"]
    B --> D["sales.js<br/>regras de negócio"]
    B --> E["storage.js<br/>persistência"]
    B --> F["report.js<br/>WhatsApp e CSV"]
    B --> I["catalog.js<br/>catálogo de produtos"]
    D --> G["money.js<br/>aritmética em centavos"]
    I --> G
    E --> G
    F --> D
    F --> G
    H["sw.js<br/>service worker"] -.->|cacheia| A

    style D fill:#0f766e,color:#fff
    style G fill:#0f766e,color:#fff
```

Os módulos em destaque (`sales.js` e `money.js`) não importam nada do navegador: são funções puras.

## Decisões técnicas e trade-offs

### Dinheiro em centavos, nunca em float

A primeira versão guardava reais como número decimal e somava com `reduce`. Em JavaScript `0.1 + 0.2` resulta em `0.30000000000000004`, e num app cuja única função é fechar o caixa esse erro se acumula até o total da tela não bater com a gaveta — exatamente o problema que o app existia para resolver.

Todo valor é um inteiro de centavos. A conversão acontece só na borda: `parseCentavos` na entrada, `formatarCentavos` na exibição. O parser soma as partes como inteiros em vez de multiplicar por 100, porque `Math.round(1.005 * 100)` devolve `100`.

**Trade-off:** exige disciplina para nunca deixar um float entrar. `validarVenda` rejeita valor não inteiro justamente para pegar isso cedo.

### Vanilla em vez de React

Um framework resolveria o estado com menos código. Mas o aparelho é um Android antigo, e a alternativa custa zero download e zero parse de bundle. O app inteiro pesa menos que o runtime do React sozinho, e não há build para quebrar entre o commit e o balcão.

**Trade-off:** o gerenciamento de estado é manual — cada ação regrava o dia inteiro e redesenha o painel. Num volume de dezenas de vendas por dia isso é irrelevante; em milhares seria preciso renderização incremental.

### localStorage em vez de banco de dados

Um backend traria sincronização entre aparelhos e backup automático, mas custa hospedagem e exige internet — os dois pontos que a restrição proibia.

**Trade-off aceito conscientemente:** os dados vivem em um único aparelho. Foi por isso que a exportação em CSV entrou como funcionalidade, e não como enfeite: sem ela, limpar os dados do navegador apagaria o histórico da mercearia sem volta.

### Cache-first no service worker

O app responde do cache e atualiza em segundo plano. Abrir instantaneamente, mesmo sem sinal, vale mais no balcão do que ter o código mais recente já no primeiro toque — uma versão nova passa a valer na abertura seguinte.

### A venda guarda texto, não referência ao produto

O catálogo é editável, então o preço do arroz muda com o tempo. A venda grava o **nome e o valor no momento em que aconteceu** — nunca um ponteiro para o produto. Corrigir o preço hoje não pode reescrever o fechamento da semana passada.

### Limpar o histórico preserva o fiado em aberto

O aparelho é o único lugar onde os dados existem, então o WhatsApp faz o papel de arquivo: o dono envia o resumo e limpa o aparelho para não acumular.

Mas o fiado não quitado não é histórico — é dívida viva, e a aba de fiado lê de todos os dias. Uma limpeza cega faria o dono perder o registro de quem ainda deve, justamente o problema que o app veio resolver. Por isso `limparHistorico` apaga tudo **exceto** as vendas no fiado ainda em aberto, e o dia corrente nunca é tocado.

### O lembrete depende do estado, não é texto fixo

Antes havia um aviso permanente no rodapé. Um aviso que diz sempre a mesma coisa vira parte do cenário e para de ser lido. Agora o lembrete só aparece quando há algo pendente de fato — e ele volta a cobrar se o dono exportou às 10h e vendeu de novo às 15h, porque o resumo enviado não fecha mais com o caixa.

### Nenhum dado do usuário passa por `innerHTML`

Todo elemento é criado por `dom.js`, que só produz nós de texto. Ver a correção do XSS na tabela [O que mudou da v1 para a v2](#o-que-mudou-da-v1-para-a-v2).

## Como rodar localmente

Pré-requisito: [Node.js](https://nodejs.org/) 20 ou superior (apenas para os testes — a aplicação em si não precisa de nada).

```bash
git clone https://github.com/arturnery/projeto-PEXV-faculdade-descomplica.git
cd projeto-PEXV-faculdade-descomplica
```

O app é estático, então basta servir a pasta por HTTP. Abrir o `index.html` direto pelo `file://` não funciona: os ES Modules e o service worker exigem uma origem HTTP.

```bash
npm run dev     # sobe em http://localhost:3000
```

Não há variáveis de ambiente: não existe backend nem chave de API.

### Testes

```bash
npm install     # instala vitest e jsdom (apenas dependências de desenvolvimento)
npm test        # roda a suíte uma vez
npm run test:watch
```

136 testes cobrindo aritmética monetária, regras de venda, catálogo de produtos, agrupamento de fiado, migração de dados, controle de exportação, limpeza de histórico, geração de CSV e a proteção contra XSS. O arquivo `app.smoke.test.js` carrega o `index.html` real no jsdom e registra uma venda de ponta a ponta — é o que pega um `id` trocado entre o HTML e o JS, coisa que os testes unitários deixariam passar com a suíte verde.

## Estrutura de pastas

```
.
├── index.html              # marcação estática; nenhum dado do usuário mora aqui
├── manifest.json           # metadados de instalação do PWA
├── sw.js                   # service worker: cacheia o app para uso offline
├── assets/                 # ícones do PWA (192, 512 e maskable)
├── css/
│   └── style.css           # custom properties, mobile-first, tema claro/escuro
├── src/
│   ├── app.js              # interface: lê o formulário, chama o domínio, desenha
│   ├── catalog.js          # catálogo de produtos, editável pelo dono
│   ├── dom.js              # criação de elementos (a barreira contra XSS)
│   ├── id.js               # identificadores estáveis de venda e produto
│   ├── money.js            # aritmética em centavos — sem dependências
│   ├── sales.js            # regras de negócio — sem dependências
│   ├── storage.js          # localStorage e migração de dados
│   └── report.js           # relatório de WhatsApp e exportação CSV
├── tests/                  # 7 arquivos, 136 testes
└── .github/workflows/      # CI: roda a suíte a cada push
```

## O que mudou da v1 para a v2

A primeira versão era um único `index.html` de 275 linhas com CSS e JavaScript embutidos. Ela funcionava, mas tinha problemas que só ficaram visíveis depois de rodar de verdade no balcão:

| Problema na v1 | Correção |
|---|---|
| Valores em float; totais divergiam por centavos | Inteiros de centavos em toda a aplicação |
| `innerHTML` com o nome do produto digitado pelo usuário — um produto chamado `<img src=x onerror=...>` executava script | Construção de DOM via `textContent`, com teste de regressão |
| A data era calculada uma vez no carregamento: com a aba aberta, as vendas depois da meia-noite iam para o dia anterior | Data reavaliada por timer e ao voltar do segundo plano |
| O README mandava "instalar o aplicativo", mas não havia manifest nem service worker | PWA de verdade, instalável e offline |
| Exclusão de venda por índice do array, sobre uma lista renderizada invertida | Cada venda tem `id` próprio |
| Chaves `vendas_DD/MM/AAAA`, que ordenam pelo dia do mês | Chaves ISO `AAAA-MM-DD`, com migração automática dos dados antigos |
| O fiado registrava o nome do cliente e não fazia nada com ele | Aba de fiado: quem deve, quanto, desde quando, com quitação |
| Só existia "hoje"; nenhum histórico | Aba de histórico com acumulado e exportação CSV |
| Nenhum teste | 136 testes e CI a cada push |
| Preços eram constante no código: corrigir o preço do arroz exigia editar o fonte e publicar | Catálogo editável pelo dono, na própria interface |
| Rodapé com aviso fixo, que vira parte do cenário e para de ser lido | Lembrete que só aparece quando há algo pendente de fato |
| Nenhuma forma de arquivar e limpar: o aparelho acumulava para sempre | Envio do histórico no WhatsApp com limpeza opcional, preservando o fiado em aberto |

A migração dos dados da v1 roda sozinha na primeira abertura e **não apaga as chaves antigas** — é o histórico real de um comércio em operação, e apagar seria irreversível.

## Roadmap

- [ ] Backup e restauração a partir do próprio arquivo CSV exportado
- [ ] Fechamento por período (semana e mês) com comparativo
- [ ] Sincronização opcional entre aparelhos, sem deixar de funcionar offline

## O que aprendi

**Restrição do usuário é requisito de arquitetura.** A escolha de não usar framework não foi preferência: veio do aparelho que fica no balcão e da ausência de orçamento. Ter escrito essas restrições antes de escolher a stack mudou o projeto inteiro.

**Ponto flutuante para dinheiro é um bug esperando a escala certa.** Em testes manuais com três ou quatro vendas nada aparece. O erro só se manifesta num dia cheio — justamente quando o dono mais confia no número.

**Separar o domínio do DOM não é formalidade.** `money.js` e `sales.js` não importam nada do navegador, e por isso a maior parte da suíte roda sem jsdom. A separação veio da necessidade de testar, não de seguir um padrão.

**Segurança não é só problema de aplicação com login.** O XSS aqui é de baixa severidade real — um usuário, dados locais. Mas o defeito era concatenar entrada do usuário em HTML, e esse defeito é o mesmo com ou sem servidor.

**Documentação que promete o que o código não faz é pior que documentação ausente.** O README da v1 ensinava a instalar um PWA que não existia.

## Contato

- **LinkedIn:** [artur-matoso-nery](https://www.linkedin.com/in/artur-matoso-nery-84a4971a9/)
- **GitHub:** [@arturnery](https://github.com/arturnery)
- **E-mail:** arturnery97@gmail.com

---

Licenciado sob [MIT](LICENSE).
