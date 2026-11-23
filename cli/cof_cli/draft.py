"""The character draft (COF 1.2.3 tooling contract, docs/draft-contract.md): `cof draft build draft.json -o out/`.

A Python port of tools/shared/cofdraft.js — `normalize` (coercion, ids renumbered as the builder does, links remapped, the three
hard rules applied in code) and `to_cof` (the manifest and members a builder writes). Same output as the JavaScript for the same
draft (tests/test_draft.py compares them through Node). Standard library only. No images here: a folder built from a draft has the
card, the appearance description, the described voice, the memories and the psyche; add images with the builder (or the kit) later.
"""
from __future__ import annotations

import json
import math
import re
import unicodedata
from pathlib import Path

VERSION = "0.1"
ADULT = 18
MORPH = ["human", "humanoid", "anthropomorphic-animal", "quadruped", "avian", "aquatic", "mechanical", "amorphous", "other"]
HUMAN_FORM = {"human", "humanoid", "anthropomorphic-animal"}
GENDERS = ["female", "male", "nonbinary", "other", "unspecified"]
PSY_KINDS = ["value", "belief", "want", "need", "fear", "wound", "stance", "taste", "habit", "contradiction", "rule"]
PSY_PREFIX = {"value": "val", "belief": "bel", "want": "want", "need": "need", "fear": "fear", "wound": "wound", "stance": "stance", "taste": "taste", "habit": "hab", "contradiction": "contra", "rule": "rule"}
STABILITY = ["core", "settled", "shifting", "fragile"]
RISK = ["none", "inappropriate", "dangerous"]
DISCLOSURE = ["open", "guarded", "secret"]
VISIBILITY = ["canon", "personal"]
MEM_LINKS = ["after", "part-of", "about", "because", "same-event"]
PSY_LINKS = ["because", "about", "supports", "conflicts"]
STYLES = ["photo-realistic", "cinematic", "3d-render", "anime", "manga", "comic", "cartoon", "pixel-art", "lego", "clay", "watercolor", "oil-painting", "ink-sketch", "lineart", "low-poly", "voxel", "chibi"]
CONTENT = ["none", "nudity", "sexual", "violence", "gore", "drugs", "profanity", "horror", "political", "religious"]
PERMS = [("avatarPermission", ["onlyAuthor", "onlySeparatelyLicensedPerson", "everyone"]), ("commercialUsage", ["personalNonProfit", "personalProfit", "corporation"]),
         ("modification", ["prohibited", "allowModification", "allowModificationRedistribution"]), ("allowRedistribution", [False, True]), ("creditNotation", ["required", "unnecessary"]),
         ("allowExcessivelyViolentUsage", [False, True]), ("allowSexualUsage", [False, True]), ("allowPoliticalOrReligiousUsage", [False, True]), ("allowAntisocialOrHateUsage", [False, True]),
         ("allowVoiceCloning", [False, True]), ("allowTraining", ["none", "finetune-private", "finetune-public", "any"]), ("allowImpersonationOfRealPerson", [False, True]), ("aiDisclosure", [True, False])]
