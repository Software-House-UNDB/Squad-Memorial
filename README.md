# Memorial Dom Bosco Maria Izabel Rodrigues

Tour do Memorial em **seis espaços, com um totem touchscreen por espaço**, e um **check-in pelo
celular** do visitante. Quem faz o check-in na entrada pode ser encontrado pelos colegas na Sala 06 (Alunos).

| Sala | Nome | Título no totem | O totem mostra |
|---|---|---|---|
| 01 | Fundação | Nossas Origens | Apresentação, Linha do tempo (7 pontos, um marco por ano), **Informativos** (jornais e revistas em PDF, com leitor de páginas, e o álbum de fundadores e diretores, por década), Fotos (períodos de 5 anos) e Vídeos (por ora, aviso "em produção") |
| 02 | Diretores | Liderança e Legado | idem |
| 03 | Educadores | Mestres de Gerações | idem |
| 04 | Artes | Palco e Ateliê | idem, mais a aba **Ópera** (fotos exclusivas, por década) |
| 05 | Esportes | Campeões | idem |
| 06 | Alunos | Memórias vivas | as mesmas 4 abas **e** a aba **Colegas**: busca de ex-alunos por nome, ano ou década, e o perfil de cada pessoa |

Nome e título se editam no painel (Salas); os de fábrica vêm da migração `0017_titulos_das_salas`.

- **Frontend** (`frontend/`): React + Vite + TypeScript, PWA para funcionar offline. Duas páginas:
  o totem (`/sala/N`) e o check-in (`/check-in/`). Regras visuais em `DESIGN.md`, produto em `PRODUCT.md`,
  tokens em `frontend/src/estilos/tokens.css`, marcas em `frontend/src/assets/memorial/`.
- **Backend** (`backend/`): Django + DRF; o conteúdo é cadastrado pelo `/admin`.
- **Nginx**: entrega o app, as fotos e os vídeos, e faz proxy para o Django. PostgreSQL guarda os dados.
- **Referência**: o protótipo aprovado está em `docs/referencia/tour-memorial-dom-bosco.html`.
- **Documentação do sistema**: [`docs/`](docs/README.md) explica a arquitetura, o backend, o frontend, os dados, a API,
  os fluxos, as permissões e como adicionar funcionalidades (também em Word: `docs/Documentacao-Memorial-Dom-Bosco.docx`).

```
nginx :8080 ──┬── /, /check-in/ → apps (build do frontend/, embutido na imagem)
              ├── /media/       → volume "media" (fotos, vídeos, fotos de ex-alunos)
              ├── /static/      → volume "static" (CSS do admin)
              └── /api, /admin, /administracao → backend (gunicorn :8000) → db (postgres)
```

## Subir

```bash
cp .env.example .env        # troque DJANGO_SECRET_KEY e as senhas
docker compose up -d --build
docker compose exec backend python manage.py carregar_exemplo   # opcional: fotos, vídeos e ex-alunos de exemplo
```

