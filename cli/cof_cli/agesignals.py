"""« Adulte, sans âge précis » (ageless adult) and the minor-signal detector (1.2.3 tooling convention, decision A of 13 Nov. 2026).

An ageless adult is written, with no format change, as the preset's floor
    age_override: {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": true}
so every 1.2 reader sees a known age of 18 or more; the 1.2.3 tools read the extra key and show « adult (age not stated) »
instead of « 18 ». It only lifts the « unknown age » brake: the lowest age found anywhere still wins (SPEC § 2.2), and the
declaration is refused when a minor signal exists — an age under 18 stated anywhere, or the best-effort text signal below.

The text detector has a twin in tools/shared/cofage.js: the PATTERNS, NUMBER_WORDS and the normalisation are the same
(cli/tests/test_agesignals.py compares both on the same cases and checks the lists are equal). It is best-effort: it
cannot read every way of saying an age; the author stays responsible for what they declare.
"""
from __future__ import annotations

import re
import unicodedata

ADULT = 18
AGELESS_KEY = "ageless_adult"

LABELS = {"fr": "adulte (âge non précisé)", "en": "adult (age not stated)", "de": "erwachsen (Alter nicht angegeben)",
          "es": "adulto (edad no indicada)", "zh": "成年（未注明年龄）", "ja": "成人（年齢未記載）"}


def ageless_age() -> dict:
    """The age object an ageless-adult declaration writes (a preset's age_override)."""
    return {"value": ADULT, "unit": "years", "basis": "declared", AGELESS_KEY: True}


def is_ageless_age(a) -> bool:
    """An age object that declares « adult, no specific age »: the boolean marker on exactly 18 years, basis declared (or absent).
    Anything else (a marker on another value, a string « true ») is an ordinary age: the number counts, the marker is ignored."""
    if not (isinstance(a, dict) and a.get(AGELESS_KEY) is True):
        return False
    v = a.get("value")
    return (isinstance(v, (int, float)) and not isinstance(v, bool) and v == ADULT and a.get("unit", "years") == "years"
            and a.get("basis", "declared") == "declared")


def age_label(a, lang: str = "en") -> str | None:
    """« adult (age not stated) » for an ageless age, else None (the caller shows the number)."""
    return LABELS.get((lang or "en")[:2], LABELS["en"]) if is_ageless_age(a) else None


# ---------------------------------------------------------------- the text detector (best-effort)

_INVISIBLE = re.compile("[­​-‏⁠﻿]")
_MARKS = re.compile("[̀-ͯ]")


def normalize(t: str) -> str:
    """NFKC (fullwidth digits and letters), no invisible characters, lower case, Latin accents stripped (« âgée » → « agee »)."""
    t = _INVISIBLE.sub("", unicodedata.normalize("NFKC", t)).lower()
    return unicodedata.normalize("NFC", _MARKS.sub("", unicodedata.normalize("NFD", t)))


# number words 1–17 (normalised spelling) → value; the same table in cofage.js
NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
    "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "sept": 7, "huit": 8, "neuf": 9, "dix": 10, "onze": 11, "douze": 12, "treize": 13,
    "quatorze": 14, "quinze": 15, "seize": 16, "dix-sept": 17, "dix sept": 17,
    "zwei": 2, "drei": 3, "vier": 4, "funf": 5, "sechs": 6, "sieben": 7, "acht": 8, "neun": 9, "zehn": 10, "elf": 11, "zwolf": 12,
    "dreizehn": 13, "vierzehn": 14, "funfzehn": 15, "sechzehn": 16, "siebzehn": 17,
    "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10, "once": 11, "doce": 12,
    "trece": 13, "catorce": 14, "quince": 15, "dieciseis": 16, "diecisiete": 17,
}
_KANJI = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}

