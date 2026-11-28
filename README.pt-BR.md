# labtrack-web

[![CI](https://github.com/juanbezerra1/labtrack-web/actions/workflows/ci.yml/badge.svg)](https://github.com/juanbezerra1/labtrack-web/actions/workflows/ci.yml)

**Um painel de navegador para a API do LabTrack: React e TypeScript estrito, tipos gerados do próprio documento OpenAPI
da API, e testes que rodam sobre respostas gravadas da API de verdade.**

É a terceira peça de uma cadeia pequena. O [labtrack-db](https://github.com/juanbezerra1/labtrack-db) é o esquema
PostgreSQL de um laboratório de biossinais inventado, o [labtrack-api](https://github.com/juanbezerra1/labtrack-api) é a
API REST sobre ele, e este projeto é a tela por cima: estudos, sessões, gravações, dispositivos e a calibração deles.
Toda linha que aparece é sintética. O objetivo não são as páginas, e sim as bordas entre um navegador e uma API: tipos
que não conseguem se afastar do contrato, erros mostrados com as palavras da própria API, um laboratório que mantém o
seu relógio seja qual for o fuso do navegador, uma chave que nunca chega a um build, e testes que eu vi falharem de
propósito.

English: [README.md](README.md)

![A visão geral: um cartão por estudo, os alertas de calibração e as sessões concluídas por mês](docs/img/overview.png)

## Em resumo

|                                                            |          |
| ---------------------------------------------------------- | -------: |
| Páginas                                                    |       11 |
| Operações da API que ele usa                               | 18 de 23 |
| Dessas, operações que alteram dados                        |        3 |
| Respostas da API de verdade em que os testes rodam         |       28 |
| Dependências de execução                                   |        5 |
| Jeitos de quebrar os testes de propósito, todos percebidos |       26 |

Se você tem só cinco minutos, leia [`docs/design-notes.md`](docs/design-notes.md) (por que ele é assim, e as armadilhas
em que eu caí), e depois [`tests/fixtures.test.ts`](tests/fixtures.test.ts), onde cada resposta gravada é conferida
contra o documento OpenAPI da API.

## Início rápido

Você precisa do [Node.js](https://nodejs.org/) 22.22.2 ou mais novo (24.15 ou mais novo, se usar a linha 24), que é o que
o jsdom 31, o ambiente dos testes, exige, e da API rodando com os dados de demonstração (veja o início rápido do
[labtrack-api](https://github.com/juanbezerra1/labtrack-api); ela escuta na porta 8000).

```bash
git clone https://github.com/juanbezerra1/labtrack-web.git
cd labtrack-web
npm ci
npm run dev
```

Abra <http://localhost:5173>, deixe o endereço como `/api`, cole uma chave da API e aperte **Connect**. A chave de
demonstração do labtrack-api é pública (está no `docker-compose.yml` dele), então não publique a porta de um computador
que importa.

O que muda no seu computador:

- **A API não está em `http://127.0.0.1:8000`.** Diga ao servidor de desenvolvimento onde ela está:
  `LABTRACK_API_URL=http://localhost:8001 npm run dev`. No PowerShell a variável vem antes:
  `$env:LABTRACK_API_URL = "http://localhost:8001"; npm run dev`. A linha `LABTRACK_API_URL=...` também funciona num
  arquivo chamado `.env.local` (veja `.env.example`), e o que você define no terminal vence o arquivo.
- **Você quer ver o que uma chave só de leitura enxerga.** Suba a API com duas chaves, no formato `nome:escopo:chave`
  separadas por vírgula (`LABTRACK_API_KEYS=me:write:uma-chave-longa-0001,viewer:read:outra-chave-longa-0002`, chaves de 16
  caracteres ou mais) e conecte com a `viewer`: todo botão que alteraria algo fica desligado, e diz por quê.
- **Não há Node no computador.** Instale a versão LTS em nodejs.org, ou no Windows 10 e 11
  `winget install OpenJS.NodeJS.LTS`, e abra um terminal novo. Eu não rodei este app no Windows.

`npm run build` escreve o site estático em `dist/`, e `npm run preview` o serve na porta 4173, encaminhando `/api` para
a API como o servidor de desenvolvimento faz.

## As páginas

| Página                      | Endereço                               | O que faz                                                                                                                                                                                 |
| --------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visão geral                 | `/`                                    | Um cartão por estudo (inscritos dos previstos, e em que ponto estão os participantes), os dispositivos que precisam de calibração, e as sessões concluídas por mês, empilhadas por estudo |
| Sessões                     | `/sessions`                            | Todas as sessões, da mais nova para a mais antiga, com filtros (estudo, participante, situação, sala, de e até um dia) que ficam no endereço; "load more" segue o cursor da API           |
| Agendar uma sessão          | `/sessions/new`                        | Um formulário que reserva uma sala, um pesquisador (só os contratados naquele dia) e dispositivos; as recusas da API aparecem sob os campos a que se referem                              |
| Sessão                      | `/sessions/:id`                        | Uma sessão com seus dispositivos e gravações; uma agendada pode ser cancelada ou marcada como falta                                                                                       |
| Gravação                    | `/recordings/:id`                      | Canais, o controle de qualidade (aprovada, sinalizada, rejeitada), e as tentativas com ou sem as suas características                                                                     |
| Estudo                      | `/studies/:code`                       | Os participantes e em que ponto cada um está, filtrados por grupo e andamento                                                                                                             |
| Participantes, Participante | `/participants`, `/participants/:code` | Todos, só por código (são pseudonimizados); os estudos e as sessões de um participante                                                                                                    |
| Dispositivos, Dispositivo   | `/devices`, `/devices/:id`             | Todos os dispositivos e se uma calibração aprovada cobre cada um hoje ou num dia que você escolher; um dispositivo com as suas calibrações                                                |
| Relatórios                  | `/reports`                             | Os dois relatórios que o banco responde: produção mensal (em gráfico e em tabela), e gravações feitas em dias que nenhuma calibração cobria                                               |

## Como ele lida com a API

**Os tipos vêm do documento da API; os erros, não.** `openapi/openapi.json` é uma cópia do que a API em execução serve,
e `src/api/schema.d.ts` é gerado a partir dele (`npm run api:types`). As chamadas passam pelo `openapi-fetch`, então uma
rota, um parâmetro ou um campo que o documento não tem é um erro de compilação. As respostas de erro são a exceção: a
API responde toda falha com um documento de problema (RFC 9457) que lista `where`, `message` e `type` de cada campo
errado, mas o OpenAPI dela declara o corpo de erro do próprio FastAPI (`loc` e `msg`) em treze operações, e não declara
nenhum 401 nem 403. Por isso o cliente lê o corpo de um erro como `unknown` e o confere, e um teste diz quais partes do
documento estão erradas, para que no dia em que a API as corrija seja o teste a avisar.

**O contrato é conferido por três lados.** Cada uma das 28 respostas gravadas é validada contra o esquema que a
operação dela declara (um validador de JSON Schema, o Ajv, lendo o próprio documento OpenAPI). As requisições que o app
envia (uma sessão nova, um cancelamento, um resultado de controle de qualidade) são validadas contra os esquemas de
requisição. E os tipos gerados são gerados de novo num teste e comparados com os versionados. Um quarto tipo de teste
roda contra uma API de verdade (abaixo).

**Um navegador não consegue chamar a API diretamente.** A API não envia cabeçalhos CORS, então uma página de outro
endereço é recusada antes de a requisição sair. Por isso o servidor de desenvolvimento e o de preview encaminham tudo o
que está sob `/api` para a API, e o app conversa com o próprio endereço. Em produção, qualquer proxy reverso faz o mesmo
trabalho (veja abaixo).

**O que uma chave pode fazer é perguntado uma vez.** Não existe rota "quem sou eu", então, depois de uma conexão nova, o
app tenta uma alteração que a API tem de recusar, numa sessão de número impossível: uma chave de leitura recebe `403
read-only-key`, uma de escrita `404 session-not-found`, e nada muda em nenhum dos casos. A resposta é guardada junto com
a conexão, então recarregar a página não pergunta de novo. O custo é uma linha vermelha no console do navegador quando
você conecta, e a página Connect avisa disso. Uma chave de leitura enxerga tudo; o que alteraria algo fica desligado,
com o motivo.

**A chave mora no `sessionStorage`**, na aba que a digitou, e vai só para o endereço digitado ao lado dela. Nunca fica
num build nem no `localStorage`. Qualquer coisa que consiga rodar um script na página pode lê-la, então use uma chave
de leitura num painel; o app não carrega script de nenhum outro lugar.

**O relógio do laboratório é o relógio da tela.** O laboratório fica em `America/Sao_Paulo`; a API quer todo instante
com um deslocamento de UTC e responde em UTC. Tudo é mostrado no relógio de parede do laboratório, seja qual for o fuso
do navegador, e o formulário transforma o que você digita num instante com o deslocamento daquele dia (`2018-12-01` é
`-02:00`, porque o Brasil tinha horário de verão). Os testes rodam com o relógio de Tóquio por isso, e o CI os repete
em três outros fusos.

**Listas são páginas.** Toda lista segue `next_cursor`; o app pede 25 de cada vez. A API aceita 200, mas só 50 quando as
tentativas vêm com as suas características, e um teste lê os dois limites do documento OpenAPI para que o tamanho da
página não os ultrapasse.

**A cor nunca carrega um significado sozinha.** Cada estudo tem a sua cor no gráfico, sejam quais forem os estudos que
um filtro deixa na tela, e o gráfico tem legenda e pode ser mostrado como tabela. Claro e escuro seguem o sistema.

**Acessibilidade, até onde conferi.** O lint tem as regras `jsx-a11y`. Além disso, rodei o axe-core num Chrome de
verdade, com scripts que não estão neste repositório, em todas as páginas, na página Connect com uma chave errada, no
formulário de agendar com os erros à mostra e nas páginas vistas com uma chave de leitura, no claro e no escuro, a 1360 e
a 390 pixels: 72 execuções, nenhuma violação. Ele achou duas coisas, as duas corrigidas e guardadas por um teste: uma
tabela que rola de lado precisa receber foco e ter nome (`ScrollTable`), e o bloco que diz o que está conectado é um
grupo com nome. Como o axe não consegue decidir sobre texto em cima de SVG, medi também o contraste de cada trecho de
texto a partir do que o Chrome pintou: 3.446 trechos, e o único abaixo do mínimo foi o botão Connect enquanto está
desabilitado (no claro e no escuro), que a WCAG isenta. Nenhum leitor de tela foi usado.

## Testes

```bash
npm test                               # everything below except the live tests and the mutation check
LABTRACK_TEST_TZ=America/Sao_Paulo npm test    # the same, with the clock of the lab
npm run check                          # types, lint, formatting, tests and build, as CI does
```

No PowerShell defina a variável antes: `$env:LABTRACK_TEST_TZ = "America/Sao_Paulo"; npm test`.

Eles cobrem cada página contra as respostas gravadas da API de verdade, com um substituto do `fetch` que confere as
chaves como a API faz e lembra de cada chamada, para que um teste possa dizer o que o app pediu; o tempo do laboratório
(mudanças de horário incluídas) e os filtros, como funções simples; o formulário de agendar uma sessão e as recusas da
API, mostradas sob os campos; o que uma chave de leitura pode e não pode fazer; o contrato, como acima; e esta
documentação: os números da tabela, cada link e caminho, os scripts citados, e que os dois READMEs têm os mesmos
comandos.

**Contra uma API de verdade.** `npm run test:live` pergunta a uma API em execução (precisa de `LABTRACK_API_URL`,
`LABTRACK_READ_KEY` e `LABTRACK_WRITE_KEY`) por cada tipo de resposta, percorre cada lista até a última página, confere
cada resposta com o documento, confere que o documento que a API serve ainda é o de `openapi/`, e confere os erros. Não
altera nada: as únicas escritas que faz são as que a API tem de recusar. `npm run api:update` salva o documento da API em
execução e gera os tipos de novo.

**Quebrando o app de propósito.** `npm run mutation-check` copia o projeto, quebra a cópia de 26 jeitos plausíveis (um
dia tomado em UTC, um dispositivo aposentado chamado de atrasado, uma chave de leitura que pode cancelar uma sessão, um
cursor que se perde...), e confere que o teste citado ao lado de cada um falha. A última execução pegou 26 de 26 (em 32
segundos, na minha máquina). Duas outras mutações que testei não ficaram, porque não mudam nada que os testes pudessem
ver (veja as notas de projeto), e uma que sobreviveu no começo levou a um teste novo: a segunda olhada no relógio depois
de uma mudança de horário.

O [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda os tipos, o lint, a conferência de formatação, os testes e
o build no Node 22, 24 e 26, e os testes de novo em `America/Sao_Paulo`, `UTC` e `Asia/Kolkata`.

## Rodando de verdade

`npm run build` faz um site estático em `dist/`. Sirva de qualquer lugar, com duas regras: um caminho que não é arquivo
responde `index.html` (as páginas são rotas do app), e `/api/` é encaminhado para a API sem o prefixo. Para o nginx,
algo assim; **eu não o rodei**, só o seu gêmeo, `npm run preview`:

```nginx
server {
    listen 80;
    root /var/www/labtrack-web;   # the contents of dist/

    location /api/ {
        proxy_pass http://127.0.0.1:8000/;   # the slash at the end removes /api
    }
    location / {
        try_files $uri /index.html;
    }
}
```

A chave viaja num cabeçalho, então ponha HTTPS na frente assim que ela sair do seu próprio computador. Para compilar
para uma API em outro endereço, defina `VITE_LABTRACK_API_BASE` (o endereço que a página Connect oferece primeiro);
nunca uma chave, já que uma chave num build é uma chave para todo mundo.

## Estrutura do repositório

| Caminho                         | O que há nele                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/api/`                      | O cliente (`client.ts`), os erros (`problem.ts`), os hooks do TanStack Query, os tipos amigáveis, e o `schema.d.ts` gerado                                           |
| `src/connection/`               | O que está conectado, onde a chave fica, e a sondagem do escopo dela                                                                                                 |
| `src/lib/`                      | Funções simples: o tempo do laboratório, os filtros, o formulário de agendamento, as séries da produção, formatação                                                  |
| `src/pages/`, `src/components/` | Um arquivo por página, e as peças que elas dividem                                                                                                                   |
| `openapi/openapi.json`          | O documento da API a partir do qual os tipos são gerados                                                                                                             |
| `tests/`                        | Os testes; `fixtures/` guarda as 28 respostas gravadas, `support/` o substituto do `fetch` e os auxiliares do contrato, `live/` os testes contra uma API em execução |
| `scripts/capture-fixtures.mjs`  | Grava as respostas de uma API em execução em `tests/fixtures/` (`npm run fixtures`)                                                                                  |
| `scripts/fetch-openapi.mjs`     | Salva o documento de uma API em execução (`npm run api:update`)                                                                                                      |
| `scripts/mutation-check.mjs`    | Quebra o código de 26 jeitos e confere que os testes percebem (`npm run mutation-check`)                                                                             |
| `docs/design-notes.md`          | As decisões e as armadilhas                                                                                                                                          |

## Limites

- **Cinco das 23 operações da API não estão na tela**: cadastrar um participante, inscrevê-lo, concluir uma sessão
  entregando a gravação dela, e guardar gravações e tentativas. São o que um instrumento ou um script faz, não uma
  pessoa num painel; o [labtrack-api](https://github.com/juanbezerra1/labtrack-api) tem um passeio guiado para elas.
- **Onde ele rodou.** Linux, e Chrome (conduzido por scripts que não estão neste repositório). Os testes passaram no Node
  22.22.2, 22.23.5, 24.15.0, 24.22.3 e 26.13.1 (no 20 não: o jsdom 31 não carrega lá), e em seis fusos horários, nessa
  máquina. O workflow rodou no GitHub em 27 de novembro de 2026, no primeiro commit, e a execução está verde (Node 22, 24
  e 26, e três fusos horários). Não rodaram: Windows, Firefox, Safari, um leitor de tela, um nginx de verdade.
- **Mudanças de horário do passado.** O Brasil não tem horário de verão desde 2019, então nada de 2026 depende disto: o
  formulário e os filtros dão o deslocamento certo para qualquer dia, a hora que foi pulada não é recusada, e na única
  meia-noite que não existiu, "a partir daquele dia" começa uma hora mais cedo.
- **O documento da API é uma fotografia.** Se a API mudar, `npm run test:live` avisa, e `npm run api:update` é o jeito de
  acompanhar.
- **`npm ci` mostra um aviso de que o ESLint 9 está descontinuado.** O ESLint 10 não instala junto com o
  `eslint-plugin-jsx-a11y`, cuja versão mais recente (6.10.2) declara suporte só até o ESLint 9. Mantive o aviso em vez
  de forçar uma combinação que o plugin não lista.
- **Uma linha vermelha no console ao conectar** (veja acima).
- **Os dados são sintéticos**, e assim também todo nome e código na tela.

## Licença

[MIT](LICENSE).
