"""Les aides des tests de la pipeline. Chaque test les importe (`from conftest import …`) : aucune
fixture, et la suite tourne aussi sous `--noconftest`.

Charge un script d'un skill de `.claude/` pour le tester, ou le lance comme la session le lit. Les
scripts des skills vivent sous `.claude/skills/<skill>/scripts/` : un dossier caché, donc hors de
tout paquet importable. Aucune commande du projet — lint, typecheck, test, toutes sur les
workspaces Node — ne les lit ni ne les exécute : la seule porte qui éprouve leur *comportement*
est cette suite, et c'est pourquoi elle les charge par chemin. Un script qui lance `git`
s'éprouve sur un dépôt témoin, que `git_temoin` construit, la configuration du poste écartée par
`isole_git`.
"""

import importlib.util
import os
import re
import shutil
import subprocess
import sys
from collections.abc import Iterable, Iterator
from functools import cache
from pathlib import Path
from types import ModuleType

import pytest

# `conftest.py` → `tests` → `.claude` → racine du dépôt.
REPOSITORY_ROOT = Path(__file__).resolve().parents[2]

# L'encodage qu'un tube reçoit d'un Python sans réglage sur ce poste, dont la page de code est
# cp1252.
CONSOLE_ENCODING = "cp1252"


def script_path(skill: str, name: str) -> Path:
    """Le chemin de `.claude/skills/<skill>/scripts/<name>.py`.

    Raises:
        AssertionError: le script n'existe pas — un test qui le chargerait ou le lancerait
            passerait pour une raison étrangère à lui.
    """
    path = REPOSITORY_ROOT / ".claude" / "skills" / skill / "scripts" / f"{name}.py"
    assert path.is_file(), f"script introuvable : {path}"
    return path


def load_script(skill: str, name: str) -> ModuleType:
    """Importe `.claude/skills/<skill>/scripts/<name>.py` sous son nom de fichier, comme Python
    le lance : son dossier en tête de `sys.path` le temps de l'exécuter, pour qu'il importe ses
    voisins.

    Args:
        skill: le dossier du skill, par exemple `cycle-pr`.
        name: le nom du script sans son extension, par exemple `mutation`.

    Returns:
        Le module exécuté, prêt à l'emploi.

    Raises:
        AssertionError: le script n'existe pas, ou Python refuse d'en faire un module — les
            deux états où un test de ce script passerait pour une raison étrangère à lui.
    """
    path = script_path(skill, name)
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader, f"{path} n'est pas chargeable comme module"
    module = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(path.parent))
    try:
        spec.loader.exec_module(module)
    finally:
        sys.path.remove(str(path.parent))
    return module


def run_in_pipe(skill: str, name: str, *args: str) -> subprocess.CompletedProcess[bytes]:
    """Lance `python <script> <args>` comme la session le lit : par un tube, sorties capturées en
    octets, flux standard de l'enfant imposés en cp1252 quel que soit le shell. Un script qui ne
    reconfigure pas ses flux en UTF-8 y écrit donc illisible, sur ce poste comme sur un runner
    Linux — par la même documentation, non mesuré sur un runner.

    L'encodage est imposé, pas hérité : `PYTHONIOENCODING=utf-8` — que le rôle `releveur` pose
    devant toute commande Python — mettrait l'enfant en UTF-8 sans le correctif que le test
    éprouve, et `PYTHONUTF8=1` de même. Imposée, `PYTHONIOENCODING` passe avant le mode UTF-8 et
    la locale, tube compris sous Windows (CPython, `Doc/using/cmdline.rst` et
    `Doc/library/os.rst`, « UTF-8 Mode », lus le 2026-10-21). Pas de `-I` : il implique `-E`, qui
    ignore la variable qui fait le cas."""
    return subprocess.run(
        [sys.executable, str(script_path(skill, name)), *args],
        capture_output=True,
        env={**os.environ, "PYTHONIOENCODING": CONSOLE_ENCODING},
        check=False,
    )


def isole_git(monkeypatch: pytest.MonkeyPatch) -> None:
    """Écarte la configuration git du poste des `git` lancés ensuite, script sous test compris :
    `GIT_CONFIG_GLOBAL` vers un fichier vide, `GIT_CONFIG_NOSYSTEM=1`
    (`.claude/rules/cleanup-verbatim.md`, « Comment l'appliquer »)."""
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", os.devnull)
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")


def git_temoin(*args: str, cwd: Path | None = None) -> str:
    """`git <args>` dans `cwd` — le dossier courant par défaut —, sa sortie standard en UTF-8.

    Une erreur lève : le dépôt témoin se construit, il ne se mesure pas. L'auteur est posé et
    `core.autocrlf` coupé, pour qu'un commit témoin ne dépende ni de l'identité ni des fins de
    ligne du poste.
    """
    return subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", *args],
        cwd=cwd,
        capture_output=True,
        check=True,
    ).stdout.decode("utf-8")


