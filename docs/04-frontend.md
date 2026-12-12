# 4. Frontend

React 18 + TypeScript + Vite, um único projeto com **duas páginas**:

| Página | Entrada | Para quê | PWA |
|---|---|---|---|
| **Totem** | `index.html` → `src/main.tsx` | `/sala/1` … `/sala/6`, no navegador quiosque do totem | sim: precache + caches de mídia, funciona offline |
| **Check-in** | `checkin/index.html` → `src/checkin/main.tsx` | `/check-in/`, no celular do visitante | não: fora do service worker do totem |

Não há framework de CSS nem biblioteca de componentes: CSS próprio com variáveis (`src/estilos/tokens.css`).
Dependências de produção: `react`, `react-dom`, `qrcode-generator` (QR offline), `@sentry/react` (carregado só com DSN)
e as fontes locais `@fontsource/*` (nunca de CDN).

## Pastas

```
frontend/src/
├── main.tsx, App.tsx      entrada do totem: guardas do quiosque, Sentry, palco, escolha da sala
├── telas/                 telas do totem (uma por aba, mais cabeçalho, moldura, perfil)
├── componentes/           peças reutilizáveis (overlays, imagem, polaroide, teclado, ícones, QR)
├── dados/                 acesso a dados e regras puras (não conhece telas)
├── quiosque/              palco escalado, inatividade, guardas, arrastar
├── navegacao/             botão Voltar do Android
├── config/                sala do totem, parâmetros de URL, chaves de recurso, Sentry
├── checkin/               a página do celular (não importa nada do totem)
├── estilos/               tokens, base e o layout em pé (retrato.css)
└── assets/memorial/       marcas (assinatura, monograma)
```

As fronteiras são verificadas pelo dependency-cruiser (`.dependency-cruiser.cjs`): `dados/` não importa telas nem
componentes; `componentes/` não importa telas; o check-in não importa o quiosque nem as telas do totem e vice-versa;
sem ciclos e sem arquivo órfão.

## Totem: da URL à tela

```mermaid
flowchart TB
  URL["/sala/N (ou ?sala=N)"] --> SALA["config/sala.ts<br/>guarda N no aparelho"]
  SALA --> APP["App.tsx"]
  APP --> PALCO["quiosque/Palco.tsx<br/>1600×900 deitado, 900×1600 em pé"]
  PALCO --> TOTEM["telas/Totem.tsx<br/>estado da tela + inatividade + Voltar"]
  TOTEM --> DADOS["dados/Dados.tsx<br/>cópia local, versão, troca segura"]
  DADOS --> SC["telas/SalaConteudo.tsx"]
  SC --> ABAS["AbasSala"]
  SC --> AP["Apresentacao"]
  SC --> LT["LinhaDoTempo"]
  SC --> FT["Fotos (e Informativos, Ópera)"]
  SC --> VD["Videos / VideosEmConstrucao"]
  SC --> CO["Colegas → Busca / Perfil"]
  SC --> OV["Overlays: foto, leitor de informativos, vídeo, QR do check-in"]
```

| Arquivo | Papel |
|---|---|
| `telas/Totem.tsx` | dono do estado da tela; liga inatividade, Voltar do Android e troca de conteúdo ao mesmo estado |
| `telas/estado.ts` | o tipo `EstadoTotem`, o estado `INICIAL` (para onde o totem volta) e `voltar()` |
| `telas/SalaConteudo.tsx` | monta a sala: escolhe a aba, calcula períodos e décadas das fotos, abre os overlays |
| `telas/AbasSala.tsx` | quais abas a sala tem (Colegas se `tipo = fechamento`, Informativos se `abaInformativos`, Ópera se `abaOpera`) |
| `telas/Fotos.tsx` | grade de fotos com lista de períodos; variante `opera`; `nome` e `vazio` personalizam a aba Informativos, onde os jornais (`ItemGaleria` com `publicacao`) entram na mesma grade como `componentes/CartaoPublicacao` |
| `componentes/OverlayLeitor.tsx` | leitor dos jornais: páginas em tela cheia (deitado, aos pares; `vistasDoLeitor`), arrastar vira, dois toques/pinça/+ ampliam até 4×, miniaturas; o zoom vale só para a vista aberta |
| `telas/Busca.tsx`, `Perfil.tsx`, `Colegas.tsx` | Sala 06: busca com teclado virtual, filtros por ano e década, perfil |
| `telas/Moldura.tsx`, `Cabecalho.tsx` | cabeçalho com percurso, área principal e rodapé com a dica |
| `telas/EscolhaDeSala.tsx` | primeira abertura de um totem sem sala definida |

### O estado da tela

Tudo que o visitante muda fica em um objeto (`EstadoTotem`), guardado por **ids e não por posições**, para continuar
válido quando o conteúdo muda: aba, ponto da linha do tempo, período das fotos, década dos Informativos e da Ópera, vídeo em destaque,
overlay aberto (inclusive o leitor, com o jornal e a página), e na Sala 06 a busca (texto, ano, década, bloco), o perfil aberto e a aba do perfil.

