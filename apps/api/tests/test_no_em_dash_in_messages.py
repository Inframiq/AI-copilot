"""No em dash in the messages the API shows a user.

An em dash is one of the clearest marks of machine-written text, so the
error and notice text the web app displays uses a hyphen. This reads every
HTTPException detail and every {"detail": ...} body in the app's source.
Model prompts are not checked here: they are not shown to anyone.
"""

import ast
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"


def _strings(node: ast.AST) -> list[str]:
    return [n.value for n in ast.walk(node) if isinstance(n, ast.Constant) and isinstance(n.value, str)]


def _shown_messages(tree: ast.AST) -> list[tuple[int, str]]:
    out: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            name = getattr(node.func, "id", None) or getattr(node.func, "attr", None)
            if name == "HTTPException":
                for kw in node.keywords:
                    if kw.arg == "detail":
                        out += [(node.lineno, s) for s in _strings(kw.value)]
                if len(node.args) > 1:
                    out += [(node.lineno, s) for s in _strings(node.args[1])]
        elif isinstance(node, ast.Dict):
            for key, value in zip(node.keys, node.values):
                if isinstance(key, ast.Constant) and key.value == "detail" and value is not None:
                    out += [(node.lineno, s) for s in _strings(value)]
    return out


def test_messages_shown_to_users_use_hyphens_not_em_dashes():
    found = []
    for path in sorted(APP.rglob("*.py")):
        source = path.read_text(encoding="utf-8")
        if "—" not in source:
            continue
        for line, text in _shown_messages(ast.parse(source)):
            if "—" in text:
                found.append(f"{path.relative_to(APP)}:{line}  {text[:80]}")
    assert found == []


def test_the_check_finds_one():
    tree = ast.parse('raise HTTPException(status_code=400, detail="Try again — later")')
    assert [t for _, t in _shown_messages(tree) if "—" in t]
