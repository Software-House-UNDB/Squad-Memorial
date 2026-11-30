"""A Sala 03 passa a se chamar Educadores (antes Professores).

Só troca o nome se ele ainda for o de fábrica: se a equipe já renomeou a sala no painel, fica como está.
O slug acompanha (professores → educadores); o totem e as URLs usam o número da sala, não o slug.
"""

from django.db import migrations


def _trocar(apps, de, para):
    Sala = apps.get_model("memorial", "Sala")
    sala = Sala.objects.filter(numero=3).first()
    if not sala:
        return
    campos = []
    if sala.nome == de[0]:
        sala.nome = para[0]
        campos.append("nome")
    if sala.slug == de[1] and not Sala.objects.filter(slug=para[1]).exists():
        sala.slug = para[1]
        campos.append("slug")
    if campos:
        sala.save(update_fields=campos)


def aplicar(apps, schema_editor):
    _trocar(apps, ("Professores", "professores"), ("Educadores", "educadores"))


def desfazer(apps, schema_editor):
    _trocar(apps, ("Educadores", "educadores"), ("Professores", "professores"))


class Migration(migrations.Migration):
    dependencies = [("memorial", "0023_alunos_da_ata")]
    operations = [migrations.RunPython(aplicar, desfazer)]
