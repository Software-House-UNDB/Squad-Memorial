# 10. Como evoluir o sistema

Receitas para as mudanças mais comuns. Cada uma lista **todos** os lugares que precisam mudar, na ordem em que vale a pena
mexer. Quando houver um exemplo pronto no código, ele está indicado: copiar o padrão existente é o caminho mais seguro.

## Antes de começar

1. Crie uma branch a partir da `main` (`feat/...`, `fix/...`, `docs/...`).
2. Suba o ambiente local: `docker compose up -d --build` e `carregar_exemplo`, ou backend com SQLite + `npm run dev`.
3. Ao terminar, rode o que o CI roda (ver [Qualidade e testes](09-qualidade-e-testes.md)) e abra o PR para a `main` com
   título no padrão `tipo(escopo): descrição`.
4. Atualize esta documentação se a mudança alterar algo descrito aqui.

## Regra de ouro: o contrato tem dois lados

O formato de cada resposta da API está **duas vezes**: em `backend/memorial/serializers.py` (`montar_*`) e em
`frontend/src/dados/tipos.ts`. O mesmo vale para:

| Regra | Backend | Frontend |
|---|---|---|
| validação e mensagens do check-in | `serializers.py` (`MSG`, `CheckinSerializer`) | `dados/validacao.ts` (`MENSAGENS`) |
| redes sociais | `redes.py` | `dados/redes.ts` |
| papéis do visitante | `models.Aluno.Papel` | `dados/papeis.ts` |
| busca sem acento, chave da turma, décadas | `models.normalizar`, `chave_turma` | `dados/regras.ts` |
| conteúdo de exemplo | `memorial/exemplo/tour.json` | `src/dados/exemplo.json` |
| modo demonstração | (não existe) | `dados/demo.ts` imita a API |

**Mudou um lado, mude o outro** (e o `demo.ts`, se a resposta mudou). Campos novos na API devem ser **opcionais** no
`tipos.ts` (`campo?: tipo`): totens com o app antigo em cache continuam funcionando até atualizar.

---

## Receita 1: um campo novo no conteúdo de uma sala

Exemplo real: o campo `colecao` da `Foto` (aba Ópera).

1. **Modelo:** `models.py`, com `help_text` claro (aparece no admin e no painel).
2. **Migração:** `python manage.py makemigrations memorial -n nome_curto`. Se precisar de valor inicial em dados que já
   existem, acrescente um `RunPython` (veja `0027_aba_opera.py`).
3. **Admin:** inclua o campo no `fieldsets` (e em `list_display`/`list_filter`, se fizer sentido) em `admin.py`.
   **O painel `/administracao/gerir/` passa a mostrar sozinho.**
4. **API:** acrescente ao `montar_*` correspondente em `serializers.py`.
5. **Tipos:** `frontend/src/dados/tipos.ts` (opcional, com comentário).
6. **Tela:** use o campo em `frontend/src/telas/...`.
7. **Demo e exemplo:** `dados/demo.ts` e, se for conteúdo de exemplo, os dois JSON e `carregar_exemplo.py`.
8. **Testes:** um teste em `SalaTests` (API devolve o campo) e, se muda a tela, uma verificação no `e2e.mjs`.

## Receita 2: uma aba nova numa sala

