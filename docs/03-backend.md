# 3. Backend

Django 5.1 + Django REST Framework. Um projeto (`backend/config/`) e um app (`backend/memorial/`) com tudo do Memorial.
Python 3.12 em produção.

```
backend/
├── config/              projeto Django
│   ├── settings.py      configuração, lida do ambiente (.env)
│   ├── urls.py          rotas: /admin/, /administracao/..., /api/
│   ├── observabilidade.py  Sentry com filtro de dados pessoais
│   └── wsgi.py
├── memorial/            o app
│   ├── models.py        os dados (ver Dados e API)
│   ├── views.py         API pública /api/memorial/
│   ├── serializers.py   formato das respostas e validação do check-in
│   ├── urls.py          rotas da API
│   ├── ...              (tabela abaixo)
│   ├── templates/       painel, admin e e-mails
│   ├── static/memorial/ CSS, JS, fontes e marca do painel
│   ├── management/commands/  comandos de manutenção
│   ├── migrations/
│   ├── exemplo/tour.json     conteúdo de exemplo e textos padrão das salas
│   └── tests.py
├── entrypoint.sh        migrate, collectstatic, carregar_textos ao subir
├── Dockerfile / Dockerfile.prod
├── requirements.txt / requirements-dev.txt
└── pyproject.toml       Ruff, import-linter e cobertura
```

## Módulos do app `memorial`

Divididos em quatro camadas. As setas de dependência são verificadas pelo import-linter (ver
[Qualidade e testes](09-qualidade-e-testes.md)).

```mermaid
flowchart TB
  subgraph Web["Camada web"]
    direction LR
    API["API pública (totem e celular)<br/>views · serializers · confirmacao · redes"]
    PAINEL["Painel da equipe<br/>administracao · gestao · secoes · admin<br/>indicadores · perfis · notificacoes"]
  end
  subgraph Servicos["Serviços de apoio"]
    direction LR
    EM["emails"]
    RG["registro · signals"]
    MD["media"]
    AT["ata"]
  end
  MOD[("models")]
  API --> Servicos
  PAINEL --> Servicos
  Servicos --> MOD
  API --> MOD
  PAINEL --> MOD
```

A API pública **não importa** o painel, e `models` não importa nenhuma das camadas de cima.

### API pública

| Módulo | Responsabilidade |
|---|---|
| `views.py` | os 6 endpoints de `/api/memorial/`; `alunos_visiveis()` (quem aparece na Sala 06), `fotos_de_alunos()`, `calcular_versao()`; limites de frequência do check-in |
| `serializers.py` | monta os JSON (`montar_sala`, `montar_foto`, `montar_aluno_perfil`…), `CheckinSerializer` (validação com as mesmas mensagens do celular), `registrar_checkin` (grava o cadastro e as fotos) e `cadastro_da_ata` |
| `confirmacao.py` | check-in por e-mail: gera e confere o código de 6 dígitos (só o hash fica no banco), regras de "um por e-mail e ano, até 3" |
| `redes.py` | as redes sociais aceitas e a regra de cada uma (mesmas de `frontend/src/dados/redes.ts`); conversão do formato antigo (`instagram`/`facebook`) |
| `urls.py` | rotas da API |

### Painel da equipe

| Módulo | Responsabilidade |
|---|---|
| `administracao.py` | telas de `/administracao/`: início (números), aprovações, entradas e saídas, exportação CSV, e-mail de teste, `pendencias.json` (o painel consulta a cada 30 s) e `sessao/` (o nginx pergunta se pode entregar mídia) |
| `indicadores.py` | os números da tela inicial (check-ins, pessoas, fotos, por período, por década, horário de pico) |
| `gestao.py` | os cadastros do painel (`/administracao/gerir/<secao>/`): lista, edição e exclusão em duas etapas, **lendo a definição do `admin.py`** (campos, filtros, ações, permissões) |
| `secoes.py` | quais modelos aparecem nos cadastros do painel e em que grupo do menu |
| `admin.py` | o admin do Django (e, por tabela, os cadastros do painel): campos, filtros, ações, envio de várias fotos pela sala, redes do ex-aluno |
| `perfis.py` | grupos **Administrativo** e **Operador**, suas permissões e o middleware que mantém o operador fora do `/admin/` |
| `notificacoes.py` | o e-mail "aprovação pendente" (vai só para `MEMORIAL_EMAIL_AVISOS`) e o e-mail de teste |
| `templatetags/painel.py` | `{% estatico %}`: URL do CSS/JS com hash do conteúdo (cache sem arquivo velho) |

### Suporte