def tracked_files(root: Path = REPOSITORY_ROOT) -> list[str]:
    """Les fichiers que le dépôt **contient**, index compris — pas le brouillon non suivi d'une
    personne seule, qu'une porte de renvois doit ignorer.

    `--cached` lit l'**index**, qui est local et ne se pousse pas : un brouillon simplement mis à
    l'index y entre, et peut faire rougir sur ce poste une porte que la CI voit verte. `-z` rend
    les chemins bruts : sans lui, git met entre guillemets et échappe tout chemin non ASCII, qui
    ne désignerait plus aucun fichier.
    """
    listing = subprocess.run(
        ["git", "ls-files", "-z", "--cached"],
        cwd=root,
        capture_output=True,
        check=True,
    ).stdout.decode("utf-8")
    return [name for name in listing.split("\0") if name]


def prose_citations(
    root: Path, population: Iterable[str], globs: Iterable[str], reference: re.Pattern[str]
) -> Iterator[tuple[Path, re.Match[str]]]:
    """Chaque renvoi que la prose du dépôt porte vers un artefact, avec le fichier qui le porte.

    La **lecture** est commune à toutes les portes de renvois entrants — parcourir des globs,
    écarter ce qui n'est pas dans la population, lire le fichier, apparier le motif. La
    population, le motif et la résolution du renvoi en chemin restent à chaque porte : une classe
    de renvoi s'ajoute par un appel de plus, sans toucher à cette lecture.

    **Pathlib, pas wildmatch.** Les globs sont consommés par `Path.glob`, où `**` admet **zéro**
    composant : `.claude/**/*.md` apparie donc `.claude/pipeline.config.md`. Le `**` d'un pathspec
    git exige au moins un composant et ne l'apparie pas — mesuré. Une liste de globs transposée
    telle quelle en commande `git grep` rend donc moins de résultats que la porte : toute
    commande citée à côté d'une de ces populations ajoute le pathspec de la racine
    (`.claude/*.md`).

    Args:
        root: la racine à parcourir.
        population: les chemins relatifs, en POSIX, que l'appelant a le droit de lire. Tout
            fichier présent sur le disque mais absent de cette liste est ignoré.
        globs: les motifs de chemin, au sens de `Path.glob`, qui décrivent la prose à lire.
        reference: le motif du renvoi, dont les groupes nommés sont lus par l'appelant.

    Yields:
        Le couple (fichier citant, appariement), dans un ordre qui n'est pas un engagement.
    """
    allowed = set(population)
    for glob in globs:
        for path in root.glob(glob):
            if not path.is_file() or path.relative_to(root).as_posix() not in allowed:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            yield from ((path, reference_found) for reference_found in reference.finditer(text))


def texte_normalise(fichier: str) -> str:
    """Le texte du fichier, espaces normalisés et marges `# ` de tête de ligne retirées."""
    brut = (REPOSITORY_ROOT / fichier).read_text(encoding="utf-8-sig")
    return " ".join(re.sub(r"(?m)^[ \t]*#[ \t]?", "", brut).split())


@cache
def posix_bash() -> str | None:
    """Le `bash` que `bash_de_ce_systeme` rend, ou `None` : sondé une fois par processus, saut
    compris — sous Windows, chaque sonde lance un `bash`, celui de WSL au besoin."""
    bash = shutil.which("bash")
    if bash is not None and sys.platform == "win32":
        uname = subprocess.run(
            [bash, "-c", "uname -s"], capture_output=True, text=True, check=False
        )
        if not uname.stdout.startswith(("MINGW", "MSYS")):
            return None
    return bash


def bash_de_ce_systeme() -> str:
    """Le `bash` du `PATH`, par `shutil.which` (doc `subprocess`, avertissement de `Popen`), s'il
    lit les chemins de ce système ; sinon, le test qui l'appelle est sauté.

    Sous Windows, seul un `bash` MSYS est retenu, dont `uname -s` commence par `MINGW` ou
    `MSYS` (les deux mesurés sous Git Bash, selon `MSYSTEM`). Celui de WSL — le lanceur de
    `System32` comme l'alias de `WindowsApps` — rend `Linux`, et la commande y échoue : mesuré le
    2026-10-26, 37 cas sur 37 sur « unexpected EOF while looking for matching » avec un `PATH` de
    shell Windows où `shutil.which` le trouve d'abord. Un `"bash"` nu, résolu par
    `CreateProcess`, le trouve même sous Git Bash. Ailleurs — en CI Linux, le test tourne — le
    `bash` du `PATH` sert tel quel.
    """
    bash = posix_bash()
    if bash is None:
        pytest.skip("pas de `bash` POSIX (absent, ou celui de WSL) : le test ne se joue pas ici")
    return bash
