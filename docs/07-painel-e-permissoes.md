# 7. Painel e permissões

A equipe usa duas interfaces, com o mesmo login:

| Interface | Endereço | Feita com | Para quê |
|---|---|---|---|
| **Painel da administração** | `/administracao/` | views e templates próprios (`administracao.py`, `gestao.py`) | o dia a dia: números, aprovações, cadastros, entradas e saídas |
| **Admin do Django** | `/admin/` | `django.contrib.admin` (`admin.py`) | o mesmo conteúdo, mais usuários e grupos; fica para administradores |

## Telas do painel

| Tela | Rota | O que faz |
|---|---|---|
| Início | `/administracao/` | números do período (check-ins, pessoas, fotos, vindos da ATA), gráficos por dia, década e horário, últimos check-ins |
| Aprovações | `/administracao/aprovacoes/` | fotos e cadastros pendentes, decisão em lote, ampliar foto, e-mail de teste |
| Cadastros | `/administracao/gerir/<secao>/` | lista, edição e exclusão de cada modelo (salas, apresentações, décadas, fotos, vídeos, ex-alunos, fotos de ex-alunos, configuração) |
| Entradas e saídas | `/administracao/registro/` | o `Registro`, com busca, filtros e exportação CSV |

**Os cadastros do painel leem o `admin.py`.** `gestao.py` usa o `ModelAdmin` de cada modelo (campos, fieldsets, filtros,
busca, ações, permissões, validação do formulário). Um campo novo no admin aparece no painel sem outra mudança. Um
**modelo novo** precisa de uma linha em `secoes.py` (um teste avisa se faltar).

**Filtros:** mudar um seletor já filtra (o `administracao.js` busca a página e troca só a área de resultados); a busca
filtra enquanto se digita; cada tela lembra os filtros na sessão (`lembrar_filtros`).

## Perfis

```mermaid
flowchart LR
  SU["Administrador<br/>(superusuário)"] -->|tudo| TUDO["Salas, fotos, vídeos,<br/>configuração, usuários,<br/>aprovações, registro"]
  ADM["Grupo Administrativo"] -->|painel e /admin/| AP["Aprovações, ex-alunos,<br/>fotos de ex-alunos,<br/>entradas e saídas, redes"]
  OP["Grupo Operador"] -->|só o painel| AP2["Aprovações, ex-alunos,<br/>fotos de ex-alunos,<br/>entradas e saídas"]
```

| Perfil | Permissões (app `memorial`) | `/admin/` |
|---|---|---|
| **Administrador** | todas (`is_superuser`) | sim |
| **Administrativo** | ver/alterar `Aluno` e `FotoAluno`, ver `Registro`, gerenciar `RedeSocial` | sim, só com essas permissões |
| **Operador** | ver/alterar `Aluno` e `FotoAluno`, ver `Registro` | **não**: `perfis.OperadorForaDoAdmin` redireciona qualquer `/admin/` para o painel (login e logout continuam) |

- Os grupos e as permissões ficam em `perfis.PERMISSOES` e são aplicados a cada `migrate` (`apps._criar_grupos`).
  O **Operador volta sempre exatamente às permissões dele**; o Administrativo só ganha o que faltar (não apaga o que foi
  dado à mão).
- O menu do painel mostra só as seções que o usuário pode ver (`secoes.menu`). Acessar uma seção sem permissão dá 403.
- O e-mail de teste e a configuração exigem permissão de alterar `ConfiguracaoMemorial`.
- Criar um operador: `manage.py criar_operador <usuario> --email ... --nome "..."` (pede a senha) ou pelo admin
  (Membro da equipe + grupo Operador).

## Login e segurança

- Login do Django em `/admin/login/` (o painel usa o mesmo); o nginx limita a 10 tentativas por minuto por IP.
- `staff_member_required` em todas as telas do painel (`is_staff`).
- Login, logout e login recusado viram linhas do `Registro` (sem IP e sem e-mail).
- De fora da rede da escola, as fotos e vídeos só são entregues a quem está logado.

## Avisos de aprovação

- Por e-mail: **só para `MEMORIAL_EMAIL_AVISOS`** (padrão `memorial@dbosco.com.br`; vários separados por vírgula), nunca
  para o e-mail de cada usuário.
- No painel aberto: contador no menu e no título da aba e faixa "Chegou 1 item novo", consultando `pendencias.json` a cada 30 s.
