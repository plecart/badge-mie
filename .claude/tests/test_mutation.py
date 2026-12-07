"""Le harnais de mutation lit sa commande dans « Commandes du projet », avec ou sans titre de pile."""

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / ".claude" / "skills" / "cycle-pr" / "scripts" / "mutation.py"
_spec = importlib.util.spec_from_file_location("mutation", SCRIPT)
assert _spec and _spec.loader
mutation = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mutation)

UNTITLED = """## Commandes du projet
- test         : npm test
- test ciblé   : npm test -- <chemin|motif>     # commentaire
## Qualité
"""
TITLED = """## Commandes du projet
**Back (`back/`)** — vérifiées
- test ciblé   : uv run pytest <chemin|motif>
**Front (`front/`)** — vérifiées
- test ciblé   : cd front && npx vitest run <chemin>
"""

# (config, pile demandée — None si le JSON n'en nomme pas, commande attendue)
FOUND = {
    "sans titre, pile absente": (UNTITLED, None, "npm test --"),
    "sans titre, pile vide": (UNTITLED, "", "npm test --"),
    "titrée, pile absente : Back": (TITLED, None, "uv run pytest"),
    "titrée, pile nommée": (TITLED, "Front", "cd front && npx vitest run"),
}
MISSING = {"sans titre, pile Back": (UNTITLED, "Back"), "titrée, pile vide": (TITLED, "")}


@pytest.mark.parametrize(("text", "stack", "expected"), FOUND.values(), ids=FOUND)
def test_project_command_lit_la_ligne_de_la_pile(tmp_path, text, stack, expected):
    config = tmp_path / "pipeline.config.md"
    config.write_text(text, encoding="utf-8")
    assert mutation.project_command(config, "test ciblé", stack) == expected


@pytest.mark.parametrize(("text", "stack"), MISSING.values(), ids=MISSING)
def test_project_command_refuse_une_pile_absente(tmp_path, text, stack):
    config = tmp_path / "pipeline.config.md"
    config.write_text(text, encoding="utf-8")
    with pytest.raises(LookupError):
        mutation.project_command(config, "test ciblé", stack)


def test_la_suite_se_construit_sur_la_config_du_depot_sans_pile_nommee():
    suite = mutation.Suite.from_spec(ROOT, {"targets": [], "reporter": "vitest"})
    assert suite.command == "npm test --"
