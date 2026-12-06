"""Cria (ou atualiza) um usuário Operador: entra só no painel /administracao/ para aprovar cadastros e fotos.

    docker compose exec backend python manage.py criar_operador maria --email maria@dbosco.com.br --nome "Maria Silva"

Pede a senha duas vezes (não aparece na tela). Para trocar a senha de um operador que já existe, rode de novo.
Também dá para criar pelo Admin do Django › Usuários: marque "Membro da equipe" e inclua só no grupo Operador.
"""

import getpass

from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.models import Group
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from memorial.perfis import GRUPO_OPERADOR


class Command(BaseCommand):
    help = "Cria ou atualiza um usuário Operador (aprova cadastros e fotos no painel, sem acesso ao Admin do Django)."

    def add_arguments(self, parser):
        parser.add_argument("usuario", help="Nome de usuário para o login.")
        parser.add_argument("--email", default="", help="E-mail do operador (opcional).")
        parser.add_argument("--nome", default="", help="Nome completo (opcional).")
        parser.add_argument("--senha", default=None, help=argparse_suprimido())

    def handle(self, *args, usuario, email, nome, senha, **opcoes):
        User = get_user_model()
        try:
            grupo = Group.objects.get(name=GRUPO_OPERADOR)
        except Group.DoesNotExist as exc:
            raise CommandError("O grupo Operador não existe: rode `python manage.py migrate` antes.") from exc

        existente = User.objects.filter(username=usuario).first()
        if existente and existente.is_superuser:
            raise CommandError(f"{usuario} é superusuário (administrador): não vira operador.")
        user = existente or User(username=usuario)
        if email:
            user.email = email.strip().lower()
        if nome:
            user.first_name, _, user.last_name = nome.strip().partition(" ")

        senha = senha if senha is not None else self._pedir_senha()
        try:
            password_validation.validate_password(senha, user)
        except ValidationError as exc:
            raise CommandError("Senha fraca: " + " ".join(exc.messages)) from exc

        with transaction.atomic():
            user.set_password(senha)
            user.is_staff = True  # o painel exige "membro da equipe"; o Admin do Django continua fechado (perfis.py)
            user.is_superuser = False
            user.is_active = True
            user.save()
            user.groups.set([grupo])  # só Operador: outro grupo daria mais permissões
            user.user_permissions.clear()
        acao = "atualizado" if existente else "criado"
        self.stdout.write(self.style.SUCCESS(
            f"Operador {usuario} {acao}. Entra em /administracao/ e aprova cadastros e fotos dos ex-alunos."
        ))

    def _pedir_senha(self):
        for _ in range(3):
            senha = getpass.getpass("Senha do operador: ")
            if senha and senha == getpass.getpass("Repita a senha: "):
                return senha
            self.stderr.write("As senhas não conferem (ou estão vazias). Tente de novo.")
        raise CommandError("Senha não definida.")


def argparse_suprimido():
    import argparse

    return argparse.SUPPRESS  # só para testes e automação: na linha de comando a senha ficaria no histórico
