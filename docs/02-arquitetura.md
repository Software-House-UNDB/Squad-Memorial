# 2. Arquitetura

## Peças

| Peça | Tecnologia | Onde está | Papel |
|---|---|---|---|
| **Totem** | React 18 + TypeScript + Vite, PWA | `frontend/` (entrada `index.html`) | mostra a sala; funciona offline |
| **Check-in** | mesmo projeto, outra entrada do Vite | `frontend/checkin/index.html` | formulário do celular do visitante |
| **Backend** | Django 5.1 + Django REST Framework, gunicorn | `backend/` (app `memorial`, projeto `config`) | API, painel da equipe, admin, e-mails |
| **Banco** | PostgreSQL 16 | contêiner `db` | todos os dados (SQLite só em desenvolvimento sem Docker) |
| **Arquivos** | disco do servidor | `dados/media/` (produção) | fotos das salas, vídeos, fotos de ex-alunos |
| **nginx** | nginx + build do frontend embutido | `nginx/` | HTTPS, entrega o app e os arquivos, proxy para o Django, regra de rede interna |
| **E-mail** | SMTP da instituição | variáveis `EMAIL_*` | código do check-in e aviso de aprovação |
| **Sentry** (opcional) | sentry-sdk | `config/observabilidade.py`, `src/config/observabilidade.ts` | erros e desempenho, sem dado pessoal |

## Contêineres (produção)

`docker-compose.prod.yml`:

```mermaid
flowchart TB
  subgraph publica["rede publica"]
    NG["nginx<br/>:80 → :443"]
  end
  subgraph interna["rede interna (sem saída para fora)"]
    BE["backend<br/>gunicorn :8000"]
    DB[("db<br/>PostgreSQL 16")]
  end
  PERM["permissoes<br/>(prepara as pastas e roda antes)"]
  CB["certbot<br/>(perfil opcional)"]
  NG --> BE
  BE --> DB
  PERM -.-> NG
  PERM -.-> BE
  CB -.-> NG
  DISCO[("dados/<br/>media, postgres, certificado")]
  BE --- DISCO
  NG --- DISCO
  DB --- DISCO
```

- **`permissoes`** cria `dados/media`, `dados/postgres` e `dados/certificado` com o dono certo a cada subida.
- **`backend`** roda sem root (uid 10001). Ao subir, o `entrypoint.sh` faz `migrate`, `collectstatic`, `carregar_textos`
  (textos padrão das salas, só onde está vazio) e, se houver `DJANGO_SUPERUSER_*`, cria o superusuário.
- **`nginx`** é construído junto com o frontend (`nginx/Dockerfile.prod`: `npm run build` e copia o `dist/`).
  Por isso **mudar o frontend exige rebuild do nginx**.
- O `docker-compose.yml` (desenvolvimento) tem http na 8080 e um túnel `cloudflared` opcional.

## Rotas do nginx

| Caminho | Vai para | Observação |
|---|---|---|
| `/`, `/sala/N` | app do totem (`index.html`) | de fora da rede interna, redireciona para `/check-in/` |
| `/check-in/` | app do check-in | aberto para fora (é o QR Code) |
| `/assets/`, ícones, `sw.js` | arquivos do build | cache longo (nome com hash), exceto o service worker |
| `/api/memorial/checkin/` | Django | aberto para fora; limite por IP e corpo até 30 MB (3 fotos) |
| `/api/` (resto) | Django | só rede interna |
| `/admin/`, `/administracao/` | Django | login limitado a 10 tentativas/min por IP |
| `/media/` | disco | rede interna livre; de fora, só equipe logada (o nginx pergunta ao Django em `/administracao/sessao/`) |
| `/static/` | disco | CSS e JS do painel e do admin |
| `/agendamento/` | arquivos de outro repositório | página estática de agendamento de visitas |

"Rede interna" vem de `REDE_INTERNA` no `.env` (faixas de IP; script `nginx/prod/16-rede-interna.sh`).

## Como o totem recebe o conteúdo

```mermaid
sequenceDiagram
  participant T as Totem (app)
  participant SW as Service worker
  participant API as Django /api/memorial
  T->>T: abre com a última cópia (localStorage)
  T->>API: GET sala/N/
  API-->>T: versao, config, sala, apresentacao, decadas, fotos, informativos, publicacoes, opera, videos
  T->>T: guarda a cópia
  loop a cada segundos_atualizacao (padrão 300 s)
    T->>API: GET versao/?sala=N
    API-->>T: hash da sala
  end
  Note over T: hash mudou: baixa a sala de novo, mas só troca a tela<br/>no estado inicial da sala ou após 30 s sem toque
  T->>SW: miniaturas e capas em segundo plano (cache "memorial-imagens")
```

- `calcular_versao` (`views.py`) monta um hash com a data de alteração e a contagem de cada tipo de conteúdo da sala
  (inclusive apagados) e da configuração; na Sala 06, também das fotos aprovadas de ex-alunos.
- **Offline:** as abas de conteúdo funcionam com a cópia local e o cache do service worker. A aba **Colegas precisa do
  servidor**: sem rede ela mostra o último resultado e avisa no rodapé.
- **Caches do service worker** (`frontend/vite.config.ts`): `memorial-salas` (API da sala, rede primeiro),
  `memorial-imagens` (fotos e capas, cache primeiro, 1 ano), `memorial-alunos` (fotos de ex-alunos, 1 dia, para uma
  remoção chegar logo). Vídeos não entram no cache.
- **Versão nova do app** também só é aplicada no estado inicial da sala. Há uma recarga diária, também só no início.

## Como o check-in chega ao banco

```mermaid
sequenceDiagram
  participant C as Celular (/check-in/)
  participant API as Django
  participant M as E-mail
  participant P as Painel
  C->>API: GET checkin/ (termo, modo, ano inicial)
  C->>C: valida no aparelho e reduz as fotos (2560 px)
  alt modo direto (padrão)
    C->>API: POST checkin/ (dados + fotos)
    API-->>C: 201
  else modo por e-mail
    C->>API: POST checkin/ (dados, sem código)
    API->>M: código de 6 dígitos
    API-->>C: 202
    C->>API: POST checkin/ (dados + código + fotos)
    API-->>C: 201
  end
  API->>M: aviso "aprovação pendente" para memorial@dbosco.com.br
  P->>API: equipe aprova fotos (e perfis, se ligado)
```

Detalhes e regras em [Fluxos](06-fluxos.md).

## Ambientes

| Ambiente | Como sobe | Banco | Frontend |
|---|---|---|---|
| Produção | `docker compose -f docker-compose.prod.yml up -d --build` | PostgreSQL | build dentro do nginx, HTTPS |
| Desenvolvimento com Docker | `docker compose up -d --build` (http na 8080) | PostgreSQL | build no nginx, ou `npm run dev` na 5173 com proxy |
| Desenvolvimento sem Docker | `python manage.py runserver` + `npm run dev` | SQLite (sem `POSTGRES_HOST`) | Vite na 5173 |
| Demonstração (Vercel) | build com `VITE_MODO_DEMO=1` | nenhum | dados embutidos (`src/dados/exemplo.json`) |
| CI (GitHub Actions) | ver [Qualidade e testes](09-qualidade-e-testes.md) | PostgreSQL de serviço | Vite + Playwright |
