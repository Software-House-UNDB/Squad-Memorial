# 6. Fluxos

Os caminhos que atravessam várias partes do sistema. Para cada um: o que acontece e onde está no código.

## 6.1 Check-in pelo celular

```mermaid
flowchart LR
  A["1. Lê o QR Code e abre /check-in/<br/>(o celular carrega termo e modo: GET checkin/)"]
  B["2. Preenche<br/>ex-aluno: nome, ano e turma (opcionais)<br/>visitante: nome, papel e ano de ingresso<br/>todos: e-mail, rede, até 3 fotos, termo"]
  C["3. O celular valida (validacao.ts)<br/>e reduz as fotos (reduzir.ts)"]
  D{"Modo do check-in<br/>(Configuração)"}
  E["POST com tudo → 201"]
  F["POST sem código → 202<br/>código de 6 dígitos no e-mail<br/>POST com código → 201"]
  G["4. registrar_checkin<br/>perfil aprovado (ou pendente)<br/>fotos pendentes"]
  H["5. Aviso por e-mail para a caixa do Memorial<br/>(se ficou algo pendente)"]
  A --> B --> C --> D
  D -->|"direto (padrão)"| E --> G
  D -->|"por e-mail"| F --> G
  G --> H
```

**Regras** (servidor, `serializers.py` e `confirmacao.py`):

- **Um check-in por e-mail e ano**, até `CHECKIN_MAX_POR_EMAIL` (3) por e-mail. No modo e-mail, quem já fez recebe um
  e-mail "já fez" em vez do código, e a página responde igual (não revela quem visitou).
- **Visitante:** precisa de papel e ano de ingresso; "Outros" precisa de texto (3+ caracteres); a turma é ignorada;
  **nunca** completa um cadastro da ATA.
- **Ex-aluno da ATA:** se o nome (sem acento) e o ano batem com um cadastro da ATA ainda sem check-in, o check-in
  **completa** esse cadastro (e-mail, redes, fotos) em vez de criar outro.
- **Fotos:** até 3, conferidas (formato real, tamanho, dimensões) **antes** de gastar o código; gravadas com o ano do
  check-in; sempre `pendente`.
- **Código** (modo e-mail): 6 dígitos, 15 min, 5 tentativas, reenvio após 60 s, até 5 por hora por e-mail; só o hash fica no banco.
- **Anti-robô:** campo isca `site` (invisível): preenchido, a API finge sucesso e não grava.
- **Tudo ou nada:** cadastro, redes e fotos numa transação.
- O check-in, cada foto e o aviso viram linhas do `Registro`.

## 6.2 Aprovação pela equipe

1. A equipe é avisada por três caminhos: número no menu do painel (consulta `pendencias.json` a cada 30 s), faixa
   "Chegou 1 item novo" e e-mail com as miniaturas para `MEMORIAL_EMAIL_AVISOS` (`notificacoes.avisar_equipe`).
2. Em `/administracao/aprovacoes/` a equipe marca as fotos (e os cadastros, se "aprovar perfis" estiver ligado) e aprova,
   recusa ou oculta em lote (`administracao.decidir_fotos` e `decidir_cadastros`).
3. A decisão muda o `status`, grava no `Registro` com quem decidiu e muda a versão da Sala 06. O totem pega o novo
   conteúdo na próxima consulta de versão.

Quem pode: Administrador, Administrativo e Operador (ver [Painel e permissões](07-painel-e-permissoes.md)).

## 6.3 Sala 06: busca, perfil e fotos

- **Busca** (`Busca.tsx` + `alunos.ts` + `views.alunos`): texto pelo teclado virtual, ano (grade por década) e chips de década.
  O servidor devolve páginas de 12; a tela rola em blocos de 240 e, no fim de cada bloco, oferece o próximo e sugere
  buscar pelo nome, turma ou ano. A lista se atualiza a cada ~10 s sem tirar ninguém da tela.