| Módulo | Responsabilidade |
|---|---|
| `models.py` | todos os modelos; regras que pertencem ao dado (normalizar nome, chave da turma, papel do visitante, validações) |
| `signals.py` | apaga arquivos do disco ao trocar ou apagar fotos e vídeos; lê duração e gera capa dos vídeos; registra entradas e saídas (cadastros, fotos, login, logout); tira o nome dos registros quando um ex-aluno é removido (LGPD) |
| `registro.py` | grava o modelo `Registro`; `RegistroMiddleware` guarda quem fez o pedido para o registro saber o autor |
| `media.py` | fotos: confere o formato real, corrige a rotação, tira EXIF, gera `exibicao` (2560 px) e `miniatura` (480 px); vídeos: ffprobe e ffmpeg |
| `emails.py` | monta e-mails em texto + HTML com a logo embutida (Content-ID) |
| `ata.py` | lê a planilha das ATAs (`.xlsx`), reconhece as colunas pelo conteúdo e junta os anos da mesma pessoa |
| `apps.py` | conecta os signals e cria os grupos (Administrativo, Operador) depois de cada `migrate` |

### Comandos de manutenção (`management/commands/`)

| Comando | O que faz |
|---|---|
| `carregar_textos` | grava a apresentação e a linha do tempo padrão de cada sala, **só onde está vazio** (roda a cada subida) |
| `carregar_exemplo [--remover \| --limpar]` | conteúdo de exemplo (fotos sem imagem, vídeos curtos, ex-alunos e visitantes fictícios, fotos da Ópera), marcado como `demonstrativo` |
| `importar_ata <arquivo.xlsx \| -> [--simular] [--remover] [--relatorio x.csv]` | importa as ATAs da escola para a Sala 06 |
| `importar_fotos <pasta \| -> --sala N (--ano A --legenda "..." \| --pelo-nome [--ano A]) [--aba informativos \| opera] [--simular]` | fotos de uma pasta (ou de um .tar/.zip pela entrada padrão) numa sala, com o mesmo ano e legenda |
| `importar_blocos <pasta> [--bloco N] [--simular]` | o acervo "Bloco N (AA-BB)/área/fotos" nas salas (Arte → 04, Esporte → 05, Festividades e Formatura → 01, Ciências e Sala de Aula → 03); ano do nome ou do bloco; não duplica (`Foto.origem`) |
| `importar_informativos <pasta \| -> [--sala 1] [--ano A] [--simular]` | jornais e revistas em PDF na aba Informativos; ano e título pelo nome do arquivo; pula os que já existem |
| `criar_operador <usuario> [--email] [--nome]` | cria ou atualiza um usuário Operador (pede a senha) |
| `testar_email [destinatario]` | manda um e-mail de teste (padrão: `MEMORIAL_EMAIL_AVISOS`) e mostra o erro do SMTP se falhar |

### Templates

| Pasta | O que é |
|---|---|
| `templates/memorial/administracao_*.html` | telas do painel (base, início, aprovações, registro) |
| `templates/memorial/gestao_*.html`, `_campos.html` | cadastros do painel |
| `templates/memorial/email/*.html` | e-mails: `base`, `codigo`, `ja_fez`, `aviso_equipe`, `teste` (carregados pelo nome em `emails.montar`) |
| `templates/admin/memorial/` | ajustes do admin do Django (botão para o painel na página inicial; lista de registros) |

## Configuração (`config/settings.py`)

Tudo vem do ambiente. As variáveis principais estão em [Operação](08-operacao.md#variáveis-de-ambiente). Pontos que
costumam importar para quem desenvolve:

- Sem `POSTGRES_HOST`, usa SQLite (desenvolvimento rápido).
- Sem `DJANGO_SECRET_KEY`, não sobe (exceto com `DJANGO_DEBUG=1` ou nos testes).
- `REST_FRAMEWORK` com limites de frequência do check-in (`CHECKIN_LIMITE_MINUTO`, `CHECKIN_LIMITE_HORA`).
- `CACHES` em arquivo (`DJANGO_CACHE_DIR`): usado pelos limites de frequência.
- Middleware próprio: `memorial.perfis.OperadorForaDoAdmin` e `memorial.registro.RegistroMiddleware`.

## Convenções do código

- **Nomes em português**, como o domínio (`Aluno`, `montar_sala`, `alunos_visiveis`).
- **Regras perto do dado:** o que vale para todo lugar fica no modelo (`Aluno.save()` normaliza nome e turma; `Foto.clean()`
  só aceita Informativos e Ópera em sala com a aba).
- **A API nunca devolve e-mail.** Há teste que varre todas as respostas.
- **Respostas da API em camelCase** (como o frontend usa), montadas à mão em `serializers.py` (não há `ModelSerializer`
  para saída: o formato é o contrato com `frontend/src/dados/tipos.ts`).
- **Toda alteração em lote** que precisa de registro passa por `registro.alterar_em_lote` (o `update()` do Django não
  dispara signals).
