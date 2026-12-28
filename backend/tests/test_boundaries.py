import ast
from pathlib import Path

import pytest

BACKEND = Path(__file__).parents[1]


def imported_packages(file: Path) -> set[str]:
    packages = set()
    for node in ast.walk(ast.parse(file.read_text())):
        if isinstance(node, ast.Import):
            packages |= {alias.name.split(".")[0] for alias in node.names}
        elif isinstance(node, ast.ImportFrom) and node.module:
            packages.add(node.module.split(".")[0])
    return packages


@pytest.mark.parametrize(("package", "forbidden"), [("app", "fake_stayfinder"), ("fake_stayfinder", "app")])
def test_product_and_fake_never_import_each_other(package: str, forbidden: str) -> None:
    files = list((BACKEND / package).rglob("*.py"))
    assert files
    assert [file for file in files if forbidden in imported_packages(file)] == []