- **Cartão:** nome com a tag **Aluno** ou **Visitante**, selo NOVO para check-ins recentes, "ano · Turma X" ou "Ingresso em ano".
- **Perfil** (`Perfil.tsx`, `GET alunos/<id>/`): abas Visão geral, Fotos, Colegas e Sobre. Visitante não tem a aba Colegas
  (não tem turma) e mostra o papel. "Ver todos os colegas" usa `GET alunos/<id>/colegas/`.
- **Aba Fotos da Sala 06:** fotos da sala **mais** as fotos aprovadas de pessoas visíveis, por década.

## 6.4 Conteúdo novo chegando ao totem

1. A equipe cadastra ou edita algo (painel ou admin). O `atualizado_em` muda.
2. A cada `segundos_atualizacao` (padrão 300 s), o totem consulta `GET versao/?sala=N`.
3. Se o hash mudou, baixa `GET sala/N/` e guarda.
4. A tela só troca quando a sala está no estado inicial ou após 30 s sem toque, para não mudar nada debaixo do dedo.
5. Imagens novas entram no cache do service worker em segundo plano.

## 6.5 Inatividade e volta ao início

`quiosque/Inatividade.tsx`: fora do estado inicial, sem toque por `segundos_inatividade` (90 s) aparece
"Ainda está aí?" com contagem de `segundos_contagem` (15 s). Sem resposta, o estado volta a `INICIAL` (aba Apresentação,
overlays fechados, busca limpa). Vídeo tocando não dispara o aviso. A foto ampliada fecha sozinha após `segundos_lightbox`.

## 6.6 Upload de fotos e vídeos pela equipe

- **Foto:** `Foto.save()` gera `exibicao` (lado maior 2560 px) e `miniatura` (480 px), JPEG, rotação corrigida e EXIF
  removido (`media.gerar_versao_imagem`). A **Sala** permite enviar várias fotos de uma vez com o mesmo ano e a mesma
  aba (Fotos, Informativos ou Ópera).
- **Informativo em PDF:** `Publicacao.save()` gera a capa e uma imagem por página (`media.paginas_do_pdf`, lado maior
  2400 px, e miniatura de 480 px). O PDF é conferido antes (abre? tem até 120 páginas?) e fica guardado só para a equipe.
  A Sala 01 aceita vários PDFs de uma vez, com ano e título tirados do nome do arquivo.
- **Vídeo:** depois de gravado, `signals.video_processar` lê duração e codec (ffprobe) e gera a capa (ffmpeg) se não houver.
- Trocar ou apagar apaga os arquivos antigos do disco.

## 6.7 Importação da ATA

`manage.py importar_ata` (`ata.py`):

1. Lê cada aba da planilha; reconhece as colunas pelo conteúdo (ano, unidade, RA, situação, curso, série, turma);
   o ano vem do nome da aba.
2. Junta os anos da mesma pessoa (mesmo nome sem acento, ou mesmo RA). Um nome que some por 8 anos ou mais e volta vira
   outra pessoa.
3. Grava um `Aluno` por pessoa com `da_ata = True` e `historico_ata` (todos os anos e turmas). Quem saiu até 2012
   (`--visivel-ate`) entra aprovado; os demais, ocultos.
4. `--simular` mostra tudo sem gravar; `--remover` apaga os cadastros da ATA que ninguém completou com check-in.

## 6.8 Pedido de remoção (LGPD)

Apagar o ex-aluno (painel ou admin) apaga o perfil, as fotos e os arquivos. Os totens param de mostrar na hora; fotos
no cache do totem expiram em até 1 dia. O nome sai do `Registro` (fica "Ex-aluno nº N (dados pessoais removidos)",
`signals.aluno_apagar_dos_registros`). Os e-mails de aviso já enviados à caixa do Memorial não somem.

## 6.9 Acesso de fora da rede da escola

O nginx (`REDE_INTERNA`) deixa passar de fora só o check-in, o agendamento e o painel/admin (com login). Fotos e vídeos de
fora só para a equipe logada: o nginx pergunta ao Django (`/administracao/sessao/`, 204 ou 403). O totem e a API das salas,
de fora, redirecionam ou respondem 403.