Ao subir, o backend já grava os textos das 6 salas (apresentação e linha do tempo); veja [Textos das salas](#textos-das-salas).

- Totens: `http://<servidor>:8080/sala/1` … `/sala/6` (o antigo `?sala=N` continua valendo)
- Check-in: `http://<servidor>:8080/check-in/` (é o endereço do QR Code; `/checkin` redireciona)
- Admin: `http://<servidor>:8080/admin` (usuário do `.env`)
- Painel da administração: `http://<servidor>:8080/administracao/` (números, aprovações e entradas e saídas, ver abaixo)

### Configurar cada totem

1. No navegador quiosque do totem (ex.: Fully Kiosk Browser), abra `http://<servidor>:8080/sala/N`.
2. A sala fica guardada no aparelho (`memorial:sala`). O app instalado como PWA, aberto sem a query,
   continua na mesma sala. Sem sala definida, o totem mostra "Escolha a sala deste totem".
3. Para trocar a sala de um totem, abra de novo o endereço com outro `/sala/N`.
4. O totem pode ficar deitado ou em pé: o palco lógico é 1600 × 900 deitado e 900 × 1600 em pé, escolhido
   pela proporção da tela. Em 16:10, 4:3 ou num tablet em pé (3:4) o palco ganha altura e ocupa a tela toda, com
   o mesmo tamanho de texto (DESIGN.md, "Palco lógico"). Se o aparelho informar a
   orientação errada, acrescente `?orientacao=retrato` (ou `=paisagem`) ao endereço.
5. Abra uma vez com `?diag` para conferir a escala e a orientação.

### Placa de check-in

Em **Admin › Configuração do memorial** há o QR Code pronto para a placa, em PNG e SVG. Ele aponta
para o **endereço do check-in** (vazio = `<este servidor>/check-in/`). O endereço precisa ser acessível
pelo celular do visitante (rede da escola com Wi-Fi aberto, ou um domínio público com o túnel).

## Conteúdo de exemplo

`carregar_exemplo` carrega o conteúdo do tour (`backend/memorial/exemplo/tour.json`, igual ao
`frontend/src/dados/exemplo.json` do modo demo; mude os dois juntos, à mão). Em cada espaço: apresentação, 7 pontos na linha do tempo, fotos de exemplo em todos os
períodos (sem imagem real: o totem mostra uma moldura provisória) e vídeos curtos (precisa de ffmpeg,
que já vem na imagem), 22 ex-alunos e 3 visitantes fictícios e 12 fotos da Ópera na Sala de Artes e 3 jornais em PDF de exemplo na aba Informativos. Tudo fica marcado como **demonstrativo**
(campo `demonstrativo` da API e do banco), mas o totem **não mostra mais** "Conteúdo de exemplo" no rodapé nem o crédito
nas fotos: o frontend não exibe esse campo.

> **Antes da versão final:** o `carregar_exemplo` grava no banco o crédito "Conteúdo de exemplo · Memorial Dom Bosco" nas fotos.
> Ele não aparece na tela do totem (o frontend não mostra o crédito do exemplo), mas continua nos dados:
> troque no Admin (ou no backend, em `carregar_exemplo.py`) ou rode `carregar_exemplo --remover` e cadastre o conteúdo real.

- `carregar_exemplo --remover` apaga só o conteúdo de exemplo.
- `carregar_exemplo --limpar` apaga **todo** o conteúdo das salas (apresentações, décadas, fotos, vídeos) e os
  ex-alunos de exemplo, e carrega de novo. **Ex-alunos reais nunca são apagados por este comando.**

## Ex-alunos das ATAs da escola

`importar_ata` lê a planilha das ATAs (`.xlsx`, uma aba por ano ou por ano e unidade) e cadastra os alunos na
Sala 06. A planilha não precisa ser copiada para o container: vai pela entrada padrão.

```bash
# 1) confere sem gravar (mostra aba por aba, o que foi ignorado e os nomes para conferir)
docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_ata - --simular < ata.xlsx
# 2) importa
docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_ata - < ata.xlsx
# desfaz (apaga só os cadastros da ata que ninguém completou com check-in)
docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_ata --remover
```

- **Colunas:** as abas não seguem um formato. O comando reconhece cada célula pelo conteúdo (ano letivo, unidade, RA,
  situação, curso, série, turma); o ano vem do nome da aba. Linhas sem nome e títulos ("ANO DE 1988") são ignorados;
  anotações no nome ("(conferir)", "[grafia incerta]") saem do nome e ficam no histórico.
- **Um cadastro por pessoa:** os anos com o mesmo nome (ou o mesmo RA, de 2012 em diante) são juntados; o cadastro
  fica com o último ano e a última turma, e o perfil mostra "Na ata da escola de 1980 a 1991". Um nome que some por
  8 anos ou mais e volta é tratado como outra pessoa (homônimo). Grafias diferentes do mesmo nome sem RA continuam
  separadas.
- **Turma:** nos anos com duas unidades, a unidade vai junto ("301 · Centro"), para não misturar colegas; sem turma
  na ata, fica a série ou o curso, e na falta de tudo "—".
- **Quem aparece:** quem saiu até 2012 (`--visivel-ate`) entra aprovado. Os demais (alunos recentes, muitos
  menores de idade) entram **ocultos**; para liberar, Admin → Ex-alunos → filtrar por ano → "Aprovar".
- **Check-in depois:** quem está na ata e faz o check-in com o mesmo nome e um dos anos da ata completa o próprio
  cadastro (e-mail, redes, fotos), sem criar outro. Rodar a importação de novo não duplica ninguém.
- `--relatorio /tmp/ata.csv` grava uma linha por pessoa (anos, abas, anotações) para conferir no Excel; para trazer o
  arquivo do container: `docker compose -f docker-compose.prod.yml cp backend:/tmp/ata.csv .`

## Fotos de uma pasta numa sala

`importar_fotos` adiciona todas as fotos de uma pasta a uma sala com o mesmo ano e a mesma legenda, direto do
computador (Prompt de Comando do Windows, com `tar` e `ssh`):

```bat
chcp 65001
tar -cf - -C "C:\Users\voce\Fotos\Festival 1985" . | ssh usuario@servidor "cd /opt/composers/memorial && docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_fotos - --sala 4 --ano 1985 --legenda 'Festival de música no auditório'"
```

`--aba opera` manda para a aba Ópera (Sala 04) e `--aba informativos` para a aba Informativos (Sala 01, com `--sala 1`); `--simular` confere sem gravar. Quando cada foto tem o próprio ano e assunto no nome do arquivo (um álbum), use `--pelo-nome` no lugar de `--ano`/`--legenda`: "DIRETORA ELIZABETH 1988.jpg" vira 1988, "Diretora Elizabeth"; `--ano` passa a valer só para as fotos sem ano no nome. PDFs de foto escaneada entram com uma foto por página. Detalhes em [`docs/08-operacao.md`](docs/08-operacao.md).

**Jornais e revistas em PDF** (aba Informativos da Sala 01): `importar_informativos` põe uma pasta de PDFs de uma vez. O
ano e o título saem do nome do arquivo (`1995 Dom Bosco In_Out_.pdf` vira 1995, "Dom Bosco In · Outubro"), e cada página
vira imagem no servidor (o totem nunca abre PDF):

```bat
tar -cf - -C "C:\Users\voce\Informativos" . | ssh usuario@servidor "cd /opt/composers/memorial && docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_informativos -"
```

Rodar de novo não duplica (pula título e ano iguais); `--ano 2000` vale para os arquivos sem ano no nome. Pelo painel:
**Salas › Sala 01 › Adicionar informativos (PDF)**, ou um a um em **Informativos (PDF)**.

## Textos das salas

O `entrypoint.sh` roda `carregar_textos` toda vez que o backend sobe. Ele grava a apresentação e os 7 pontos da linha do tempo
de cada sala (os textos do PR #11, `feat/textos-das-salas`), lidos de `backend/memorial/exemplo/tour.json`, sem fotos, vídeos
nem ex-alunos.

- Só preenche o que está vazio: a apresentação de uma sala sem apresentação e a linha do tempo de uma sala sem nenhum ponto.
  O que a equipe cadastrou ou editou no painel **nunca é trocado**, e rodar de novo não duplica nada.
- Entra como conteúdo **oficial** (não demonstrativo): `carregar_exemplo --remover` não apaga. Se o banco já tiver o exemplo,
  o `carregar_exemplo` aproveita esses textos em vez de criar outros.
- Uma sala cuja apresentação (ou linha do tempo inteira) for apagada no painel recebe os textos de novo no próximo boot.
  Para desligar, ponha `CARREGAR_TEXTOS=0` no ambiente do backend.
- Pelo terminal: `docker compose exec backend python manage.py carregar_textos`.

## Admin

| Onde | O que fazer |
|---|---|
| **Salas** | nome, título, subtítulo e cor de cada sala; apresentação, décadas e vídeos na própria página (também na Sala 06); **Adicionar fotos** envia várias de uma vez, todas com o ano e a aba (Fotos, Informativos ou Ópera) informados; **aba Informativos** liga o álbum de fundadores e diretores (já ligada na Sala 01); **aba Ópera** liga a aba exclusiva (já ligada na Sala de Artes) |
| **Apresentações** | título, texto (parágrafos separados por linha em branco), foto de época, legenda e ícone; uma por sala |
| **Décadas** | os pontos da linha do tempo: **rótulo** (o ano em destaque, ex.: `1958`), **período** (a etiqueta curta, ex.: `Pequeno Polegar`), título, resumo, ícone e foto. **Acontecimentos** são opcionais: a lista só aparece no painel do ponto quando há algum |
| **Informativos (PDF)** | jornal ou revista em PDF (até 120 páginas): título, ano (define a década), descrição; ao salvar, gera a capa e as imagens das páginas (aparecem na própria página do cadastro). Só em sala com a aba Informativos |
| **Fotos** | imagem, ano (define o bloco de 10 anos, 1958–1967, 1968–1977…; na Ópera, a década), **aba** (Fotos, Informativos ou Ópera), legenda (até 140), crédito, texto alternativo. Fotos da Ópera aparecem só na aba exclusiva Ópera, por década, com acabamento de palco; as de Informativos só na aba Informativos da Sala 01, por década |
| **Vídeos** | arquivo, capa (automática se vazia), tipo, **destaque** (um por sala), legenda WebVTT opcional |
| **Ex-alunos** | filtros por status e ano; ações **Aprovar** e **Ocultar**; o e-mail só aparece aqui |
| **Fotos de ex-alunos** | chegam pelo check-in como *pendentes*; aprove ou recuse em lote |
| **Entradas e saídas** | o registro do sistema, só leitura; aprovações e o registro completo ficam em `/administracao/aprovacoes/` e `/administracao/registro/` |
| **Configuração do memorial** | tempos dos totens, som dos vídeos, aprovação de perfis, termo de consentimento, QR Code |

No upload, como antes: fotos viram duas versões JPEG (`exibicao` 2560 px e `miniatura` 480 px, EXIF
corrigido e removido); vídeos têm duração e codec lidos pelo ffprobe e capa capturada pelo ffmpeg;
apagar um registro apaga os arquivos do disco.

## Painel da administração

**Onde acessar:** `http://<servidor>:8080/administracao/`, com o mesmo login do `/admin` (a página inicial do `/admin` também
tem um botão para ele). Em desenvolvimento sem Docker: `http://localhost:8080/administracao/`.

### Início (`/administracao/`)

O Memorial em números, num período escolhido (hoje, 7, 30 ou 90 dias, 12 meses, desde o início, ou de uma data a outra):
pessoas que fizeram check-in (cada e-mail conta uma vez), check-ins (até 3 por pessoa), fotos enviadas (aprovadas,
pendentes, recusadas) e quem completou um cadastro da ata, cada um comparado com o período anterior de mesmo tamanho;
check-ins por dia, semana ou mês, por década em que estudaram, horário de mais movimento e os últimos check-ins. Embaixo,
os totais desde o início (Sala 06, check-ins, vindos da ata, ocultos). Os números saem de `backend/memorial/indicadores.py`.
Quem só cuida do conteúdo das salas cai direto nos cadastros.

**Filtros:** em todas as telas, mudar um seletor ou uma data já filtra, e a busca filtra enquanto se digita, sem recarregar
a página. Cada tela lembra os últimos filtros de quem está usando (na sessão): voltar pelo menu, salvar ou apagar um
cadastro mantém a lista como estava. "Limpar filtros" esquece.

### Cadastros (`/administracao/gerir/`)

Tudo que se edita no `/admin` também se edita aqui, pela barra lateral: salas, apresentações, décadas, fotos, vídeos, ex-alunos,
fotos de ex-alunos e configuração. Tem os mesmos campos, filtros, busca, ações em lote e permissões, em cartões com foto ou ícone, com seletor de cor
e de ícone. A página de uma sala reúne a apresentação, as décadas e os vídeos dela. Apagar sempre mostra antes o que será removido.

As telas leem as definições de `backend/memorial/admin.py`: um campo novo lá aparece aqui sem outra mudança. Um **modelo** novo precisa entrar em
`backend/memorial/secoes.py` (um teste avisa se faltar). A única diferença: alterar `publicado` ou `status` direto na lista não existe aqui; use as ações em lote
ou a página do item.

### Aprovações (`/administracao/aprovacoes/`)

Toda foto enviada no check-in entra como *pendente* e só aparece nos totens depois de aprovada. Aqui a equipe vê as fotos e os
cadastros pendentes, marca os que quiser (ou **Selecionar todas**) e aprova, recusa ou oculta de uma vez. **Ampliar** mostra a foto
em tamanho maior. Cada decisão fica nas entradas e saídas, com quem decidiu, e pode ser refeita no `/admin`.

**Cadastros pendentes** só existem com **Aprovar perfis antes de aparecer** ligado em Configuração do memorial. Desligado (o padrão),
o perfil aparece na Sala 06 logo depois do check-in, e a tela avisa isso. As fotos passam por aprovação nos dois casos.

**Como a equipe é avisada:**

- com o painel aberto: número no menu e no título da aba, e uma faixa "Chegou 1 item novo" (consulta a cada 30 s, sem recarregar a tela
  nem perder a seleção);
- por e-mail, com as fotos em anexo e o link do painel, a cada check-in que deixar algo pendente. Vai **só para a caixa do Memorial**,
  `memorial@dbosco.com.br` (mude com `MEMORIAL_EMAIL_AVISOS` no `.env`; vários endereços separados por vírgula). Os e-mails dos
  administradores e operadores não recebem. Usa o mesmo `EMAIL_HOST` do código de confirmação do check-in (ver `.env.example`),
  que é obrigatório.
  Porta 587 usa `EMAIL_USE_TLS=1`; porta 465 usa `EMAIL_USE_SSL=1`. A tela de aprovações mostra para onde vai o aviso e tem o botão
  **Enviar e-mail de teste para memorial@dbosco.com.br** (para quem pode alterar a configuração), que mostra o erro do servidor de e-mail
  se o envio falhar. Pelo terminal: `docker compose exec backend python manage.py testar_email [destinatário]`.

### Entradas e saídas (`/administracao/registro/`)

Tudo que entrou e saiu do sistema, com busca, filtros por tipo e data, e exportação em CSV. Ninguém edita nem apaga os registros
(nem pelo `/admin`, em **Entradas e saídas**).

| Direção | O que conta |
|---|---|
| Entrada | check-in, foto enviada, cadastro criado ou alterado (com quem fez), aprovações, login da equipe, login recusado |
| Saída | cadastro removido, ex-aluno removido, exportação de dados, aviso por e-mail, logout da equipe |

**Limites:** o conteúdo de exemplo (`carregar_exemplo`) não entra no registro. Do que aconteceu antes da migração `0012`, só
check-ins e fotos foram trazidos. Não existe check-out de visitantes: a saída de uma pessoa do prédio não é registrada.

### Dar acesso a alguém

| Perfil | O que faz | Admin do Django (`/admin/`) |
|---|---|---|
| **Administrador** (superusuário) | tudo: salas, fotos das salas, configuração dos totens, usuários | sim |
| **Administrativo** (grupo) | aprova fotos e cadastros, edita ex-alunos, vê as entradas e saídas | sim, só com essas permissões |
| **Operador** (grupo) | só o painel `/administracao/`: aprova cadastros e fotos dos ex-alunos, edita ex-alunos, vê as entradas e saídas | **não**: qualquer página do `/admin/` volta para o painel |

O operador não vê nem altera salas, fotos das salas, vídeos, décadas ou a configuração dos totens. Os grupos são criados pelas migrações;
a cada `migrate` o grupo Operador volta a ter exatamente as permissões dele, mesmo que alguém tenha dado outras pelo admin.

**Criar um operador** (pede a senha duas vezes; rodar de novo troca a senha):

```bash
docker compose exec backend python manage.py criar_operador maria --email maria@dbosco.com.br --nome "Maria Silva"
```

Pelo Admin também dá: em Admin › Usuários, crie o usuário, marque **Membro da equipe** e inclua **só** no grupo **Operador** (ou
**Administrativo**). O menu do painel mostra só o que cada usuário pode acessar.

## API (`/api/memorial/`)

| Endpoint | Uso |
|---|---|
| `GET sala/<n>/` | tudo que o totem da sala precisa: `{versao, config, sala, demonstrativo, apresentacao, decadas, fotos, informativos, publicacoes, opera, videos}` (`informativos` e `publicacoes` só com `sala.abaInformativos`, `opera` só com `sala.abaOpera`) |
| `GET versao/?sala=<n>` | `{"versao": "…"}`, muda só quando algo daquela sala (ou a configuração) muda |
| `GET alunos/?q=&ano=&decada=1990-1999&pagina=` | busca no diretório (12 por página), recentes primeiro; ex-alunos e visitantes (`visitante`, `papel`) |
| `GET alunos/<id>/` | perfil, `redes` (lista), fotos **aprovadas**, até 4 colegas da mesma turma e `totalColegas` (o total exato) |
| `GET alunos/<id>/colegas/?pagina=` | todos os colegas da turma, 24 por página |
| `GET checkin/` | textos do formulário (termo e versão, ano inicial) |
| `POST checkin/` | multipart: `nome, ano, turma, email, instagram, facebook` (ou `redes`), `consentimento`. **Sem `codigo`**: confere os dados e manda o código ao e-mail (202). **Com `codigo`** (e `fotos[]`): grava o check-in (201). Ver [Confirmação do check-in por e-mail](#confirmação-do-check-in-por-e-mail) |

Formatos em `frontend/src/dados/tipos.ts`. URLs de mídia são relativas (`/media/...`).

**Redes sociais.** O servidor guarda **até 3 redes por pessoa** (modelo `RedeSocial`, regras em `backend/memorial/redes.py`, as mesmas
de `frontend/src/dados/redes.ts`). O POST aceita dois formatos:

- `redes`: JSON com a lista, ex.: `[{"rede": "tiktok", "usuario": "maria"}, {"rede": "outra", "usuario": "site.com/maria"}]`
  (erro em `erros.redes`);
- `instagram` e `facebook`, como o frontend atual envia: Instagram em `instagram`; as demais redes em `facebook` com prefixo,
  `<rede>/<usuario>` (ex.: `tiktok/maria`), "Outra rede" como `outra/<site>/<caminho>` e o Facebook sem prefixo. O servidor converte
  para a lista e confere cada rede pela regra dela.

O perfil devolve `redes: [{rede, rotulo, usuario}]` (com `link` em "outra", só para mostrar como texto) e continua devolvendo
`instagram` e `facebook` no formato antigo, para totens e celulares com o frontend anterior. Painel e admin mostram o rótulo certo
de cada rede (ex.: "TikTok: tiktok.com/@maria") e editam as redes do ex-aluno. Detalhes: [`docs/historico/passagem-para-o-backend.md`](docs/historico/passagem-para-o-backend.md).

O check-in tem limite de frequência por IP (`CHECKIN_LIMITE_MINUTO=10/min`, `CHECKIN_LIMITE_HORA=60/hour`; cada
check-in são dois envios, então isso dá 5 por minuto; atrás do túnel use `DJANGO_NUM_PROXIES=2`), campo isca anti-robô,
até 3 fotos de 10 MB (verificadas e reencodadas, sem EXIF; o nginx aceita até 30 MB só nessa rota), resposta mínima e
confirmação por e-mail (abaixo). O corpo das requisições não é registrado em log.

### Confirmação do check-in por e-mail

**O modo é escolhido no painel**, em Configuração → Check-in e privacidade → **Aceite de check-ins**:
- **Via check-in direto, com aprovação** (o padrão): o check-in é gravado assim que o visitante envia o formulário, com as
  fotos. As fotos sempre passam pela aprovação, e os perfis também se "Aprovar perfis antes de aparecer" estiver ligado.
  As regras de e-mail valem igual: no mesmo e-mail e ano, ou depois de 3, a página responde que o e-mail já tem check-in.
- **Via e-mail, com código de segurança**: o fluxo abaixo. O painel só deixa escolher este modo se o servidor tiver envio
  de e-mail configurado (`EMAIL_HOST`). Antes de ligar, confirme que o envio funciona de verdade com
  `manage.py testar_email voce@escola.com.br`: com o SMTP recusando, ninguém consegue fazer check-in.

O celular e o texto do QR Code no totem seguem o modo sozinhos (o totem em até `segundos_atualizacao`).

**Até 3 check-ins por e-mail, um por ano**, e só de quem tem acesso a ele (`backend/memorial/confirmacao.py`). A mesma pessoa
pode ter estudado na escola e na faculdade do grupo; o limite muda em `CHECKIN_MAX_POR_EMAIL`.

1. A pessoa lê o QR Code no totem (o totem só mostra o QR Code; o formulário é no celular), preenche e toca em
   **Fazer check-in**. O servidor confere os dados e manda um **código de 6 números** para o e-mail. Nada é gravado ainda.
2. A pessoa digita o código na mesma página. Só então o check-in é gravado e ela aparece na Sala 06 (as fotos vão nesta etapa).

- **E-mail que já tem check-in nesse ano, ou já tem 3**: no lugar do código, a pessoa recebe um e-mail dizendo que o
  check-in já foi feito e que, para alterar os dados, deve falar com a recepção. A página responde igual nos dois casos, para não revelar quem já visitou
  o Memorial. Para alterar ou refazer, a equipe edita ou apaga o cadastro no painel (Ex-alunos).
- **O código** vale 15 minutos (`CHECKIN_CODIGO_MINUTOS`), uma vez só, para 5 tentativas (`CHECKIN_CODIGO_TENTATIVAS`);
  pedir outro invalida o anterior. Reenvio depois de 60 s (`CHECKIN_CODIGO_INTERVALO`) e até 5 por hora para o mesmo e-mail
  (`CHECKIN_CODIGO_POR_HORA`). O banco guarda só o hash do código, e os pedidos somem depois de 1 dia.
- **E-mail é obrigatório**: sem `EMAIL_HOST` (ou um `EMAIL_BACKEND` que não seja SMTP), o check-in responde "Não conseguimos enviar
  o código agora… fale com a equipe na recepção". Teste o envio antes de abrir ao público (`manage.py testar_email`) e confira se
  o código não cai no spam do Gmail e do Outlook.
- **Desenvolvimento**: com `EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend` (o do `.env.example`) o e-mail, com o
  código, aparece em `docker compose logs backend`.
- **Modo demonstração** (Vercel): não há e-mail; o código é `123456`, e a tela avisa.

## Privacidade (LGPD)

Os dados da Sala 06 (aba Colegas) são de pessoas reais:

- o **e-mail nunca sai do servidor** (nenhuma resposta da API o contém; há teste para isso);
- o perfil só aparece com **consentimento** e status *aprovado* (com **aprovar perfis** ligado no admin,
  todo check-in entra como *pendente*);
- **fotos enviadas só aparecem depois de aprovadas** pela equipe. O aviso por e-mail, se configurado, leva a miniatura da foto, nome, ano e
  turma à caixa de e-mail da equipe, nunca o e-mail do visitante; essas cópias não somem do e-mail quando o ex-aluno é removido;
- **remoção**: apagar o ex-aluno no admin apaga o perfil, a foto e as fotos enviadas (arquivos inclusos).
  Os totens deixam de mostrar a pessoa na hora; as fotos guardadas no cache do totem expiram em até 1 dia.
  O nome também sai do registro de entradas e saídas, que fica só com "Ex-aluno nº N (dados pessoais removidos)";
- o **registro de entradas e saídas nunca guarda e-mail nem IP**. O CSV exportado traz nomes, e cada exportação fica registrada.

**Termo de uso dos dados e da imagem (check-in):**

- o texto mostrado ao visitante **vem do servidor** (Admin › Configuração do memorial › texto do termo). O frontend tem um texto de reserva
  (`frontend/src/dados/termo.ts`), usado só como valor inicial e no modo demonstração: se a configuração não carregar, o termo não é mostrado
  (aparece "Carregando o termo…" ou o erro) e o envio fica bloqueado;
- a tela mostra a frase "Li e aceito o termo de uso dos meus dados e da minha imagem" e, abaixo, "Ler termo completo" (recolhível, texto justificado);
- o check-in **só é enviado depois que a configuração carregou**: o botão "Fazer check-in" fica desativado e, se o carregamento falhar, aparece
  "Não foi possível carregar o termo" com o botão "Tentar de novo";
- a **versão do termo não aparece mais na tela**, mas o servidor continua gravando em cada cadastro a versão aceita (`consentimento_versao`):
  ao trocar o texto no Admin, aumente também a versão;
- o texto de reserva do frontend não fixa idade mínima.

> **Atenção:** o texto do termo de consentimento que vem pronto é um ponto de partida. Ele precisa ser
> validado pela escola (encarregado de dados / jurídico) antes do uso com o público. Ao mudar o texto,
> mude também a **versão do termo**: cada cadastro guarda a versão aceita. O termo atual não fixa idade mínima:
> o jurídico deve avaliar o caso de menores de 18 anos (LGPD, art. 14, e uso de imagem).

## Frontend

- **Cada espaço tem 4 abas**: Apresentação, Linha do tempo, Fotos e Vídeos. A **Sala 06** tem ainda a
  aba **Colegas** (busca e perfil) e a **Sala de Artes**, a aba **Ópera** (fotos exclusivas, por década). A aba Marcos saiu do sistema (a Linha do tempo já mostra os marcos de
  cada época): não está mais no totem, no painel, no `/admin` nem na API. A migração `0019` apaga a
  tabela e as fotos dos marcos; ver [Atualizando para a versão sem Marcos](#atualizando-para-a-versão-sem-marcos).
- **Vídeos em construção**: enquanto `VIDEOS_EM_CONSTRUCAO = true` em `frontend/src/config/recursos.ts`, a
  aba Vídeos mostra o aviso "Vídeos em produção". Com `false`, a aba volta ao destaque, lista e player.
- As abas de conteúdo funcionam offline com a última cópia (`localStorage` + service worker). A aba
  **Colegas precisa do servidor**: sem rede, mostra o último resultado com um aviso no rodapé. Na busca,
  a lista se atualiza a cada ~10 s para novos check-ins aparecerem sozinhos.
- **Conteúdo novo** só entra quando o totem volta ao início da sala, ou depois de 30 s sem toque.
  Idem para uma versão nova do app.
- **Inatividade**: aviso aos 90 s, contagem de 15 s, e o totem volta ao início da sala (aba Apresentação,
  primeira década, overlays fechados, busca limpa). Vídeo tocando não dispara o aviso.
- **Botão Voltar** do Android fecha o overlay aberto, depois o teclado, depois volta do perfil à busca;
  nunca sai do app.
- **Busca**: teclado virtual próprio (o do Android cobriria metade da tela).
- **Totem deitado ou em pé**: o palco é 1600 × 900 deitado e 900 × 1600 em pé, escolhido pela proporção da tela (layout em pé em `frontend/src/estilos/retrato.css`). `?orientacao=retrato` ou `?orientacao=paisagem` força um deles.
- **Parâmetros de URL**: `?sala=N`, `?aviso=20&contagem=5&lightbox=10` (segundos), `?diag`,
  `?semtelacheia`, `?tecladonativo` (teclado do sistema, para testar no computador).
- **Perfil do aluno** (Sala 06, aba Colegas): visual na cor dourada da página, com capa dourada e o prédio, e um cartão dourado com ano, turma e redes.
  Fonte padrão nas quatro abas (títulos em serif, o resto em Montserrat). Cabeçalho "Ex-aluno(a) do Colégio Dom Bosco · Turma X · ano".
  Abas com contador: Visão geral, Fotos (n), Colegas (n, ou "4+": a API devolve no máximo 4 colegas e não informa o total) e Sobre.
  - **Visão geral**: cartão dourado (com "E-mail oculto pelo Memorial" e, sem redes, "Nenhuma rede social informada"), até 6 fotos com "Ver todas" e colegas da turma com "Ver todos".
  - **Fotos**: grade de até 12, com legenda. **Colegas**: cartões com nome, turma, ano e "Ver perfil". **Sobre**: três cartões (No Colégio Dom Bosco, No Memorial, Privacidade).
  - As fotos abrem em tela cheia, no mesmo overlay das salas (setas e Fechar); o Voltar do Android fecha o overlay primeiro.
  - As redes aparecem como texto, com o ícone de cada rede (`lerRedes`); Kwai e "Outra rede" usam o ícone de link. O totem nunca abre links.
  - Dentro do perfil as abas da sala somem; o botão **Voltar à busca** leva de volta.
- **Check-in** (`/check-in/`, no celular; `frontend/src/checkin/`):
  - campos: nome, ano, turma (texto livre, até 30 caracteres; não há pergunta de turno), e-mail, uma rede social opcional, até 3 fotos e o aceite do termo;
  - **rede social** (opcional, uma por pessoa nesta fase): botões Instagram, TikTok, LinkedIn e Facebook à vista e "Mais redes" com X, YouTube, Threads, Kwai,
    Pinterest, Snapchat, Telegram, Twitch, GitHub, Behance e "Outra rede". A pessoa digita só o usuário (o prefixo do endereço fica fixo) ou cola o link
    inteiro e a rede é reconhecida. Em "Outra rede" vale um endereço curto (`site.com/perfil`, até 94 caracteres, sem `https://`, sem parâmetros);
  - **termo**: aceite com a frase curta e "Ler termo completo" recolhível; sem o termo carregado o envio fica bloqueado (ver Privacidade);
  - **confirmação**: depois de "Fazer check-in", a tela pede o código de 6 números enviado ao e-mail, com "Enviar outro código" (após 60 s)
    e "Corrigir os dados" (volta ao formulário preenchido). Ver [Confirmação do check-in por e-mail](#confirmação-do-check-in-por-e-mail);
  - **tela de sucesso**: sem botão de novo check-in (um por e-mail, regra do servidor); mostra a orientação
    para começar pela Sala 01 e a lista das 6 salas;
  - **envio**: tempo limite de 60 s com mensagem própria, mensagem clara para o limite de envios (429), aviso "Preparando suas fotos…" ao reduzir as fotos,
    atributos de teclado nos campos (e-mail, link, nome) e Ano e Turma alinhados lado a lado.

### Desenvolvimento

Com o `docker compose` rodando (para ter a API em :8080):

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173/sala/1 … /sala/6 e http://localhost:5173/check-in/
```

Outro servidor: `VITE_BACKEND=http://192.168.0.10:8080 npm run dev`. Depois de mudar o frontend,
`docker compose up -d --build nginx` gera o build novo dentro da imagem do nginx.

### Modo demonstração (Vercel)

Com `VITE_MODO_DEMO=1` no build (variável de ambiente do projeto no Vercel), o app não precisa de
servidor: usa o conteúdo de exemplo embutido (`frontend/src/dados/exemplo.json`), `/sala/N` (1 a 6) funciona
normalmente, e o check-in grava no próprio navegador e aparece na Sala 06 aberta nele, com o aviso
"Modo demonstração: nada é enviado". A faixa de demonstração **só aparece nesse modo**: o **build de produção não deve ter
`VITE_MODO_DEMO=1`**, senão o check-in não chega ao servidor. `vercel.json` já tem as rotas `/sala/N` e `/check-in/`. Para ligar o Vercel ao
servidor de verdade (túnel), veja `vercel.backend.json` e o serviço `cloudflared` do compose.

### Testes

```bash
# backend (SQLite ou dentro do contêiner)
docker compose exec backend python manage.py test memorial

# frontend
cd frontend
npm run typecheck
npm run test:unit                         # busca, períodos, décadas, sala 1 a 6, redes sociais e validação do check-in, termo, contraste dos tokens
npx playwright install chromium           # só na primeira vez
docker compose exec backend python manage.py carregar_exemplo --limpar
URL=http://localhost:8080/ npm run test:e2e   # em 1600 × 900 e 1920 × 1080 (precisa do backend com as 6 salas)
```

O e2e faz um check-in de teste por execução ("Teste E2E …", e-mail `@exemplo.invalid`); apague-os no
admin quando quiser. O código de confirmação é lido dos e-mails que o backend imprime no log (`EMAIL_BACKEND` do console, como no
`.env.example`); `EMAILS_CMD` troca o comando que mostra o log (padrão: `docker compose logs --no-log-prefix --since 10m backend`).
No check-in ele confere a validação do nome, o código errado e o certo, escolhe o TikTok (rede guardada com prefixo) e confirma que o perfil aparece
na Sala 06 sem recarregar, com a turma e `tiktok.com/@…`; também confere que a API nunca devolve e-mail. As capturas vão para `frontend/.impeccable/review/e2e/`.

### Qualidade de código

```bash
# backend (pip install -r requirements-dev.txt)
cd backend
ruff check .                              # estilo, bugs e segurança (regras do bandit); config em pyproject.toml
lint-imports                              # contratos de arquitetura (abaixo)
coverage run manage.py test memorial && coverage report

# frontend
cd frontend
npm run lint                              # Biome (só lint; a formatação não é imposta)
npm run lint:arquitetura                  # dependency-cruiser: contratos em .dependency-cruiser.cjs
npm run lint:mortos                       # Knip: arquivos, exports e dependências sem uso
npm run test:coverage                     # Vitest com cobertura (coverage/lcov.info)
npm run test:mutacao                      # Stryker nas regras de src/dados e src/config (~1 min; relatório em reports/mutation/)
```

**Contratos de arquitetura.** No backend (`[tool.importlinter]` em `backend/pyproject.toml`): os modelos não importam a
camada web; a API pública (views, serializers, confirmação do check-in) não importa o painel da equipe; `media.py` não
depende de modelos nem de views; e o app `memorial` não depende de `config`. No frontend: `dados/` não conhece telas nem
componentes; `componentes/` não importa telas; o check-in (celular) não importa nada do quiosque nem das telas do totem, e
o totem não importa o check-in; sem imports circulares e sem arquivo órfão.

**Título do PR.** Segue o padrão Conventional Commits, porque vira a mensagem do squash merge: `tipo(escopo): descrição`,
ex. `feat(check-in): confirma o e-mail com código`. Tipos: feat, fix, docs, style, refactor, perf, test, build, ci,
chore, revert. Regras em `frontend/commitlint.config.mjs`; os commits do dia a dia ficam livres.

### Integração contínua (GitHub Actions)

| Workflow | Quando | O que faz |
|---|---|---|
| `backend.yml` | push em main/feats e todo PR | Ruff, import-linter, `makemigrations --check`, testes no PostgreSQL 16 com cobertura → Codecov (flag `backend`) |
| `frontend.yml` | push em main/feats e todo PR | TypeScript, Biome, dependency-cruiser, Knip, Vitest com cobertura → Codecov (flag `frontend`), build |
| `e2e.yml` | push em main/feats e todo PR | Playwright com o conteúdo de exemplo (backend + Vite, código do check-in lido do log); capturas como artefato |
| `commitlint.yml` | PR aberto ou editado | Título do PR no padrão |
| `mutacao.yml` | segunda 6h e manual | Stryker; relatório HTML como artefato; falha abaixo de 50% |

Para configurar no GitHub:
- **Secret `CODECOV_TOKEN`** (Settings → Secrets and variables → Actions): o token do repositório em codecov.io. Sem ele, o envio da cobertura falha sem reprovar a CI. O `codecov.yml` só informa por enquanto: suba para `informational: false` quando quiser exigir cobertura mínima.
- **Proteção da branch** (Settings → Branches, em `main` e `feats`): marque como obrigatórios os jobs `Lint e arquitetura`, `Testes (PostgreSQL)`, `Lint, arquitetura e código morto`, `Testes unitários e build`, `Playwright` e `Commitlint`.

## Recomendações para os totens

**Vídeos**: padronize antes de subir.

```bash
ffmpeg -i entrada.mov -c:v libx264 -profile:v high -crf 23 -preset slow \
  -vf "scale='min(1920,iw)':-2" -pix_fmt yuv420p -c:a aac -b:a 128k \
  -movflags +faststart saida.mp4
```

**Som**: o volume inicial vem do admin (vídeos com som ou mudos); o player tem controle de volume e
mostra a legenda WebVTT, se houver. Fones ou caixas de som ficam por conta da instalação.

**Celular (teste rápido)**: com `npm run dev` o Vite já aceita acessos da rede (`--host`). Abra
`http://<IP do computador>:5173/sala/N` no celular, no mesmo Wi-Fi. Deitado ou em pé, o palco se ajusta.
A sala escolhida fica guardada no navegador; use outro `/sala/N` para trocar.

**Rede**: o servidor deve ficar na rede interna com IP fixo (ou um nome como `memorial.local`).
Adicione o endereço em `DJANGO_ALLOWED_HOSTS` e `DJANGO_CSRF_TRUSTED_ORIGINS`. O service worker
(offline) só funciona em `https` ou `localhost`.

**Modo quiosque**: um navegador kiosk prende o totem na página, esconde as barras do Android e
reinicia sozinho se travar.

## Atualizando a partir do Memorial UNDB (Livro de Honra)

A migração `0007` **apaga as tabelas do acervo antigo** (períodos, marcos, fotos, vídeos, documentos,
pessoas e depoimentos) e a `0008` cria as salas novas. O acervo antigo era demonstrativo, mas faça o
backup antes de subir a versão nova:

```bash
docker compose exec db pg_dump -U memorial memorial > backup-antes-dom-bosco.sql
docker compose up -d --build      # aplica as migrações 0007 a 0009
```

Os arquivos antigos de `/media` (fotos, vídeos, páginas de documento) ficam no volume sem uso; apague
`fotos/`, `videos/` e `documentos/` do volume `media` depois de conferir o backup, se quiser liberar espaço.

## Atualizando das 5 salas para os 6 espaços

A migração `0011` renumera as salas, e o conteúdo já cadastrado vai junto: 1 Educação → 1 Fundação, 2 Troféus → 5 Esporte,
3 Artes → 4 Artes, 4 Professoras → 3 Professores (hoje Educadores, migração `0024`), 5 Fechamento → 6 Alunos; a 2 Diretores é nova. Nome, título, subtítulo e cor
são substituídos. Faça o backup antes e **confira o `/sala/N` de cada totem**: os que estavam em 2 a 5 passam a mostrar outro espaço.

## Atualizando para os títulos novos e a linha do tempo por ano

As migrações `0016` a `0018` trocam os textos de ajuda do painel e os títulos das salas ("Nossas Origens", "Liderança e Legado"…),
só onde ainda está o texto de fábrica. Os **textos de apresentação e a linha do tempo** vêm do `carregar_textos`, que o backend roda sozinho ao subir: depois do merge
e do `docker compose up -d --build`, as salas sem apresentação ou sem linha do tempo já ganham os textos (veja
[Textos das salas](#textos-das-salas)). Para conferir, abra `/sala/1` … `/sala/6` (recarregue com Ctrl+Shift+R se o navegador
guardou a versão antiga) ou veja a API em `/api/memorial/sala/1/`.

O **conteúdo de exemplo que já está no banco não muda sozinho**: a linha do tempo continua
por décadas ("Anos 60", com acontecimentos) e a apresentação com os textos antigos, e rodar `carregar_exemplo` de novo não faz nada
("já está carregado"). Para trazer o exemplo novo (7 pontos, um marco por ano, apresentações com destaque), faça o backup e:

```bash
docker compose -f docker-compose.prod.yml exec backend python manage.py carregar_exemplo --remover
docker compose -f docker-compose.prod.yml exec backend python manage.py carregar_exemplo
```

O `--remover` apaga só o que está marcado como **Demonstrativo**, inclusive o que a equipe editou sem desmarcar o campo;
conteúdo oficial e ex-alunos reais ficam.

## Atualizando para a versão sem Marcos

A migração `0019` **apaga a tabela de Marcos** e as fotos de época deles em `/media/fotos/epoca/` (as fotos das
apresentações e das décadas ficam). Não há como desfazer sem o backup. Ela roda sozinha quando o backend sobe:

```bash
sudo scripts/backup.sh                                   # antes de subir a versão nova
docker compose -f docker-compose.prod.yml up -d --build  # aplica a 0019
```

Se algum texto de um marco ainda for útil, copie-o para o ponto da linha do tempo (Décadas) antes de atualizar.

## Atualizando para o check-in com confirmação por e-mail

As migrações `0020` e `0021` criam o código de confirmação e mantêm a regra de antes no banco (um cadastro por e-mail **e
ano**). Os cadastros que já existem não mudam, nem os de um e-mail com mais de 3: o limite de 3 vale para os check-ins novos.

> Uma primeira versão da `0020` exigia um cadastro por e-mail e parava ao achar o mesmo e-mail em anos diferentes. Se o
> backend não subiu por isso, basta atualizar para esta versão: nada foi alterado no banco, e não é preciso apagar ninguém.

Antes de atualizar:

1. Confira o e-mail no `.env` (`EMAIL_HOST` e os demais): **sem ele, ninguém faz check-in**. Teste com
   `docker compose -f docker-compose.prod.yml exec backend python manage.py testar_email voce@escola.com.br`.
2. Se o `.env` tiver `CHECKIN_LIMITE_MINUTO=5/min` e `CHECKIN_LIMITE_HORA=30/hour`, troque para `10/min` e `60/hour`
   (cada check-in agora são dois envios).
3. Backup e atualização:

```bash
sudo scripts/backup.sh
docker compose -f docker-compose.prod.yml up -d --build  # aplica a 0020 e a 0021
```

## Produção (`docker-compose.prod.yml`)

O `docker-compose.yml` é o de desenvolvimento (http na 8080, túnel opcional). Em produção use o
`docker-compose.prod.yml`: https no nginx (80 só redireciona), HSTS e cabeçalhos de segurança, sem túnel,
banco e gunicorn só na rede interna, backend sem root, gunicorn com threads e logs com rotação.

| Arquivo | O que é |
|---|---|
| `docker-compose.prod.yml` | db, backend, nginx, `permissoes` (prepara as pastas) e certbot (perfil `certbot`) |
| `backend/Dockerfile.prod` | Python 3.12, usuário `memorial` (uid 10001), gunicorn `gthread` configurável pelo `.env`, healthcheck |
| `nginx/Dockerfile.prod` | build do frontend (sem modo demo) + nginx com o modelo `nginx/prod/nginx.prod.conf.template` |
| `nginx/prod/15-certificado.envsh` | escolhe o certificado: institucional (`SSL_CERT`/`SSL_KEY`), Let's Encrypt ou autoassinado |
| `scripts/backup.sh`, `scripts/restaurar.sh` | backup e restauração do banco, das fotos e vídeos e do `.env` |
| `.env.prod.example` | todas as variáveis; senhas e chaves só no `.env` do servidor |

### Instalar (ex.: em `/opt/composers/memorial`)

```bash
sudo mkdir -p /opt/composers && sudo chown $USER:$USER /opt/composers   # o clone fica com o seu usuário, não com o root
git clone https://github.com/Software-House-UNDB/Squad-Memorial.git /opt/composers/memorial
cd /opt/composers/memorial
cp .env.prod.example .env && chmod 600 .env    # SERVER_NAME, DJANGO_SECRET_KEY, POSTGRES_PASSWORD, GUNICORN_WORKERS...
docker compose -f docker-compose.prod.yml up -d --build    # o primeiro build leva ~10 min numa VM de 1 vCPU
```

O usuário precisa estar no grupo `docker` (`sudo usermod -aG docker $USER` e entrar de novo). Em servidor
pequeno (1 vCPU, 4 GB) use `GUNICORN_WORKERS=2` e `GUNICORN_THREADS=4`. Para atualizar depois de um merge na `main`:

```bash
cd /opt/composers/memorial && git pull && docker compose -f docker-compose.prod.yml up -d --build
```

O `git pull` não mexe no `.env`, em `nginx/certs/` nem em `dados/`; as migrações rodam sozinhas na subida.
Não use `docker compose down -v` nem `docker system prune --volumes`: apagam dados.

Tudo que não pode se perder fica em pastas do servidor, ao lado do compose (mude com `DADOS_DIR`):

```
/opt/composers/memorial/
├── dados/
│   ├── media/        fotos e vídeos (admin, painel e check-in): fotos/, videos/, alunos/
│   ├── postgres/     banco de dados
│   └── certificado/  certificado autoassinado (gerado na primeira subida)
└── backups/          scripts/backup.sh (mude com BACKUP_DIR)
```

As pastas são criadas e recebem o dono certo sozinhas (serviço `permissoes`, a cada subida). `dados/` e
`backups/` ficam fora do git e do build do Docker.

### Certificado

- **Wildcard da instituição** (o caso do `memorial.dbosco.com.br`, coberto por `*.dbosco.com.br`): o nginx precisa
  da cadeia (certificado + intermediário) e da chave privada, que a TI fornece.

  ```bash
  # intermediário: o endereço está dentro do próprio certificado ("CA Issuers")
  openssl x509 -in servidor.crt -noout -text | grep -A1 "CA Issuers"
  curl -o inter.crt "<endereço que apareceu>"
  openssl x509 -inform DER -in inter.crt -out inter.pem 2>/dev/null || cp inter.crt inter.pem   # pode vir em DER (binário)
  { cat servidor.crt; echo; cat inter.pem; } > nginx/certs/fullchain.pem   # o echo evita juntar END e BEGIN na mesma linha
  grep -c "BEGIN CERTIFICATE" nginx/certs/fullchain.pem                     # tem que dar 2

  # chave: cole o texto em nginx/certs/privkey.pem (linhas de 64 caracteres, entre BEGIN e END) e confira
  chmod 600 nginx/certs/privkey.pem
  openssl pkey -in nginx/certs/privkey.pem -noout && echo "chave valida"
  # os dois resultados têm que ser iguais (a chave é a deste certificado)
  openssl x509 -in servidor.crt -noout -pubkey | openssl sha256
  openssl pkey -in nginx/certs/privkey.pem -pubout | openssl sha256
  ```

  No `.env`: `SSL_CERT=/etc/nginx/certs/fullchain.pem` e `SSL_KEY=/etc/nginx/certs/privkey.pem`, depois
  `docker compose -f docker-compose.prod.yml up -d --force-recreate nginx`. Veja a validade com
  `openssl x509 -in nginx/certs/fullchain.pem -noout -enddate` e **combine com a TI a troca antes do vencimento**:
  o nginx só lê o arquivo novo ao ser recriado.
- **Só na VPN** (o caso padrão): sem configurar nada, o nginx gera um certificado autoassinado para `SERVER_NAME`
  (nome interno ou IP do servidor na VPN), válido por 825 dias, guardado em `dados/certificado/`. O navegador
  avisa até o certificado ser confiável: instale `dados/certificado/fullchain.pem` como certificado confiável
  em cada totem (Android: Configurações › Segurança › Criptografia e credenciais › Instalar certificado ›
  Certificado de CA). Sem isso o modo offline (service worker) não funciona.
- **Certificado da TI** (melhor, se a universidade tiver uma CA interna): `fullchain.pem` e `privkey.pem` em
  `nginx/certs/` e no `.env` `SSL_CERT=/etc/nginx/certs/fullchain.pem` e `SSL_KEY=/etc/nginx/certs/privkey.pem`.
- **Let's Encrypt**: só se o servidor responder pela internet na porta 80.

  ```bash
  set -a; . ./.env; set +a
  docker compose -f docker-compose.prod.yml --profile certbot run --rm --entrypoint certbot certbot \
    certonly --webroot -w /var/www/certbot -d "$SERVER_NAME" --email "$CERTBOT_EMAIL" --agree-tos --no-eff-email
  docker compose -f docker-compose.prod.yml restart nginx
  docker compose -f docker-compose.prod.yml --profile certbot up -d certbot   # renovação automática
  ```

### Agendamento de visitas (`/agendamento/`)

O agendamento é outro repositório: uma página estática (`memorial-agendamento-site/`) cujo backend é um Google
Apps Script (vagas, convite no Google Agenda, e-mail e planilha). O nginx só serve os arquivos, montados de
`AGENDAMENTO_DIR`:

```bash
git clone <repositório do agendamento> /opt/composers/agendamento
# .env: AGENDAMENTO_DIR=../agendamento/memorial-agendamento-site
docker compose -f docker-compose.prod.yml up -d --force-recreate nginx
```

Para atualizar a página: `git -C /opt/composers/agendamento pull` (não precisa recriar o nginx). Antes de usar,
cole em `SCRIPT_URL` (no `index.html` do repositório de agendamento) o endereço do app da Web do Apps Script; vazio,
a página fica em modo demonstração.

### Acesso de fora da rede da escola

O sistema inteiro responde para a rede da escola (e para a VPN). Para quem vem de fora, respondem o **check-in**
(`/check-in/`, o QR Code), o **agendamento** (`/agendamento/`) e o **painel da equipe** (`/administracao/`, `/admin/`):

| De fora da rede | Resposta |
|---|---|
| `/check-in/`, `/agendamento/`, arquivos do build (`/assets/`), ícones, `/api/memorial/checkin/` e `/api/memorial/agendamento/` | normal |
| `/administracao/`, `/admin/` e `/static/` | normal (as páginas pedem login) |
| fotos e vídeos (`/media/`) | só com login da equipe; sem login, 403 |
| `/`, `/sala/N` (totem) | redireciona para `/check-in/` |
| API dos totens e o resto | 403 |

De fora, o nginx confere cada foto ou vídeo com o Django (`/administracao/sessao/`: 204 para a equipe logada) antes
de entregar, para o acervo e as fotos enviadas pelos ex-alunos não ficarem públicos. O login aceita até 10 tentativas
de senha por minuto por IP (com folga de 5); acima disso, responde 429.

A rede da escola vem de `REDE_INTERNA` no `.env` (faixas separadas por espaço; o padrão são as redes privadas
`10.0.0.0/8 172.16.0.0/12 192.168.0.0/16`). Peça à TI as faixas da escola e da VPN e recrie o nginx
(`docker compose -f docker-compose.prod.yml up -d --force-recreate nginx`). `REDE_INTERNA=todas` desliga a restrição.

O nginx decide pelo IP de origem, então o NAT da TI precisa **manter o IP do visitante** (encaminhamento de
porta/DNAT). Se o firewall trocar a origem pelo próprio IP interno, todo acesso de fora parece interno: teste
pelo celular no 4G que `https://<domínio>/sala/1` leva ao check-in.

### Sentry (erros e desempenho)

Desligado enquanto o DSN estiver vazio. Crie dois projetos no Sentry, um **Django** e um **React**, e preencha no `.env`:
`SENTRY_DSN` (backend) e `SENTRY_DSN_FRONTEND` (totem e check-in). O DSN do frontend vai embutido no build, então
depois de mudá-lo rode `docker compose -f docker-compose.prod.yml build nginx`. `SENTRY_RELEASE` (ex.: `$(git rev-parse --short HEAD)`)
marca a versão; `SENTRY_TRACES_SAMPLE_RATE` (padrão 0.1) é a fração das requisições medidas em desempenho. No navegador
a taxa vem de `VITE_SENTRY_TRACES_SAMPLE_RATE` (padrão 0.05); cada evento leva a tag `app` (`totem` ou `checkin`).

**LGPD:** nenhum dado pessoal sai do servidor nem do aparelho. Não vão para o Sentry o corpo das requisições (check-in),
cookies, cabeçalhos (só user-agent, tipo e tamanho), IP, usuário, a query string das URLs (a busca da Sala 06 leva nomes;
também nos spans de desempenho), os logs do console nem o que é digitado; e-mails em qualquer texto viram `[e-mail]`.
Filtros em `backend/config/observabilidade.py` e `frontend/src/config/observabilidade.ts`, com testes nos dois.
Se o servidor bloquear saída para a internet, libere o host de ingestão do Sentry (`*.ingest.sentry.io`, porta 443).

### Observações

- O nginx só responde ao nome de `SERVER_NAME`; quem acessar por outro nome (ou pelo IP, se o nome for outro) é
  recusado. Se os totens usam o IP da VPN, ponha o IP em `SERVER_NAME` (aceita vários, separados por espaço) e
  em `DJANGO_ALLOWED_HOSTS` / `DJANGO_CSRF_TRUSTED_ORIGINS`.
- Atrás do proxy reverso da universidade (que já faz o TLS): `DJANGO_NUM_PROXIES=2`.
- Sem `DJANGO_SECRET_KEY` o Django não sobe (só com `DJANGO_DEBUG=1` ou nos testes). Não use `$` nos valores
  do `.env`: o Compose lê `$abc` como variável.
- Depois de subir: Admin › Configuração do memorial › endereço do check-in com o endereço novo, e gere o QR Code de novo.

Teste local do compose de produção (certificado autoassinado, portas altas, dados em outra pasta):

```bash
# teste.env com SERVER_NAME=localhost, HTTP_PORT=18080, HTTPS_PORT=18443, ENV_FILE=<este arquivo> e o resto
export COMPOSE_PROJECT_NAME=memorial-prodteste COMPOSE_ENV_FILES=$PWD/teste.env DADOS_DIR=/tmp/memorial-dados BACKUP_DIR=/tmp/memorial-backups
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec backend python manage.py carregar_exemplo --limpar
(cd frontend && URL=https://localhost:18443/ IGNORAR_CERT=1 npm run test:e2e)
```

## Backup

Em produção (`docker-compose.prod.yml`):

```bash
sudo scripts/backup.sh               # banco + fotos e vídeos + cópia do .env
sudo scripts/backup.sh --so-banco    # só o banco (segundos; pode rodar várias vezes ao dia)
sudo scripts/restaurar.sh listar
```

- **Banco**: `backups/banco/memorial-<data>.dump` (`pg_dump` no formato custom, conferido com `pg_restore --list`
  antes de ser aceito). A senha não aparece na linha de comando.
- **Fotos e vídeos**: `backups/midia/<data>/`, cópia completa de `dados/media`. Com `rsync` instalado
  (`apt install rsync`), o que não mudou desde o backup anterior vira hardlink: cada pasta é um backup completo,
  mas só os arquivos novos ocupam espaço.
- **`.env`**: `backups/config/env-<data>` (permissão 600). Sem ele, o banco restaurado não abre com outra senha.
- Ficam os 14 mais novos de cada tipo (`BACKUP_MANTER`). Um backup por vez (trava em `backups/.trava`).

Agendar, com `sudo crontab -e`:

```
# todo dia às 03:00, completo; às 13:00, só o banco
0 3 * * *  /opt/composers/memorial/scripts/backup.sh            >> /opt/composers/memorial/backups/backup.log 2>&1
0 13 * * * /opt/composers/memorial/scripts/backup.sh --so-banco >> /opt/composers/memorial/backups/backup.log 2>&1
```

**Leve uma cópia para fora do servidor.** Backup no mesmo disco não protege de defeito no disco nem de perda do
servidor. Ex.: `rsync -aH --delete /opt/composers/memorial/backups/ usuario@outro-servidor:/backups/memorial/`
(o `-H` mantém os hardlinks).

Restaurar (para o sistema durante a cópia e o sobe de novo no fim):

```bash
sudo scripts/restaurar.sh banco backups/banco/memorial-2026-11-12_030000.dump   # guarda antes o banco atual
sudo scripts/restaurar.sh midia backups/midia/2026-11-12_030000
```

Num servidor novo: instale como acima, copie o `.env` do backup (`backups/config/env-<data>`), suba o sistema
e restaure o banco e a mídia.

Desenvolvimento (`docker-compose.yml`, volumes do Docker):

```bash
docker compose exec db pg_dump -U memorial memorial > backup.sql
docker run --rm -v squad-memorial_media:/m -v "$PWD":/b alpine tar czf /b/media.tgz -C /m .
```

## Desenvolvimento sem Docker

Sem `POSTGRES_HOST` definido, o Django usa SQLite:

```bash
cd backend && pip install -r requirements.txt
DJANGO_DEBUG=1 python manage.py migrate && DJANGO_DEBUG=1 python manage.py runserver 8080
```

Precisa de `ffmpeg` instalado para capas e duração dos vídeos (e para os vídeos de exemplo).

## Mudanças do tour de 6 espaços

O que mudou no frontend, o contrato que o backend precisa entregar e os cuidados de contraste estão em
[`docs/historico/mudancas-frontend-tour-6-espacos.md`](docs/historico/mudancas-frontend-tour-6-espacos.md).
As mudanças de novembro de 2026 (check-in e perfil do aluno) estão na seção "Check-in e perfil" do mesmo documento;
o que falta no backend está em [`docs/historico/passagem-para-o-backend.md`](docs/historico/passagem-para-o-backend.md).

## Ideias ainda não feitas

Levantadas no protótipo e ainda fora do sistema (contexto em [`docs/historico/passagem-para-o-backend.md`](docs/historico/passagem-para-o-backend.md)):

- cidade ("Mora em") no perfil;
- álbuns de fotos no perfil (categoria em cada foto);
- botão "Conectar" e "Abrir no celular" (QR do perfil);
- mais de uma rede no formulário de check-in (o servidor já guarda até 3; o celular envia uma);
- troca do crédito e das legendas de exemplo que o `carregar_exemplo` grava no banco.

Para implementar qualquer uma, veja [`docs/10-como-evoluir.md`](docs/10-como-evoluir.md).