Exemplos reais: a aba **Ópera** (PR #44) e a aba **Informativos** da Sala 01 (`0028_aba_informativos.py`; os jornais em PDF, um modelo próprio com itens mistos na mesma grade, vieram em `0029_informativos_pdf.py`). Siga os mesmos pontos:

1. **Quem tem a aba:** um campo booleano na `Sala` (como `aba_opera`) ou o `tipo` da sala (como a aba Colegas). Ligue na sala
   certa com uma migração de dados.
2. **Dados da aba:** devolva na resposta da sala (`views.sala`) com uma chave própria (ex.: `opera`) e o indicador em
   `montar_sala` (ex.: `abaOpera`).
3. **Tipos:** `Sala` e `RespostaSala` em `tipos.ts`.
4. **Estado:** acrescente o id ao tipo `Aba` em `telas/estado.ts` e, se a aba tiver estado próprio (década aberta, item à
   vista), os campos em `EstadoTotem` e em `INICIAL` (a inatividade volta a eles sozinha).
5. **Barra de abas:** `telas/AbasSala.tsx` (definição da aba, onde ela entra e `abaValida`).
6. **Conteúdo:** `telas/SalaConteudo.tsx` (renderização, dica do rodapé no objeto `dicas`, overlays). Reaproveite um
   componente existente com uma variante quando der (a Ópera é `Fotos` com `variante="opera"`).
7. **Estilo:** em `telas/salas.css` e, para o totem em pé, em `estilos/retrato.css` (sob `.palco--retrato`).
8. **Demo:** `salas.ts` (valor de fábrica) e `demo.ts`.
9. **Testes:** backend (a API devolve, só na sala certa) e e2e (a aba aparece só na sala certa, navega, e a contagem de abas
   do teste "sala N abre por /sala/N").

## Receita 3: um modelo novo editável pela equipe

1. `models.py` + migração.
2. `admin.py`: `@admin.register(Modelo)` com `fieldsets`, `list_display`, filtros e busca.
3. `secoes.py`: uma `Secao(...)` para aparecer no menu do painel (o `GestaoTests` falha se faltar).
4. Permissões: quem deve editar? Superusuário já pode tudo; para o Administrativo ou o Operador, acrescente os codenames em
   `perfis.PERMISSOES` (aplicados no próximo `migrate`).
5. Se o modelo aparece no totem: receita 1 a partir do passo 4, e inclua-o em `calcular_versao` (`views.py`) para o
   totem saber que mudou.
6. Se o modelo tem arquivos: signals para apagar do disco ao trocar ou apagar (veja `signals.py`).

## Receita 4: um campo novo no check-in

Exemplo real: "Sou visitante" com papel e ano de ingresso (PR #42).

1. **Modelo** `Aluno` + migração.
2. **Servidor:** `CheckinSerializer` (campo e validação; mensagem em `MSG`) e `registrar_checkin` (gravar).
3. **Celular:** `DadosCheckin` e `ErrosCheckin` em `tipos.ts`; valor inicial em `checkin/Checkin.tsx` (`VAZIO`); o campo
   no formulário; `dados/validacao.ts` (mesma mensagem do servidor; inclua o campo em `ORDEM_CAMPOS` para o foco ir até ele);
   `dados/fonte.ts` (`enviarCheckin` monta o `FormData`; se o nome do campo no servidor tiver `_`, mapeie o erro de volta).
4. **Demo:** `gravarLocal` em `demo.ts`.
5. **Onde aparece:** perfil (`montar_aluno_perfil`, `Perfil.tsx`), painel (templates de aprovações e início), e-mail da
   equipe (`notificacoes.py`), admin.
6. **Testes:** `CheckinTests`/`CheckinDiretoTests` (válido, inválido, mensagens), `validacao` no Vitest e o e2e do
   check-in.
7. **LGPD:** dado pessoal novo? Não pode sair na API se não for para aparecer no totem, e não pode ir para o Sentry.

## Receita 5: um endpoint novo na API

1. View em `views.py` (`@api_view`), rota em `memorial/urls.py`, formato em `serializers.py` (`montar_*`).
2. `tipos.ts` e um método novo em `Fonte` (`dados/fonte.ts`), com a versão do modo demo em `demo.ts`.
3. **Cache:** respostas que mudam o tempo todo levam `SEM_CACHE`. Se o totem deve funcionar offline com ela, inclua uma
   regra em `runtimeCaching` (`frontend/vite.config.ts`).
4. **Rede:** por padrão `/api/` só responde na rede da escola. Para abrir para fora (como o check-in), mude o modelo do
   nginx (`nginx/prod/nginx.prod.conf.template`).
5. **Privacidade:** o teste `test_nenhuma_resposta_tem_email` (`PrivacidadeTests`) varre os endpoints conhecidos; acrescente o novo à lista de URLs dele.
6. **Arquitetura:** a API não pode importar o painel (import-linter).

## Receita 6: mudar quem aparece na Sala 06

Tudo passa por **um lugar só**: `views.alunos_visiveis()`. Busca, perfil, colegas, anos, fotos da Sala 06 e a versão usam
essa função. Mude ali, ajuste `PrivacidadeTests` e confira o e2e.

## Receita 7: uma rede social nova

1. `backend/memorial/redes.py`: a rede (id, rótulo, domínios, regra do usuário, como exibir).
2. `frontend/src/dados/redes.ts`: a mesma rede, com as mesmas regras.
3. Ícone em `componentes/Icone.tsx` (ou use `link`).
4. Testes: `RedesTests` e `redes.test.ts`.

## Receita 8: um e-mail novo

1. Template HTML em `templates/memorial/email/<nome>.html`, estendendo `base.html`.
2. Monte com `emails.montar(assunto, para, "<nome>", contexto, texto_simples)` e envie; trate falha sem derrubar o pedido.
3. Registre o envio no `Registro` se for um aviso (como `notificacoes.avisar_equipe`).
4. Teste com o `EMAIL_BACKEND` de memória (`mail.outbox`), como em `EmailVisualTests`.

## Receita 9: um perfil de acesso novo

1. Nome e permissões em `perfis.py` (`PERMISSOES`); o `migrate` cria o grupo.
2. Se o perfil não deve entrar no `/admin/`, siga o exemplo do Operador (`e_operador` e o middleware).
3. Se precisa de comando para criar usuários, copie `criar_operador.py`.
4. Testes no estilo de `OperadorTests`: o que pode, o que não pode, o que não aparece no menu.

## Receita 10: uma configuração nova que a equipe ajusta

1. Campo em `ConfiguracaoMemorial` + migração + `ConfiguracaoAdmin`.
2. Se o totem usa: `montar_config` (`serializers.py`) e `ConfigMemorial` (`tipos.ts`); tempos do quiosque passam por
   `aplicarConfigServidor` (`config/quiosque.ts`). Se o celular usa: `montar_config_checkin` e `ConfigCheckin`.
3. Mudar a configuração já muda a versão de todas as salas (`calcular_versao` inclui a configuração).

## Receita 11: ligar os vídeos

Troque `VIDEOS_EM_CONSTRUCAO` para `false` em `frontend/src/config/recursos.ts` e faça o deploy (rebuild do nginx). A aba
volta ao destaque, lista e player. Os vídeos precisam estar em MP4 H.264 + AAC (comando de conversão no README).

## Receita 12: mudar o visual

- Cores, fontes, tamanhos: `frontend/src/estilos/tokens.css`. O teste de contraste (`contraste.test.ts`) falha se uma
  combinação de texto ficar abaixo do mínimo.
- Totem em pé: tudo em `estilos/retrato.css`, sob `.palco--retrato`. Teste sempre deitado **e** em pé.
- Alvos de toque com no mínimo 56 px (`--toque`); texto do totem com no mínimo 18 px.
- Registre a decisão no `DESIGN.md`.

---

## Checklist do PR

- [ ] Backend: `ruff check .`, `lint-imports`, `python manage.py test memorial`, `makemigrations --check`.
- [ ] Frontend: `npm run typecheck`, `npx biome check .`, `npm run lint:arquitetura`, `npm run lint:mortos`, `npm run test:unit`, `npm run build`.
- [ ] E2E com o conteúdo de exemplo, se mexeu em tela ou fluxo.
- [ ] Testou deitado e em pé, com toque, se mexeu no totem.
- [ ] Os dois lados do contrato (backend, `tipos.ts`, `demo.ts`) estão iguais.
- [ ] Migração nova anotada na descrição do PR (quem for subir precisa saber).
- [ ] Documentação atualizada (`docs/` e, se for operação, o `README.md`), e o Word gerado de novo (`scripts/documentacao`).
- [ ] Título do PR no padrão `tipo(escopo): descrição`.
