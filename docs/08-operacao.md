# 8. Operação

O passo a passo completo (instalação, certificado, rede, Sentry, backup e restauração) está no
[`README.md`](../README.md) da raiz. Aqui fica o resumo para se orientar.

## Subir e atualizar (produção)

```bash
# instalar (uma vez)
git clone https://github.com/Software-House-UNDB/Squad-Memorial.git /opt/composers/memorial
cd /opt/composers/memorial
cp .env.prod.example .env && chmod 600 .env      # preencha SERVER_NAME, senhas, e-mail...
docker compose -f docker-compose.prod.yml up -d --build

# atualizar depois de um merge na main
sudo scripts/backup.sh
git pull && docker compose -f docker-compose.prod.yml up -d --build
```

- As **migrações rodam sozinhas** quando o backend sobe (`entrypoint.sh`), assim como `collectstatic` e `carregar_textos`.
- **Mudou o frontend?** O `--build` reconstrói o nginx, que embute o build do app.
- **Nunca** use `docker compose down -v` nem `docker system prune --volumes`.
- Os dados ficam em `dados/` (media, postgres, certificado) e os backups em `backups/`, ambos fora do git.

## Comandos do dia a dia

Prefixo: `docker compose -f docker-compose.prod.yml exec backend python manage.py` (em desenvolvimento,
`docker compose exec backend python manage.py`).

| Comando | Quando usar |
|---|---|
| `criar_operador <usuario> --email x --nome "..."` | dar acesso de operador a alguém |
| `createsuperuser` | criar um administrador |
| `testar_email [destinatario]` | conferir o SMTP antes de abrir ao público ou após mudar o `.env` |
| `importar_ata - --simular < ata.xlsx` e depois sem `--simular` | importar as ATAs da escola (use `exec -T`) |
| `importar_fotos - --sala 4 --ano 1985 --legenda "..."` | fotos de uma pasta numa sala, todas com o mesmo ano e legenda (ver abaixo) |
| `importar_informativos -` | jornais e revistas em PDF na aba Informativos da Sala 01 (ver abaixo) |
| `carregar_exemplo` / `--remover` / `--limpar` | conteúdo de exemplo (avaliar telas) |
| `carregar_textos` | textos padrão das salas onde estiver vazio (já roda ao subir) |
| `migrate`, `showmigrations` | conferir migrações (já roda ao subir) |

## Adicionar as fotos de uma pasta (do Windows)

O comando `importar_fotos` põe todas as fotos de uma pasta numa sala, com o **mesmo ano e a mesma legenda**. As fotos
vão direto do computador para o servidor pelo `ssh`: não é preciso copiar nada antes. No **Prompt de Comando** (cmd) do
Windows 10 ou 11, que já tem `tar` e `ssh`:

```bat
chcp 65001
tar -cf - -C "C:\Users\voce\Fotos\Festival 1985" . | ssh usuario@servidor "cd /opt/composers/memorial && docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_fotos - --sala 4 --ano 1985 --legenda 'Festival de música no auditório'"
```

- Troque o caminho da pasta, `usuario@servidor`, o **ano** e a **legenda** (até 140 caracteres; entre aspas simples).
- `--sala 4` é a Sala de Artes. `--aba opera` manda para a aba exclusiva Ópera (por década) em vez de Fotos.
- `--sala 1 --aba informativos` manda para o álbum de fundadores e diretores (aba Informativos da Sala 01, por década).
- `--simular` mostra o que seria importado sem gravar. `--credito "..."` preenche o crédito.
- **Álbum com ano e assunto em cada arquivo** (ex.: "álbuns FUNDADORES"): troque `--ano`/`--legenda` por `--pelo-nome`.
  "DIRETORA ELIZABETH 1988.jpg" vira 1988, "Diretora Elizabeth"; "08_04_1987 XXI Congresso...-1.jpg" vira 1987,
  "XXI Congresso..."; a caixa alta vira caixa de título (siglas como CEE, UFMA e JEMS ficam) e sobras como "-1", "(7)"
  e a data de exportação do celular saem. Sem `--ano`, as fotos sem ano no nome são puladas e listadas (bom para o
  `--simular`). Importe **uma vez só**, já com `--ano A` para elas: o comando de fotos não detecta repetidas, então
  rodar de novo duplica. Revise legendas e anos depois no painel, em **Fotos**.
