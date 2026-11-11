"""Read-only syntax/manifest/local Markdown-link checks; no app imports."""
import ast
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]


def main():
    errors = []
    ignored = {".git", ".venv", "venv", ".cache", "node_modules", "__pycache__", "dist", "build"}
    files = [p for p in ROOT.rglob("*") if p.is_file() and not ignored.intersection(p.relative_to(ROOT).parts)]
    python_files = [p for p in files if p.suffix == ".py"]
    for path in python_files:
        try:
            ast.parse(path.read_text(encoding="utf-8-sig"), filename=str(path.relative_to(ROOT)))
        except (SyntaxError, UnicodeError) as exc:
            errors.append(f"{path.relative_to(ROOT)}: {exc}")
    manifests = [p for p in files if p.suffix == ".json" and not p.name.startswith("tsconfig")]
    for path in manifests:
        try:
            json.loads(path.read_text(encoding="utf-8-sig"))
        except (ValueError, UnicodeError) as exc:
            errors.append(f"{path.relative_to(ROOT)}: {exc}")
    markdown_files = [p for p in files if p.suffix == ".md"]
    links = 0
    for path in markdown_files:
        text = path.read_text(encoding="utf-8-sig")
        for target in re.findall(r"\[[^\]]*\]\(([^\s)]+)\)", text):
            if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith("#"):
                continue
            links += 1
            destination = unquote(target.split("#", 1)[0])
            if not (path.parent / destination).exists():
                errors.append(f"{path.relative_to(ROOT)}: missing local link {target}")
    print(f"Python AST: {len(python_files)}; JSON manifests: {len(manifests)}; local Markdown links: {links}")
    for error in errors:
        print(error, file=sys.stderr)
    print("PASS" if not errors else f"FAIL: {len(errors)} issue(s)")
    return bool(errors)


if __name__ == "__main__":
    raise SystemExit(main())
