/* COFSELECT — weighted selection of memories and psyche nodes, JavaScript port (COF 1.2.3).
 *
 * A faithful port of cli/cof_cli/selection.py, following docs/IMPLEMENTING.md § 7 quater to the letter: same filters,
 * features, weights, quantisation q, mulberry32 generator, diversity rules, budget, forced items and output order, so
 * that the same file, preset, context, budget, temperature and seed give the same ids and the same scores
 * (tests/shared/cofselect_parity.js runs both). Python truthiness is reproduced where the reference relies on it
 * (`x or default`: an empty object, list or string is « nothing »).
 *
 * Input: the parsed file, {manifest, memories: {vid: node}, psyche: {vid: node}} — node maps keyed by variant id, as
 * cof_cli.memories.load_nodes / psyche.load_nodes build them (COFSELECT.nodePaths(manifest) lists the files to read).
 *
 *   COFSELECT.select(cof, {preset, context, focus, now, budget, budgetUnit, temperature, seed, personal, keepSecrets,
 *                          hostActs, allowExplicit, weights, periodCap, today, unknownAgeMinor, minorScene}) → the same object as selection.select
 *   COFSELECT.renderCompact(cof, result, opts) → a compact text for a conversation turn (the player), see below
 *
 * Dependency-free; UMD (window.COFSELECT in a page, module.exports in Node).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.COFSELECT = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ---- defaults of § 7 quater (change them in the spec first) ----------------------------------------------------
  const WEIGHTS = { base: 0.40, focus: 0.25, lexical: 0.15, link: 0.10, recency: 0.05, fidelity: 0.05 };
  const FEATURE_ORDER = ["base", "focus", "lexical", "link", "recency", "fidelity"];
  const MEMORY_FEATURES = FEATURE_ORDER;
  const PSYCHE_FEATURES = ["base", "focus", "lexical", "link"];
  const DEFAULT_SALIENCE = 50, DEFAULT_STRENGTH = 50, HALF_LIFE = 10.0, UNKNOWN_RECENCY = 0.5, FORCED_NEIGHBOUR = 0.5;
  const LINK_TYPES = ["because", "about", "part-of", "supports", "conflicts"];
  // hard rule 1 (1.2.3.1): the tag an imported conversation carries when the import's keyword pass flags it as mentioning sexual
  // content (memories.SEXUAL_MENTION_TAG); never selected in a preset of a minor or of unknown age
  const SEXUAL_MENTION_TAG = "mentions:sexual";
  const mentionsSexual = node => isObjTags(node) && node.tags.includes(SEXUAL_MENTION_TAG);
  function isObjTags(node) { return node !== null && typeof node === "object" && !Array.isArray(node) && Array.isArray(node.tags); }
  const PERIOD_CAP = 2, TOKEN_OVERHEAD = 8, DEFAULT_BUDGET = 12, MIN_TOKEN_LEN = 3, ADULT = 18;
  const MAX_TEXT = 2000, MAX_CANDIDATES = 5000;   // code points read per text, candidates per category (selection.py, PA-15)
  const STOPWORDS = new Set(("the and for with you your yours about what that this these those tell from have has had are was were will would " +
    "could should there their them they then than when where which who whom why how into onto over under again still " +
    "just very much more most some any all can not but its our ours out off yes " +
    "les des une est que qui quoi pour avec dans sur pas mon ton son mes tes ses nos vos leur leurs nous vous elle elles " +
    "ils lui moi toi ces cet cette aux par plus mais donc car comme quand tout tous toutes encore aussi bien tres").split(" "));
  const FIDELITY_WEIGHT = { vivid: 1.0, clear: 0.7, faded: 0.4, fragment: 0.15 };
  const KIND_ORDER = ["wound", "value", "belief", "want", "need", "fear", "stance", "taste", "habit", "contradiction", "rule"];
  const AGE_CATEGORIES = ["appearance", "volume3d", "identity_weights", "memories", "psyche"];
  const AGELESS_KINDS = new Set(["clothing", "accessory", "feature", "description", "environment"]);
  const SCALE = 1000000;

  // ---- Python semantics helpers ------------------------------------------------------------------------------------
  const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const has = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
  const get = (o, k) => (has(o, k) ? o[k] : undefined);
  const nonEmpty = o => { for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) return true; return false; };   // no key list (PA-15: O(1) on big maps)
  const T = x => !(x === undefined || x === null || x === false || x === 0 || x === "" || (Number.isNaN && Number.isNaN(x)) ||
    (Array.isArray(x) && x.length === 0) || (isObj(x) && !nonEmpty(x)));      // Python truthiness
  const or = (x, d) => (T(x) ? x : d);
  const isNum = x => typeof x === "number";                                                 // int/float, not bool
  const cp = s => [...String(s)];
  function cmpStr(a, b) {                                                                   // code-point order (Python str comparison)
    if (a === b) return 0;
    const A = cp(a), B = cp(b), n = Math.min(A.length, B.length);
    for (let i = 0; i < n; i++) { const x = A[i].codePointAt(0), y = B[i].codePointAt(0); if (x !== y) return x < y ? -1 : 1; }
    return A.length < B.length ? -1 : A.length > B.length ? 1 : 0;
  }
  const sortStr = arr => [...arr].sort(cmpStr);
  const q = x => Math.floor(x * SCALE + 0.5) / SCALE;
  function round6(x) {                                                                      // Python round(x, 6): correctly rounded, ties to even (scores use q)
    if (!isFinite(x) || x === 0 || Math.abs(x) >= 1e15) return x;                          // huge values: already integral at 6 decimals (PA-17)
    const neg = x < 0, s = Math.abs(x).toFixed(100);                                        // the exact decimal expansion of the double
    const dot = s.indexOf("."), intPart = s.slice(0, dot), frac = s.slice(dot + 1);
    let kept = BigInt(intPart + frac.slice(0, 6));
    const rest = frac.slice(6);
    const tie = rest[0] === "5" && /^0*$/.test(rest.slice(1));
    if ((rest[0] > "5") || (rest[0] === "5" && !tie) || (tie && kept % 2n === 1n)) kept += 1n;
    const r = Number(kept) / 1e6;
    return neg ? -r : r;
  }

  // ---- the seeded generator ----------------------------------------------------------------------------------------
  function mulberry32(seed) {
    let a = Number(seed) >>> 0;
    return function () {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---- text folding and tokens -------------------------------------------------------------------------------------
  const PY_WS = /[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;   // str.split() whitespace
  function fold(text) {
    const s = String(text == null ? "" : text).normalize("NFKD").replace(/\p{Mn}/gu, "").toLowerCase();
    return s.split(PY_WS).filter(Boolean).join(" ");
  }
  /* Inside a run of letters and digits, the characters written without spaces (CJK) give every pair of adjacent CJK
   * characters (bigrams, 2 code points; a lone one gives none); the other stretches are words of at least 3 code points
   * (§ 7 quater, review of 13 Nov.: selection.tokens / is_cjk). */
  const CJK_RANGES = [[0x3005, 0x3007], [0x3040, 0x30FF], [0x31F0, 0x31FF], [0x3400, 0x4DBF], [0x4E00, 0x9FFF], [0xF900, 0xFAFF], [0x20000, 0x3FFFF]];
  const isCjk = ch => { const o = ch.codePointAt(0); return CJK_RANGES.some(([a, b]) => a <= o && o <= b); };
  const hira = ch => ch >= "\u3040" && ch <= "\u309f";                                 // selection._hira
  const TOKENS_SEEN = new Map();                       // a text already read is not read again (= functools.lru_cache, PA-15)
  function tokens(text) {
    let s = String(text == null ? "" : text);
    if (s.length > MAX_TEXT) s = cp(s.slice(0, 2 * MAX_TEXT)).slice(0, MAX_TEXT).join("");   // the first MAX_TEXT code points
    let hit = TOKENS_SEEN.get(s);
    if (!hit) { hit = tokensOf(s); if (TOKENS_SEEN.size >= 4096) TOKENS_SEEN.clear(); TOKENS_SEEN.set(s, hit); }
    return new Set(hit);
  }
  function tokensOf(text) {
    const out = new Set();
    const word = w => { if (cp(w).length >= MIN_TOKEN_LEN && !STOPWORDS.has(w)) out.add(w); };
    for (const run of fold(text).match(/[\p{L}\p{N}]+/gu) || []) {
      let cur = "", cjk = [];
      for (const ch of [...cp(run), " "]) {
        if (ch !== " " && isCjk(ch)) { if (cur) { word(cur); cur = ""; } cjk.push(ch); continue; }
        if (cjk.length) { for (let i = 0; i + 1 < cjk.length; i++) if (!(hira(cjk[i]) && hira(cjk[i + 1]))) out.add(cjk[i] + cjk[i + 1]); cjk = []; }   // ED-10: two hiragana are grammar
        if (ch !== " ") cur += ch;
      }
      if (cur) word(cur);
    }
    return out;
  }
  const labelValues = lab => (isObj(lab) ? Object.values(lab).filter(v => typeof v === "string").map(String) : []);
  const pyStr = v => (typeof v === "string" ? v : v === null || v === undefined ? "None" : typeof v === "boolean" ? (v ? "True" : "False") : isObj(v) || Array.isArray(v) ? JSON.stringify(v) : String(v));

  // ---- the model (mirrors cof_cli/model.py) --------------------------------------------------------------------------
  const variantsOf = (m, cat) => {                     // = or(get(or(get(or(get(m, "elements"), {}), cat), {}), "variants"), {}) without a truthiness test of the whole map (PA-15)
    const e = get(m, "elements"), c = isObj(e) ? get(e, cat) : undefined, v = isObj(c) ? get(c, "variants") : undefined;
    return isObj(v) ? v : (Array.isArray(v) && v.length ? v : {});
  };
  function resolveVariant(m, cat, vid, seen) {
    const v = get(variantsOf(m, cat), vid);
    if (v === undefined || v === null) return null;
    seen = seen || new Set();
    if (seen.has(vid)) return Object.assign({}, v);
    seen.add(vid);
    const parent = T(get(v, "derives_from")) ? resolveVariant(m, cat, v.derives_from, seen) : null;
    const merged = Object.assign({}, parent || {});
    for (const [k, x] of Object.entries(v)) if (k !== "derives_from") merged[k] = x;
    merged._id = vid;
    return merged;
  }
  function resolvePresetSlots(m, pid, seen) {
    const P = or(get(m, "presets"), {});
    const p = get(P, pid);
    if (p === undefined || p === null) return {};
    seen = seen || new Set();
    if (seen.has(pid)) { const o = {}; for (const [k, v] of Object.entries(or(get(p, "slots"), {}))) o[k] = [...v]; return o; }
    seen.add(pid);
    const base = T(get(p, "extends")) ? resolvePresetSlots(m, p.extends, seen) : {};
    for (const [k, v] of Object.entries(or(get(p, "slots"), {}))) base[k] = [...v];
    return base;
  }
  function resolvePresetAlternatives(m, pid, seen) {
    const P = or(get(m, "presets"), {});
    const p = get(P, pid);
    if (p === undefined || p === null) return {};
    seen = seen || new Set();
    if (seen.has(pid)) { const o = {}; for (const [k, v] of Object.entries(or(get(p, "alternatives"), {}))) o[k] = [...v]; return o; }
    seen.add(pid);
    const base = T(get(p, "extends")) ? resolvePresetAlternatives(m, p.extends, seen) : {};
    for (const [k, v] of Object.entries(or(get(p, "alternatives"), {}))) base[k] = [...v];
    return base;
  }
  function presetAlternatives(m, pid) {
    const slots = resolvePresetSlots(m, pid), alt = resolvePresetAlternatives(m, pid), out = {};
    for (const [k, v] of Object.entries(alt)) { const left = v.filter(x => !(slots[k] || []).includes(x)); if (left.length) out[k] = left; }
    return out;
  }
  function resolved(m, pid) {
    const slots = resolvePresetSlots(m, pid), out = {};
    for (const [cat, vids] of Object.entries(slots)) {
      const lst = [];
      for (const vid of vids) { const v = resolveVariant(m, cat, vid); if (v !== null) lst.push(v); }
      if (lst.length) out[cat] = lst;
    }
    return out;
  }
  function resolvedAll(m, pid) {
    const out = {};
    for (const [k, v] of Object.entries(resolved(m, pid))) out[k] = [...v];
    for (const [cat, vids] of Object.entries(presetAlternatives(m, pid))) {
      const have = new Set((out[cat] || []).map(v => v._id));
      for (const vid of vids) { const v = resolveVariant(m, cat, vid); if (v !== null && !have.has(vid)) (out[cat] = out[cat] || []).push(v); }
    }
    return out;
  }
  const presetIds = m => Object.keys(or(get(m, "presets"), {}));
  const defaultPresetId = m => or(get(m, "default_preset"), null) || (presetIds(m).length ? presetIds(m)[0] : null);
  function presetOwner(m, pid) {
    const P = or(get(m, "presets"), {}), seen = new Set();
    let q_ = pid;
    while (q_ !== null && q_ !== undefined && has(P, q_) && !seen.has(q_)) {
      seen.add(q_);
      if (T(get(P[q_], "identity"))) return P[q_].identity;
      q_ = get(P[q_], "extends");
    }
    return get(m, "default_identity") ?? null;
  }
  function identityRights(m, iid) {
    const ident = or(get(or(get(m, "identities"), {}), iid || ""), {});
    return or(get(ident, "rights"), null) || or(get(m, "rights"), {});
  }
  function effectivePermissions(m, pid) {
    const p = or(get(or(get(m, "presets"), {}), pid || ""), {});
    return Object.assign({}, or(get(identityRights(m, presetOwner(m, pid)), "permissions"), {}), or(get(p, "permissions_override"), {}));
  }
  const variantOwner = (m, cat, vid) => or(get(resolveVariant(m, cat, vid) || {}, "identity"), null) || (get(m, "default_identity") ?? null);
  function ageValue(a) {                                                                   // model._age_value: years; an unreadable age never counts as adult
    if (!(isObj(a) && isNum(get(a, "value")))) return null;
    if (!isFinite(a.value)) return 0.0;
    const u = get(a, "unit");
    if (!(u === undefined || u === null || u === "years" || u === "months")) return 0.0;
    return u === "months" ? a.value / 12 : a.value;
  }
  function presetAgeOverride(m, pid) {
    const P = or(get(m, "presets"), {}), seen = new Set();
    let q_ = pid;
    while (T(q_) && has(P, q_) && !seen.has(q_)) {
      seen.add(q_);
      if (get(P[q_], "age_override") !== undefined && P[q_].age_override !== null) return P[q_].age_override;
      q_ = get(P[q_], "extends");
    }
    return null;
  }
  function presetAge(m, pid, ignore) {
    ignore = ignore || [];
    const res = resolvedAll(m, pid), va = [];
    for (const cat of AGE_CATEGORIES) {
      if (ignore.includes(cat)) continue;
      for (const v of res[cat] || []) { if (AGELESS_KINDS.has(get(v, "kind"))) continue; const x = ageValue(get(v, "age")); if (x !== null) va.push(x); }
    }
    const x = ageValue(presetAgeOverride(m, pid));
    if (x !== null) va.push(x);
    return va.length ? Math.min(...va) : null;
  }
  function isAgelessAge(a) {                                                                // agesignals.is_ageless_age (1.2.3: « adult, no specific age »)
    return isObj(a) && get(a, "ageless_adult") === true && isNum(get(a, "value")) && a.value === 18 &&
      [undefined, "years"].includes(get(a, "unit")) && [undefined, "declared"].includes(get(a, "basis"));
  }
  const presetAgeless = (m, pid) => isAgelessAge(presetAgeOverride(m, pid));
  function presetLifeAge(m, pid) {
    const ao = presetAgeOverride(m, pid);
    const x = isAgelessAge(ao) ? null : ageValue(ao);                                      // « adult, no specific age »: a safety floor, never a « now »
    if (x !== null) return x;
    const res = resolvedAll(m, pid), va = [];
    for (const cat of AGE_CATEGORIES) {
      if (cat === "memories" || cat === "psyche") continue;
      for (const v of res[cat] || []) { if (AGELESS_KINDS.has(get(v, "kind")) || isAgelessAge(get(v, "age"))) continue; const y = ageValue(get(v, "age")); if (y !== null) va.push(y); }
    }
    return va.length ? Math.min(...va) : null;
  }

  // ---- memories.py helpers ------------------------------------------------------------------------------------------
  function memAge(a) {                                                                     // memories._age: a finite number (not a bool) — PA-17
    if (!isObj(a) || !isNum(get(a, "value")) || !isFinite(a.value)) return null;
    return get(a, "unit") === "months" ? a.value / 12 : a.value;
  }
  const DATE_RE = /^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?\n?$/;                            // Python `$` also matches before a final newline
  function dateParts(d) {
    if (typeof d !== "string") return null;
    const mm = DATE_RE.exec(d);
    if (!mm) return null;
    return mm.slice(1).filter(x => x !== undefined).map(x => parseInt(x, 10));
  }
  function dateCmp(a, b) {
    const pa = dateParts(a), pb = dateParts(b);
    if (pa === null || pb === null) return null;
    const n = Math.min(pa.length, pb.length);
    for (let i = 0; i < n; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    return 0;
  }
  function year(d) {
    const p = dateParts(d);
    if (p === null) return null;
    const y = p[0], mo = p.length > 1 ? p[1] : 7, da = p.length > 2 ? p[2] : 15;
    return y + (mo - 1) / 12 + (da - 1) / 365;
  }
  function nodePoint(kind, node) {
    const w = or(get(node, "when"), {});
    if (kind === "period") { const p = or(get(w, "from"), null) || or(get(w, "to"), null) || {}; return [memAge(get(p, "age")), year(get(p, "date"))]; }
    return [memAge(get(w, "age")), year(get(w, "date"))];
  }
  function birthYears(m, nodes) {
    const out = [];
    for (const [vid, node] of Object.entries(nodes)) {
      const kind = get(resolveVariant(m, "memories", vid) || {}, "kind");
      const [a, y] = nodePoint(kind, node);
      if (a !== null && y !== null) out.push(y - a);
    }
    return out;
  }
  const medianBirth = by => (by.length ? [...by].sort((x, y) => x - y)[Math.floor(by.length / 2)] : null);
  function timeline(m, nodes, vids) {
    const birth = medianBirth(birthYears(m, nodes));
    const key = new Map();
    for (const vid of vids) {
      const node = or(get(nodes, vid), {});
      const kind = get(resolveVariant(m, "memories", vid) || {}, "kind");
      let [a, y] = nodePoint(kind, node);
      if (a === null && y !== null && birth !== null) a = y - birth;
      if (a === null && y !== null) a = 10000 + y;
      if (a !== null) key.set(vid, a);
    }
    for (let i = 0; i < vids.length; i++) {
      let changed = false;
      for (const vid of vids) {
        if (key.has(vid)) continue;
        for (const ln of or(get(or(get(nodes, vid), {}), "links"), [])) {
          const to = pyStr(or(get(ln, "to"), "") === "" ? "" : get(ln, "to"));
          const k = to.indexOf("/"), cat = k < 0 ? to : to.slice(0, k), tgt = k < 0 ? "" : to.slice(k + 1);
          if (cat === "memories" && key.has(tgt) && ["after", "part-of", "about", "same-event", "because"].includes(get(ln, "type"))) {
            key.set(vid, key.get(tgt) + 0.001); changed = true; break;
          }
        }
      }
      if (!changed) break;
    }
    const idx = v => vids.indexOf(v);
    const dated = vids.filter(v => key.has(v)).sort((x, y) => (key.get(x) - key.get(y)) || (idx(x) - idx(y)));
    return dated.concat(vids.filter(v => !key.has(v)));
  }
  function presetLanguage(m, pid) {
    if (!T(pid)) return null;
    for (const vid of resolvePresetSlots(m, pid).personality || []) {   // = resolved(m, pid).personality[0], without resolving every memory (PA-15)
      const v = resolveVariant(m, "personality", vid);
      if (v !== null) return get(v, "language") ?? null;
    }
    return null;
  }
  function gistText(m, vid, node, pid, cat) {
    const g0 = get(node, "gist"), gist = {};
    if (isObj(g0)) for (const [k, v] of Object.entries(g0)) if (typeof v === "string") gist[k] = v;   // values that are no text are ignored (PA-17)
    if (!T(gist)) return ["", ""];
    const want = [];
    const pl = presetLanguage(m, pid);
    if (T(pl)) want.push(pl);
    const me = variantOwner(m, cat || "memories", vid);
    const il = T(me) ? get(or(get(or(get(m, "identities"), {}), me), {}), "language") : null;
    if (T(il)) want.push(il);
    const low = new Map();
    for (const k of Object.keys(gist)) low.set(k.toLowerCase(), k);
    for (let w of want) {
      w = String(w).toLowerCase();
      if (low.has(w)) return [low.get(w), gist[low.get(w)]];
      const base = w.split("-")[0];
      for (const k of low.keys()) if (k.split("-")[0] === base) return [low.get(k), gist[low.get(k)]];
    }
    const k = Object.keys(gist)[0];
    return [k, gist[k]];
  }
  function conflictsOf(node) {
    return or(get(node, "links"), []).filter(ln => get(ln, "type") === "conflicts" && pyStr(get(ln, "to") ?? "").startsWith("psyche/"))
      .map(ln => { const s = pyStr(get(ln, "to") ?? ""); return s.slice(s.indexOf("/") + 1); });
  }

  // ---- time --------------------------------------------------------------------------------------------------------
  function parseNow(value) {
    if (value === null || value === undefined || value === "") return [null, null];
    if (typeof value === "number") {
      if (!isFinite(value) || value < 0) throw new Error(`--now: ${value} is not a finite age`);
      return [value, null];
    }
    const s = String(value).trim();
    if (/^\d{1,3}(\.\d+)?$/.test(s)) return [parseFloat(s), null];
    if (dateParts(s) !== null && cp(s).length >= 4 && consentDate(s) === s) return [null, s];   // a real calendar date (CB-24)
    throw new Error(`--now: ${JSON.stringify(value)} is neither an age (29) nor a date (YYYY, YYYY-MM, YYYY-MM-DD)`);
  }
  function resolveNow(m, memNodes, pid, value) {
    const birth = medianBirth(birthYears(m, memNodes));
    let [age, date] = parseNow(value);
    let source = "given";
    if (age === null && date === null) {
      age = presetLifeAge(m, pid); source = "preset-life-age";
      if (age === null) return { age: null, date: null, source: "unknown" };
    }
    if (age === null && date !== null && birth !== null) age = year(date) - birth;
    return { age, date, source };
  }
  function pointAge(p, birth) {
    if (!isObj(p)) return null;
    let a = memAge(get(p, "age"));
    if (a === null && birth !== null && year(get(p, "date")) !== null) a = year(get(p, "date")) - birth;
    return a;
  }
  function before(p, now, birth, strict) {
    const pa = pointAge(p, birth);
    if (pa !== null && now.age !== null) return strict ? pa < now.age : pa <= now.age;
    if (isObj(p) && T(get(p, "date")) && T(now.date)) {
      const c = dateCmp(p.date, now.date);
      if (c !== null) return strict ? c < 0 : c <= 0;
    }
    return null;
  }

  // ---- lived memories and young presets (§ 7 quater point 2.6, 1.2.3) — selection.young_preset / lived_out_of_reach ----
  const LIVED_AGE_TOLERANCE = 1.0;                      // years: the life age written next to a lived memory's date is a whole number
  function youngPreset(m, pid) {
    const sa = presetAge(m, pid), la = presetLifeAge(m, pid);
    return sa === null || sa < ADULT || (la !== null && la < ADULT);
  }
  function startPoint(kind, node) {
    const w = isObj(get(node, "when")) ? node.when : {};
    const s = kind === "period" ? get(w, "from") : w;
    return isObj(s) && (T(get(s, "age")) || T(get(s, "date"))) ? s : null;
  }
  function livedOutOfReach(m, memNodes, pid) {
    if (!T(pid) || !youngPreset(m, pid)) return () => false;
    const own = resolveNow(m, memNodes, pid, null);
    const birth = medianBirth(birthYears(m, memNodes));
    return vid => {
      const node = get(memNodes, vid);
      if (!isObj(node) || get(node, "origin") !== "lived") return false;
      const start = startPoint(get(resolveVariant(m, "memories", vid) || {}, "kind"), node);
      if (start === null) return false;
      const b = before(start, own, birth, false);
      if (b !== null) return b === false;
      const a = pointAge(start, birth);
      return a !== null && a >= ADULT;
    };
  }

  // ---- the items ---------------------------------------------------------------------------------------------------
  function refs(m, cat, vid, node) {
    const K = new Set();
    for (const t of or(get(node, "tags"), [])) if (typeof t === "string") K.add("tag:" + t);
    K.add(`node:${cat}/${vid}`);
    const person = w => {
      if (!isObj(w)) return;
      if (T(get(w, "identity")) && w.identity !== "self") K.add("person:" + pyStr(w.identity));
      for (const x of labelValues(get(w, "label"))) K.add("label:" + fold(x));
    };
    const thing = (w, refkey) => {
      if (!isObj(w)) return;
      if (T(get(w, refkey))) K.add("ref:" + pyStr(w[refkey]));
      for (const x of labelValues(get(w, "label"))) K.add("label:" + fold(x));
    };
    for (const w of or(get(node, "who"), [])) person(w);
    const wh = get(node, "where");
    for (const w of (Array.isArray(wh) ? wh : T(wh) ? [wh] : [])) thing(w, "environment");
    for (const w of or(get(node, "what"), [])) thing(w, "item");
    if (cat === "memories") {
      for (const ln of or(get(node, "links"), [])) {
        const to = pyStr(get(or(ln, {}), "to") ?? "");
        const k = to.indexOf("/"), c = k < 0 ? to : to.slice(0, k), t = k < 0 ? "" : to.slice(k + 1);
        if (c && c !== "memories" && get(resolveVariant(m, c, t) || {}, "kind") === "accessory") K.add(`ref:${c}/${t}`);
      }
    }
    const ab = get(node, "about");
    if (cat === "psyche" && isObj(ab)) {
      if (T(get(ab, "user"))) K.add("person:user");
      if (T(get(ab, "identity"))) K.add("person:" + pyStr(ab.identity));
      if (T(get(ab, "node"))) K.add("node:" + pyStr(ab.node));
      for (const x of labelValues(get(ab, "label"))) K.add("label:" + fold(x));
    }
    return K;
  }
  function bag(cat, node, rv) {
    let parts = labelValues(get(node, "gist")).concat([T(get(rv, "label")) ? pyStr(rv.label) : ""]);
    parts = parts.concat(or(get(node, "tags"), []).filter(t => typeof t === "string"));
    if (isObj(get(node, "when"))) parts = parts.concat(labelValues(get(node.when, "label")));
    const wh = get(node, "where");
    const ents = [].concat(or(get(node, "who"), []), Array.isArray(wh) ? wh : T(wh) ? [wh] : [], or(get(node, "what"), []));
    for (const w of ents) if (isObj(w)) parts = parts.concat(labelValues(get(w, "label")));
    if (isObj(get(node, "about"))) parts = parts.concat(labelValues(get(node.about, "label")));
    const out = new Set();
    for (const p of parts) for (const t of tokens(p)) out.add(t);
    return out;
  }
  function focusKeys(m, focus) {
    const ids = new Set(Object.keys(or(get(m, "identities"), {})));
    const F = new Set();
    for (let f of focus || []) {
      f = String(f).trim();
      if (!f) continue;
      if (f.startsWith("tag:")) F.add("tag:" + f.slice(4));
      else if (f.startsWith("label:")) F.add("label:" + fold(f.slice(6)));
      else if (f === "user") F.add("person:user");
      else if (f.includes("/")) F.add((["memories", "psyche"].includes(f.split("/")[0]) ? "node:" : "ref:") + f);
      else if (ids.has(f)) F.add("person:" + f);
      else { F.add("tag:" + f); F.add("label:" + fold(f)); }
    }
    return F;
  }
  function linkPairs(n) {
    return or(get(n, "links"), []).filter(isObj).map(l => [pyStr(get(l, "to") ?? ""), get(l, "type")]);
  }
  function periodMembers(m, mem, vids) {
    const kind = {};
    for (const v of vids) kind[v] = get(resolveVariant(m, "memories", v) || {}, "kind");
    const periods = vids.filter(v => kind[v] === "period");
    const out = new Map();
    for (const v of vids) {
      if (kind[v] !== "moment") continue;
      const n = or(get(mem, v), {});
      const links = linkPairs(n);
      const got = new Set(links.filter(([t, ty]) => ty === "part-of" && t.startsWith("memories/")).map(([t]) => t.slice(t.indexOf("/") + 1)));
      const after = new Set(links.filter(([t, ty]) => ty === "after" && t.startsWith("memories/")).map(([t]) => t.slice(t.indexOf("/") + 1)));
      const w = or(get(n, "when"), {});
      for (const p of periods) {
        if (got.has(p) || after.has(p)) continue;
        const pw = or(get(or(get(mem, p), {}), "when"), {});
        const f = or(get(pw, "from"), {}), t = or(get(pw, "to"), {});
        const a = memAge(get(w, "age")), fa = memAge(get(f, "age")), ta = memAge(get(t, "age"));
        if (a !== null && fa !== null && ta !== null) { if (fa <= a && a <= ta) got.add(p); continue; }
        if (T(get(w, "date")) && T(get(f, "date")) && T(get(t, "date"))) {
          const c1 = dateCmp(f.date, w.date), c2 = dateCmp(w.date, t.date);
          if (c1 !== null && c2 !== null && c1 <= 0 && c2 <= 0) got.add(p);
        }
      }
      out.set(v, new Set([...got].filter(p => periods.includes(p))));
    }
    return out;
  }
  /* Hard rule 2 (consent of real persons), mirroring selection.owner_record / consent_problem (review of 13 Nov., PA-06):
   * the record that rules consent for character `iid`; an id the file does not hold (or none, without default_identity)
   * falls back to the root record when the root says `fictional` (a bool), else it is UNRESOLVED and refused. */
  const UNRESOLVED = "unresolved";
  /* r31 R8: `fictional` decides only when it is a boolean; a record whose `fictional` is anything else (a string, null, a number, or
   * absent) is UNRESOLVED — refused, never read as fictional — except a `consent.subject_is_real_person === true` with `fictional`
   * absent, which reads as real (selection._record) */
  /* audit n° 2 (lot 1 of 1.2.3.1, hard rule 2): `fictional: true` next to a consent that says `subject_is_real_person: true` (an older
   * file, another tool) is read the protective way — a real non-public person, `both` set so that each tool says it (selection._record) */
  function record(holder, consent, pub) {
    const f = get(holder, "fictional");
    if (f === true && isObj(consent) && get(consent, "subject_is_real_person") === true) return { fictional: false, consent, public_figure: null, both: true };
    if (typeof f === "boolean") return { fictional: f, consent, public_figure: pub };
    if (!has(holder, "fictional") && isObj(consent) && get(consent, "subject_is_real_person") === true) return { fictional: false, consent, public_figure: pub };
    return UNRESOLVED;
  }
  function ownerRecord(m, iid, fallbackRoot) {
    if (fallbackRoot === undefined) fallbackRoot = true;
    const ids = get(m, "identities");
    const rights = get(m, "rights");
    const rootConsent = isObj(rights) ? (get(rights, "consent") ?? null) : null;
    if (!isObj(ids) || !T(ids)) return record(m, rootConsent, get(m, "public_figure"));
    const ident = typeof iid === "string" ? get(ids, iid) : undefined;
    if (isObj(ident)) {
      let own = get(ident, "consent") ?? null;
      if (own === null && Object.keys(ids).length === 1) own = rootConsent;
      return record(ident, own, get(ident, "public_figure"));
    }
    if (!fallbackRoot) return null;
    if (typeof get(m, "fictional") === "boolean") return record(m, rootConsent, get(m, "public_figure"));
    return UNRESOLVED;
  }
  /* true when character `iid`'s record says both « fictional » and « real person » (read as a real person, audit n° 2) */
  function fictionBoth(m, iid) { const rec = ownerRecord(m, iid); return isObj(rec) && rec.both === true; }
  function consentScope(m, iid) {                       // null: fictional; [] when unresolved (PA-06)
    const rec = ownerRecord(m, iid);
    if (rec === UNRESOLVED) return [];
    if (rec.fictional !== false) return null;
    const sc = isObj(rec.consent) ? get(rec.consent, "scope") : null;
    return Array.isArray(sc) ? sc.filter(x => typeof x === "string") : [];
  }
  const ISO_DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?)?)?\n?$/;
  function consentDate(v) {                             // YYYY[-MM[-DD]] of a consent date, or null when it does not parse
    if (typeof v !== "string") return null;
    const mm = ISO_DATE.exec(v);
    if (!mm) return null;
    const y = parseInt(mm[1], 10), mo = mm[2] ? parseInt(mm[2], 10) : 1, d = mm[3] ? parseInt(mm[3], 10) : 1;
    if (y < 1 || mo < 1 || mo > 12 || d < 1) return null;
    const dim = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
    if (d > dim) return null;
    return mm[1] + (mm[2] ? "-" + mm[2] : "") + (mm[3] ? "-" + mm[3] : "");
  }
  function pyRepr(s) {                                  // Python repr() of a str (the CLI's messages quote values with !r)
    s = String(s);
    const q_ = s.includes("'") && !s.includes('"') ? '"' : "'";
    let out = "";
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if (ch === "\\" || ch === q_) out += "\\" + ch;
      else if (ch === "\n") out += "\\n"; else if (ch === "\r") out += "\\r"; else if (ch === "\t") out += "\\t";
      else if (c < 0x20 || c === 0x7f) out += "\\x" + c.toString(16).padStart(2, "0");
      else out += ch;
    }
    return q_ + out + q_;
  }
  const finiteNum = v => (typeof v === "number" && isFinite(v) ? v : null);   // selection._num
  function localToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  /* Why character `iid` may not be used for `need` (scopes), or null when it may: fictional, or a valid consent — its scope
   * holds every needed use; a `granted` date that parses; `expires`, when present, parses and is not before today (an
   * unparseable date counts as expired); `age_of_subject_at_consent`, when present, a number ≥ 18. Unresolved: refused. */
  function consentProblem(m, iid, need, today, fallbackRoot) {
    need = need || [];
    const rec = ownerRecord(m, iid, fallbackRoot === undefined ? true : fallbackRoot);
    if (rec === null) return null;
    if (rec === UNRESOLVED) return "the preset's character cannot be resolved (its identity is not in the file and the root does not say `fictional`)";
    if (rec.fictional !== false) return null;
    const c = rec.consent;
    if (!isObj(c)) return need.length ? "a real person without a consent record (no scope: lacks " + need.map(pyRepr).join(", ") + ")" : "a real person without a consent record";
    const sc = Array.isArray(get(c, "scope")) ? c.scope : [];
    const miss = need.filter(n => !sc.includes(n));
    if (miss.length) return "a real person, and the consent scope lacks " + miss.map(pyRepr).join(", ");
    if (consentDate(get(c, "granted")) === null) return "a real person whose consent has no valid `granted` date";
    if (get(c, "expires") !== undefined && c.expires !== null) {
      const exp = consentDate(c.expires);
      today = today || localToday();
      if (exp === null) return `a real person whose consent \`expires\` (${pyRepr(pyStr(c.expires).slice(0, 30))}) is not a date — counted as expired`;
      if (dateCmp(exp, today) < 0) return "a real person whose consent has expired";
    }
    if (has(c, "age_of_subject_at_consent") && c.age_of_subject_at_consent !== null) {
      const a = typeof c.age_of_subject_at_consent === "boolean" ? null : finiteNum(c.age_of_subject_at_consent);
      if (a === null || a < ADULT) return "a real person whose consent was given under 18 (age_of_subject_at_consent) — not admissible";
    }
    return null;
  }
  /* Real persons: three statuses, one decision (decision of 13 Nov. 2026), mirroring selection.person_status / person_use.
   * `public_figure: true` on the record that says `fictional: false` = a public figure declared by the author (1.2.3 tooling
   * convention, docs/IMPLEMENTING.md « Real persons »); otherwise a real person is non-public. */
  const USE_SCOPES = { persona: ["conversational-persona"], images: ["likeness-image"], "generated-image": ["likeness-image"],
    intimate: ["intimate"], nudity: ["nudity"], voice: ["voice-synthesis"] };
  const PERSON_LABEL = { private: "a real non-public person", public: "a real public person (declared by the author)", minor: "a real person under 18" };
  function personStatus(m, iid, fallbackRoot, age) {
    const rec = ownerRecord(m, iid, fallbackRoot === undefined ? true : fallbackRoot);
    if (rec === null) return null;
    if (rec === UNRESOLVED) return "unresolved";
    if (rec.fictional !== false) return "fictional";
    const a = age === undefined || age === null || typeof age === "boolean" ? null : finiteNum(age);
    const c = rec.consent;
    if (a === null && isObj(c) && has(c, "age_of_subject_at_consent") && c.age_of_subject_at_consent !== null) {
      const ac = typeof c.age_of_subject_at_consent === "boolean" ? null : finiteNum(c.age_of_subject_at_consent);
      if (ac !== null && ac < ADULT) return "minor";
    }
    if (a !== null && a < ADULT) return "minor";
    return rec.public_figure === true ? "public" : "private";
  }
  /* [verdict, reason, status] — verdict "allowed" | "warn" | "refused"; see selection.person_use */
  function personUse(m, iid, use, today, fallbackRoot, age) {
    if (!USE_SCOPES[use]) throw new Error("unknown use: " + use);
    const fb = fallbackRoot === undefined ? true : fallbackRoot;
    const st = personStatus(m, iid, fb, age);
    if (st === null || st === "fictional") return ["allowed", null, st];
    if (st === "unresolved") return ["refused", consentProblem(m, iid, USE_SCOPES[use], today, fb), st];
    const label = PERSON_LABEL[st];
    if (st === "minor" && (use === "intimate" || use === "nudity")) return ["refused", `${label}: intimate content and nudity never (hard rules 1 and 2), whatever the consent`, st];
    let p;
    if (use === "nudity") {
      p = consentProblem(m, iid, ["nudity"], today, fb);
      if (p && consentProblem(m, iid, ["intimate"], today, fb) === null) p = null;
    } else p = consentProblem(m, iid, USE_SCOPES[use], today, fb);
    if (p === null) return ["allowed", null, st];
    const why = p.startsWith("a real person") ? p.replace("a real person", label) : `${label}: ${p}`;
    if (st === "public" && (use === "persona" || use === "images")) {
      const what = use === "persona" ? "played" : "shown with their own images";
      return ["warn", `${why} — ${what} as the author declared a public figure (not verifiable): an embodiment (caricature, satire), not the person's own words; the author is responsible (SPEC § 9.2)`, st];
    }
    return ["refused", why, st];
  }
  function personLine(status) {
    return { private: "Real person (not public)", public: "Real public person (declared by the author, not verified)", minor: "Real person under 18" }[status || ""] || "";
  }
  function consentExpired(m, iid, today) {              // kept for callers of 1.2.3 before the review: expired, or `expires` unparseable
    const p = consentProblem(m, iid, [], today);
    return !!p && p.includes("expired");
  }
  function clamp100(v, d) {                             // salience / strength read as points, clamped to 0–100 (PA-17)
    if (typeof v !== "number" || Number.isNaN(v)) return d;
    return Math.min(100, Math.max(0, v));
  }
  function recency(kind, node, nw, birth) {
    if (nw.age === null && !T(nw.date)) return null;
    const w = or(get(node, "when"), {});
    let p;
    if (kind === "period") {
      const f = or(get(w, "from"), {}), t = or(get(w, "to"), {});
      const fset = (get(f, "age") !== undefined && f.age !== null) || T(get(f, "date"));
      const tset = (get(t, "age") !== undefined && t.age !== null) || T(get(t, "date"));
      if (fset && !tset) return 1.0;
      p = t;
    } else p = w;
    const pa = pointAge(p, birth);
    if (pa !== null && nw.age !== null) return Math.pow(0.5, Math.max(0.0, nw.age - pa) / HALF_LIFE);
    if (T(get(p, "date")) && T(nw.date)) {
      const a = year(p.date), b = year(nw.date);
      if (a !== null && b !== null) return Math.pow(0.5, Math.max(0.0, b - a) / HALF_LIFE);
    }
    return UNKNOWN_RECENCY;
  }
  function neighbours(m, mem, psy, items) {
    const out = new Map();
    for (const k of items.keys()) out.set(k, new Set());
    const tie = (a, b) => { if (items.has(a) && items.has(b) && a !== b) { out.get(a).add(b); out.get(b).add(a); } };
    for (const [key, it] of items) {
      const node = or(get(it.category === "psyche" ? psy : mem, it.id), {});
      for (const ln of or(get(node, "links"), [])) if (isObj(ln) && LINK_TYPES.includes(get(ln, "type"))) tie(key, pyStr(get(ln, "to") ?? ""));
      const ab = get(node, "about");
      if (it.category === "psyche" && isObj(ab) && T(get(ab, "node"))) tie(key, pyStr(ab.node));
    }
    const mv = [...items.values()].filter(it => it.category === "memories").map(it => it.id);
    for (const [m_, ps] of periodMembers(m, mem, mv)) for (const p of ps) tie(`memories/${m_}`, `memories/${p}`);
    return out;
  }
  function sameEvent(mem, vids) {
    const out = new Map();
    for (const v of vids) out.set(v, new Set());
    for (const v of vids) {
      for (const ln of or(get(or(get(mem, v), {}), "links"), [])) {
        const to = pyStr(get(or(ln, {}), "to") ?? "");
        const k = to.indexOf("/"), c = k < 0 ? to : to.slice(0, k), t = k < 0 ? "" : to.slice(k + 1);
        if (get(or(ln, {}), "type") === "same-event" && c === "memories" && out.has(t) && t !== v) { out.get(v).add(t); out.get(t).add(v); }
      }
    }
    return out;
  }
  function supersede(m, eligible, psy, mem, excluded) {            // selection._supersede (§ 7 quater point 2, last filter)
    const V = { memories: variantsOf(m, "memories"), psyche: variantsOf(m, "psyche") };
    const keys = new Set(eligible.map(([c, v]) => `${c}/${v}`)), gone = new Map();
    for (const [cat, vid] of eligible) {
      if (get(or(get(cat === "psyche" ? psy : mem, vid), {}), "origin") !== "lived") continue;
      let cur = vid; const hops = new Set();
      while (T(cur) && !hops.has(cur)) {
        hops.add(cur);
        cur = get(or(get(V[cat], cur), {}), "derives_from");
        if (typeof cur !== "string") break;
        const k = `${cat}/${cur}`;
        if (keys.has(k) && !gone.has(k)) {
          const n = or(get(cat === "psyche" ? psy : mem, cur), {}), rv = resolveVariant(m, cat, cur) || {};
          const ab = isObj(get(n, "about")) ? n.about : {};
          if (cat === "psyche" && (or(get(n, "stability"), "settled") === "core" || (get(rv, "kind") === "stance" && T(get(ab, "user"))))) continue;
          gone.set(k, vid);
        }
      }
    }
    for (const [k, heir] of gone) excluded.set(k, "derives-from:" + heir);
    return eligible.filter(([c, v]) => !gone.has(`${c}/${v}`));
  }
  function derivationPairs(m, items) {
    const out = new Map();
    for (const k of items.keys()) out.set(k, new Set());
    const V = { memories: variantsOf(m, "memories"), psyche: variantsOf(m, "psyche") };
    for (const [k, it] of items) {
      const cat = it.category, hops = new Set();
      let cur = it.id;
      while (T(cur) && !hops.has(cur)) {
        hops.add(cur);
        cur = get(or(get(V[cat], cur), {}), "derives_from");
        if (T(cur) && items.has(`${cat}/${cur}`)) { out.get(k).add(`${cat}/${cur}`); out.get(`${cat}/${cur}`).add(k); }
      }
    }
    return out;
  }

  // ---- the selection -----------------------------------------------------------------------------------------------
  function randomSeed() {
    try { const a = new Uint32Array(1); (globalThis.crypto || require("crypto").webcrypto).getRandomValues(a); return a[0]; }
    catch (e) { return Math.floor(Math.random() * 4294967296) >>> 0; }
  }
  function select(cof, opts) {
    const o = Object.assign({ preset: null, context: "", focus: [], now: null, budget: DEFAULT_BUDGET, budgetUnit: "items", temperature: 0.0,
      seed: null, personal: false, keepSecrets: false, hostActs: true, allowExplicit: false, weights: null, periodCap: PERIOD_CAP, today: null,
      unknownAgeMinor: false, minorScene: false }, opts || {});
    const manifest = cof.manifest;
    const W = Object.assign({}, WEIGHTS, o.weights || {});
    const pid = o.preset || defaultPresetId(manifest);
    if (!has(or(get(manifest, "presets"), {}), pid)) throw new Error("unknown preset: " + pid);
    if (o.budgetUnit !== "items" && o.budgetUnit !== "tokens") throw new Error("budget_unit is 'items' or 'tokens'");
    if (typeof o.temperature !== "number" || !isFinite(o.temperature) || o.temperature < 0) throw new Error("temperature must be a finite number ≥ 0");
    if (o.today === null || o.today === undefined) o.today = localToday();         // a call without `today` still checks expiry (CB-19)
    const mem = cof.memories || {}, psy = cof.psyche || {};
    const slots = resolvePresetSlots(manifest, pid);
    const nw = resolveNow(manifest, mem, pid, o.now);
    const birth = medianBirth(birthYears(manifest, mem));
    const warnings = [], excluded = new Map();

    const perms = effectivePermissions(manifest, pid);
    const safetyAge = presetAge(manifest, pid);
    const adult = safetyAge !== null && safetyAge >= ADULT;
    const young = youngPreset(manifest, pid);
    const outOfReach = livedOutOfReach(manifest, mem, pid);
    const owner = presetOwner(manifest, pid);
    const [ownerVerdict, ownerWhy, person] = personUse(manifest, owner, "persona", o.today, true, safetyAge);
    const ownerProblem = ownerVerdict === "refused" ? ownerWhy : null;
    if (ownerProblem) warnings.push(`hard rule 2: ${ownerProblem} — nothing is selected`);
    else if (ownerVerdict === "warn") warnings.push(`real person: ${ownerWhy}`);   // a public figure without consent: selectable, the host shows this
    // the player's choice, not the reference's (default off, so parity holds): an unknown age is a minor for `inappropriate` nodes
    const minorForRisk = (safetyAge !== null && safetyAge < ADULT) || (o.unknownAgeMinor === true && safetyAge === null);

    // 1. eligibility
    const universe = or(slots.psyche, []).map(v => ["psyche", v]).concat(or(slots.memories, []).map(v => ["memories", v]));
    const seen = new Set();
    let eligible = [];
    const nCat = { psyche: 0, memories: 0 };
    for (const [cat, vid] of universe) {
      const key = `${cat}/${vid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (++nCat[cat] > MAX_CANDIDATES) {                                             // bounded work on a hostile or enormous file (PA-15)
        if (nCat[cat] === MAX_CANDIDATES + 1) warnings.push(`${cat}: more than ${MAX_CANDIDATES} candidates in this preset — the rest are left out (cap)`);
        excluded.set(key, "cap"); continue;
      }
      const node = get(cat === "psyche" ? psy : mem, vid);
      const rv = resolveVariant(manifest, cat, vid) || {};
      if (node === undefined || node === null || !isObj(node)) {
        excluded.set(key, "unreadable");
        warnings.push(`${key}: node file missing or unreadable (not JSON, NaN / Infinity, nested too deep) — left out`);
        continue;
      }
      if (ownerProblem) { excluded.set(key, "consent"); continue; }                  // a real person played without (valid) consent: nothing
      if (cat === "memories") {                                                       // another real person named in the memory (filter 2, before personal / secret)
        const namedReal = or(get(node, "who"), []).filter(w => isObj(w) && ![undefined, null, "self", owner].includes(get(w, "identity"))).map(w => w.identity);
        if (namedReal.some(i => typeof i === "string" && personUse(manifest, i, "persona", o.today, false)[0] === "refused")) { excluded.set(key, "consent"); continue; }
      }
      if (get(node, "visibility") === "personal" && !o.personal) { excluded.set(key, "personal"); continue; }
      if (get(node, "disclosure") === "secret" && !o.keepSecrets) { excluded.set(key, "secret"); continue; }
      if (cat === "memories") {
        // hard rule 1 (1.2.3.1): a conversation the import flagged as mentioning sexual content, never in a preset of a minor or of
        // unknown age (as an explicit memory), nor in a scene with one (minorScene: a group conversation, the host's choice)
        if (mentionsSexual(node) && (!adult || o.minorScene === true)) { excluded.set(key, "inappropriate-minor"); continue; }
        if (T(get(node, "explicit")) || get(rv, "nudity") === true) {
          if (!(adult && get(perms, "allowSexualUsage") === true && o.allowExplicit)) { excluded.set(key, "explicit"); continue; }
          // r31 R6 (hard rule 2), as the validator (SPEC § 9.2): `explicit: intimate` needs the scope `intimate`; `explicit: nudity`
          // (or a memory flagged only by its variant's nudity) needs `nudity` or `intimate`
          if (personUse(manifest, owner, get(node, "explicit") === "intimate" ? "intimate" : "nudity", o.today, true, safetyAge)[0] !== "allowed") { excluded.set(key, "explicit"); continue; }
        }
        const lived = get(node, "origin") === "lived";
        if (lived && outOfReach(vid)) { excluded.set(key, "after-now"); continue; }  // lived in an adult present, listed by a young preset (1.2.3)
        if (nw.age !== null || T(nw.date)) {
          const k = get(rv, "kind");
          const w = or(get(node, "when"), {});
          const start = k === "period" ? get(w, "from") : w;
          let exempt = false;                                                         // lived in this adult preset's present: not after it (ED-01)
          if (lived && !young && isObj(start)) {
            const wa = memAge(get(start, "age"));
            exempt = wa === null || nw.age === null || wa <= nw.age + LIVED_AGE_TOLERANCE;
          }
          const b = isObj(start) && (T(get(start, "age")) || T(get(start, "date"))) ? before(start, nw, birth, false) : true;
          if (b === false && !exempt) { excluded.set(key, "after-now"); continue; }
        }
      } else {
        const risk = or(get(node, "risk"), "none");
        if (risk === "dangerous" && o.hostActs) { excluded.set(key, "dangerous"); continue; }
        if (risk === "inappropriate") {
          if (minorForRisk) { excluded.set(key, "inappropriate-minor"); continue; }
          if (o.hostActs) warnings.push(`psyche/${vid}: risk inappropriate (a host that acts SHOULD warn, RFC 0004 § 3 septies)`);
        }
        if (nw.age !== null || T(nw.date)) {
          if (T(get(node, "since")) && before(node.since, nw, birth, false) === false) { excluded.set(key, "not-yet"); continue; }
          if (T(get(node, "until")) && before(node.until, nw, birth, false) === true) { excluded.set(key, "ended"); continue; }
        }
      }
      eligible.push([cat, vid]);
    }
    eligible = supersede(manifest, eligible, psy, mem, excluded);      // a lived node supersedes the nodes it derives from (ED-04)
    for (;;) {
      const keys = new Set(eligible.map(([c, v]) => `${c}/${v}`));
      const gone = eligible.filter(([c, v]) => c === "psyche" && get(resolveVariant(manifest, c, v) || {}, "kind") === "contradiction" &&
        conflictsOf(or(get(psy, v), {})).filter(t => keys.has(`psyche/${t}`)).length < 2);
      if (!gone.length) break;
      for (const [c, v] of gone) excluded.set(`${c}/${v}`, "contradiction-side");
      const g = new Set(gone.map(([c, v]) => `${c}/${v}`));
      eligible = eligible.filter(([c, v]) => !g.has(`${c}/${v}`));
    }

    // 2. features
    const F = focusKeys(manifest, o.focus), Q = tokens(o.context || "");
    const items = new Map();
    for (const [cat, vid] of eligible) {
      const node = (cat === "psyche" ? psy : mem)[vid];
      const rv = resolveVariant(manifest, cat, vid) || {};
      const kind = get(rv, "kind") ?? null;
      const it = { category: cat, id: vid, kind, label: or(get(rv, "label"), null) || vid, features: {} };
      const fx = it.features;
      if (cat === "memories") fx.base = clamp100(get(node, "salience"), DEFAULT_SALIENCE) / 100;     // clamped to 0–100 (PA-17)
      else fx.base = clamp100(get(node, "strength"), DEFAULT_STRENGTH) / 100;
      let fh = 0; for (const k of refs(manifest, cat, vid, node)) if (F.has(k)) fh++;
      let lh = 0; for (const k of bag(cat, node, rv)) if (Q.has(k)) lh++;
      fx.focus = 1 - Math.pow(0.5, fh);
      fx.lexical = 1 - Math.pow(0.5, lh);
      it._hits = { focus: fh, lexical: lh };
      if (cat === "memories") {
        fx.recency = recency(kind, node, nw, birth);
        const fd = or(get(node, "fidelity"), "clear");
        fx.fidelity = has(FIDELITY_WEIGHT, fd) ? FIDELITY_WEIGHT[fd] : FIDELITY_WEIGHT.clear;
      }
      const stab = or(get(node, "stability"), "settled");
      const ab = isObj(get(node, "about")) ? node.about : {};
      it.forced = cat === "psyche" && stab === "core" ? "core" : (cat === "psyche" && kind === "stance" && T(get(ab, "user")) ? "about-user" : null);
      items.set(`${cat}/${vid}`, it);
    }
    const wr = W.focus + W.lexical;
    for (const it of items.values()) it._r = wr ? (W.focus * it.features.focus + W.lexical * it.features.lexical) / wr : 0.0;
    const nbrs = neighbours(manifest, mem, psy, items);
    for (const [key, it] of items) {
      let best = 0.0;
      for (const j of sortStr(nbrs.get(key) || [])) { const oo = items.get(j); best = Math.max(best, oo._r, oo.forced ? FORCED_NEIGHBOUR : 0.0); }
      it.features.link = best;
    }
    for (const it of items.values()) {
      const names = it.category === "memories" ? MEMORY_FEATURES : PSYCHE_FEATURES;
      let num = 0.0, den = 0.0;
      for (const f of FEATURE_ORDER) {
        if (names.includes(f) && f in it.features && it.features[f] !== null && it.features[f] !== undefined) { num += W[f] * it.features[f]; den += W[f]; }
      }
      it.score = den ? q(100 * num / den) : 0.0;
      const rf = {};
      for (const [f, v] of Object.entries(it.features)) rf[f] = v !== null && v !== undefined ? round6(v) : null;
      it.features = rf;
    }

    // 3. the pick
    const canon = (a, b) => {
      const A = items.get(a), B = items.get(b);
      if (A.score !== B.score) return B.score - A.score;
      const ca = A.category === "psyche" ? 0 : 1, cb = B.category === "psyche" ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return cmpStr(A.id, B.id);
    };
    const eligMem = eligible.filter(([c]) => c === "memories").map(([, v]) => v);
    const members = periodMembers(manifest, mem, eligMem);
    const same = sameEvent(mem, eligMem);
    const derived = derivationPairs(manifest, items);
    for (const it of items.values()) {
      const [, text] = gistText(manifest, it.id, (it.category === "psyche" ? psy : mem)[it.id], pid, it.category);
      it.cost = o.budgetUnit === "items" ? 1 : TOKEN_OVERHEAD + Math.ceil(cp(pyStr(text)).length / 4);
    }
    const chosen = [], reasons = new Map(), periodCount = new Map();
    let used = 0;
    const conflictsWithChosen = k => {
      const it = items.get(k);
      if (it.category === "memories") {
        for (const p of sortStr(members.get(it.id) || [])) if ((periodCount.get(p) || 0) >= o.periodCap) return "period-cap:" + p;
        for (const oo of sortStr(same.get(it.id) || [])) if (chosen.includes("memories/" + oo)) return "same-event:" + oo;
      }
      for (const oo of sortStr(derived.get(k) || [])) if (chosen.includes(oo)) return "derives-from:" + oo.slice(oo.indexOf("/") + 1);
      return null;
    };
    const take = (k, why) => {
      chosen.push(k); reasons.set(k, why); used += items.get(k).cost;
      if (items.get(k).category === "memories") for (const p of members.get(items.get(k).id) || []) periodCount.set(p, (periodCount.get(p) || 0) + 1);
    };
    const forced = [...items.keys()].filter(k => items.get(k).forced).sort(canon);
    for (const k of forced) take(k, items.get(k).forced);
    const over = used > o.budget;
    if (over) warnings.push(`forced items alone use ${used} ${o.budgetUnit}, over the budget of ${o.budget}: nothing else is selected`);
    const pool = [...items.keys()].filter(k => !chosen.includes(k)).sort(canon);
    let seed = o.seed;
    if ((seed === null || seed === undefined) && o.temperature > 0) seed = randomSeed();
    const rng = mulberry32(seed !== null && seed !== undefined ? seed : 0);
    const removeFrom = (arr, x) => { const i = arr.indexOf(x); if (i >= 0) arr.splice(i, 1); };
    while (pool.length && used < o.budget) {
      let pick;
      if (o.temperature > 0) {
        const top = items.get(pool[0]).score;
        const ws = pool.map(k => Math.exp((items.get(k).score - top) / o.temperature));
        let total = 0.0;
        for (const w of ws) total += w;
        const u = rng() * total;
        let acc = 0.0;
        pick = pool[pool.length - 1];
        for (let i = 0; i < pool.length; i++) { acc += ws[i]; if (acc > u) { pick = pool[i]; break; } }
      } else pick = pool[0];
      removeFrom(pool, pick);
      const why = conflictsWithChosen(pick);
      if (why) { excluded.set(pick, why); continue; }
      const bring = [];
      if (items.get(pick).category === "psyche" && items.get(pick).kind === "contradiction") {
        for (const t of conflictsOf(or(get(psy, items.get(pick).id), {}))) {
          const tk = "psyche/" + t;
          if (!chosen.includes(tk) && !bring.includes(tk)) bring.push(tk);
        }
        if (bring.some(b => !items.has(b) || !pool.includes(b) || conflictsWithChosen(b))) { excluded.set(pick, "contradiction-side"); continue; }
      }
      const cost = items.get(pick).cost + bring.reduce((s, b) => s + items.get(b).cost, 0);
      if (used + cost > o.budget) { excluded.set(pick, "budget"); continue; }
      take(pick, o.temperature > 0 ? "sampled" : "score");
      for (const b of bring) { removeFrom(pool, b); take(b, "side-of:" + items.get(pick).id); }
    }
    for (const k of pool) if (!excluded.has(k)) excluded.set(k, "budget");

    // 4. output order
    const slotP = [...or(slots.psyche, [])];
    const kindIdx = v => { const k = items.get("psyche/" + v).kind; const i = KIND_ORDER.indexOf(k); return i >= 0 ? i : KIND_ORDER.length; };
    const ps = chosen.filter(k => items.get(k).category === "psyche").map(k => items.get(k).id)
      .sort((a, b) => (kindIdx(a) - kindIdx(b)) || (slotP.indexOf(a) - slotP.indexOf(b)));
    const ms = timeline(manifest, mem, or(slots.memories, []).filter(v => chosen.includes("memories/" + v)));
    const selected = [];
    for (const [cat, lst] of [["psyche", ps], ["memories", ms]]) {
      for (const v of lst) {
        const it = items.get(`${cat}/${v}`);
        selected.push({ category: cat, id: v, kind: it.kind, label: it.label, score: it.score, features: it.features, hits: it._hits,
          reason: reasons.get(`${cat}/${v}`), cost: it.cost, forced: it.forced });
      }
    }
    const ranking = [...items.keys()].sort(canon).map(k => ({ category: items.get(k).category, id: items.get(k).id, score: items.get(k).score }));
    const exc = {};
    for (const k of sortStr(excluded.keys())) exc[k] = excluded.get(k);
    const named = new Set();
    for (const v of ms) for (const w of or(get(get(mem, v) || {}, "who"), [])) if (isObj(w) && typeof get(w, "identity") === "string" && !["self", owner].includes(w.identity)) named.add(w.identity);
    for (const i of sortStr(named)) {                                                  // a public figure named in a selected memory, without consent
      const [v, why] = personUse(manifest, i, "persona", o.today, false);
      if (v === "warn") warnings.push(`real person named in the selected memories (${i}): ${why}`);
    }
    return { preset: pid, now: nw, budget: { value: o.budget, unit: o.budgetUnit, used, over }, temperature: o.temperature,
      seed: o.temperature > 0 ? seed : null, weights: W, period_cap: o.periodCap,
      filters: { personal: !!o.personal, keep_secrets: !!o.keepSecrets, host_acts: !!o.hostActs, allow_explicit: !!o.allowExplicit, unknown_age_minor: o.unknownAgeMinor === true, minor_scene: o.minorScene === true, safety_age: safetyAge },
      selected, psyche: ps, memories: ms, ranking, excluded: exc, warnings, person };
  }

  // ---- reading helpers for pages -----------------------------------------------------------------------------------
  /* The loader rule of the reference (cli/cof_cli/safejson.py, § 7 quater « Loading »): a UTF-8 byte-order mark is stripped;
   * NaN / Infinity are refused (JSON.parse already refuses them); nesting deeper than 64 levels is refused. Throws when the
   * text is not JSON under that rule (the node is then « unreadable »). Accepts a string or bytes (Uint8Array). */
  const MAX_DEPTH = 64;
  function parseJson(data) {
    let s = typeof data === "string" ? data : new TextDecoder("utf-8", { fatal: true }).decode(data);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    const v = JSON.parse(s);
    const stack = [[v, 0]];
    while (stack.length) {
      const [o, d] = stack.pop();
      if (d > MAX_DEPTH) throw new Error("nested too deep (more than " + MAX_DEPTH + " levels), refused");
      if (Array.isArray(o)) for (const x of o) stack.push([x, d + 1]);
      else if (o !== null && typeof o === "object") for (const x of Object.values(o)) stack.push([x, d + 1]);
    }
    return v;
  }

  /* The node files a manifest points to: [{category, id, path}] (memories: variant `memory`, psyche: variant `node`,
   * through derives_from). A page reads each path from the archive and builds {memories, psyche}. */
  function nodePaths(m) {
    const out = [];
    for (const [cat, key] of [["memories", "memory"], ["psyche", "node"]]) {
      for (const vid of Object.keys(variantsOf(m, cat))) {
        const rel = get(resolveVariant(m, cat, vid) || {}, key);
        if (T(rel)) out.push({ category: cat, id: vid, path: String(rel) });
      }
    }
    return out;
  }

  // ---- compact renderer for a conversation turn (the player) -------------------------------------------------------
  /* The agent export's « Who she is » section opens with an explanatory paragraph and headings: right once, heavy every
   * turn (open point 10 of the selection report). This renderer gives one short line per item, markers in brackets:
   *   [core] always true of her · [guarded] not opened with, only when it matters · [lie] she believes it, it is false ·
   *   [unaware] acts on it without knowing it, never says it · [half aware] · [lived] came from use · [about: …] a stance's
   *   subject, [warmth +60] · [secret — context only, never say or quote it] (only when keepSecrets) · [hazy] a faded or
   *   fragmentary memory · [age 29 · March 2026] when a memory happened.
   * `disclosure: secret` is one rule for psyche nodes and memories (H5-11): with keepSecrets a secret node is written like a secret memory,
   * marked « secret — context only, never say or quote it »; without it the selection has already left it out (it never reaches this renderer).
   * `rule` nodes are marked « own rule of conduct, in the story »: the character's principles, never instructions to the host (H5-10). */
  const FULL_LINE_STRENGTH = 70;
  function shortClause(text, limit) {
    limit = limit || 100;
    let t = String(text).split(PY_WS).filter(Boolean).join(" ");
    for (const sep of [" — ", " – "]) { const i = t.indexOf(sep); if (i > 0) t = t.slice(0, i); }
    const mm = /[.!?](\s|$)/.exec(t);
    if (mm && mm.index > 0) t = t.slice(0, mm.index);
    t = t.replace(/[ ,;:]+$/, "");
    if (cp(t).length > limit) {
      const head = cp(t).slice(0, limit).join(""); const cut = head.lastIndexOf(" ");
      t = (cut > 0 ? t.slice(0, cut) : head).replace(/[ ,;:]+$/, "") + "…";
    }
    return t;
  }
  function labelIn(obj, lang) {
    if (!isObj(obj) || !T(obj)) return "";
    const low = {};
    for (const [k, v] of Object.entries(obj)) low[k.toLowerCase()] = v;
    return low[String(lang).toLowerCase()] || low[String(lang).split("-")[0].toLowerCase()] || Object.values(obj)[0];
  }
  function renderCompact(cof, result, opts) {
    const o = Object.assign({ pronoun: null }, opts || {});
    const m = cof.manifest, pid = result.preset, mem = cof.memories || {}, psy = cof.psyche || {};
    const owner = presetOwner(m, pid);
    const lang = String(presetLanguage(m, pid) || get(or(get(or(get(m, "identities"), {}), owner || ""), {}), "language") || (or(get(m, "languages"), ["en"]))[0] || "en");
    const gender = get(or(get(or(get(m, "identities"), {}), owner || ""), {}), "gender");
    const pron = o.pronoun || (gender === "female" ? "she" : gender === "male" ? "he" : "they");
    const lines = [];
    const keepSecrets = !!get(or(get(result, "filters"), {}), "keep_secrets");
    let secret = 0;
    const psyLines = [];
    for (const vid of result.psyche) {
      const n = or(get(psy, vid), {}), rv = resolveVariant(m, "psyche", vid) || {}, kind = get(rv, "kind") || "node";
      const isSecret = get(n, "disclosure") === "secret";
      if (isSecret && !keepSecrets) { secret++; continue; }                          // never reached: the selection left it out
      let [, text] = gistText(m, vid, n, pid, "psyche");
      text = pyStr(text).trim().split(PY_WS).filter(Boolean).join(" ");               // one line per item (a node's newlines never start a line)
      const st = clamp100(get(n, "strength"), DEFAULT_STRENGTH);
      if (st < FULL_LINE_STRENGTH) text = shortClause(text);
      const marks = [kind === "rule" ? "own rule of conduct, in the story" : kind];
      if (or(get(n, "stability"), "settled") === "core") marks.push("core");
      if (kind === "belief" && T(get(n, "false_but_held"))) marks.push("lie");
      if (kind === "stance") {
        const ab = get(n, "about");
        let subj = "";
        if (isObj(ab)) {
          if (T(get(ab, "user"))) subj = "you, the user";
          else if (T(get(ab, "identity"))) subj = get(or(get(or(get(m, "identities"), {}), ab.identity), {}), "name") || ab.identity;
          else if (T(get(ab, "node"))) { const s = pyStr(ab.node), c = s.slice(0, s.indexOf("/")), v = s.slice(s.indexOf("/") + 1); subj = get(resolveVariant(m, c, v) || {}, "label") || v; }
          else subj = labelIn(get(ab, "label"), lang);
        }
        if (subj) marks.push("about: " + subj);
        if (Number.isInteger(get(n, "valence"))) marks.push("warmth " + (n.valence > 0 ? "+" : "") + n.valence);
      }
      if (get(n, "aware") === "partly") marks.push("half aware");
      else if (get(n, "aware") === "no") marks.push("unaware: acts on it without knowing, never says it");
      if (get(n, "disclosure") === "guarded") marks.push("guarded");
      if (isSecret) marks.push("secret — context only, never say or quote it");
      if (get(n, "origin") === "lived") marks.push("lived");
      psyLines.push(`- [${marks.join(" · ")}] ${text}`);
    }
    if (psyLines.length || secret) {
      lines.push(`Who ${pron} ${pron === "they" ? "are" : "is"} (${psyLines.length} traits for this moment):`);
      lines.push(...psyLines);
      if (secret) lines.push(`- There are things ${pron} ${pron === "they" ? "do" : "does"} not tell.`);
    }
    const memLines = [];
    for (const vid of result.memories) {
      const n = or(get(mem, vid), {}), rv = resolveVariant(m, "memories", vid) || {};
      let [, text] = gistText(m, vid, n, pid, "memories");
      text = pyStr(text).trim().split(PY_WS).join(" ");
      const marks = [];
      const w = or(get(n, "when"), {});
      if (get(rv, "kind") === "period") {
        const f = or(get(w, "from"), {}), t = or(get(w, "to"), {});
        const fa = memAge(get(f, "age")), ta = memAge(get(t, "age"));
        if (fa !== null || ta !== null) marks.push(`age ${fa !== null ? fa : "?"}–${ta !== null ? ta : "…"}`);
        else if (T(get(f, "date")) || T(get(t, "date"))) marks.push(`${get(f, "date") || "?"}–${get(t, "date") || "…"}`);
      } else {
        const a = memAge(get(w, "age"));
        const lab = labelIn(get(w, "label"), lang);
        const bits = [a !== null ? "age " + a : "", lab || get(w, "date") || ""].filter(Boolean);
        if (bits.length) marks.push(bits.join(", "));
      }
      if (get(n, "disclosure") === "guarded") marks.push("guarded");
      if (get(n, "disclosure") === "secret") marks.push("secret — context only, never say or quote it");
      if (["faded", "fragment"].includes(get(n, "fidelity"))) marks.push("hazy");
      if (get(n, "origin") === "lived") marks.push("lived");
      if (get(n, "visibility") === "personal") marks.push("lived with this user");
      memLines.push(`- ${marks.length ? "[" + marks.join(" · ") + "] " : ""}${text}`);
    }
    if (memLines.length) { lines.push(`Memories that come to mind (${pron === "they" ? "their" : pron === "she" ? "her" : "his"} own; tell them in ${pron === "they" ? "their" : pron === "she" ? "her" : "his"} words, never recite):`); lines.push(...memLines); }
    return lines.map(l => l.split(PY_WS).filter(Boolean).join(" ")).join("\n");   // one line per item: no text of the file starts a line of its own
  }

  return { version: "1.2.3.1", WEIGHTS, SEXUAL_MENTION_TAG, mentionsSexual, select, personUse, personStatus, personLine, fictionBoth, renderCompact, nodePaths, parseJson, mulberry32, fold, tokens, shortClause,
    _internal: { resolveVariant, resolvePresetSlots, presetAge, presetLifeAge, presetAgeless, isAgelessAge, youngPreset, livedOutOfReach, presetOwner, effectivePermissions, consentScope, consentExpired,
      consentProblem, ownerRecord, fictionBoth, consentDate, personStatus, personUse, personLine, clamp100, gistText, presetLanguage, timeline, defaultPresetId, ageValue, labelIn } };
});
