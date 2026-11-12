"""One loader rule for the JSON files COF reads from a character (node files, x_cof.json, card.json), shared by every
reader so that a JavaScript port can follow it exactly (docs/IMPLEMENTING.md § 7 quater, point 1, « Loading »):

- a UTF-8 byte-order mark at the start is stripped;
- `NaN`, `Infinity` and `-Infinity` (accepted by Python's json, refused by JSON.parse) are refused: the file is unreadable;
- nesting deeper than MAX_DEPTH (objects and arrays) is refused with a clear message, never a RecursionError.

Standard library only."""
from __future__ import annotations

import json

MAX_DEPTH = 64          # nesting of a JSON value read from a file (platform_import uses the same limit)


class JSONRefused(ValueError):
    """A file that is not JSON under the loader rule (syntax, NaN / Infinity, too deep, not UTF-8)."""


def _no_constant(name: str):
    raise JSONRefused(f"{name} is not JSON (RFC 8259) — write a number")


def too_deep(v, limit: int = MAX_DEPTH) -> bool:
    stack = [(v, 0)]
    while stack:
        o, d = stack.pop()
        if d > limit:
            return True
        if isinstance(o, dict):
            stack.extend((x, d + 1) for x in o.values())
        elif isinstance(o, list):
            stack.extend((x, d + 1) for x in o)
    return False


def loads(data, what: str = "JSON", max_depth: int = MAX_DEPTH):
    """Parse `data` (bytes or str) under the loader rule; JSONRefused with a message naming `what` otherwise."""
    if isinstance(data, (bytes, bytearray)):
        try:
            data = bytes(data).decode("utf-8")
        except UnicodeDecodeError as e:
            raise JSONRefused(f"{what}: not UTF-8") from e
    if data.startswith("﻿"):
        data = data[1:]
    try:
        obj = json.loads(data, parse_constant=_no_constant)
    except JSONRefused as e:
        raise JSONRefused(f"{what}: {e}") from None
    except RecursionError:
        raise JSONRefused(f"{what}: nested too deep (more than {max_depth} levels), refused") from None
    except ValueError as e:
        raise JSONRefused(f"{what}: not JSON ({type(e).__name__}: {str(e)[:80]})") from None
    if too_deep(obj, max_depth):
        raise JSONRefused(f"{what}: nested too deep (more than {max_depth} levels), refused")
    return obj


def load_path(path, what: str | None = None, max_depth: int = MAX_DEPTH):
    from pathlib import Path
    p = Path(path)
    return loads(p.read_bytes(), what or p.name, max_depth)
