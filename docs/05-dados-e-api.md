# 5. Dados e API

## Modelo de dados

Todos os modelos estão em `backend/memorial/models.py`. Quase todos herdam de `Timestamped` (`criado_em`,
`atualizado_em`); o conteúdo das salas herda de `ItemSala` (`sala`, `publicado`, `demonstrativo`, `ordem`).

```mermaid
erDiagram
  Sala ||--o| Apresentacao : "tem (uma)"
  Sala ||--o{ Decada : "linha do tempo"
  Decada ||--o{ Acontecimento : "fatos (opcional)"
  Sala ||--o{ Foto : "Fotos, Informativos e Ópera"
  Sala ||--o{ Publicacao : "jornais em PDF (Informativos)"
  Publicacao ||--o{ PaginaPublicacao : "uma imagem por página"
  Sala ||--o{ Video : vídeos
  Aluno ||--o{ FotoAluno : "envia no check-in"
  Aluno ||--o{ RedeSocial : "até 3"
  ConfiguracaoMemorial
  ConfirmacaoEmail
  Registro

  Sala {
    int numero "1 a 6"
    string slug
    string nome
    string cor "#RRGGBB"
    string tipo "conteudo | fechamento"
    bool ativa
    bool aba_informativos
    bool aba_opera
  }
  Foto {
    string colecao "fotos | informativos | opera"
    image imagem "original"
    image exibicao "2560 px, gerada"
    image miniatura "480 px, gerada"
    int ano
    string legenda
  }
  Publicacao {
    string titulo
    int ano
    file arquivo "o PDF"
    image capa "720 px, gerada"
    int total_paginas
  }
  PaginaPublicacao {
    int numero
    image imagem "2400 px, gerada"
    image miniatura "480 px, gerada"
  }
  Aluno {
    string nome
    int ano "estudou ou ingresso"
    string turma
    bool visitante
    string papel "só visitante"
    string email "nunca sai na API"
    string status "pendente | aprovado | oculto"
    bool consentimento
    bool da_ata
  }
  FotoAluno {
    image imagem
    int ano
    string status "pendente | aprovada | recusada"
  }
```

### Conteúdo das salas

| Modelo | O que é | Regras |
|---|---|---|
| `Sala` | um dos 6 espaços | `numero` único (1 a 6); `tipo = fechamento` dá a aba Colegas; `aba_informativos` dá a aba Informativos; `aba_opera` dá a aba Ópera |
| `Apresentacao` | aba Apresentação | uma por sala (restrição no banco); parágrafos separados por linha em branco |
| `Decada` | um ponto da Linha do tempo | `rotulo` é o ano em destaque, `periodo` a etiqueta curta |
| `Acontecimento` | fato de um ponto da linha do tempo | opcional |
| `Foto` | foto da sala | `colecao` = `fotos`, `informativos` ou `opera` (as duas últimas só em sala com a aba ligada); versões geradas no upload |
| `Publicacao` | jornal ou revista da aba Informativos | o PDF fica guardado; ao salvar, `gerar_paginas` cria a capa e uma `PaginaPublicacao` por página (`media.paginas_do_pdf`, pypdfium2). Só em sala com `aba_informativos`; até 120 páginas |
| `PaginaPublicacao` | uma página do PDF em imagem | `numero`, `imagem` (lado maior 2400 px, para ler com zoom), `miniatura`; trocar o PDF refaz todas |
| `Video` | vídeo da sala | duração, codec e capa lidos pelo ffmpeg; um `destaque` por sala (restrição no banco) |

Campos comuns: `publicado` (aparece no totem), `demonstrativo` (conteúdo de exemplo, removível com
`carregar_exemplo --remover`) e `ordem`.

### Pessoas (Sala 06)

| Modelo | O que é | Regras |
|---|---|---|
| `Aluno` | ex-aluno, visitante ou pessoa da ATA | `nome_busca` e `turma_chave` são calculados no `save()`; e-mail único **por ano**; `origem` = check-in ou importado |
| `FotoAluno` | foto enviada no check-in | entra `pendente`; só aparece aprovada; ano da foto ou, sem ele, o do perfil |
| `RedeSocial` | rede do ex-aluno | até 3; regra de cada rede em `redes.py` |

**Quem aparece na Sala 06** (`views.alunos_visiveis`): `status = aprovado` **e** tem `ano` **e** (deu consentimento
**ou** veio da ATA). Visitantes entram pelas mesmas regras e aparecem com a tag Visitante.

**Visitante** (`visitante = True`): não tem turma; `ano` é o de ingresso no Grupo Dom Bosco; `papel` é um de
Professor, Diretor, Coordenador, Secretaria, Trabalhou no Dom Bosco ou Outros (com `papel_outro`). O texto exibido sai de
`Aluno.papel_texto`.

