from django.apps import AppConfig
from django.db.models.signals import post_migrate


def _criar_grupos(sender, **kwargs):
    """Grupos prontos da equipe (perfis.py): Administrativo e Operador. Nenhum altera o conteúdo das salas.

    A cada migrate as permissões são repostas. O Operador fica exatamente com as dele (o que alguém tiver dado a
    mais é tirado, para ele nunca mexer nas salas); o Administrativo só ganha o que faltar.
    """
    from django.contrib.auth.models import Group, Permission
    from django.db import connection

    from .perfis import GRUPO_OPERADOR, PERMISSOES

    if Group._meta.db_table not in connection.introspection.table_names():
        return  # migração parcial, antes das tabelas do auth

    for nome, codigos in PERMISSOES.items():
        grupo, _ = Group.objects.get_or_create(name=nome)
        permissoes = Permission.objects.filter(content_type__app_label="memorial", codename__in=codigos)
        if nome == GRUPO_OPERADOR:
            grupo.permissions.set(permissoes)
        else:
            grupo.permissions.add(*permissoes)


class MemorialConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "memorial"
    verbose_name = "Memorial"

    def ready(self):
        from . import signals  # noqa: F401

        post_migrate.connect(_criar_grupos, sender=self)
