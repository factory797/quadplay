"""The scripts that a JavaScript file needs, from its `/// <reference path="..." />` lines.

`closure(path)` returns the absolute paths of the scripts that `path` references, directly and through the scripts they
reference, with `path` last. A script comes before every script that references it, except in a cycle of references, where the
script reached first comes last. Each script appears once.
"""

from __future__ import annotations

# Python standard library
import os, re

# The comment line that names a script. Only the lines before the first line that is not a triple-slash directive count.
_REFERENCE = re.compile(r'^/// <reference path="([^"]+)" />$')


def _references(path: str) -> list[str]:
    """Return the absolute paths that the leading reference lines of the script at `path` name, in order."""
    directory = os.path.dirname(path)
    names: list[str] = []
    with open(path, encoding="utf-8") as source:
        for line in source:
            line = line.rstrip("\r\n")
            if not line.startswith("///"):
                break
            match = _REFERENCE.match(line)
            if match is not None:
                names.append(os.path.normpath(os.path.join(directory, match.group(1))))
    return names


def closure(path: str) -> list[str]:
    """Return the scripts that `path` needs, dependencies first and `path` itself last.

    Raise FileNotFoundError for a reference to a file that does not exist."""
    ordered: list[str] = []
    visited: set[str] = set()

    def visit(script: str) -> None:
        if script in visited:
            return
        visited.add(script)
        for reference in _references(script):
            visit(reference)
        ordered.append(script)

    visit(os.path.normpath(os.path.abspath(path)))
    return ordered
