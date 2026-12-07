# Documentação do Memorial Dom Bosco

Como o sistema está organizado e como ele funciona **hoje** (dezembro de 2026). O objetivo é que quem for
adicionar uma funcionalidade, corrigir algo ou assumir o projeto consiga se localizar sem precisar ler todo o código.

O mesmo conteúdo está em Word, para ler ou imprimir: [`Documentacao-Memorial-Dom-Bosco.docx`](Documentacao-Memorial-Dom-Bosco.docx).
Os `.md` são a versão de referência: depois de mudá-los, gere o Word de novo com
`cd scripts/documentacao && npm install && npm run gerar` (detalhes em `scripts/documentacao/gerar.sh`).

| # | Documento | Para quem | O que tem |
|---|---|---|---|
| 1 | [Visão geral](01-visao-geral.md) | todos | o que é o sistema, as 6 salas, quem usa o quê |
| 2 | [Arquitetura](02-arquitetura.md) | devs, TI | peças (totem, celular, nginx, Django, Postgres), rede, offline |
| 3 | [Backend](03-backend.md) | devs | o app `memorial`: módulo por módulo |
| 4 | [Frontend](04-frontend.md) | devs | o totem e o check-in: pastas, telas, estado, quiosque |
| 5 | [Dados e API](05-dados-e-api.md) | devs | modelos, relações, regras de visibilidade e os endpoints |
| 6 | [Fluxos](06-fluxos.md) | devs, equipe | check-in, aprovação, Sala 06, conteúdo novo no totem, ATA |
| 7 | [Painel e permissões](07-painel-e-permissoes.md) | devs, equipe | `/administracao/`, `/admin/`, Administrador, Administrativo e Operador |
| 8 | [Operação](08-operacao.md) | TI, devs | subir, atualizar, comandos, variáveis de ambiente, backup |
| 9 | [Qualidade e testes](09-qualidade-e-testes.md) | devs | testes, linters, contratos de arquitetura, CI |
| 10 | [Como evoluir o sistema](10-como-evoluir.md) | devs | receitas passo a passo para as mudanças mais comuns |

Outros documentos do repositório:

- [`README.md`](../README.md) (raiz): o manual de instalação e operação, com todos os comandos.
- [`PRODUCT.md`](../PRODUCT.md): o produto (público, tom, princípios).
- [`DESIGN.md`](../DESIGN.md): o sistema visual (cores, tipografia, palco, componentes).
- [`requisitos-servidor-universidade.md`](requisitos-servidor-universidade.md): o que o servidor precisa ter.
- [`referencia/`](referencia/): o protótipo aprovado e marcas usadas só como referência.
- [`historico/`](historico/): notas de mudanças antigas (tour de 6 espaços, passagem para o backend). Servem de
  contexto, mas podem estar desatualizadas: o que vale é esta documentação e o código.

## Mapa rápido

```mermaid
flowchart LR
  subgraph Visitante
    CEL["Celular<br/>/check-in/"]
  end
  subgraph Memorial["Salas do Memorial"]
    T1["Totem Sala 01..05<br/>/sala/N"]
    T6["Totem Sala 06<br/>/sala/6 (Colegas)"]
  end
  subgraph Equipe
    PAINEL["Painel<br/>/administracao/"]
    ADMIN["Admin do Django<br/>/admin/"]
  end
  NGINX["nginx<br/>(HTTPS, arquivos, rede interna)"]
  DJANGO["Django + DRF<br/>(gunicorn)"]
  PG[("PostgreSQL")]
  MEDIA[("Fotos e vídeos<br/>dados/media")]
  SMTP["Servidor de e-mail"]

  CEL --> NGINX
  T1 --> NGINX
  T6 --> NGINX
  PAINEL --> NGINX
  ADMIN --> NGINX
  NGINX -->|"/api, /admin, /administracao"| DJANGO
  NGINX -->|"/media"| MEDIA
  DJANGO --> PG
  DJANGO --> MEDIA
  DJANGO --> SMTP
```

## Onde fica cada coisa

| Quero mexer em… | Vá para |
|---|---|
| uma tela do totem | `frontend/src/telas/` ([Frontend](04-frontend.md)) |
| o formulário de check-in | `frontend/src/checkin/Checkin.tsx` e `backend/memorial/serializers.py` (`CheckinSerializer`) |
| o que a API devolve | `backend/memorial/views.py` e `serializers.py`; os tipos do lado do app em `frontend/src/dados/tipos.ts` |
| um campo de cadastro | `backend/memorial/models.py` + migração + `admin.py` (o painel lê do admin) |
| o painel da equipe | `backend/memorial/administracao.py`, `gestao.py` e `templates/memorial/` |
| quem pode o quê | `backend/memorial/perfis.py` ([Painel e permissões](07-painel-e-permissoes.md)) |
| e-mails | `backend/memorial/emails.py`, `notificacoes.py`, `confirmacao.py` e `templates/memorial/email/` |
| cores, fontes e tamanhos | `frontend/src/estilos/tokens.css` e `DESIGN.md` |
| nginx, HTTPS e rede | `nginx/` e `docker-compose.prod.yml` ([Operação](08-operacao.md)) |