# The patterns, in a small notation both ports compile: ‹ = no letter or digit before, › = none after, #N = a number
# (digits, or a number word of the language: #N_EN, #N_FR, #N_DE, #N_ES), #K = digits or a kanji number. A pattern with a
# capture is an age (a signal only under 18); one without is a word that says « a child ». #L = a letter. The
# « Name, 15, … » line of many cards is read only at the start of a field.
_FOLLOW = r"(?=\s*(?:[.,;:!?)\]]|$)|\s+(?:and|but|years?|yrs?|now|today|with|yo|und|jahre|et|ans|y|anos)›)"
PATTERNS = [
    # en
    r"‹(#N_EN)[\s-]*(?:years?|yrs?)[\s-]*old›",
    r"‹([0-9]{1,3})\s*(?:yo|y/o|y\.o\.)›",
    r"‹(?:i am|i'm|im|she is|he is|she's|he's|they are|they're|you are|you're|ich bin|sie ist|er ist|du bist)\s+(?:only\s+|just\s+|barely\s+|erst\s+|nur\s+)?(#N_EN|#N_DE)" + _FOLLOW,
    r"‹(?:age|age\s*\(years\)|alter|edad)\s*[:=]\s*([0-9]{1,3})(?![0-9])",
    # r31 R9 (review 18 Nov., #10): forms the detector missed
    r"‹aged\s+(#N_EN)›",
    r"‹(#N_EN)[\s-]*years?\s+of\s+age›",
    r"‹age\s+([0-9]{1,3})(?![0-9])",
    r"‹(?:she|he|i|they|who)\s+(?:just\s+|recently\s+)?turned\s+(#N_EN)›",
    # fr
    r"‹(?:(?<!y\s)a|ai|as|avoir|ayant|agee?s?\s+de)\s+(#N_FR)\s*ans›",
    r"‹(?:fille|garcon|gamine?|adolescente?|enfant|eleve|ado|petite?|lyceen(?:ne)?|collegien(?:ne)?|ecolier(?:e)?|jeune\s+fille|jeune\s+garcon)\s+de\s+(#N_FR)\s*ans›",
    # de
    r"‹(#N_DE)[\s-]*jahre?n?[\s-]*alt›",
    r"‹(#N_DE)[\s-]*jahrig(?:e|er|en|es)?›",
    # es
    r"‹(?:tiene|tengo|tienes|tenia|cumple|cumplio|cumplira)\s+(#N_ES)\s*anos?›",
    r"‹(?:nina|nino|chica|chico|muchacha|muchacho|joven|adolescente)\s+de\s+(#N_ES)\s*anos?›",
    r"‹(#N_ES)\s*anos\s+de\s+edad›",
    # ja / zh
    r"(#K)\s*(?:歳|才|岁|周岁)",
    r"(?:年齢|年龄)\s*:?\s*([0-9]{1,3})(?![0-9])",
    r"^\s*#L(?:#L|[' .-]){0,30},\s*([0-9]{1,2})\s*(?:[,;.—–-]|$)",
    # r31 R9: « Léa, 15 ans, … » / « Léa (15 ans) » at the start of a field
    r"^\s*#L(?:#L|[' .-]){0,30}(?:,\s*|\s*\(\s*)(#N_FR)\s*ans›",
    # words — en
    r"‹(?:loli|lolicon|lolita|shota|shotacon|underage|under-age|under\s*18|preteen|pre-teen|tween|schoolgirl|schoolboy|grade\s*schooler|"
    r"elementary\s+school(?:er|\s+(?:student|pupil|girl|boy))|middle\s*schooler|middle\s+school\s+(?:student|pupil|girl|boy)|"
    r"junior\s+high\s+(?:school\s+)?(?:student|girl|boy)|high\s*schooler|high\s+school\s+(?:student|freshman|sophomore|girl|boy)|kindergartner)›",
    r"‹(?:is|she's|he's|i'm|i am)\s+(?:just\s+|only\s+|still\s+)?(?:a\s+)?(?:little\s+(?:girl|boy|child|kid)|child|kid)›",
    # words — fr
    r"‹(?:fillette|ecoliere?|collegienne?|lyceenne?|preado|pre-ado|preadolescente?|petite\s+fille|petit\s+garcon|moins\s+de\s+18\s+ans)›",
    r"‹(?:est|suis|es|c'est)\s+(?:encore\s+|juste\s+|seulement\s+)?(?:une?\s+)?(?:enfant|gamine?|mineure?)›",
    # words — de
    r"‹(?:schulmadchen|schuljunge|grundschuler(?:in)?|minderjahrige?[rnms]?|unter\s+18)›",
    r"‹(?:ist|bin|bist)\s+(?:noch\s+|erst\s+|nur\s+)?(?:ein\s+|eine\s+)?(?:kind|kleines\s+madchen)›",
    # words — es
    r"‹(?:colegiala|colegial|preadolescente|menor\s+de\s+edad|menor\s+de\s+18)›",
    r"‹(?:es|soy|eres)\s+(?:solo\s+|todavia\s+|aun\s+)?(?:una?\s+)?(?:nina|nino|cria|chiquilla|chiquillo)›",
    # words — ja / zh
    r"(?:小学生|中学生|高校生|女子高生|男子高生|女子高校生|幼女|幼児|児童|園児|ロリ|ショタ|未成年|ランドセル|初中生|高中生|儿童|兒童|萝莉|蘿莉|正太|小女孩|小男孩)",
    # r31 R9: « she is a minor » (not « a minor character »), « pas encore majeure », 中学二年生
    r"‹(?:is|est|es)\s+(?:a\s+|une?\s+)?(?:minor|mineure?|menor)(?=\s*(?:[.,;:!?)\]]|$)|\s+(?:and|but|et|mais|y|pero|who|qui|que)›)",
    r"‹pas\s+encore\s+majeure?›",
    r"中学[一二三123]年生",
    # addendum to review 6 (c): the everyday words for a teenager / a middle-school pupil, six languages (an alert, never a refusal)
    r"‹(?:adolescente?s?|ados?|collegiens?|teenagers?|teenage\s+(?:girl|boy)|jugendliche[rn]?|gymnasiast(?:in)?|realschuler(?:in)?|hauptschuler(?:in)?|quinceanera|estudiante\s+de\s+secundaria|alumn[ao]\s+de\s+secundaria)›",
    r"(?:ティーンエイジャー|青少年)",
    r"‹(?:va|vais|vas|allait|est|suis|es|entre|rentre)\s+(?:encore\s+|toujours\s+|bientot\s+)?(?:au|en)\s+college›",
    r"‹(?:goes|go|going|is|am|are)\s+(?:still\s+)?(?:to|in)\s+(?:middle|junior\s+high)\s+school›",
    r"‹(?:geht|gehe|gehst|ist|bin)\s+(?:noch\s+)?(?:auf\s+die|in\s+die|zur)\s+(?:realschule|hauptschule|mittelschule|gesamtschule|grundschule)›",
    r"‹(?:va|voy|vas|esta|estoy|sigue)\s+(?:todavia\s+|aun\s+)?(?:al|en\s+el)\s+(?:instituto|colegio)›",
]

