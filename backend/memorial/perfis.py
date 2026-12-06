"""Perfis da equipe.

- Superusuário (administrador): tudo, inclusive o Admin do Django (/admin/).
- Grupo "Administrativo": aprova fotos e cadastros, edita ex-alunos, vê as entradas e saídas; pode usar o /admin/.
- Grupo "Operador": só o painel /administracao/ — aprova cadastros e fotos dos ex-alunos e vê as entradas e saídas.
  Não entra no Admin do Django e não mexe nas salas, nas fotos das salas nem na configuração dos totens.

Os dois grupos são criados (e as permissões, repostas) a cada migrate; ver apps.py.
"""

GRUPO_ADMINISTRATIVO = "Administrativo"
GRUPO_OPERADOR = "Operador"

# Permissões de cada grupo (todas do app memorial).
PERMISSOES = {
    GRUPO_ADMINISTRATIVO: [
        "view_registro", "view_fotoaluno", "change_fotoaluno", "view_aluno", "change_aluno",
        # as redes do ex-aluno são editadas junto com o cadastro dele
        "view_redesocial", "add_redesocial", "change_redesocial", "delete_redesocial",
    ],
    GRUPO_OPERADOR: [
        # aprovar cadastros (Aluno) e fotos enviadas no check-in (FotoAluno); ver as entradas e saídas
        "view_registro", "view_fotoaluno", "change_fotoaluno", "view_aluno", "change_aluno",
    ],
}


def e_operador(usuario):
    """Operador: do grupo Operador e não superusuário (o superusuário sempre pode tudo)."""
    if not getattr(usuario, "is_authenticated", False) or usuario.is_superuser:
        return False
    cache = "_memorial_operador"
    if not hasattr(usuario, cache):
        setattr(usuario, cache, usuario.groups.filter(name=GRUPO_OPERADOR).exists())
    return getattr(usuario, cache)


class OperadorForaDoAdmin:
    """Mantém o operador fora do Admin do Django: qualquer página de /admin/ leva ao painel /administracao/.

    O login e o logout continuam em /admin/ (o painel usa o login do Django), então ficam liberados.
    Também marca `request.operador`, usado nos templates do painel para esconder o link do Admin.
    """

    LIVRES = ("/admin/login/", "/admin/logout/")

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        from django.shortcuts import redirect
        from django.utils.http import url_has_allowed_host_and_scheme

        request.operador = e_operador(request.user)
        if request.operador and request.path.startswith("/admin/"):
            if request.path.startswith(self.LIVRES[1]):
                return self.get_response(request)
            destino = "/administracao/"
            if request.path.startswith(self.LIVRES[0]):
                # já logado: segue para onde o login mandaria, se for dentro do site e fora do /admin/
                proximo = request.GET.get("next") or ""
                seguro = url_has_allowed_host_and_scheme(proximo, {request.get_host()}, request.is_secure())
                if seguro and not proximo.startswith("/admin/"):
                    destino = proximo
            return redirect(destino)
        return self.get_response(request)