- Use o **Prompt de Comando**, não o PowerShell 5 (o do Windows): ele corrompe dados binários num `|`. No PowerShell 7
  funciona igual. O `chcp 65001` faz os acentos da legenda chegarem certos.
- Aceita JPG, PNG, WEBP, HEIC, TIFF, BMP e GIF (até 60 MB cada), inclusive em subpastas, e PDF de foto escaneada (uma foto por página; com mais de uma página, a legenda ganha "(página N)"). Outros arquivos e imagens
  corrompidas são ignorados e listados no fim. Cada foto ganha a versão de exibição e a miniatura, com a rotação
  corrigida e sem metadados, como no painel.
- As fotos entram publicadas, na ordem do nome do arquivo. Os totens mostram na próxima atualização (até 5 min). Para
  ajustar legenda ou ano de uma foto, use o painel (Cadastros › Fotos).

## Importar o acervo por blocos (Bloco N (AA-BB) / área)

O acervo vem do Drive numa pasta com os blocos de 10 anos e, dentro de cada um, as áreas. `importar_blocos` lê a pasta
inteira e põe cada foto na sala do tema:

| Pasta de área | Sala |
|---|---|
| Arte / Artes | 04 · Artes |
| Esporte / Esportes | 05 · Esportes |
| Festividades e Formatura (solenidades) | 01 · Fundação |
| Ciências, Sala de Aula | 03 · Educadores |

- **Ano:** o do nome do arquivo (`1996 cont.-03.jpg` → 1996; `30 de maio 64.pdf` no Bloco 1 → 1964, porque 64 cabe no
  bloco); sem ano no nome, o primeiro ano do bloco (Bloco 1 (58-67) → 1958). A aba Fotos agrupa nos mesmos blocos de
  10 anos, então a foto fica no bloco certo; o ano exato se ajusta depois no painel.