### Sistema

| Modelo | O que é |
|---|---|
| `ConfiguracaoMemorial` | registro único: tempos do totem, som dos vídeos, modo do check-in (direto ou por e-mail), aprovar perfis, endereço do QR, termo e versão, e-mail de contato |
| `ConfirmacaoEmail` | código de 6 dígitos do check-in por e-mail (só o hash; expira; conta tentativas) |
| `Registro` | entradas e saídas do sistema (check-ins, fotos, aprovações, logins, exportações, avisos). Só o sistema escreve; ninguém edita |

## API pública (`/api/memorial/`)

Respostas em JSON, chaves em camelCase. URLs de mídia são relativas (`/media/...`). **Nenhuma resposta contém e-mail.**
Os tipos do lado do app estão em `frontend/src/dados/tipos.ts`, que é o contrato.

| Método e rota | Para quê | Resposta |
|---|---|---|
| `GET sala/<n>/` | tudo da sala, numa chamada | `versao`, `config`, `sala`, `demonstrativo`, `apresentacao`, `decadas`, `fotos`, `informativos`, `publicacoes`, `opera`, `videos` |
| `GET versao/?sala=<n>` | o totem pergunta se algo mudou | `{versao}` (hash) |
| `GET alunos/?q=&ano=&decada=1990-1999&pagina=` | busca da Sala 06 | `total`, `pagina`, `paginas`, `porPagina` (12), `anos` (anos existentes), `resultados` |
| `GET alunos/<id>/` | perfil | resumo + `recente`, `anosAta`, `fezCheckin`, `redes`, `fotos` (aprovadas), `colegas` (até 4), `totalColegas`, e os campos antigos `instagram`/`facebook` |
| `GET alunos/<id>/colegas/?pagina=` | todos os colegas de turma | páginas de 24 |
| `GET checkin/` | configuração do formulário | `anoInicial`, `anoAtual`, `termoTexto`, `termoVersao`, `emailContato`, `confirmacaoEmail`, `aprovarPerfis`, `codigoMinutos` |
| `POST checkin/` | o check-in (multipart) | 201 gravado; 202 código enviado (modo e-mail); 400 com `erros` por campo; 409 já cadastrado; 429 limite |

### Detalhes

- **`sala.abaInformativos`** diz se a sala tem a aba Informativos; essas fotos vêm só em `informativos`, e os jornais em
  `publicacoes`: `{id, ano, titulo, descricao, capa, paginas: [{numero, src, miniatura, largura, altura}]}`. O PDF nunca
  vai para o totem, só as imagens (em `/media/fotos/`, que o service worker guarda para o modo offline).
- **`sala.abaOpera`** diz se a sala tem a aba Ópera; as fotos da coleção Ópera vêm só em `opera`, nunca em `fotos`.
- **Sala 06:** `fotos` inclui as fotos aprovadas de ex-alunos e visitantes visíveis, com id negativo (para não colidir
  com as fotos da sala) e crédito "Enviada por Nome (ano · turma ou papel)".
- **Resumo de pessoa** (`montar_aluno_resumo`): `id`, `nome`, `ano`, `turma`, `foto`, `visitante`, `papel`, `checkinEm`, `novo`.
- **Busca** (`q`): cada palavra precisa estar no nome (sem acento e sem diferença de maiúscula). Com número (`301`) ou
  começando por "turma" (`turma mmav`), também procura a turma. Ordem: check-ins recentes primeiro, depois por nome.
- **POST checkin/** campos: `nome`, `ano`, `turma`, `visitante`, `papel`, `papel_outro`, `email`, `instagram`, `facebook`
  (ou `redes` em JSON), `consentimento`, `codigo` (modo e-mail), `fotos` (até 3, 10 MB cada) e `site` (campo isca: se
  vier preenchido, finge sucesso e não grava nada).
- **Limites:** `CHECKIN_LIMITE_MINUTO` (10/min) e `CHECKIN_LIMITE_HORA` (60/h) por IP, só no POST.

## Mídia

| Pasta em `media/` | O que guarda | Gerado por |
|---|---|---|
| `fotos/original/`, `fotos/exibicao/`, `fotos/miniatura/` | fotos das salas (original e versões) | `Foto.save()` + `media.gerar_versao_imagem` |
| `fotos/epoca/` | fotos de apresentação e linha do tempo | upload no admin |
| `videos/`, `videos/capas/`, `videos/legendas/` | vídeos, capas e legendas WebVTT | upload; capa pelo ffmpeg (`signals.video_processar`) |
| `alunos/perfil/`, `alunos/fotos/`, `alunos/miniaturas/` | foto de perfil e fotos enviadas no check-in | `registrar_checkin`; reencodadas, sem EXIF |

Trocar ou apagar um registro apaga os arquivos do disco (`signals.py`).