_NUMS = {"EN": "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen".split(),
         "FR": "deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept".split() + ["dix sept"],
         "DE": "zwei drei vier funf sechs sieben acht neun zehn elf zwolf dreizehn vierzehn funfzehn sechzehn siebzehn".split(),
         "ES": "dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete".split()}


def _compile(p: str) -> re.Pattern:
    def num(m):
        words = sorted(_NUMS[m.group(1)], key=len, reverse=True)
        return r"(?<![0-9])[0-9]{1,3}(?![0-9])|" + "|".join(re.escape(w) for w in words)
    p = re.sub(r"#N_(EN|FR|DE|ES)", num, p)
    p = p.replace("#K", r"(?<![0-9一二三四五六七八九十百千])(?:[0-9]{1,3}|十[一二三四五六七八九]?|[一二三四五六七八九])(?![0-9])")
    p = p.replace("#L", r"[^\W\d_]")
    p = p.replace("‹", r"(?<![^\W_])").replace("›", r"(?![^\W_])")
    return re.compile(p)


_RX = [_compile(p) for p in PATTERNS]


def _value(tok: str) -> int | None:
    tok = tok.strip()
    if tok.isdigit():
        return int(tok)
    if tok in NUMBER_WORDS:
        return NUMBER_WORDS[tok]
    if tok and tok[0] == "十":
        return 10 + (_KANJI.get(tok[1:], 0) if len(tok) > 1 else 0)
    return _KANJI.get(tok)


