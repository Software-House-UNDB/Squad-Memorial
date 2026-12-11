# 9. Qualidade e testes

Tudo roda no GitHub Actions a cada PR. Um PR só entra na `main` com tudo verde.

## O que existe

| Camada | Ferramenta | Onde | Roda com |
|---|---|---|---|
| Backend: testes | `django.test` (155 testes) | `backend/memorial/tests.py` | `python manage.py test memorial` |
| Backend: estilo e segurança | Ruff (inclui regras do bandit) | `backend/pyproject.toml` | `ruff check .` |
| Backend: arquitetura | import-linter | `[tool.importlinter]` em `pyproject.toml` | `lint-imports` |
| Backend: migrações | `makemigrations --check` | CI | evita modelo alterado sem migração |
| Frontend: tipos | TypeScript | `tsconfig*.json` | `npm run typecheck` |
| Frontend: lint | Biome | `frontend/biome.jsonc` | `npm run lint` |
| Frontend: arquitetura | dependency-cruiser | `frontend/.dependency-cruiser.cjs` | `npm run lint:arquitetura` |
| Frontend: código morto | Knip | `frontend/knip.json` | `npm run lint:mortos` |
| Frontend: unidade | Vitest (111 testes) | `src/**/*.test.ts` | `npm run test:unit` |
| Frontend: mutação | Stryker | regras de `src/dados` e `src/config` | `npm run test:mutacao` (semanal) |
| Ponta a ponta | Playwright (54 verificações) | `frontend/testes/e2e.mjs` | `URL=... npm run test:e2e` |
| PR | commitlint | `frontend/commitlint.config.mjs` | título do PR no padrão Conventional Commits |

## Testes do backend

Organizados por assunto em classes (`tests.py`):

| Classe | Cobre |
|---|---|
| `BuscaTests`, `BuscaTurmaEColegasTests` | busca por nome, turma, ano e década; colegas; paginação |
| `PrivacidadeTests` | e-mail nunca na API, quem aparece, fotos de ex-alunos na Sala 06, versão |
| `CheckinDiretoTests`, `CheckinTests` | check-in nos dois modos, código, limites, visitante, ATA, fotos |
| `SalaTests`, `SeisEspacosTests` | API da sala, Informativos, Ópera, salas inativas, as 6 salas |
| `PublicacaoTests`, `ImportarInformativosTests` | jornais em PDF: páginas e capa geradas, troca e remoção de arquivos, API sem PDF, nomes de arquivo, envio pelo painel e pelo comando |
| `ExemploTests`, `TextosTests` | `carregar_exemplo` e `carregar_textos` |
| `RegistroTests` | entradas e saídas, remoção LGPD |
| `AprovacaoTests`, `EmailTesteTests`, `EmailVisualTests` | aprovação, avisos por e-mail (só para a caixa do Memorial), visual dos e-mails |
| `GestaoTests`, `PainelInicioTests`, `SessaoPainelTests` | cadastros do painel, números, filtros, mídia de fora da rede |
| `OperadorTests` | perfil Operador: aprova, não entra no admin, não mexe em salas |
| `AtaTests` | leitura da planilha das ATAs e importação |
| `RedesTests`, `ObservabilidadeTests`, `EstaticoTests`, `UtilTests` | redes sociais, Sentry sem dado pessoal, arquivos estáticos, utilitários |

Rodar só uma classe: `python manage.py test memorial.tests.OperadorTests`.

## E2E (Playwright)

`frontend/testes/e2e.mjs` usa o totem e o celular **como um visitante**, com toque, em 1600 × 900 e 1920 × 1080 (e
1080 × 1920 em pé onde importa). Precisa do backend com o conteúdo de exemplo:

```bash
docker compose exec backend python manage.py carregar_exemplo --limpar
cd frontend && URL=http://localhost:8080/ npm run test:e2e
```

Cobre, entre outros: as 6 salas pela URL, abas, Linha do tempo, Fotos (períodos), Informativos e Ópera (décadas, foto ampliada), o leitor de jornais no toque, deitado e em pé (virar arrastando, dois toques, pinça, miniaturas, Voltar),
Sala 06 (busca por nome e turma, filtros, rolagem em blocos, perfil, colegas), check-in de ex-aluno e de visitante
(validação, código, rede social, aparecimento na Sala 06 sem recarregar), toque no campo de busca sem acionar filtro,
e que a API nunca devolve e-mail. As capturas ficam em `frontend/.impeccable/review/e2e/`.

O CI roda o e2e **duas vezes**: no modo de check-in direto e no modo por e-mail (o código é lido do log do backend).

## Contratos de arquitetura

**Backend** (import-linter):

1. `models` não importa a camada web (views, serializers, admin, painel, e-mail, signals).
2. A API pública (`views`, `serializers`, `confirmacao`) não importa o painel (`admin`, `administracao`, `gestao`, `secoes`).
3. `media` não conhece os modelos.
4. O app `memorial` não importa `config` (usa `django.conf.settings`).

**Frontend** (dependency-cruiser): sem ciclos; `dados/` não importa telas nem componentes; `componentes/` não importa
telas; o check-in e o totem não se importam; `quiosque/` não importa telas; sem arquivo órfão.

## Workflows (`.github/workflows/`)

| Arquivo | Jobs | Quando |
|---|---|---|
| `backend.yml` | Lint e arquitetura; Testes (PostgreSQL) com cobertura | push em main/feats e todo PR |
| `frontend.yml` | Lint, arquitetura e código morto; Testes unitários e build | push em main/feats e todo PR |
| `e2e.yml` | Playwright (dois modos de check-in) | push em main/feats e todo PR |
| `commitlint.yml` | título do PR | PR aberto ou editado |
| `mutacao.yml` | Stryker | segunda às 6h e manual |

## Código morto

O Knip roda no CI e falha com arquivo, export ou dependência sem uso no frontend. Para o backend e o CSS não há checagem
automática; a última limpeza (dezembro de 2026) usou `vulture` no Python e uma varredura das classes CSS contra os
templates e componentes. Antes de apagar algo, confira também usos dinâmicos (templates carregados pelo nome, classes
montadas com `${...}`, métodos que o Django chama pelo nome, como `validate_*` e `has_*_permission`).
