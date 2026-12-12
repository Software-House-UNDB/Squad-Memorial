# 1. Visão geral

O **Memorial Dom Bosco Maria Izabel Rodrigues** é um tour em **seis espaços**, cada um com um **totem touchscreen**
(Android, em modo quiosque) que mostra a história daquele espaço. Na entrada, o visitante lê um **QR Code** e faz o
**check-in pelo próprio celular**; depois disso ele pode ser encontrado pelos colegas no totem da **Sala 06 (Alunos)**.
A **equipe do Memorial** cuida do conteúdo e aprova o que os visitantes enviam por um **painel web**.

## As seis salas

| Sala | Nome | Título | Abas do totem |
|---|---|---|---|
| 01 | Fundação | Nossas Origens | Apresentação, Linha do tempo, **Informativos**, Fotos, Vídeos |
| 02 | Diretores | Liderança e Legado | Apresentação, Linha do tempo, Fotos, Vídeos |
| 03 | Educadores | Mestres de Gerações | idem |
| 04 | Artes | Palco e Ateliê | idem **+ Ópera** (fotos exclusivas, por década) |
| 05 | Esportes | Campeões | idem |
| 06 | Alunos | Memórias vivas | idem **+ Colegas** (busca de ex-alunos e visitantes, e o perfil de cada um) |

Nome, título, subtítulo e cor de cada sala se editam no painel. O tipo da sala (`conteudo` ou `fechamento`) decide se
ela tem a aba Colegas; o campo `aba_informativos` decide se ela tem a aba Informativos; o campo `aba_opera`, a aba Ópera.

### O que cada aba mostra

- **Apresentação:** texto de abertura, foto de época e atalhos para as outras abas.
- **Linha do tempo:** 7 pontos (um marco por ponto, com ano, etiqueta, título, resumo e foto).
- **Fotos:** as fotos da sala agrupadas em blocos de 10 anos a partir da fundação (1958–1967, 1968–1977… — os mesmos
  blocos das pastas do acervo) (na Sala 06, por década, incluindo as fotos aprovadas
  que ex-alunos e visitantes enviaram no check-in). Toque amplia a foto.
- **Informativos** (só na Sala 01, antes de Fotos): os jornais e revistas da escola (enviados em PDF) e o álbum de
  fundadores e diretores, juntos e por década, com o visual de Fotos. O jornal aparece pela capa; tocar abre o **leitor**:
  as páginas em tela cheia (deitado, aos pares como uma revista aberta), virar arrastando para o lado, ampliar com dois
  toques, pinça ou o botão +, e miniaturas para ir direto a uma página.
- **Ópera** (só na Sala de Artes): igual a Fotos, sempre por década, com acabamento de galeria (moldura dupla vinho
  e dourada).
- **Vídeos:** destaque, lista e player. **Hoje desligada** por uma chave do frontend
  (`VIDEOS_EM_CONSTRUCAO` em `frontend/src/config/recursos.ts`): mostra "Vídeos em produção".
- **Colegas** (só na Sala 06): busca por nome ou turma, filtros por ano e década, lista com rolagem e perfil de cada
  pessoa (tag **Aluno** ou **Visitante**, redes sociais, fotos, colegas de turma).

## Quem usa o sistema

| Pessoa | Onde | O que faz |
|---|---|---|
| **Visitante** | totem (`/sala/N`) | navega pelo conteúdo do espaço; na Sala 06 procura colegas |
| **Visitante** | celular (`/check-in/`) | faz o check-in: nome, ano/turma (ou papel, se visitante), e-mail, uma rede, até 3 fotos, aceite do termo |
| **Operador** | `/administracao/` | aprova cadastros e fotos, edita ex-alunos, vê entradas e saídas |
| **Administrativo** | `/administracao/` e `/admin/` | o mesmo, com acesso ao admin do Django só com essas permissões |
| **Administrador** (superusuário) | `/administracao/` e `/admin/` | tudo: salas, fotos, vídeos, configuração dos totens, usuários |

Detalhes em [Painel e permissões](07-painel-e-permissoes.md).

## Ex-alunos e visitantes

A Sala 06 mistura três origens de pessoas, todas no mesmo modelo (`Aluno`):

1. **Check-in de ex-aluno:** nome, ano em que estudou e turma (opcionais), e-mail, rede, fotos.
2. **Check-in de visitante** (quem não foi aluno): marca "Sou visitante", escolhe o papel (Professor, Diretor,
   Coordenador, Secretaria, Trabalhou no Dom Bosco ou Outros, com texto) e o **ano de ingresso** no Grupo Dom Bosco.
   Aparece na Sala 06 com a tag **Visitante** e o papel no perfil.
3. **ATA da escola:** importada de uma planilha pelo comando `importar_ata`. Um cadastro por pessoa; quem saiu até
   2012 aparece, os mais recentes entram ocultos. Quem está na ata e faz check-in com o mesmo nome e um dos anos completa
   o próprio cadastro, sem duplicar.

## Princípios que o código segue

- **Privacidade (LGPD):** o e-mail nunca sai do servidor pela API; o perfil só aparece com consentimento e aprovado;
  fotos enviadas só aparecem depois de aprovadas; o registro de entradas e saídas não guarda e-mail nem IP; nada de
  dado pessoal vai para o Sentry.
- **O totem nunca para:** funciona offline com a última cópia; conteúdo novo só entra quando ninguém está usando
  (estado inicial da sala ou 30 s sem toque); volta ao início sozinho após inatividade (padrão: aviso em 90 s, contagem de 15 s).
- **Toque primeiro:** alvos grandes (56 px), teclado virtual próprio, nada depende de hover ou de teclado físico.
- **O que se edita no admin aparece no painel:** as telas de cadastro do painel leem as definições de `admin.py`.