- **Inatividade** (`quiosque/Inatividade.tsx`): fora do estado inicial, sem toque por `segundos_inatividade` aparece
  "Ainda está aí?"; após a contagem, o estado volta a `INICIAL`. Vídeo tocando conta como atividade.
- **Voltar do Android** (`navegacao/voltar.ts`): fecha o overlay, depois o teclado, depois volta do perfil à busca; nunca
  sai do app.
- **Conteúdo novo** (`dados/Dados.tsx`): só é aplicado quando o estado é o inicial ou após 30 s sem toque.

## Camada de dados (`src/dados/`)

| Arquivo | Papel |
|---|---|
| `tipos.ts` | **o contrato com a API** (mesmos nomes e formatos de `backend/memorial/serializers.py`) |
| `fonte.ts` | de onde vêm os dados: API do servidor ou o modo demonstração. As telas só usam `fonte` |
| `Dados.tsx` | provedor da sala: cópia em `localStorage`, consulta de versão, troca segura, pré-carga de imagens |
| `alunos.ts` | hooks da Sala 06: busca (páginas de 12 do servidor, rolagem em blocos de 240, atualização a cada ~10 s), perfil e colegas |
| `regras.ts` | regras puras: busca sem acento, realce, blocos de 10 anos das fotos, décadas, chave da turma |
| `validacao.ts` | validação do check-in no celular (as mesmas mensagens do servidor) |
| `redes.ts` | redes sociais aceitas, leitura de link colado, formato antigo `instagram`/`facebook` |
| `papeis.ts` | papéis do visitante (mesmos ids de `Aluno.Papel` no backend) |
| `termo.ts` | texto de reserva do termo (o oficial vem do servidor) |
| `salas.ts` | as 6 salas com os valores de fábrica, usados até a API responder |
| `demo.ts`, `exemplo.json` | modo demonstração (sem servidor): dados embutidos e check-in no próprio navegador |

## Check-in (`src/checkin/`)

| Arquivo | Papel |
|---|---|
| `Checkin.tsx` | o formulário inteiro: dados, "Sou visitante" (papel e ano de ingresso), rede social, fotos, termo, etapa do código, sucesso |
| `FolhaRedes.tsx` | "Mais redes": folha com as redes que não cabem nos botões |
| `reduzir.ts` | reduz as fotos no celular (2560 px, JPEG) antes do envio; guarda em memória (o arquivo do `<input>` pode expirar no Android) |
| `checkin.css` | visual do celular |

O formulário só envia depois que a configuração do servidor carregou (termo, modo de confirmação). Os erros do servidor
voltam por campo e são mostrados no campo certo (`ORDEM_CAMPOS` em `validacao.ts` define o foco).

## Quiosque (`src/quiosque/`)

| Arquivo | Papel |
|---|---|
| `Palco.tsx` | palco lógico 1600 × 900 (deitado) ou 900 × 1600 (em pé), escalado para a tela real; `?orientacao=` força |
| `Inatividade.tsx`, `AvisoInatividade.tsx`, `atividade.ts` | retorno ao início por inatividade |
| `guardas.ts` | sem menu de contexto, sem zoom, `:active` no toque, arrastar com mouse rola, tela cheia, recarga diária |
| `arrastar.ts` | arrastar para os lados passa fotos e páginas |

Parâmetros de URL para teste e manutenção (`config/quiosque.ts`): `?aviso=20&contagem=5`, `?lightbox=10`,
`?orientacao=retrato|paisagem`, `?diag`, `?semtelacheia`, `?tecladonativo`.

## Estilos

- `estilos/tokens.css`: cores, fontes, tamanhos, raios, sombras, durações. A cor da sala chega como `--rc`.
- `estilos/base.css`: reset e utilitários (`.num`, `.serif`, `.rola`, `.entra`).
- CSS por área: `telas/totem.css` (cabeçalho, abas, rodapé), `telas/salas.css` (Apresentação, Linha do tempo, Fotos,
  Ópera, Vídeos), `telas/sala5.css` (Sala 06), `componentes/componentes.css`, `checkin/checkin.css`.
- `estilos/retrato.css`: o layout em pé, tudo sob `.palco--retrato`.
- Regras visuais e contraste: `DESIGN.md`. Há um teste que confere o contraste dos tokens (`estilos/contraste.test.ts`).

## Modo demonstração

Build com `VITE_MODO_DEMO=1`: o app não chama o servidor. Usa `src/dados/exemplo.json` (o mesmo conteúdo de
`backend/memorial/exemplo/tour.json`; **mude os dois juntos**), o check-in grava no navegador e o código é `123456`.
O build de produção nunca deve ter essa variável.
