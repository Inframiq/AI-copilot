"""Spelling mistakes in a résumé, from a list of known ones.

Not a dictionary: a word missing from a dictionary is far more often a name,
a tool or a place than a mistake ("Visakhapatnam", "kubectl"), and telling
someone their own name is misspelled is worse than missing a typo. So this
knows about 58,000 ways common words are got wrong (codespell's list) and
what each should be, and says nothing about any other word. British spellings
are not mistakes to it.

Only the package's data file is read; none of its code runs here.
"""
import re
from functools import lru_cache
from importlib.resources import files

# Shorter ones collide with short forms and product names ("hist", "ser").
MIN_LETTERS = 5
_WORD = re.compile(r"(?<![\w@./#-])[A-Za-z]{%d,}(?![\w@/#-]|\.\w)" % MIN_LETTERS)


@lru_cache(maxsize=1)
def _known() -> dict[str, str]:
    out: dict[str, str] = {}
    text = files("codespell_lib").joinpath("data/dictionary.txt").read_text(encoding="utf-8")
    for line in text.splitlines():
        wrong, _, right = line.partition("->")
        # More than one possible word, or a note against using it: not sure enough.
        if right and "," not in right and len(wrong) >= MIN_LETTERS and wrong.isalpha():
            out[wrong.lower()] = right.strip()
    return out


def misspelled(texts: list[str]) -> dict[str, str]:
    """{as written: as it should be}, in the order they appear. A word with a
    capital inside a sentence may be a name, and is left alone."""
    out: dict[str, str] = {}
    for text in texts:
        for m in _WORD.finditer(text):
            word = m.group()
            starts = not text[:m.start()].strip(" •-–*")
            if not word.islower() and not (starts and word[1:].islower()):
                continue
            right = _known().get(word.lower())
            if right:
                out.setdefault(word, right.capitalize() if word[0].isupper() else right)
    return out