- **Legenda:** a do nome quando ele descreve a foto; nomes de câmera e scanner ("IMG_9659", "Digitalização em 28 de
  out…", "DESMEMBRAR-03") ficam com o nome da área ("Esporte", "Sala de aula"…).
- PDF vira uma foto por página; `.docx`, `._` do macOS e outras pastas (ex.: "álbuns FUNDADORES") ficam de fora.
- **Pode rodar de novo:** cada foto guarda o caminho de origem e o que já entrou é pulado. Dá para ir um bloco por vez
  com `--bloco 1`.

```bat
scp -r "C:\Users\voce\Downloads\FOTOS ATUALIZADAS" usuario@servidor:/tmp/acervo
ssh usuario@servidor "cd /opt/composers/memorial && docker compose -f docker-compose.prod.yml cp /tmp/acervo backend:/tmp/acervo && docker compose -f docker-compose.prod.yml exec -T -u root backend chmod -R a+rX /tmp/acervo && docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_blocos /tmp/acervo --simular"
```

Sem `--simular` para importar; no fim, apague `/tmp/acervo` no container e no servidor.

## Adicionar jornais e revistas em PDF (aba Informativos)

O comando `importar_informativos` põe uma pasta de PDFs na aba Informativos da Sala 01. O **ano e o título saem do nome
do arquivo**, então dá para mandar a pasta inteira de uma vez, do Prompt de Comando do Windows:

```bat
chcp 65001
tar -cf - -C "C:\Users\voce\Informativos" . | ssh usuario@servidor "cd /opt/composers/memorial && docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_informativos -"
```

- Nomes: `1995 Dom Bosco In_Out_.pdf` vira 1995, "Dom Bosco In · Outubro"; `2004. Dom Bosco In_Dez_.pdf` vira 2004,
  "Dom Bosco In · Dezembro"; `1986 Calendário_Dom Bosco_1986.pdf` vira 1986, "Calendário · Dom Bosco". Os meses abreviados
  (Jan … Dez) viram o nome completo.
- Arquivo sem ano no começo do nome (`Dom Bosco Integral.pdf`) é pulado e listado; rode de novo com `--ano 2000` para ele.
- Rodar de novo **não duplica**: um informativo com o mesmo título e ano na sala é pulado. Os `._arquivo.pdf` que o macOS
  deixa na pasta são ignorados.
- Cada página vira imagem no servidor (cerca de 0,2 s por página); o totem nunca baixa o PDF. Até 120 páginas por arquivo.
- `--simular` confere tudo (inclusive se o PDF abre) sem gravar. Títulos, anos e descrições se ajustam depois no painel
  (**Informativos (PDF)**), que também mostra as páginas geradas. No painel, **Salas › Sala 01 › Adicionar informativos
  (PDF)** aceita vários PDFs de uma vez, com a mesma regra de nomes.

## Variáveis de ambiente

Modelo completo e comentado: `.env.prod.example` (produção) e `.env.example` (desenvolvimento).

| Grupo | Variáveis | Observação |
|---|---|---|
| Django | `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `DJANGO_CORS_ALLOWED_ORIGINS`, `DJANGO_NUM_PROXIES` | sem a chave, não sobe; `NUM_PROXIES=2` atrás do proxy da universidade |
| Superusuário inicial | `DJANGO_SUPERUSER_USERNAME`, `_EMAIL`, `_PASSWORD` | criado na subida, se não existir |
| Banco | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` | sem `POSTGRES_HOST`, SQLite |
| E-mail | `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `EMAIL_USE_SSL`, `EMAIL_TIMEOUT`, `DEFAULT_FROM_EMAIL`, `EMAIL_BACKEND` | obrigatório para o modo de check-in por e-mail |
| Avisos | `MEMORIAL_EMAIL_AVISOS` | quem recebe "aprovação pendente" (padrão `memorial@dbosco.com.br`) |
| Check-in | `CHECKIN_LIMITE_MINUTO`, `CHECKIN_LIMITE_HORA`, `CHECKIN_MAX_POR_EMAIL`, `CHECKIN_CODIGO_MINUTOS`, `CHECKIN_CODIGO_TENTATIVAS`, `CHECKIN_CODIGO_INTERVALO`, `CHECKIN_CODIGO_POR_HORA` | limites e código |
| Servidor | `SERVER_NAME`, `HTTP_PORT`, `HTTPS_PORT`, `SSL_CERT`, `SSL_KEY`, `CERTBOT_EMAIL`, `REDE_INTERNA` | nome, portas, certificado, faixas da rede da escola |
| Gunicorn | `GUNICORN_WORKERS`, `GUNICORN_THREADS`, `GUNICORN_TIMEOUT` | servidor pequeno: 2 workers, 4 threads |
| Pastas | `DADOS_DIR`, `BACKUP_DIR`, `BACKUP_MANTER`, `CERTS_DIR`, `AGENDAMENTO_DIR`, `DJANGO_CACHE_DIR`, `DJANGO_UPLOAD_TEMP_DIR` | onde ficam dados, backups e cache |
| Sentry | `SENTRY_DSN`, `SENTRY_DSN_FRONTEND`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_TRACES_SAMPLE_RATE` | vazio = desligado |
| Textos | `CARREGAR_TEXTOS` | `0` desliga o `carregar_textos` na subida |
| Frontend (build) | `VITE_MODO_DEMO`, `VITE_API_URL`, `VITE_SENTRY_*` | `VITE_MODO_DEMO=1` **só** no Vercel |

Não use `$` nos valores do `.env` (o Compose interpreta como variável).

## Configurações que a equipe muda pelo painel

Em **Configuração do memorial** (`ConfiguracaoMemorial`), sem deploy:

- tempos do totem (aviso de inatividade, contagem, foto ampliada, checagem de conteúdo novo);
- vídeos com ou sem som;
- **modo do check-in**: direto (padrão) ou por e-mail com código;
- **aprovar perfis antes de aparecer**;
- endereço do check-in (o QR Code) e o QR em PNG/SVG para a placa;
- texto e versão do termo de consentimento; e-mail de contato.

## Totens

1. No navegador quiosque, abra `https://<servidor>/sala/N` (o número fica guardado no aparelho).
2. Em VPN com certificado autoassinado, instale o certificado como confiável no Android (sem isso o modo offline não funciona).
3. `?diag` mostra escala e densidade; `?orientacao=retrato|paisagem` força a orientação.

## Backup

`scripts/backup.sh` (banco + mídia + `.env`, mantém os 14 mais novos) e `scripts/restaurar.sh`. Agende no `crontab` do
root e leve uma cópia para fora do servidor. Detalhes no README, seção "Backup".
