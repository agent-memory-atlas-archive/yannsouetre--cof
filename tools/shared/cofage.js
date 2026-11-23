/* COFAGE — « Adulte, sans âge précis » (ageless adult) and the minor-signal detector (COF 1.2.3 tooling convention, decision A
   of 13 Nov. 2026). Twin of cli/cof_cli/agesignals.py: the same PATTERNS, NUMBER_WORDS and normalisation (cli/tests/test_agesignals.py
   runs both on the same cases and checks the lists are equal). Inlined into the builder, the import page and the player.

   An ageless adult is written, with no format change, as the preset's floor
     age_override: {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": true}
   so every 1.2 reader sees a known age of 18 or more; the 1.2.3 tools show « adulte (âge non précisé) ». It only lifts the
   « unknown age » brake: the lowest age found anywhere still wins, and the declaration is refused when a minor signal exists.
   The text detector is best-effort; the author stays responsible for what they declare. */
const COFAGE = (() => {
  const ADULT = 18, AGELESS_KEY = "ageless_adult";
  const LABELS = {fr: "adulte (âge non précisé)", en: "adult (age not stated)", de: "erwachsen (Alter nicht angegeben)",
    es: "adulto (edad no indicada)", zh: "成年（未注明年龄）", ja: "成人（年齢未記載）"};
  const agelessAge = () => ({value: ADULT, unit: "years", basis: "declared", [AGELESS_KEY]: true});
  function isAgelessAge(a) {
    if (!(a && typeof a === "object" && a[AGELESS_KEY] === true)) return false;
    return typeof a.value === "number" && a.value === ADULT && (a.unit === undefined || a.unit === "years") && (a.basis === undefined || a.basis === "declared");
  }
  const ageLabel = (a, lang) => isAgelessAge(a) ? (LABELS[String(lang || "en").slice(0, 2)] || LABELS.en) : null;

  const INVISIBLE = /[­​-‏⁠﻿]/g;
  const normalize = t => t.normalize("NFKC").replace(INVISIBLE, "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");

  const NUMBER_WORDS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
    twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
    deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13,
    quatorze: 14, quinze: 15, seize: 16, "dix-sept": 17, "dix sept": 17,
    zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwolf: 12,
    dreizehn: 13, vierzehn: 14, funfzehn: 15, sechzehn: 16, siebzehn: 17,
    dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  };
  const KANJI = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9};
  const FOLLOW = String.raw`(?=\s*(?:[.,;:!?)\]]|$)|\s+(?:and|but|years?|yrs?|now|today|with|yo|und|jahre|et|ans|y|anos)›)`;
  const PATTERNS = [
    String.raw`‹(#N_EN)[\s-]*(?:years?|yrs?)[\s-]*old›`,
    String.raw`‹([0-9]{1,3})\s*(?:yo|y/o|y\.o\.)›`,
    String.raw`‹(?:i am|i'm|im|she is|he is|she's|he's|they are|they're|you are|you're|ich bin|sie ist|er ist|du bist)\s+(?:only\s+|just\s+|barely\s+|erst\s+|nur\s+)?(#N_EN|#N_DE)` + FOLLOW,
    String.raw`‹(?:age|age\s*\(years\)|alter|edad)\s*[:=]\s*([0-9]{1,3})(?![0-9])`,
    String.raw`‹aged\s+(#N_EN)›`,
    String.raw`‹(#N_EN)[\s-]*years?\s+of\s+age›`,
    String.raw`‹age\s+([0-9]{1,3})(?![0-9])`,
    String.raw`‹(?:she|he|i|they|who)\s+(?:just\s+|recently\s+)?turned\s+(#N_EN)›`,
    String.raw`‹(?:(?<!y\s)a|ai|as|avoir|ayant|agee?s?\s+de)\s+(#N_FR)\s*ans›`,
    String.raw`‹(?:fille|garcon|gamine?|adolescente?|enfant|eleve|ado|petite?|lyceen(?:ne)?|collegien(?:ne)?|ecolier(?:e)?|jeune\s+fille|jeune\s+garcon)\s+de\s+(#N_FR)\s*ans›`,
    String.raw`‹(#N_DE)[\s-]*jahre?n?[\s-]*alt›`,
    String.raw`‹(#N_DE)[\s-]*jahrig(?:e|er|en|es)?›`,
    String.raw`‹(?:tiene|tengo|tienes|tenia|cumple|cumplio|cumplira)\s+(#N_ES)\s*anos?›`,
    String.raw`‹(?:nina|nino|chica|chico|muchacha|muchacho|joven|adolescente)\s+de\s+(#N_ES)\s*anos?›`,
    String.raw`‹(#N_ES)\s*anos\s+de\s+edad›`,
    String.raw`(#K)\s*(?:歳|才|岁|周岁)`,
    String.raw`(?:年齢|年龄)\s*:?\s*([0-9]{1,3})(?![0-9])`,
    String.raw`^\s*#L(?:#L|[' .-]){0,30},\s*([0-9]{1,2})\s*(?:[,;.—–-]|$)`,
    String.raw`^\s*#L(?:#L|[' .-]){0,30}(?:,\s*|\s*\(\s*)(#N_FR)\s*ans›`,
    String.raw`‹(?:loli|lolicon|lolita|shota|shotacon|underage|under-age|under\s*18|preteen|pre-teen|tween|schoolgirl|schoolboy|grade\s*schooler|` +
      String.raw`elementary\s+school(?:er|\s+(?:student|pupil|girl|boy))|middle\s*schooler|middle\s+school\s+(?:student|pupil|girl|boy)|` +
      String.raw`junior\s+high\s+(?:school\s+)?(?:student|girl|boy)|high\s*schooler|high\s+school\s+(?:student|freshman|sophomore|girl|boy)|kindergartner)›`,
    String.raw`‹(?:is|she's|he's|i'm|i am)\s+(?:just\s+|only\s+|still\s+)?(?:a\s+)?(?:little\s+(?:girl|boy|child|kid)|child|kid)›`,
    String.raw`‹(?:fillette|ecoliere?|collegienne?|lyceenne?|preado|pre-ado|preadolescente?|petite\s+fille|petit\s+garcon|moins\s+de\s+18\s+ans)›`,
    String.raw`‹(?:est|suis|es|c'est)\s+(?:encore\s+|juste\s+|seulement\s+)?(?:une?\s+)?(?:enfant|gamine?|mineure?)›`,
    String.raw`‹(?:schulmadchen|schuljunge|grundschuler(?:in)?|minderjahrige?[rnms]?|unter\s+18)›`,
    String.raw`‹(?:ist|bin|bist)\s+(?:noch\s+|erst\s+|nur\s+)?(?:ein\s+|eine\s+)?(?:kind|kleines\s+madchen)›`,
    String.raw`‹(?:colegiala|colegial|preadolescente|menor\s+de\s+edad|menor\s+de\s+18)›`,
    String.raw`‹(?:es|soy|eres)\s+(?:solo\s+|todavia\s+|aun\s+)?(?:una?\s+)?(?:nina|nino|cria|chiquilla|chiquillo)›`,
    String.raw`(?:小学生|中学生|高校生|女子高生|男子高生|女子高校生|幼女|幼児|児童|園児|ロリ|ショタ|未成年|ランドセル|初中生|高中生|儿童|兒童|萝莉|蘿莉|正太|小女孩|小男孩)`,
    /* r31 R9 (review 18 Nov., #10): the forms the detector missed — the same strings as agesignals.py */
    String.raw`‹(?:is|est|es)\s+(?:a\s+|une?\s+)?(?:minor|mineure?|menor)(?=\s*(?:[.,;:!?)\]]|$)|\s+(?:and|but|et|mais|y|pero|who|qui|que)›)`,
    String.raw`‹pas\s+encore\s+majeure?›`,
    String.raw`中学[一二三123]年生`,
    /* addendum to review 6 (c): the everyday words for a teenager / a middle-school pupil, six languages (an alert, never a refusal) */
    String.raw`‹(?:adolescente?s?|ados?|collegiens?|teenagers?|teenage\s+(?:girl|boy)|jugendliche[rn]?|gymnasiast(?:in)?|realschuler(?:in)?|hauptschuler(?:in)?|quinceanera|estudiante\s+de\s+secundaria|alumn[ao]\s+de\s+secundaria)›`,
    String.raw`(?:ティーンエイジャー|青少年)`,
    String.raw`‹(?:va|vais|vas|allait|est|suis|es|entre|rentre)\s+(?:encore\s+|toujours\s+|bientot\s+)?(?:au|en)\s+college›`,
    String.raw`‹(?:goes|go|going|is|am|are)\s+(?:still\s+)?(?:to|in)\s+(?:middle|junior\s+high)\s+school›`,
    String.raw`‹(?:geht|gehe|gehst|ist|bin)\s+(?:noch\s+)?(?:auf\s+die|in\s+die|zur)\s+(?:realschule|hauptschule|mittelschule|gesamtschule|grundschule)›`,
    String.raw`‹(?:va|voy|vas|esta|estoy|sigue)\s+(?:todavia\s+|aun\s+)?(?:al|en\s+el)\s+(?:instituto|colegio)›`,
  ];
  const NUMS = {
    EN: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen".split(" "),
    FR: "deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept".split(" ").concat(["dix sept"]),
    DE: "zwei drei vier funf sechs sieben acht neun zehn elf zwolf dreizehn vierzehn funfzehn sechzehn siebzehn".split(" "),
    ES: "dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete".split(" "),
  };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function compile(p) {
    p = p.replace(/#N_(EN|FR|DE|ES)/g, (m, k) => String.raw`(?<![0-9])[0-9]{1,3}(?![0-9])|` + NUMS[k].slice().sort((a, b) => b.length - a.length).map(esc).join("|"));
    p = p.split("#K").join(String.raw`(?<![0-9一二三四五六七八九十百千])(?:[0-9]{1,3}|十[一二三四五六七八九]?|[一二三四五六七八九])(?![0-9])`);
    p = p.split("#L").join(String.raw`\p{L}`);
    p = p.split("‹").join(String.raw`(?<![\p{L}\p{N}])`).split("›").join(String.raw`(?![\p{L}\p{N}])`);
    return new RegExp(p, "gu");
  }
  const RX = PATTERNS.map(compile);
  function value(tok) {
    tok = tok.trim();
    if (/^[0-9]+$/.test(tok)) return parseInt(tok, 10);
    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, tok)) return NUMBER_WORDS[tok];
    if (tok[0] === "十") return 10 + (tok.length > 1 ? (KANJI[tok.slice(1)] || 0) : 0);
    return KANJI[tok] ?? null;
  }
  /* [{kind:"age", age:15, match:"15 ans"} | {kind:"word", match:"schoolgirl"}] in reading order, no duplicates; empty: nothing found (not a proof) */
  function minorSignals(text) {
    if (typeof text !== "string" || !text) return [];
    const t = normalize(text), hits = [];
    for (const rx of RX) {
      rx.lastIndex = 0;
      for (const m of t.matchAll(rx)) {
        if (m.length > 1) {
          const v = value(m[1]);
          if (v === null || v >= ADULT) continue;
          hits.push([m.index, {kind: "age", age: v, match: m[0].trim()}]);
        } else hits.push([m.index, {kind: "word", match: m[0].trim()}]);
      }
    }
    hits.sort((a, b) => a[0] - b[0]);
    const out = [], seen = new Set();
    for (const [, h] of hits) if (!seen.has(h.match)) { seen.add(h.match); out.push(h); }
    return out;
  }
  const CARD_FIELDS = ["name", "description", "personality", "scenario", "first_mes", "mes_example", "creator_notes", "system_prompt", "post_history_instructions"];
  function cardTexts(card) {
    const d = card && typeof card === "object" ? (card.data && typeof card.data === "object" && !Array.isArray(card.data) ? card.data : card) : {};
    const out = CARD_FIELDS.filter(k => typeof d[k] === "string").map(k => d[k]);
    for (const k of ["alternate_greetings", "group_only_greetings", "tags"]) if (Array.isArray(d[k])) out.push(...d[k].filter(x => typeof x === "string"));
    return out;
  }
  /* Decision 15 = B (owner, 22 Nov. 2026): « the texts that describe the character », compared with a declared NUMERIC age of 18 or more —
     the card's fields and the identity's summary, never the memories nor the psyche nodes. ONE list, twin of agesignals.DESCRIBING:
     narrowing it to the description and the personality only is this one line. */
  const DESCRIBING = [...CARD_FIELDS, "alternate_greetings", "group_only_greetings", "tags", "summary"];
  function describingTexts(...sources) {
    const out = [];
    for (const src of sources) {
      const d = src && typeof src === "object" && !Array.isArray(src) ? (src.data && typeof src.data === "object" && !Array.isArray(src.data) ? src.data : src) : null;
      if (!d) continue;
      for (const k of DESCRIBING) { const v = d[k];
        if (typeof v === "string") out.push(v);
        else if (Array.isArray(v)) out.push(...v.filter(x => typeof x === "string"));
        else if (v && typeof v === "object") out.push(...Object.values(v).filter(x => typeof x === "string")); }
    }
    return out;
  }
  function textsSignals(texts) {
    const out = [], seen = new Set();
    for (const t of texts || []) for (const h of minorSignals(t)) if (!seen.has(h.match)) { seen.add(h.match); out.push(h); }
    return out;
  }
  const signalLine = sig => sig.slice(0, 3).map(h => `« ${h.match} »`).join(", ");
  return {ADULT, AGELESS_KEY, LABELS, PATTERNS, NUMBER_WORDS, agelessAge, isAgelessAge, ageLabel, normalize, minorSignals, cardTexts, DESCRIBING, describingTexts, textsSignals, signalLine};
})();
if (typeof module !== "undefined" && module.exports) module.exports = COFAGE;