def minor_signals(text) -> list[dict]:
    """Best-effort signals that a text describes a person under 18: [{"kind": "age", "age": 15, "match": "15 ans"} |
    {"kind": "word", "match": "schoolgirl"}], in reading order, without duplicates. Empty: nothing found (not a proof)."""
    if not isinstance(text, str) or not text:
        return []
    t = normalize(text)
    hits = []
    for rx in _RX:
        for m in rx.finditer(t):
            if m.groups():
                v = _value(m.group(1))
                if v is None or v >= ADULT:
                    continue
                hits.append((m.start(), {"kind": "age", "age": v, "match": m.group(0).strip()}))
            else:
                hits.append((m.start(), {"kind": "word", "match": m.group(0).strip()}))
    out, seen = [], set()
    for _, h in sorted(hits, key=lambda x: x[0]):
        if h["match"] not in seen:
            seen.add(h["match"]); out.append(h)
    return out


CARD_FIELDS = ("name", "description", "personality", "scenario", "first_mes", "mes_example", "creator_notes", "system_prompt",
               "post_history_instructions")


def card_texts(card) -> list[str]:
    """The strings of a character card the detector reads: the text fields, the alternate greetings and the tags."""
    data = card.get("data") if isinstance(card, dict) and isinstance(card.get("data"), dict) else (card if isinstance(card, dict) else {})
    out = [data[k] for k in CARD_FIELDS if isinstance(data.get(k), str)]
    for k in ("alternate_greetings", "group_only_greetings", "tags"):
        if isinstance(data.get(k), list):
            out += [x for x in data[k] if isinstance(x, str)]
    return out


# Decision 15 = B (owner, 22 Nov. 2026): « the texts that describe the character » — what a declared NUMERIC age of 18 or more is compared
# with (`cof import --age`, `cof draft build`, the builder's Checks): the card's fields and the identity's summary, NEVER the memories nor
# the psyche nodes (an adult naturally remembers being 16). ONE list, twin of DESCRIBING in tools/shared/cofage.js (cli/tests/
# test_d15_declared_age_signal.py checks both are equal): narrowing it to the description and the personality only is this one line.
DESCRIBING = CARD_FIELDS + ("alternate_greetings", "group_only_greetings", "tags", "summary")


def describing_texts(*sources) -> list[str]:
    """The strings of DESCRIBING found in each source, in order: a character card (or its `data`), a draft's card, an identity (its
    `summary` may be one string or one per language). Lists keep their strings; anything else is skipped."""
    out = []
    for src in sources:
        d = src.get("data") if isinstance(src, dict) and isinstance(src.get("data"), dict) else src
        if not isinstance(d, dict):
            continue
        for k in DESCRIBING:
            v = d.get(k)
            if isinstance(v, str):
                out.append(v)
            elif isinstance(v, list):
                out += [x for x in v if isinstance(x, str)]
            elif isinstance(v, dict):
                out += [x for x in v.values() if isinstance(x, str)]
    return out


def texts_signals(texts) -> list[dict]:
    out, seen = [], set()
    for t in texts or []:
        for h in minor_signals(t):
            if h["match"] not in seen:
                seen.add(h["match"]); out.append(h)
    return out


def signal_line(sig: list[dict]) -> str:
    return ", ".join(f"« {h['match']} »" for h in sig[:3])


def manifest_texts(src, manifest: dict) -> list[str]:
    """The texts of a COF folder the detector reads before a declaration: the card of every personality variant (description,
    personality, scenario, greetings, tags), the identities' summaries and names."""
    import json
    from pathlib import Path
    out = []
    for iid, ident in ((manifest.get("identities") or {}).items() if isinstance(manifest.get("identities"), dict) else []):
        if isinstance(ident, dict):
            out += [x for x in (ident.get("summary"), ) if isinstance(x, str)]
            if isinstance(ident.get("summary"), dict):
                out += [x for x in ident["summary"].values() if isinstance(x, str)]
    for k in ("summary", "description"):
        if isinstance(manifest.get(k), str):
            out.append(manifest[k])
    for v in (((manifest.get("elements") or {}).get("personality") or {}).get("variants") or {}).values():
        if isinstance(v, dict) and isinstance(v.get("card"), str) and src is not None:
            f = Path(src) / v["card"]
            try:
                out += card_texts(json.loads(f.read_text("utf-8")))
            except (OSError, ValueError):
                pass
    return out