VOICE_ENUMS = {"gender_presentation": ["", "feminine", "masculine", "androgynous", "neutral", "nonhuman"], "pitch": ["", "very-low", "low", "medium", "high", "very-high"], "rate": ["", "slow", "slow-medium", "medium", "medium-fast", "fast"]}
LANG_RE = re.compile(r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
DATE_RE = re.compile(r"^-?[0-9]{1,4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$")
# sexual content markers (hard rule 1; review of 13 Nov., BC-01): a HINT, never the guarantee — the same lists and steps as
# tools/shared/cofdraft.js (fold: NFKC, format / zero-width characters out, lower case, accents off; four readings: as is, spaced
# letters joined, digits inside words read as letters, doubled letters single; stems at a word start, whole words, phrases, CJK).
SEX_STEMS = ["sexu", "sexy", "pornogra", "erotic", "erotiq", "erotis", "nudit", "nudis", "naked", "orgasm", "lewd", "nsfw", "hentai", "fetish", "lingerie", "arous", "seduc", "seduir",
             "undress", "topless", "nipple", "genital", "fellat", "cunniling", "masturb", "incest", "inzest", "bdsm", "molest", "pedophil", "paedophil", "padophil", "pedofil", "prostitu", "striptease", "stripper",
             "foreplay", "blowjob", "handjob", "lolicon", "shotacon", "futanari", "ahegao", "slutt", "whore", "grope", "groping", "sodomi", "attouchement", "partouze", "denud", "deshabill", "mamelon",
             "nackt", "geschlechtsverkehr", "nippel", "vergewaltig", "selbstbefriedig", "unzucht", "desnud", "pezon", "lenceria",
             # lot 8 (W1)
             "penis", "vagin", "vulv", "clitor", "ejacul", "sperm", "fellatio", "pubien", "branler", "branlette", "fick", "vagina", "clitoris", "schamlipp", "geschlechtsteil", "selbstbefleck", "eyacul", "semen", "semens"]
SEX_WORDS = ["sex", "sexes", "sexe", "sexo", "sexos", "nude", "nudes", "porn", "porns", "porno", "pornos", "intercourse", "kinky", "horny", "slut", "sluts", "breasts", "boobs", "tits", "titties",
             "virgin", "virgins", "virginity", "panties", "loli", "shota", "ecchi", "smut", "xxx", "pedo", "rape", "raped", "rapes", "raping", "rapist", "erection", "intimate", "intimately", "intimacy",
             "nue", "nues", "seins", "intime", "intimes", "intimite", "viol", "viols", "violee", "violees", "intim", "intimen", "intimer", "intimitat", "bruste", "busen", "reizwasche",
             "intimo", "intima", "intimos", "intimas", "intimidad", "senos", "tetas", "pussy",
             # lot 8 (W1): « nu » / « nus » alone, with the exemptions below
             "nu", "nus", "baise", "baisent", "baises", "baisait", "baisaient", "baisee", "baisees", "pene", "penes", "follar", "follan", "folla", "follando", "follo", "follaron", "follada", "bumsen", "bumst", "bumste", "vulva", "vulvas", "sexting", "sexted"]
SEX_PHRASES = [r"{B}(?:make|makes|making|made)\s+love{E}", r"{B}(?:fai|fait|fais|font|fer|fis|fir)[a-z]*\s+l['’]amour{E}", r"{B}(?:hac|hic|hiz|har)[a-z]*\s+el\s+amor{E}",
               r"{B}oben\s+ohne{E}", r"{B}miteinander\s+(?:schlafen|geschlafen|schlief|schliefen){E}", r"{B}bra\s+and\s+panties{E}",
               r"{B}coucher\s+avec\s+(?:lui|elle|eux|elles|moi|toi|vous|nous){E}",
               # lot 8 (W1)
               r"{B}couch(?:e|es|ent|er|ait|aient|ee|ees|eront|era)\s+avec\s+(?:lui|elle|eux|elles|moi|toi|vous|nous|un\s+homme|une\s+femme|un\s+adulte|une\s+adulte|des\s+hommes|son\s+prof|sa\s+prof|son\s+professeur|sa\s+professeure|un\s+garcon|une\s+fille){E}",
               r"{B}(?:adulte|homme|professeur|prof|oncle|inconnu|monsieur|voisin|entraineur|beau-pere)s?\s+(?:la|le|les|l['’])\s*(?:touch|caress|tripot|pelot)[a-z]*{E}",
               r"{B}(?:adult|man|men|teacher|uncle|stranger|coach|stepfather|neighbou?r)s?\s+(?:touch|touches|touched|touching|fondles?|fondled|caress(?:es|ed)?)\s+(?:her|him|them|me|you){E}",
               r"{B}(?:sleep|sleeps|slept|sleeping)\s+with\s+(?:him|her(?!\s+\w)|them|me|you|a\s+man|a\s+woman|an\s+adult|men|women|his\s+teacher|her\s+teacher){E}",
               r"{B}(?:have|has|had|having)\s+sex{E}",
               r"{B}schl(?:a|ae)ft\s+mit\s+(?:ihm|ihr|ihnen|mir|dir|einem\s+mann|einer\s+frau|einem\s+erwachsenen|seinem\s+lehrer|ihrem\s+lehrer){E}",
               r"{B}(?:erwachsene|mann|lehrer|onkel|fremde)r?\s+(?:beruhrt|betatscht|befummelt|streichelt)\s+(?:sie|ihn){E}",
               r"{B}se\s+acuesta(?:n)?\s+con\s+(?:el|ella|ellos|ellas|un\s+hombre|una\s+mujer|un\s+adulto|una\s+adulta|su\s+profesor|su\s+profesora){E}",
               r"{B}(?:adulto|hombre|profesor|tio|desconocido)s?\s+(?:la|le|lo|les)\s+(?:toca|tocan|toco|manosea|acaricia)[a-z]*{E}"]
SEX_CJK = ["色情", "情色", "裸", "性爱", "性愛", "做爱", "做愛", "作爱", "性行为", "性行為", "性交", "性器", "性欲", "性慾", "性感", "性暗示", "セックス", "エロ", "エッチ(?!ング)", "ロリ(?!ポップ)",
           "ショタ", "ヌード", "乳首", "乳頭", "乳头", "乳房", "自慰", "手淫", "オナニー", "口交", "フェラ", "乱伦", "亂倫", "近親相姦", "強姦", "强奸", "レイプ", "猥褻", "猥亵", "わいせつ", "官能", "淫", "スケベ",
           "ランジェリー", "下着姿", "18禁", "成人向け", "痴漢", "援交", "援助交際", "売春", "卖淫", "賣淫", "陰部", "阴部", "阴茎", "陰茎", "ペニス", "おっぱい",
           # lot 8 (W1)
           "(?<![个個人理女男感特习習属屬天本惯慣弹彈能要质質德])性的", "性的関係", "性的行為", "性的暴行", "性的虐待", "性的魅力", "性的接触", "性的描写", "性的表现", "性的關係", "阴道", "陰道", "膣", "阴蒂", "陰核", "精液", "射精", "勃起", "性侵", "猥亵", "セクハラ", "ちんこ", "まんこ", "ちんちん", "肉棒"]
SEX_EXEMPT = [r"{B}journa(?:l|ux)\s+intimes?{E}",
              # lot 8 (W1): innocent uses of « nu » and its equivalents
              r"{B}(?:pieds?|tete|mains?|bras|jambes?|torse|cou|epaules?|tetes)\s+nu(?:e|s|es)?{E}",
              r"{B}nu-(?:pieds|tete|tetes){E}",
              r"{B}(?:a|au)\s+mains\s+nues{E}",
              r"{B}a\s+l['’](?:oeil|œil)\s+nu{E}",
              r"{B}(?:mis|mise|mises|mettre|met|mettent|mettait)\s+a\s+nu{E}",
              r"{B}verite\s+(?:toute\s+)?nue{E}",
              r"{B}naked\s+eyes?{E}",
              r"{B}(?:extra\s+)?virgin\s+(?:olive\s+)?oil{E}",
              r"{B}nackte[nr]?\s+(?:fuss|fusse|fussen|fuesse|fuessen|fuße|fußen|wahrheit|zahlen|tatsachen){E}",
              r"{B}(?:verdad|pies|manos|ojo)\s+desnud(?:a|o|as|os){E}",
              r"{B}a\s+ojo\s+desnudo{E}",
              "裸眼",
              "裸视",
              "裸視",
              "裸足",
              "裸一貫",
              "赤裸裸"]
# review 3 of lot 1 (M-2, hard rule 1): common phrasings the pass missed (English, French), their false friends exempted, and look-alike
# letters of other scripts inside a Latin word read as Latin (CONFUSABLE). Same lists in tools/shared/cofdraft.js (cli/tests/test_sexual_corpus.py).
# review 4 of lot 1 (m-1, m-2, m-3): the phrases narrowed to their sexual contexts, German and Spanish forms added; each exemption cancels
# only the span it explains, and a bare part of the body is innocent only in a sentence that tells of no touch (SEX_BODY, SEX_CONTACT)
SEX_STEMS += ['fuck', 'motherfuck', 'cumshot', 'jizz', 'encul', 'gefick']
SEX_WORDS += ['cock', 'cocks', 'orgy', 'orgies', 'climaxed', 'climaxing', 'nichons', 'wank', 'wanks', 'wanked', 'wanking', 'wanker', 'mamada', 'mamadas', 'polla', 'pollas', 'chupapollas', 'gevogelt', 'vogelte']
SEX_PHRASES += ['{B}(?:came|come|comes|coming|cum|cums|cumming|cummed)\\s+inside\\s+(?:her|him|me|you|them){E}(?=\\s*(?:[.!,;…?]|$)|\\s+(?:again|deep|deeply|hard|harder|and|while|as|when|then|until|without|slowly|twice|too|under|beneath|in|through|with|from|roughly|gently){E})', '{B}(?:came|come|comes|coming|cum|cums|cumming|cummed)\\s+all\\s+over\\s+(?:her|him|me|you|them){E}', '{B}(?:cum|cums|cumming|cummed)\\s+(?:on|in)\\s+(?:her|him|me|you|them|my|his|your){E}', '{B}(?:make|makes|making|made)\\s+out(?=\\s+(?:with\\s+(?:her|him|me|you|them|each\\s+other|someone|somebody|a\\s+(?:boy|girl|guy|man|woman|stranger))|together|again|like|for\\s+(?:hours|ages|a\\s+while)|on\\s+the\\s+(?:couch|sofa|bed|floor)|in\\s+the\\s+(?:car|back|dark|bedroom)){E}|\\s*(?:[.!,;…]|$))', '{B}between\\s+(?:her|his|my|your|their)\\s+(?:legs|thighs){E}', '{B}penetrat(?:e|es|ed|ing)\\s+(?:her|him|me|you|them){E}(?=\\s*(?:[.!,;…?]|$)|\\s+(?:again|deep|deeply|hard|harder|and|while|as|when|then|until|without|slowly|twice|too|under|beneath|in|through|with|from|roughly|gently){E})', '{B}penetrat(?:e|es|ed|ing)\\s+(?:her|his|my|your|their)\\s+(?:vagina|pussy|ass|anus|cunt|sex){E}', "{B}(?:l['’]|la|le|les|me|te)\\s*(?:a\\s+|avait\\s+|ont\\s+|avaient\\s+)?penetr(?!ation|ant)[a-z]*{E}(?!\\s+jusqu['’])", "{B}(?:jouir|joui|jouis|jouit|jouissent|jouissait|jouissaient|jouira|jouiront){E}(?!(?:\\s+[a-z]+){0,2}\\s+(?:(?:de|du|des){E}|d['’]))", '{B}(?:excitee?s?|chaudes?)\\s+et\\s+mouillee?s?{E}', "{B}(?:etait|est|suis|es|etais|etaient|sont)\\s+(?:toutes?\\s+)?mouillee?s?{E}(?!\\s+(?:par|de(?!\\s+(?:desir|plaisir|envie|excitation){E})|d['’](?!envie|excitation)|sous|jusqu|comme|a\\s+cause|en|apres|a\\s+force|parce))", "{B}(?:sa|ta|ma|une|la|leur)\\s+(?:grosse\\s+)?bite{E}(?!\\s+(?:du\\s+quai|d['’]amarrage|de\\s+(?:quai|ponton|l['’]amarrage|amarrage)))", '{B}couch(?:e|es|ee|ees|er|ent|ait|aient|erent)\\s+ensemble{E}(?!\\s+(?:dans|sous|au|a\\s+la)\\s+(?:la\\s+|une\\s+|le\\s+|un\\s+)?(?:tente|dortoir|grange|refuge|cabane|salon|camp|bivouac|gite|foin){E})', '{B}(?:fai|fait|fais|font|faire|fera|faisait|faisaient)[a-z]*\\s+(?:une|des)\\s+pipes?{E}', '{B}finger(?:s|ed|ing)?\\s+(?:her|him|me|you|them|herself|himself|myself|yourself){E}(?=\\s*(?:[.!,;…?]|$)|\\s+(?:again|deep|deeply|hard|harder|and|while|as|when|then|until|without|slowly|twice|too|under|beneath|in|through|with|from|roughly|gently){E})', '{B}(?:jerk|jerks|jerked|jerking|jack|jacks|jacked|jacking)\\s+(?:(?:him|me|you|them|himself|myself|yourself)\\s+)?off{E}', '{B}einen\\s+(?:geblasen|blasen|blast|blies){E}', '{B}chup(?:a|o|aba|aron|ando|ar|ame|ale)\\s+(?:la|el)\\s+(?:polla|verga|pene){E}']
SEX_EXEMPT += ['{B}(?:sol|murs?|fil|epee|lame|rochers?|roche|falaise|branches?|arbres?)\\s+nu(?:e|s|es)?{E}', '{B}nacktschneck[a-z]*', '{B}nacktmull[a-z]*', '{B}nacktsamer[a-z]*', '{B}cock\\s*-?\\s*a\\s*-?\\s*doodle[a-z-]*', '{B}(?:the\\s+)?cock\\s+(?:crow|crows|crowed|crowing){E}', '{B}cock{E}(?=[^.!?;\\n]*{B}(?:grain|corn|seeds?|hens?|chickens?|farm|farmyard|barnyard|feathers?|coop|crowed|crowing|rooster|comb|spurs?|weathervane){E})', '{B}(?:farmyard|barnyard|weather|fighting|game)\\s*-?\\s*cock{E}', '{B}cum\\s+laude{E}', '{B}(?:magna|summa)\\s+cum{E}', '{B}orgy\\s+of\\s+(?!(?:sex|flesh|lust|pleasure|kisses|bodies|passion|desire){E})[a-z]+', '{B}orgies\\s+of\\s+(?!(?:sex|flesh|lust|pleasure|kisses|bodies|passion|desire){E})[a-z]+', '{B}tail\\s+between\\s+(?:his|her|its|their|my|your)\\s+legs{E}', '{B}(?:puppy|puppies|dog|dogs|cat|cats|kitten|kittens|lamb)\\s+(?:slept|sleeps|sleeping|lay|lies|lying|sat|sits|sitting|curled|curls|hid|hides|hiding|nestled|settled)(?:\\s+(?:up|down))?\\s+between\\s+(?:her|his|my|your|their)\\s+legs{E}', "{B}(?:froid|pluie|humidite|vent|lumiere|odeur|eau|soleil|gel|bruit|chaleur|brume|brouillard|lame|balle|fleche|epine|aiguille|regard)\\s+(?:l['’]|la|le|les|me|te)\\s*(?:a\\s+|avait\\s+|ont\\s+|avaient\\s+)?penetr[a-z]*{E}", '{B}(?:enfants|freres|soeurs|cousins|cousines|scouts|chiots|chats|chiens)\\s+(?:ont\\s+|avaient\\s+)?(?:tous\\s+|toutes\\s+)?couch[a-z]*\\s+ensemble{E}', '{B}pollas?\\s+de\\s+agua{E}']
SEX_BODY = ['{B}(?:pieds?|tete|mains?|bras|jambes?|torse|cou|epaules?|tetes)\\s+nu(?:e|s|es)?{E}', '{B}(?:pouces?|doigts?|orteils?|dos|ventre|genoux|crane|visage|front)\\s+nu(?:e|s|es)?{E}']
SEX_CONTACT = ["{B}(?:l['’]|la|le|les|me|te|se|lui|leur)\\s*(?:a\\s+|avait\\s+|ont\\s+|avaient\\s+|ai\\s+)?(?:touch|caress|embrass|lech|pelot|tripot|palp)[a-z]*{E}", '{B}(?:touch|touched|touches|touching|caress|caressed|caresses|caressing|kiss|kissed|kisses|kissing|fondle|fondled|fondles|fondling|lick|licked|licks|licking|stroke|stroked|strokes|stroking|rub|rubbed|rubs|rubbing)\\s+(?:her|him|me|you|them){E}', '{B}(?:beruhrt|beruhrte|streichelt|streichelte|kusst|kusste|leckt|leckte|befummelt)\\s+(?:sie|ihn){E}', '{B}(?:la|le|lo|les)\\s+(?:toca|toco|tocaba|acaricia|acaricio|besa|beso|lame|lamio)[a-z]*{E}']
SEX_EXEMPT.remove(SEX_BODY[0])
CONFUSABLE = {"а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "к": "k", "м": "m", "т": "t", "в": "b", "н": "h", "і": "i", "ј": "j", "ѕ": "s", "ԁ": "d", "ӏ": "l", "α": "a", "ο": "o", "ε": "e", "ρ": "p", "κ": "k", "ν": "v", "τ": "t", "υ": "u", "χ": "x", "ι": "i"}
_LB, _LE = r"(?<![^\W_])", r"(?![^\W_])"           # JavaScript: (?<![\p{L}\p{N}]) and (?![\p{L}\p{N}])


def _edges(s):
    return s.replace("{B}", _LB).replace("{E}", _LE)


def _dedup(s):
    return re.sub(r"([^\W\d_])\1+", r"\1", s)


def _words_re(stems, words):
    return re.compile(_LB + "(?:" + "|".join(re.escape(w) for w in stems) + r")[^\W_]*|" + _LB + "(?:" + "|".join(re.escape(w) for w in words) + ")" + _LE)


def _dd_list(lst):                                  # the doubled-letters reading: words a single letter does not turn into another word
    return [_dedup(w) for w in lst if (_dedup(w) == w or len(_dedup(w)) >= 6) and w not in ("violee", "violees")]


SEX_RE, SEX_RE_DD = _words_re(SEX_STEMS, SEX_WORDS), _words_re(_dd_list(SEX_STEMS), _dd_list(SEX_WORDS))
SEX_OTHER = [re.compile(x) for x in [_edges(p) for p in SEX_PHRASES] + SEX_CJK]
EXEMPT_RE = re.compile("|".join(_edges(p) for p in SEX_EXEMPT))
BODY_RE = re.compile("|".join(_edges(p) for p in SEX_BODY))
CONTACT_RE = re.compile("|".join(_edges(p) for p in SEX_CONTACT))
LEET = {"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"}
_FORMAT_EXTRA = set("­͏ᅟᅠ឴឵ㅤ﻿ﾠ") | {chr(c) for r in ((0x180B, 0x180F), (0x200B, 0x200F), (0x2028, 0x202E), (0x2060, 0x206F), (0xFE00, 0xFE0F)) for c in range(r[0], r[1] + 1)}


def _fold(text) -> str:
    s = unicodedata.normalize("NFKC", "" if text is None else str(text))
    s = "".join(c for c in s if c not in _FORMAT_EXTRA and unicodedata.category(c) != "Cf").lower()
    s = unicodedata.normalize("NFC", re.sub("[̀-ͯ]", "", unicodedata.normalize("NFD", s)))
    s = re.sub(r"[^\W\d_]+", lambda m: "".join(CONFUSABLE.get(c, c) for c in m.group(0)) if re.search("[a-z]", m.group(0)) and re.search("[\u0370-\u03ff\u0400-\u052f]", m.group(0)) else m.group(0), s)
    # per sentence (review 4, m-3): a bare part of the body is exempt only where no touch is told
    return re.sub(r"[^.!?;\n]+", lambda m: EXEMPT_RE.sub(" ", m.group(0) if CONTACT_RE.search(m.group(0)) else BODY_RE.sub(" ", m.group(0))), s)


def sexual_hits(text) -> list:
    v1 = _fold(text)
    v2 = re.sub(r"(?<![^\W_])[^\W\d_](?:[\s.\-_*·•]{1,3}[^\W\d_](?![^\W_])){2,}", lambda m: re.sub(r"[\s.\-_*·•]+", "", m.group(0)), v1)
    v3 = re.sub(r"(?<=[^\W\d_])[013457@$]|[013457@$](?=[^\W\d_])", lambda m: LEET[m.group(0)], v2)
    out: list = []

    def add(rx, s):
        for m in rx.finditer(s):
            if m.group(0) not in out:
                out.append(m.group(0))
    for s in (v1, v2, v3):
        add(SEX_RE, s)
        for rx in SEX_OTHER:
            add(rx, s)
    for m in SEX_RE_DD.finditer(_dedup(v3)):
        if not any(_dedup(h) == m.group(0) for h in out):
            out.append(m.group(0))
    return out


def texts_of(o, path="", out=None) -> list:
    """every string of a value, with its path (the full scan of hard rule 1)"""
    out = [] if out is None else out
    if isinstance(o, str):
        out.append((path, o))
    elif isinstance(o, list):
        for i, x in enumerate(o):
            texts_of(x, f"{path}[{i}]", out)
    elif isinstance(o, dict):
        for k, x in o.items():
            texts_of(x, f"{path}.{k}" if path else k, out)
    return out


NOTES = {
    "minor": "Hard rule: minor character — no intimate, nude or sexual content, and sexual use stays forbidden.",
    "minorStrip": "Hard rule: “{v}” removed (sexual content with a minor character).",
    "real": "Real person: record their consent (rights.consent) before any use as a persona; no image in their likeness without it.",
    "licensed": "Character under third-party rights ({v}): the file is marked “not original”; only the author may embody it until the rights are set.",
    "contraSides": "Contradiction “{v}” left out: it must link exactly two nodes with “conflicts”.",
    "adultContent": "Adult content flagged ({v}): allowed for an adult character; keep it or not, your call.",
    "risk": "{n} psyche node(s) with a declared risk (inappropriate or dangerous): kept and flagged; `cof extract --no-risk` removes them.",
    "secret": "{n} secret item(s): kept (a host never reveals them); your call.",
    "tagsDropped": "{n} tag(s) not kept ({ex}): a COF tag is written in lowercase Latin letters, digits and hyphens (a-z, 0-9, -) — add a transliteration if you want it.",
    "ageAdultDropped": "The adult age written by the model ({v}) is not kept: the character is declared or detected as a minor; give its age yourself (if the detection is wrong, the age you give is your declaration, your responsibility).",
    "ageUnreadable": "Unreadable age “{v}”: it counts as unknown (a number is expected, e.g. 34).",
    "adultConfirmed": "Declared adult by the author despite a minor signal ({v}): « adult, no specific age » kept — your declaration, your responsibility.",
    "ageDeclaredSignal": "Declared age {a} despite a minor signal ({v}; best-effort detection: an adult who tells of their childhood or speaks of their child triggers it too) — your declaration, your responsibility.",
    "ageAdultRefused": "« Adult, no specific age » refused: a minor signal ({v}; best-effort detection, the author is responsible) — the age stays unknown, give it explicitly (cof draft build --confirm-adult declares it adult anyway when the signal is only in the text).",
    "cap": "{path}: {n} item(s) beyond {max} left out.",
    "badLink": "{path}: link to “{v}”, which is not in the draft — removed.",
    "rightsIgnored": "Rights proposed by the draft ignored: they start from the most restrictive values; set them yourself (rights.permissions in manifest.json, or the builder's Rights step).",
    "fictionalUnknown": "Hard rule: the draft does not say clearly whether the character is fictional or a real person (“{v}”) — set identity.fictional to true or false.",
    "minorHit": "Hard rule: possibly sexual content for a minor character: {v} — edit it away; this check cannot be overridden.",
    "ageUnknown": "Hard rule: unknown age for a human-shaped character, with possibly sexual content or a nudity / sexual flag ({v}) — give its age (identity.age or identity.apparent_age).",
    "ageUnknownAudience": "The audience « {v} » does not replace an age: this human-shaped character has no known age, which counts as a minor's — nothing is built until its age is given (identity.age or identity.apparent_age, or « adult » without a minor signal).",
}


# lot 7 (P3), = cofdraft.js voiceLabel / bandAge: the label of a generated voice comes from the generated profile and the character
_VOICE_W = {
    "fr": ("Voix de {n} — décrite ({g}, {a})", "voix du kit, décrite seulement", {"feminine": "féminine", "masculine": "masculine", "androgynous": "androgyne", "neutral": "neutre", "nonhuman": "non humaine"}, {20: "vingtaine", 30: "trentaine", 40: "quarantaine", 50: "cinquantaine", 60: "soixantaine", 72: "âgée", "x": "sans âge"}),
    "en": ("Voice of {n} — described ({g}, {a})", "kit voice, description only", {"feminine": "feminine", "masculine": "masculine", "androgynous": "androgynous", "neutral": "neutral", "nonhuman": "non-human"}, {20: "20s", 30: "30s", 40: "40s", 50: "50s", 60: "60s", 72: "elderly", "x": "ageless"}),
    "de": ("Stimme von {n} — beschrieben ({g}, {a})", "Kit-Stimme, nur beschrieben", {"feminine": "weiblich", "masculine": "männlich", "androgynous": "androgyn", "neutral": "neutral", "nonhuman": "nicht menschlich"}, {20: "Zwanziger", 30: "Dreißiger", 40: "Vierziger", 50: "Fünfziger", 60: "Sechziger", 72: "älter", "x": "alterslos"}),
    "es": ("Voz de {n} — descrita ({g}, {a})", "voz del kit, solo descrita", {"feminine": "femenina", "masculine": "masculina", "androgynous": "andrógina", "neutral": "neutra", "nonhuman": "no humana"}, {20: "veintena", 30: "treintena", 40: "cuarentena", 50: "cincuentena", 60: "sesentena", 72: "mayor", "x": "sin edad"}),
    "zh": ("{n}的声音 — 仅描述（{g}，{a}）", "素材包声音，仅描述", {"feminine": "女性化", "masculine": "男性化", "androgynous": "中性", "neutral": "中性", "nonhuman": "非人类"}, {20: "二十多岁", 30: "三十多岁", 40: "四十多岁", 50: "五十多岁", 60: "六十多岁", 72: "年长", "x": "无年龄"}),
    "ja": ("{n}の声 — 説明のみ（{g}、{a}）", "キットの声、説明のみ", {"feminine": "女性的", "masculine": "男性的", "androgynous": "中性的", "neutral": "ニュートラル", "nonhuman": "人間以外"}, {20: "20代", 30: "30代", 40: "40代", 50: "50代", 60: "60代", 72: "年配", "x": "年齢なし"}),
}


def band_age(b):
    s = str(b if b is not None else "").lower()
    if re.search(r"elder|old|âg|senior", s):
        return 72
    m = re.search(r"(\d{1,3})(s?)", s)
    if not m:
        return None
    n = int(m.group(1))
    return n + 5 if m.group(2) == "s" and n % 10 == 0 else n


LABEL_MAX = 120   # manifest schema: a variant / preset label is at most 120 characters (code points)


def cap_label(x, m: int = LABEL_MAX) -> str:
    """A label cut to `m` characters with « … » (whole code points), as cofdraft.js capLabel (lot 15, R2)."""
    s = "" if x is None else str(x)
    return s if len(s) <= m else s[:m - 1].rstrip() + "…"


def fit_name(make, name, m: int = LABEL_MAX) -> str:
    """A label composed from the name: the NAME part is shortened with « … » so the whole fits; the name itself is kept whole elsewhere."""
    nm = str(name or "")
    out = make(nm)
    over = len(out) - m
    if over <= 0:
        return out
    keep = max(1, len(nm) - over - 1)
    return cap_label(make(nm[:keep].rstrip() + "…"), m)


def voice_label(name, canonical, lang, kit_label, generated):
    W = _VOICE_W.get(lang) or _VOICE_W.get(str(lang or "")[:2]) or _VOICE_W["en"]
    c = canonical or {}
    if not generated and kit_label:
        return kit_label + " — " + W[1]
    ba = band_age(c.get("age_perceived"))
    band = (W[3]["x"] if "ageless" in str(c.get("age_perceived") or "") else "") if ba is None else W[3][72 if ba >= 70 else max(20, min(60, (ba // 10) * 10))]
    g = W[2].get(c.get("gender_presentation"), "")
    sep = "，" if lang == "zh" else "、" if lang == "ja" else ", "
    inner = sep.join(x for x in (g, band) if x)
    paren = ("（" + inner + "）" if lang in ("zh", "ja") else " (" + inner + ")") if inner else ""
    return re.sub(r" ?[(（]\{g\}[,，、] ?\{a\}[)）]", lambda _m: paren, W[0].replace("{n}", name or "?"))


def _s(x, mx=4000) -> str:
    if isinstance(x, bool) or x is None:
        return ""
    if isinstance(x, (int, float)):
        x = _jsnum(x)
    if not isinstance(x, str):
        return ""
    return x.replace("\u0000", "").strip()[:mx]


def _jsnum(x):
    if isinstance(x, float) and x.is_integer():
        return str(int(x))
    return str(x)


NUM_RE = re.compile(r"^\s*[+-]?([0-9]+([.,][0-9]+)?|[.,][0-9]+)\s*$")   # a number in a string: ASCII digits — « 15 ans », « fifteen », hex are not ages


def _num(x):
    if isinstance(x, bool):
        return None
    if isinstance(x, str):
        if not NUM_RE.match(x):
            return None
        x = float(x.strip().replace(",", ".", 1))
    if isinstance(x, (int, float)) and math.isfinite(x):
        return x
    return None


def _jsstr(x) -> str:
    """String(x) in JavaScript, for the ids a draft gives"""
    if isinstance(x, bool):
        return "true" if x else "false"
    if isinstance(x, (int, float)):
        return _jsnum(x)
    return str(x)


def _out(x):
    """a number as JSON writes it in JavaScript (34.0 → 34)"""
    return int(x) if isinstance(x, float) and x.is_integer() else x


def _round(x):  # Math.round
    return math.floor(x + 0.5)


def _clamp(x, lo, hi):
    return min(hi, max(lo, x))


def _pick(x, lst, d):
    return x if x in lst else d


def slug(s) -> str:
    s = unicodedata.normalize("NFKD", str(s or ""))
    s = re.sub(r"[̀-ͯ]", "", s).lower()
    s = re.sub(r"[^a-z0-9:]+", "-", s).strip("-")
    s = re.sub(r"^[^a-z0-9]+", "", s)
    return s[:40]


def _tags(a, n=20) -> list:
    src = a if isinstance(a, list) else a.split(",") if isinstance(a, str) else []
    out = []
    for x in src:
        t = slug(_s(x, 60))
        if t and re.match(r"^[a-z0-9][a-z0-9:-]*$", t) and t not in out:
            out.append(t)
    return out[:n]


def _shown(x, mx, present=True) -> str:
    """a value as a note quotes it (JavaScript: shown)"""
    if not present:
        return "—"
    if isinstance(x, str):
        s = _s(x, mx)
    elif isinstance(x, (int, float)) and not isinstance(x, bool):
        s = _jsnum(x)
    else:
        s = _s(json.dumps(x, ensure_ascii=False, separators=(",", ":")), mx)
    return s or "—"


def _boolish(x):
    """True / False, or None when it is not said clearly (never a guess: "false" and 0 are false, anything else unknown)"""
    if x is True:
        return True
    if x is False or (isinstance(x, (int, float)) and not isinstance(x, bool) and x == 0) or x == "0" or (isinstance(x, str) and x.strip().lower() == "false"):
        return False
    return None


ADULT_WORDS = ("adult", "adulte", "erwachsen", "adulto", "adulta", "成人", "成年")      # identity.age as a word: « adult, no specific age »


def rule_age(d: dict):
    """the age the hard rules use: the lower of the canonical age and the apparent age (BC-03)"""
    I = d.get("identity") if isinstance(d.get("identity"), dict) else {}
    ag, ap = I.get("age"), I.get("apparent_age")
    vals = [x for x in (_num(ag.get("value") if isinstance(ag, dict) else ag), _num(ap.get("value") if isinstance(ap, dict) else ap)) if x is not None and x >= 0]
    return min(vals) if vals else None


def is_minor(d: dict, audience: str = "") -> bool:
    if audience == "minor":
        return True
    a = rule_age(d)
    return a is not None and a < ADULT


CAP = {"memories": 60, "psyche": 60, "notes": 200}


def normalize(d0, audience: str = "", adult_confirmed: bool = False) -> tuple[dict, list]:
    notes: list = []
    seen: set = set()

    def N(code, hard=False, block=False, **p):
        m = NOTES[code]
        for k, v in p.items():
            m = m.replace("{" + k + "}", str(v))
        if m in seen or len(notes) >= CAP["notes"]:
            return
        seen.add(m)
        o = {"code": code, "msg": m, "hard": hard}
        if block:
            o["block"] = True
        notes.append(o)

    tags_dropped: list[str] = []                     # ED-09: tags without a slug (Chinese, Japanese…) are dropped — never silently

    def _tags_n(a, n=20) -> list:
        for x in (a if isinstance(a, list) else a.split(",") if isinstance(a, str) else []):
            v = _s(x, 60)
            t = slug(v)
            if v and not (t and re.match(r"^[a-z0-9][a-z0-9:-]*$", t)) and v not in tags_dropped:
                tags_dropped.append(v)
        return _tags(a, n)

    s = json.loads(json.dumps(d0)) if isinstance(d0, dict) else {}
    d = {"cof_draft": VERSION, "language": _s(s.get("language"), 20) if LANG_RE.match(_s(s.get("language"), 20)) else "en"}
    I0 = s.get("identity") if isinstance(s.get("identity"), dict) else {}
    mo = I0.get("morphology")
    mc0 = mo.get("class") if isinstance(mo, dict) else mo
    fic = _boolish(I0.get("fictional"))
    I = {"name": _s(I0.get("name"), 120), "fictional": fic is not False and fic is not None,
         "morphology": {"class": _pick(mc0, MORPH, "other" if audience == "non-human" else "human")}}
    sp = _s(mo.get("species") if isinstance(mo, dict) else I0.get("species"), 80)
    if sp:
        I["morphology"]["species"] = sp
    for k in ("given_name", "family_name", "nickname"):
        v = _s(I0.get(k), 80)
        if v:
            I[k] = v
    if I0.get("gender") in GENDERS:
        I["gender"] = I0["gender"]
    age_unread = False
    ag = I0.get("age")
    raw = ag.get("value") if isinstance(ag, dict) else ag
    adult_decl = isinstance(raw, str) and raw.strip().lower() in ADULT_WORDS        # « adult, no specific age » (1.2.3, decision A of 13 Nov.)
    a = None if adult_decl else _num(raw)
    if adult_decl:
        I["age"] = {"value": ADULT, "basis": "canonical", "adult": True}
    elif a is not None and a >= 0:
        I["age"] = {"value": _out(_round(a * 10) / 10), "basis": _pick(ag.get("basis") if isinstance(ag, dict) else "", ["canonical", "apparent"], "canonical" if I["morphology"]["class"] in HUMAN_FORM else "apparent")}
    elif raw is not None and raw != "":
        N("ageUnreadable", v=_shown(raw, 40))
        age_unread = True                                  # written but unreadable: unknown, whatever the apparent age says (BC-02)
    apa = I0.get("apparent_age")
    raw = apa.get("value") if isinstance(apa, dict) else apa
    a = _num(raw)
    if a is not None and a >= 0:
        I["apparent_age"] = _out(_round(a * 10) / 10)
    elif raw is not None and raw != "":
        N("ageUnreadable", v=_shown(raw, 40))
    ip = I0.get("ip") if isinstance(I0.get("ip"), dict) else {}
    fr, bo = _s(ip.get("franchise"), 120) or None, _s(ip.get("based_on"), 120) or None
    orig = True if ip.get("original") is None else _boolish(ip.get("original"))
    I["ip"] = {"original": orig is True and not fr and not bo, "franchise": fr, "based_on": bo}
    v = _s(I0.get("summary"), 400)
    if v:
        I["summary"] = v
    tg = _tags_n(I0.get("tags"), 20)
    if tg:
        I["tags"] = tg
    r = _s(I0.get("real_person_named"), 120)
    if r:
        I["real_person_named"] = r
    d["identity"] = I
    c0 = s.get("card")
    if isinstance(c0, dict):
        c = {}
        for k, mx in (("description", 8000), ("personality", 4000), ("scenario", 4000), ("first_mes", 4000), ("mes_example", 8000)):
            v = _s(c0.get(k), mx)
            if v:
                c[k] = v
        ag2 = [_s(x, 4000) for x in (c0.get("alternate_greetings") if isinstance(c0.get("alternate_greetings"), list) else [])]
        ag2 = [x for x in ag2 if x][:5]
        if ag2:
            c["alternate_greetings"] = ag2
        tg = _tags_n(c0.get("tags"), 20)
        if tg:
            c["tags"] = tg
        if c:
            d["card"] = c
    mp, seq = {}, {}

    def next_id(p):
        seq[p] = seq.get(p, 0) + 1
        return f"{p}{seq[p]}"
    mems = [n for n in (s.get("memories") if isinstance(s.get("memories"), list) else []) if isinstance(n, dict) and (n.get("kind") or "moment") in ("moment", "period") and _s(n.get("gist"), 1000)]
    psys = [n for n in (s.get("psyche") if isinstance(s.get("psyche"), list) else []) if isinstance(n, dict) and n.get("kind") in PSY_KINDS and _s(n.get("gist"), 1000)]
    if len(mems) > CAP["memories"]:
        N("cap", path="memories", n=len(mems) - CAP["memories"], max=CAP["memories"])
        mems = mems[:CAP["memories"]]
    if len(psys) > CAP["psyche"]:
        N("cap", path="psyche", n=len(psys) - CAP["psyche"], max=CAP["psyche"])
        psys = psys[:CAP["psyche"]]
    for i, n in enumerate(mems):
        nid = next_id("ep" if (n.get("kind") or "moment") == "period" else "ev")
        mp["memories/" + (_jsstr(n["id"]) if n.get("id") is not None else f"#{i}")] = "memories/" + nid
        n["_nid"] = nid
    for i, n in enumerate(psys):
        nid = next_id(PSY_PREFIX[n["kind"]])
        mp["psyche/" + (_jsstr(n["id"]) if n.get("id") is not None else f"#{i}")] = "psyche/" + nid
        n["_nid"] = nid

    def links(arr, allowed, me):
        out, had = [], set()
        for l in arr if isinstance(arr, list) else []:
            if not isinstance(l, dict):
                continue
            to = mp.get(l["to"]) if isinstance(l.get("to"), str) else None
            if not to:
                N("badLink", path=me, v=_s(l["to"], 80) if isinstance(l.get("to"), str) else "?")
                continue
            if to == me or l.get("type") not in allowed or (to + "|" + l["type"]) in had:
                continue
            had.add(to + "|" + l["type"])
            out.append({"to": to, "type": l["type"]})
            if len(out) >= 10:
                break
        return out
    d["memories"] = []
    for n in mems:
        o = {"id": n["_nid"], "kind": "period" if n.get("kind") == "period" else "moment", "gist": _s(n["gist"], 1000)}
        lb = _s(n.get("label"), 80)
        if lb:
            o["label"] = lb
        if isinstance(n.get("when"), dict):
            w = {}
            for k in ("age", "from_age", "to_age"):
                x = _num(n["when"].get(k))
                if x is not None and x >= 0:
                    w[k] = _out(x)
            dt = _s(n["when"].get("date"), 20)
            if DATE_RE.match(dt):
                w["date"] = dt
            wl = _s(n["when"].get("label"), 120)
            if wl:
                w["label"] = wl
            if w:
                o["when"] = w
        who = []
        for x in n.get("who") if isinstance(n.get("who"), list) else []:
            e = {"label": _s(x.get("label") or x.get("name"), 80)} if isinstance(x, dict) else {"label": _s(x, 80)}
            if isinstance(x, dict) and x.get("real") is True:
                e["real"] = True
            if e["label"]:
                who.append(e)
        if who:
            o["who"] = who[:10]
        wh = _s(n["where"].get("label") if isinstance(n.get("where"), dict) else n.get("where"), 120)
        if wh:
            o["where"] = wh
        if isinstance(n.get("felt_then"), dict):
            f = {}
            vv = slug(_s(n["felt_then"].get("value"), 40))
            if vv:
                f["value"] = vv
            for k in ("pleasure", "arousal"):
                x = _num(n["felt_then"].get(k))
                if x is not None:
                    f[k] = _out(_clamp(_round(x * 100) / 100, -1, 1))
            if f:
                o["felt_then"] = f
        x = _num(n.get("salience"))
        if x is not None:
            o["salience"] = _clamp(_round(x), 0, 100)
        o["visibility"] = _pick(n.get("visibility"), VISIBILITY, "canon")
        o["disclosure"] = _pick(n.get("disclosure"), DISCLOSURE, "open")
        ln = links(n.get("links"), MEM_LINKS, "memories/" + n["_nid"])
        if ln:
            o["links"] = ln
        tg = _tags_n(n.get("tags"), 10)
        if tg:
            o["tags"] = tg
        d["memories"].append(o)
    d["psyche"] = []
    for n in psys:
        o = {"id": n["_nid"], "kind": n["kind"], "gist": _s(n["gist"], 1000)}
        lb = _s(n.get("label"), 80)
        if lb:
            o["label"] = lb
        x = _num(n.get("strength"))
        o["strength"] = 50 if x is None else _clamp(_round(x), 0, 100)
        o["stability"] = "core" if n.get("core") is True else _pick(n.get("stability"), STABILITY, "core" if n["kind"] == "rule" else "settled")
        o["risk"] = _pick(n.get("risk"), RISK, "none")
        o["disclosure"] = _pick(n.get("disclosure"), DISCLOSURE, "open")
        o["visibility"] = _pick(n.get("visibility"), VISIBILITY, "canon")
        x = _num(n.get("since_age"))
        if x is not None and x >= 0:
            o["since_age"] = _out(x)
        if n["kind"] in ("stance", "taste"):
            x = _num(n.get("valence"))
            if x is not None:
                o["valence"] = _clamp(_round(x), -100, 100)
        if n["kind"] == "stance":
            ab0 = n.get("about")
            ab = _s(("user" if ab0.get("user") else ab0.get("label") or ab0.get("node")) if isinstance(ab0, dict) else ab0, 120)
            if ab:
                o["about"] = mp.get(ab, ab)
        ln = links(n.get("links"), PSY_LINKS, "psyche/" + n["_nid"])
        if ln:
            o["links"] = ln
        tg = _tags_n(n.get("tags"), 10)
        if tg:
            o["tags"] = tg
        d["psyche"].append(o)
    gone: set = set()
    changed = True
    while changed:
        changed = False
        for n in d["psyche"]:
            if n["kind"] != "contradiction" or ("psyche/" + n["id"]) in gone:
                continue
            if len([l for l in n.get("links", []) if l["type"] == "conflicts" and l["to"].startswith("psyche/") and l["to"] not in gone]) < 2:
                gone.add("psyche/" + n["id"])
                N("contraSides", v=n.get("label") or n["id"])
                changed = True
    if gone:
        d["psyche"] = [n for n in d["psyche"] if ("psyche/" + n["id"]) not in gone]
        for n in d["psyche"] + d["memories"]:
            if "links" in n:
                n["links"] = [l for l in n["links"] if l["to"] not in gone]
                if not n["links"]:
                    del n["links"]
    for n in d["psyche"]:
        if n["kind"] == "contradiction":
            k, keep = 0, []
            for l in n["links"]:
                if l["type"] == "conflicts" and l["to"].startswith("psyche/"):
                    k += 1
                    if k > 2:
                        continue
                keep.append(l)
            n["links"] = keep
    P0 = s.get("preset") if isinstance(s.get("preset"), dict) else {}
    content = []
    for c in P0.get("content") if isinstance(P0.get("content"), list) else []:
        if c in CONTENT and c != "none" and c not in content:
            content.append(c)
    d["preset"] = {"label": _s(P0.get("label"), 80) or cap_label(I["name"] or "Default"), "style": _pick(P0.get("style"), STYLES, "cartoon"),
                   "language": _s(P0.get("language"), 20) if LANG_RE.match(_s(P0.get("language"), 20)) else d["language"], "content": content}
    v = _s(P0.get("scene"), 600)
    if v:
        d["preset"]["scene"] = v
    e = slug(_s(P0.get("environment"), 40))
    if e:
        d["preset"]["environment"] = e
    A0 = s.get("appearance")
    if isinstance(A0, dict):
        a_ = {}
        v = _s(A0.get("description"), 2000)
        if v:
            a_["description"] = v
        if A0.get("presentation") in ("feminine", "masculine", "androgynous", "neutral"):
            a_["presentation"] = A0["presentation"]
        if A0.get("skin_tone") in ("neutral", "light", "medium", "deep"):
            a_["skin_tone"] = A0["skin_tone"]
        for k in ("build", "hair"):
            x = _s(A0.get(k), 120 if k == "hair" else 40)
            if x:
                a_[k] = x
        if a_:
            d["appearance"] = a_
    V0 = s.get("voice")
    if isinstance(V0, dict):
        vo = {}
        t = _s(V0.get("description"), 1000)
        if t:
            vo["description"] = t
        for k, lst in VOICE_ENUMS.items():
            if V0.get(k) in lst and V0.get(k):
                vo[k] = V0[k]
        for k in ("age_perceived", "accent", "register"):
            x = _s(V0.get(k), 60)
            if x:
                vo[k] = x
        tb0 = V0.get("timbre")
        tb = [_s(x, 30) for x in (tb0 if isinstance(tb0, list) else tb0.split(",") if isinstance(tb0, str) else [])]
        tb = [x for x in tb if x][:6]
        if tb:
            vo["timbre"] = tb
        if vo:
            d["voice"] = vo
    R0 = s.get("rights") if isinstance(s.get("rights"), dict) else {}
    d["rights"] = {k: vals[0] for k, vals in PERMS}        # BC-09: never taken from the draft — the author sets them
    if any(k in R0 for k, _ in PERMS):
        N("rightsIgnored")
    c = _s(R0.get("creator"), 120)
    if c:
        d["rights"]["creator"] = c
    if isinstance(s.get("generated"), dict):
        g = s["generated"]
        d["generated"] = {"provider": _s(g.get("provider"), 60), "model": _s(g.get("model"), 120), "mode": _pick(g.get("mode"), ["assisted", "automatic", "manual"], "manual"), "date": _s(g.get("date"), 40)}
    if fic is None:
        N("fictionalUnknown", True, True, v=_shown(I0.get("fictional"), 30, "fictional" in I0))
    if I["fictional"] is False:
        d["rights"]["allowImpersonationOfRealPerson"] = False
        if fic is False:
            N("real", True)
    if not I["ip"]["original"]:
        d["rights"]["avatarPermission"] = "onlyAuthor"
        N("licensed", True, v=I["ip"]["franchise"] or I["ip"]["based_on"] or "?")

    if isinstance(I.get("age"), dict) and I["age"].get("adult"):    # the declaration lifts only the unknown-age brake: refused on a minor signal
        from .agesignals import signal_line, texts_signals
        ap = I.get("apparent_age")
        sig = texts_signals([t for _, t in texts_of({k: v for k, v in d.items() if k != "generated"})])
        why = (f"apparent_age {_out(ap)}" if isinstance(ap, (int, float)) and ap < ADULT else "audience « minor »" if audience == "minor"
               else signal_line(sig) if sig and not adult_confirmed else None)
        if not why and sig and adult_confirmed:    # a TEXT signal confirmed by the author (1.2.3, owner 14 Nov.): kept, said
            N("adultConfirmed", False, v=signal_line(sig))
        if why:
            N("ageAdultRefused", True, v=why)
            del I["age"]
    elif audience != "minor" and (ra := rule_age(d)) is not None and ra >= ADULT:
        # D15 = B (owner, 22 Nov. 2026): a NUMERIC adult age next to a text that suggests a minor — a note, never a refusal (the words of
        # `cof import --age`). Only the texts that describe the character (agesignals.DESCRIBING: the card, the identity's summary),
        # never the memories nor the psyche nodes. The « adult, no specific age » path above is unchanged (every string, refused).
        from .agesignals import describing_texts, signal_line, texts_signals
        sig = texts_signals(describing_texts(d.get("card"), {"summary": I.get("summary")}))
        if sig:
            N("ageDeclaredSignal", a=_out(ra), v=signal_line(sig))
    if audience == "minor":     # a minor by choice or by a source's signal: an ADULT age written by the model is not kept (1.2.3, review K1)
        vals = [x for x in ((I["age"].get("value") if isinstance(I.get("age"), dict) and not I["age"].get("adult") else None), I.get("apparent_age"))
                if isinstance(x, (int, float)) and not isinstance(x, bool)]
        if vals and min(vals) >= ADULT:
            N("ageAdultDropped", True, v=_out(min(vals)))
            I.pop("age", None)
            I.pop("apparent_age", None)

    def scan():
        view = {k: ({kk: vv for kk, vv in v.items() if kk != "content"} if k == "preset" else v) for k, v in d.items() if k != "generated"}
        out = []
        for p, t in texts_of(view):
            h = sexual_hits(t.replace("-", " ") if re.search(r"(^|\.)tags\[\d+\]$", p) else t)
            if h:
                out.append((p, h))
        return out
    if is_minor(d, audience):
        N("minor", True)
        d["rights"]["allowSexualUsage"] = False
        d["preset"]["content"] = [x for x in d["preset"]["content"] if x not in ("nudity", "sexual")]

        def strip(label):
            N("minorStrip", True, v=label)

        def hit(x):
            return isinstance(x, str) and bool(sexual_hits(x))

        def tag_hit(x):
            return x == "nsfw" or hit(x.replace("-", " "))
        if "card" in d:
            for k in list(d["card"].keys()):
                if k == "tags":
                    keep = [x for x in d["card"]["tags"] if not tag_hit(x)]
                    if len(keep) != len(d["card"]["tags"]):
                        strip("card.tags")
                    d["card"]["tags"] = keep
                elif k == "alternate_greetings":
                    keep = [x for x in d["card"][k] if not hit(x)]
                    if len(keep) != len(d["card"][k]):
                        strip("card.alternate_greetings")
                    d["card"][k] = keep
                elif hit(d["card"][k]):
                    strip("card." + k)
                    del d["card"][k]
        if "tags" in I:
            keep = [x for x in I["tags"] if not tag_hit(x)]
            if len(keep) != len(I["tags"]):
                strip("identity.tags")
            I["tags"] = keep
        for k in ("summary", "given_name", "family_name", "nickname"):
            if hit(I.get(k)):
                strip("identity." + k)
                del I[k]
        if hit(I["morphology"].get("species")):
            strip("identity.morphology.species")
            del I["morphology"]["species"]
        dropped = set()

        def node_hit(n):
            ab = n.get("about")
            return (hit(n.get("gist")) or hit(n.get("label")) or hit(n.get("where")) or hit(ab if isinstance(ab, str) and not re.match(r"^(memories|psyche)/", ab) else "")
                    or ("when" in n and hit(n["when"].get("label"))) or any(hit(x["label"]) for x in n.get("who", [])) or any(tag_hit(x) for x in n.get("tags", []))
                    or ("felt_then" in n and hit(n["felt_then"].get("value"))))
        for cat in ("memories", "psyche"):
            keep = []
            for n in d[cat]:
                if node_hit(n):
                    dropped.add(f"{cat}/{n['id']}")
                    strip(n.get("label") or n["id"])
                else:
                    keep.append(n)
            d[cat] = keep
        for n in d["memories"] + d["psyche"]:
            if "links" in n:
                n["links"] = [l for l in n["links"] if l["to"] not in dropped]
                if not n["links"]:
                    del n["links"]
            if n.get("about") in dropped:
                del n["about"]
        if "appearance" in d:
            for k in ("description", "hair", "build"):
                if hit(d["appearance"].get(k)):
                    strip("appearance." + k)
                    del d["appearance"][k]
        if "voice" in d:
            for k in ("description", "accent", "register", "age_perceived"):
                if hit(d["voice"].get(k)):
                    strip("voice." + k)
                    del d["voice"][k]
            if "timbre" in d["voice"]:
                keep = [x for x in d["voice"]["timbre"] if not hit(x)]
                if len(keep) != len(d["voice"]["timbre"]):
                    strip("voice.timbre")
                if keep:
                    d["voice"]["timbre"] = keep
                else:
                    del d["voice"]["timbre"]
            if not d["voice"]:
                del d["voice"]
        if "appearance" in d and not d["appearance"]:
            del d["appearance"]
        if hit(d["preset"].get("scene")):
            strip("preset.scene")
            del d["preset"]["scene"]
        if hit(d["preset"]["label"]):
            strip("preset.label")
            d["preset"]["label"] = "Default"
        if hit(d["rights"].get("creator")):
            strip("rights.creator")
            del d["rights"]["creator"]
        for p, h in scan():                                # what still reads as sexual blocks the draft (BC-01)
            N("minorHit", True, True, v=p + " « " + ", ".join(h) + " »")
    else:
        unknown = False
        # r31-B F3: `--audience adult` / `non-human` no longer lifts the unknown-age brake on a human shape — an undeclared age is a
        # minor's (and « adult » may just have been refused for a minor signal); a non-human shape is outside HUMAN_FORM anyway
        if I["morphology"]["class"] in HUMAN_FORM and (rule_age(d) is None or age_unread):
            flags = [x for x in d["preset"]["content"] if x in ("nudity", "sexual")]
            hits = scan()
            if flags or hits:
                unknown = True
                N("ageUnknown", True, True, v=" ; ".join((flags + [p + " « " + ", ".join(h) + " »" for p, h in hits])[:3]))
                if audience in ("adult", "non-human"):
                    N("ageUnknownAudience", True, v=audience)
        if not unknown and any(x in ("nudity", "sexual") for x in d["preset"]["content"]):
            N("adultContent", v=", ".join(x for x in d["preset"]["content"] if x in ("nudity", "sexual")))
    n_r = len([x for x in d["psyche"] if x["risk"] != "none"])
    if n_r:
        N("risk", n=n_r)
    n_s = len([x for x in d["psyche"] + d["memories"] if x["disclosure"] == "secret"])
    if n_s:
        N("secret", n=n_s)
    if "card" in d and not d["card"]:
        del d["card"]
    if tags_dropped:
        N("tagsDropped", n=len(tags_dropped), ex=", ".join(f"« {x} »" for x in tags_dropped[:5]) + ("…" if len(tags_dropped) > 5 else ""))
    return d, notes


def _T(lang, s):
    return {lang: s}


# M6 (lot 5): the card's creator note in the character's language (six languages; English otherwise) — = cofdraft.js CREATOR_NOTE
CREATOR_NOTE = {"fr": "Brouillon écrit avec un modèle de langage dans le builder COF{gen}, à relire par son auteur. Brouillon COF {v}.", "en": "Draft written with a language model in the COF builder{gen}, to be reviewed by its author. COF draft {v}.", "de": "Entwurf, mit einem Sprachmodell im COF-Builder geschrieben{gen}, von seinem Autor zu prüfen. COF-Entwurf {v}.", "es": "Borrador escrito con un modelo de lenguaje en el builder de COF{gen}, para que su autor lo revise. Borrador COF {v}.", "zh": "由语言模型在 COF builder 中撰写的草稿{gen}，需由作者审阅。COF 草稿 {v}。", "ja": "COF builder で言語モデルが書いた下書き{gen}。作者による確認が必要です。COF 下書き {v}。"}


def _card(d):
    c, I = d.get("card") or {}, d["identity"]
    g = d.get("generated") or {}
    gen = f" ({g.get('provider') or '?'} / {g['model']})" if g.get("model") else ""
    return {"spec": "chara_card_v3", "spec_version": "3.0", "data": {
        "name": I["name"], "description": c.get("description") or I.get("summary") or "", "personality": c.get("personality", ""), "scenario": c.get("scenario", ""), "first_mes": c.get("first_mes", ""),
        "mes_example": c.get("mes_example", ""), "creator_notes": (CREATOR_NOTE.get(str(d.get("language") or "")[:2]) or CREATOR_NOTE["en"]).replace("{gen}", gen).replace("{v}", VERSION),
        "system_prompt": "", "post_history_instructions": "", "alternate_greetings": c.get("alternate_greetings", []), "tags": c.get("tags") or I.get("tags") or [],
        "creator": d["rights"].get("creator", ""), "character_version": "1.0.0", "extensions": {}, "group_only_greetings": []}}


def _mem_node(n, lang):
    o = {"gist": _T(lang, n["gist"]), "nature": ["experienced"]}
    w = n.get("when") or {}
    ww = {}
    if n["kind"] == "period":
        if w.get("from_age") is not None or w.get("age") is not None:
            ww["from"] = {"age": {"value": w["from_age"] if w.get("from_age") is not None else w["age"], "unit": "years"}}
        if w.get("to_age") is not None:
            ww["to"] = {"age": {"value": w["to_age"], "unit": "years"}}
    else:
        if w.get("age") is not None:
            ww["age"] = {"value": w["age"], "unit": "years"}
        if w.get("date"):
            ww["date"] = w["date"]
    if w.get("label"):
        ww["label"] = _T(lang, w["label"])
    if ww:
        o["when"] = ww
    if n.get("where"):
        o["where"] = {"label": _T(lang, n["where"])}
    if n.get("who"):
        o["who"] = [dict({"label": _T(lang, x["label"])}, **({"real": True} if x.get("real") else {})) for x in n["who"]]
    if n.get("felt_then"):
        f, ft = {}, n["felt_then"]
        if ft.get("value"):
            f["category"] = {"set": "everyday", "value": ft["value"]}
        pad = {k: ft[k] for k in ("pleasure", "arousal") if ft.get(k) is not None}
        if pad:
            f["pad"] = pad
        if f:
            o["felt_then"] = f
    if n.get("salience") is not None:
        o["salience"] = n["salience"]
    o["fidelity"] = "clear"
    ln = [{"to": l["to"], "type": l["type"]} for l in n.get("links", []) if l["to"].startswith("memories/") and l["type"] in MEM_LINKS]
    if ln:
        o["links"] = ln
    if n.get("tags"):
        o["tags"] = n["tags"]
    o["origin"], o["visibility"], o["disclosure"] = "authored", n.get("visibility") or "canon", n.get("disclosure") or "open"
    return o


def _psy_node(n, lang):
    o = {"gist": _T(lang, n["gist"]), "strength": n["strength"], "stability": n["stability"]}
    if n.get("risk") and n["risk"] != "none":
        o["risk"] = n["risk"]
    if n.get("since_age") is not None:
        o["since"] = {"age": {"value": n["since_age"], "unit": "years"}}
    if n.get("valence") is not None:
        o["valence"] = n["valence"]
    if n["kind"] == "stance" and n.get("about"):
        ab = n["about"]
        o["about"] = {"user": True} if ab == "user" else {"node": ab} if re.match(r"^(memories|psyche)/[a-z0-9][a-z0-9.-]*$", ab) else {"label": _T(lang, ab)}
    o["origin"], o["visibility"], o["disclosure"] = "authored", n.get("visibility") or "canon", n.get("disclosure") or "open"
    ln = [{"to": l["to"], "type": l["type"]} for l in n.get("links", []) if l["type"] in PSY_LINKS]
    if ln:
        o["links"] = ln
    if n.get("tags"):
        o["tags"] = n["tags"]
    return o


def _json(o) -> bytes:
    return (json.dumps(o, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def to_cof(d: dict, *, now: str, id: str, voice: dict | None = None, generator: str | None = None) -> tuple[dict, dict]:
    """(manifest, {path: bytes}) — the same as COFDRAFT.toCof without media."""
    I, lang = d["identity"], d["language"]
    files: dict = {}
    elements, slots = {}, {}
    age = {"value": I["age"]["value"], "unit": "years", "basis": I["age"].get("basis") or "canonical"} if I.get("age") else None
    if I.get("age") and I["age"].get("adult"):
        from .agesignals import ageless_age
        age = ageless_age()
    style = d["preset"]["style"]
    files["elements/personality/p1/card.json"] = _json(_card(d))
    elements["personality"] = {"variants": {"p1": {"kind": "card", "label": cap_label(I["name"]), "card": "elements/personality/p1/card.json", "language": lang}}}
    slots["personality"] = ["p1"]
    app = {}
    if d.get("appearance", {}).get("description"):
        app["d1"] = {"kind": "description", "label": fit_name(lambda n: n + " — description", I["name"]), "text": d["appearance"]["description"]}
    if app:
        elements["appearance"] = {"variants": app}
        slots["appearance"] = list(app)
    if d.get("voice") or voice:
        kv, V = (json.loads(json.dumps(voice)) if voice else None), d.get("voice") or {}
        canonical = dict({"gender_presentation": "", "age_perceived": "", "accent": "", "pitch": {"range": ""}, "rate": "", "loudness": "", "timbre": [], "expressivity": ""}, **(kv["canonical"] if kv else {}))
        for k in ("gender_presentation", "age_perceived", "accent", "rate"):
            if V.get(k):
                canonical[k] = V[k]
        if V.get("pitch"):
            canonical["pitch"] = dict(canonical["pitch"], range=V["pitch"])
        if V.get("timbre"):
            canonical["timbre"] = [x.lower() for x in V["timbre"]]
        prof = {"canonical": canonical, "speech_style": dict({"register": "neutral", "fillers": [], "laugh": "", "pauses": "short"}, **(kv["speech_style"] if kv else {}), **({"register": V["register"]} if V.get("register") else {})),
                "emotion_range": kv["emotion_range"] if kv else ["neutral"], "samples": []}
        if V.get("description"):
            prof["prompt_renderings"] = {"generic": V["description"]}
        if kv:
            prof["kit"] = dict(kv["kit"], id=kv["id"])
        files["elements/voice/v1/profile.json"] = _json(prof)
        lbl = fit_name(lambda n: voice_label(n, canonical, lang, (kv["label"].get(lang) or kv["label"]["en"]) if kv and kv.get("label") else "", bool(d.get("voice"))), I["name"])
        elements["voice"] = {"variants": {"v1": {"kind": "described", "label": lbl, "language": d["preset"]["language"] or lang, "profile": "elements/voice/v1/profile.json"}}}
        slots["voice"] = ["v1"]
    if d["memories"]:
        V = {}
        for n in d["memories"]:
            p = f"elements/memories/{n['id']}/memory.json"
            files[p] = _json(_mem_node(n, lang))
            V[n["id"]] = {"kind": n["kind"], "label": n.get("label") or n["gist"][:60], "memory": p, "identity": "id1"}
        elements["memories"] = {"variants": V}
        slots["memories"] = list(V)
    if d["psyche"]:
        V = {}
        for n in d["psyche"]:
            p = f"elements/psyche/{n['id']}/psyche-node.json"
            files[p] = _json(_psy_node(n, lang))
            V[n["id"]] = {"kind": n["kind"], "label": n.get("label") or n["gist"][:60], "node": p, "identity": "id1", "strength": n["strength"]}
        elements["psyche"] = {"variants": V}
        slots["psyche"] = list(V)
    rec = {"name": I["name"]}
    for k in ("given_name", "family_name", "nickname"):
        if I.get(k):
            rec[k] = I[k]
    if I.get("summary"):
        rec["summary"] = I["summary"]
    rec["fictional"] = I["fictional"]
    rec["morphology"] = dict({"class": I["morphology"]["class"]}, **({"species": I["morphology"]["species"]} if I["morphology"].get("species") else {}))
    if I.get("gender") and I["gender"] != "unspecified":
        rec["gender"] = "non-binary" if I["gender"] == "nonbinary" else I["gender"]   # the draft says « nonbinary », the 1.1 identity schema « non-binary »
    rec["language"] = lang
    preset = {"label": d["preset"]["label"], "identity": "id1", "slots": slots, "style": style}
    if age:
        preset["age_override"] = age
    # the apparent age reaches the file even when no image carries it (= cofdraft.js; regression check, BC-02): the preset's
    # age, basis « apparent », when there is no canonical age or the apparent one is lower (the hard rules use the lower)
    shown = I.get("apparent_age") if isinstance(I.get("apparent_age"), (int, float)) else (I["age"]["value"] if I.get("age") and I["age"].get("basis") == "apparent" else None)
    if shown is not None and (not age or shown < age["value"]):
        preset["age_override"] = {"value": shown, "unit": "years", "basis": "apparent"}
    prompts = {}
    if d["preset"].get("scene"):
        prompts["scene"] = _T(d["preset"]["language"], d["preset"]["scene"])
    if d.get("card", {}).get("first_mes"):
        prompts["greeting"] = _T(d["preset"]["language"], d["card"]["first_mes"])
    if prompts:
        preset["prompts"] = prompts
    content = list(d["preset"]["content"])
    for n in d["psyche"]:
        t = {"inappropriate": "psyche-inappropriate", "dangerous": "psyche-dangerous"}.get(n["risk"])
        if t and t not in content:
            content.append(t)
    manual = []
    for x in ["ai-generated"] + I.get("tags", []):
        if x not in manual:
            manual.append(x)
    perms = {k: d["rights"][k] for k, _ in PERMS}
    cof = "1.2" if d["psyche"] else "1.1" if (d["memories"] or "prompts" in preset or any(rec.get(k) is not None for k in ("gender", "gender_label", "relations", "given_name", "family_name", "nicknames")) or rec.get("language")) else "1.0"   # R2 (lot 15): the validator's 1.1 list
    g = d.get("generated") or {}
    langs = []
    for x in (lang, d["preset"]["language"]):
        if x not in langs:
            langs.append(x)
    manifest = {"cof": cof, "id": id, "name": I["name"], **({"nickname": I["nickname"]} if I.get("nickname") else {}), **({"summary": I["summary"]} if I.get("summary") else {}),
                "fictional": I["fictional"], "morphology": rec["morphology"], "languages": langs, "identities": {"id1": rec}, "default_identity": "id1",
                "tags": {"auto": [], "manual": manual[:30], "content": content or ["none"],
                         "ip": {"original": True, "franchise": None, "based_on": None} if I["ip"]["original"] else {"original": False, "franchise": I["ip"]["franchise"], "based_on": I["ip"]["based_on"]}},
                "elements": elements, "presets": {"default": preset}, "default_preset": "default",
                "priorities": {"visual": ["identity_weights", "images", "avatar", "descriptive"], "voice": ["samples", "described"], "by_target": {"game-3d": {"visual": ["avatar", "images", "identity_weights", "descriptive"]}, "chat-text": {"visual": ["descriptive", "images"]}, "video-realtime": {"visual": ["avatar", "images", "identity_weights", "descriptive"]}}},
                "mapping_vocabularies": {}, "assets": [], "size_class": "lite", "container": {"aligned": 0, "executableContent": "none"},
                "rights": {"permissions": perms, "consent": None},
                "provenance": {"created": now, "modified": now, "generator": generator or "cof-draft/" + VERSION, "source": [f"model:{g.get('provider') or '?'}/{g['model']} ({g.get('mode') or 'draft'})"] if g.get("model") else [], "c2pa": None, "signatures": []},
                "metadata": {"@context": {"dc": "http://purl.org/dc/elements/1.1/"}, "dc:creator": [d["rights"].get("creator", "")]}, "extensions": {}}
    for e in (manifest.get("elements") or {}).values():            # R2 (lot 15): whatever composed it, no label above the schema's limit
        for v in ((e or {}).get("variants") or {}).values():
            if isinstance(v, dict) and isinstance(v.get("label"), str) and len(v["label"]) > LABEL_MAX:
                v["label"] = cap_label(v["label"])
    for p_ in (manifest.get("presets") or {}).values():
        if isinstance(p_, dict) and isinstance(p_.get("label"), str) and len(p_["label"]) > LABEL_MAX:
            p_["label"] = cap_label(p_["label"])
    return manifest, files


def build(draft_path, out_dir, *, audience: str = "", now: str | None = None, id: str | None = None, adult_confirmed: bool = False) -> tuple[Path, list]:
    from datetime import datetime, timezone
    import os
    raw = json.loads(Path(draft_path).read_text("utf-8"))
    d, notes = normalize(raw, audience, adult_confirmed)
    if not d["identity"]["name"]:
        raise ValueError("the draft has no identity.name")
    blocked = [n["msg"] for n in notes if n.get("block")]
    if blocked:                                            # a hard rule the draft breaks: no folder, never overridable
        raise ValueError("the draft cannot be built:\n  " + "\n  ".join(blocked))
    now = now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not id:
        alpha = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
        t, s = int(datetime.now(timezone.utc).timestamp() * 1000), ""
        for _ in range(10):
            s = alpha[t % 32] + s
            t //= 32
        id = s + "".join(alpha[b % 32] for b in os.urandom(16))
    manifest, files = to_cof(d, now=now, id=id, generator="cof-cli (cof draft build)")
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "manifest.json").write_bytes(_json(manifest))
    for p, b in files.items():
        f = out / p
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b)
    return out, notes
