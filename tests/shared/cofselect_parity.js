#!/usr/bin/env node
/* Parity of tools/shared/cofselect.js with the reference cli/cof_cli/selection.py (docs/IMPLEMENTING.md § 7 quater).
 *
 * Runs the same cases through both and requires identical selected ids (in output order), reasons, scores, costs, hits,
 * ranking, exclusions with their reasons, budget, « now », seed and warnings (features too, rounded like Python round(x, 6)).
 * Files: example 10 (Clara), example 11 (duo), tests/fixtures/memories, and copies of example 10 edited the way
 * cli/tests/test_selection.py edits it (personal, secret, dangerous, explicit, inappropriate, real person without consent,
 * stance toward the user, same-event). Contexts, focus, « now », budgets in items and tokens, τ = 0 and τ > 0 with seeds.
 * The bulk goes through selection.select in one Python process; three cases also through the real `cof select --json`.
 *   node tests/shared/cofselect_parity.js [repo-root]
 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const COFSELECT = require(path.join(ROOT, "tools", "shared", "cofselect.js"));
const CLARA = path.join(ROOT, "spec", "examples", "10-clara-mercier");
const CONTEXT = "Tell me about the Martian — do you still dream of electric sheep?";
const TODAY = "2026-11-12";
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cofselect-parity-"));

// ---- fixtures ----------------------------------------------------------------------------------------------------
function readJson(p) { return JSON.parse(fs.readFileSync(p, "utf-8")); }
function lightCopy(name) {
  const d = path.join(WORK, name);
  fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(CLARA, "manifest.json"), path.join(d, "manifest.json"));
  for (const cat of ["memories", "psyche"]) {
    const base = path.join(CLARA, "elements", cat);
    for (const vid of fs.readdirSync(base)) for (const f of fs.readdirSync(path.join(base, vid))) {
      if (!/^(memory|psyche-node)\.json$/.test(f)) continue;
      fs.mkdirSync(path.join(d, "elements", cat, vid), { recursive: true });
      fs.copyFileSync(path.join(base, vid, f), path.join(d, "elements", cat, vid, f));
    }
  }
  return d;
}
function editNode(d, cat, vid, fields) {
  const m = readJson(path.join(d, "manifest.json"));
  const v = m.elements[cat].variants[vid];
  const p = path.join(d, cat === "memories" ? v.memory : v.node);
  const n = readJson(p);
  for (const [k, x] of Object.entries(fields)) { if (x === null) delete n[k]; else n[k] = x; }
  fs.writeFileSync(p, JSON.stringify(n));
}
function editManifest(d, fn) { const p = path.join(d, "manifest.json"); const m = readJson(p); fn(m); fs.writeFileSync(p, JSON.stringify(m)); }

const F = {};
F.clara = CLARA;
F.duo = path.join(ROOT, "spec", "examples", "11-duo-clara-martien");
F.memfix = path.join(ROOT, "tests", "fixtures", "memories");
F.edited = (() => {
  const d = lightCopy("edited");
  editNode(d, "memories", "ev3", { visibility: "personal" });
  editNode(d, "memories", "ev4", { disclosure: "secret", links: [{ to: "memories/ev2", type: "same-event" }] });
  editNode(d, "psyche", "bel2", { disclosure: "secret" });
  editNode(d, "psyche", "taste2", { risk: "dangerous" });
  editNode(d, "psyche", "taste1", { risk: "inappropriate" });
  editNode(d, "memories", "ev1", { explicit: "intimate" });
  editNode(d, "psyche", "stance2", { about: { user: true }, strength: 10 });
  editNode(d, "memories", "ep1", { salience: null, fidelity: "faded" });
  editManifest(d, m => { for (const p of ["en-12", "default"]) m.presets[p].permissions_override = { allowSexualUsage: true }; });
  return d;
})();
F.realNoConsent = (() => {
  const d = lightCopy("real-no-consent");
  editManifest(d, m => Object.assign(m.identities.id1, { fictional: false, consent: { scope: ["likeness-image"] } }));
  return d;
})();
F.realExpired = (() => {
  const d = lightCopy("real-expired");
  editManifest(d, m => Object.assign(m.identities.id1, { fictional: false, consent: { scope: ["conversational-persona"], expires: "2026-01-01" } }));
  return d;
})();
F.realConsent = (() => {
  const d = lightCopy("real-consent");
  editManifest(d, m => Object.assign(m.identities.id1, { fictional: false, consent: { scope: ["conversational-persona"] } }));
  return d;
})();
// review of 13 Nov. (PA-06, CB-05): a consent is valid only with its scope, a `granted` date, an `expires` that parses and is not past,
// and no age_of_subject_at_consent under 18; a preset whose identity is not in the file falls back to the root record, else refuses
const realVariant = (name, fn) => { const d = lightCopy(name); editManifest(d, fn); return d; };
F.realGranted = realVariant("real-granted", m => Object.assign(m.identities.id1, { fictional: false, consent: { scope: ["conversational-persona"], granted: "2026-01-01", expires: "2027-01-01T00:00:00Z" } }));
F.realExpSpace = realVariant("real-exp-space", m => Object.assign(m.identities.id1, { fictional: false, consent: { scope: ["conversational-persona"], granted: "2024-01-01", expires: " 2030-01-01" } }));
F.realUnder18 = realVariant("real-under18", m => Object.assign(m.identities.id1, { fictional: false, consent: { scope: ["conversational-persona"], granted: "2024-01-01", age_of_subject_at_consent: 16 } }));
F.realGhost = realVariant("real-ghost", m => { m.identities.id1.fictional = false; m.fictional = false; for (const p of Object.values(m.presets)) if (p.identity) p.identity = "ghost"; });
F.ghostRootFictional = realVariant("ghost-root-fictional", m => { m.fictional = true; for (const p of Object.values(m.presets)) if (p.identity) p.identity = "ghost"; });
F.ghostUnresolved = realVariant("ghost-unresolved", m => { delete m.fictional; for (const p of Object.values(m.presets)) if (p.identity) p.identity = "ghost"; });
F.namedRealNoGranted = realVariant("named-real", m => { m.identities.real2 = { name: "R", fictional: false, consent: { scope: ["conversational-persona"] } }; });
editNode(F.namedRealNoGranted, "memories", "ev3", { who: [{ identity: "real2" }], visibility: "personal" });
// real persons, three statuses (decision of 13 Nov.): a public figure declared by the author is selectable without consent (a
// warning the host shows); under 18 it is non-public again; a public person named in a memory: the memory stays, with a warning
F.realPublic = realVariant("real-public", m => Object.assign(m.identities.id1, { fictional: false, public_figure: true }));
F.realPublicConsent = realVariant("real-public-consent", m => Object.assign(m.identities.id1, { fictional: false, public_figure: true, consent: { scope: ["conversational-persona"], granted: "2024-01-01" } }));
F.realPublicFlagNotTrue = realVariant("real-public-str", m => Object.assign(m.identities.id1, { fictional: false, public_figure: "true" }));
F.realPublicUnder18Consent = realVariant("real-public-u18", m => Object.assign(m.identities.id1, { fictional: false, public_figure: true, consent: { scope: ["conversational-persona"], granted: "2024-01-01", age_of_subject_at_consent: 16 } }));
F.namedPublic = realVariant("named-public", m => { m.identities.pub2 = { name: "P", fictional: false, public_figure: true }; m.identities.priv3 = { name: "Q", fictional: false }; });
editNode(F.namedPublic, "memories", "ev3", { who: [{ identity: "pub2" }] });
editNode(F.namedPublic, "memories", "ev4", { who: [{ identity: "priv3" }] });
// r31 R8: a `fictional` that is not a boolean is UNRESOLVED (refused), never fictional; `subject_is_real_person: true` with `fictional`
// absent reads as real (its consent then decides); a named person whose `fictional` is malformed excludes the memory
const GOOD = { subject_is_real_person: true, scope: ["conversational-persona"], granted: "2024-01-01", proof: [{ type: "other" }] };
F.ficString = realVariant("fic-string", m => Object.assign(m.identities.id1, { fictional: "false", consent: GOOD }));
F.ficNull = realVariant("fic-null", m => Object.assign(m.identities.id1, { fictional: null }));
F.ficZero = realVariant("fic-zero", m => Object.assign(m.identities.id1, { fictional: 0 }));
F.ficAbsent = realVariant("fic-absent", m => { delete m.identities.id1.fictional; });
F.ficAbsentReal = realVariant("fic-absent-real", m => { delete m.identities.id1.fictional; m.identities.id1.consent = GOOD; });
F.ficAbsentRealExpired = realVariant("fic-absent-real-exp", m => { delete m.identities.id1.fictional; m.identities.id1.consent = Object.assign({}, GOOD, { expires: "2020-01-01" }); });
// audit n° 2 (lot 1 of 1.2.3.1): `fictional: true` next to a real person's consent reads as a real non-public person — its consent then
// decides (a scope without « conversational-persona »: nothing selected; a valid consent: selected); a public_figure beside it is ignored
F.ficBoth = realVariant("fic-both", m => Object.assign(m.identities.id1, { fictional: true, consent: Object.assign({}, GOOD, { scope: ["nudity"] }) }));
F.ficBothGood = realVariant("fic-both-good", m => Object.assign(m.identities.id1, { fictional: true, public_figure: true, consent: GOOD }));
F.ficNamed = realVariant("fic-named", m => { m.identities.odd = { name: "O", fictional: "no" }; });
editNode(F.ficNamed, "memories", "ev3", { who: [{ identity: "odd" }] });
// r31 R6: an explicit memory of a real person needs the scope `intimate` (fixture of the review, read as is; a copy with the scope)
F.r6 = path.join(ROOT, "tests", "fixtures", "hardrules", "f06-real-person-explicit-memory-no-intimate-scope");
F.r6Intimate = (() => { const d = path.join(WORK, "r6-intimate"); fs.cpSync(F.r6, d, { recursive: true }); editManifest(d, m => m.identities.r.consent.scope.push("intimate")); return d; })();
// r31-C: the scope follows the validator — x1 `explicit: nudity` (scope `nudity` only), x1 flagged only by its variant's nudity,
// and x1 `explicit: nudity` with neither `nudity` nor `intimate` in the scope
F.r6Nudity = (() => { const d = path.join(WORK, "r6-nudity"); fs.cpSync(F.r6, d, { recursive: true }); editNode(d, "memories", "x1", { explicit: "nudity" }); return d; })();
F.r6Flag = (() => { const d = path.join(WORK, "r6-flag"); fs.cpSync(F.r6, d, { recursive: true }); editNode(d, "memories", "x1", { explicit: null }); return d; })();
F.r6NoScope = (() => { const d = path.join(WORK, "r6-noscope"); fs.cpSync(F.r6Nudity, d, { recursive: true }); editManifest(d, m => { m.identities.r.consent.scope = ["conversational-persona"]; }); return d; })();
// a cast member's memory: its gist language is the member's (PA-16), seen in a token budget
F.cast = (() => {
  const d = path.join(WORK, "cast"); fs.mkdirSync(path.join(d, "elements/memories/ev1"), { recursive: true }); fs.mkdirSync(path.join(d, "elements/memories/ev2"), { recursive: true });
  fs.writeFileSync(path.join(d, "manifest.json"), JSON.stringify({ cof: "1.2", id: "cast", name: "A", fictional: true, languages: ["fr", "en"],
    identities: { a: { name: "A", fictional: true, language: "fr" }, b: { name: "B", fictional: true, language: "en" } }, default_identity: "a",
    elements: { memories: { variants: { ev1: { kind: "moment", label: "first", memory: "elements/memories/ev1/memory.json", identity: "b" }, ev2: { kind: "moment", label: "second", memory: "elements/memories/ev2/memory.json", identity: "b" } } } },
    presets: { pb: { identity: "b", slots: { memories: ["ev1", "ev2"] } } }, default_preset: "pb" }));
  fs.writeFileSync(path.join(d, "elements/memories/ev1/memory.json"), JSON.stringify({ gist: { fr: "court", en: "a much longer English gist, which is the one B remembers in" }, salience: 60 }));
  fs.writeFileSync(path.join(d, "elements/memories/ev2/memory.json"), JSON.stringify({ gist: { en: "a plain second memory" }, salience: 40 }));
  return d;
})();
// the loader rule and the numbers of a node file (PA-17): BOM, NaN, non-string gist, huge / negative salience, deep nesting
F.loader = (() => {
  const d = lightCopy("loader");
  const w = (cat, vid, text) => { const m = readJson(path.join(d, "manifest.json")); const v = m.elements[cat].variants[vid]; fs.writeFileSync(path.join(d, cat === "memories" ? v.memory : v.node), text); };
  w("memories", "ev1", "\ufeff" + JSON.stringify({ gist: { en: "bom memory of the grandmother's house" }, salience: 90 }));
  w("memories", "ev2", '{"gist": {"en": "nan memory"}, "salience": NaN}');
  w("memories", "ev3", JSON.stringify({ gist: { en: 7, fr: "la rencontre avec le Martien" }, salience: 50 }));
  w("memories", "ev4", '{"gist": {"en": "huge electric sheep"}, "salience": 1e308}');
  w("memories", "ev5", '{"gist": {"en": "overflow wedding"}, "salience": 1e400}');
  w("memories", "ev6", JSON.stringify({ gist: { en: "negative graduation" }, salience: -40 }));
  w("memories", "ev7", '{"gist": {"en": "deep"}, "x": ' + "[".repeat(70) + "]".repeat(70) + "}");
  w("psyche", "val1", JSON.stringify({ gist: { en: "strong lightness" }, strength: 1e30, stability: "core" }));
  return d;
})();

// CJK bigrams in lexical matching (§ 7 quater, review of 13 Nov.): Chinese and Japanese gists and contexts
F.cjk = (() => {
  const d = lightCopy("cjk");
  editNode(d, "memories", "ev3", { gist: { zh: "我在里昂的工作室第一次遇见了火星人。", ja: "リヨンのアトリエで初めて火星人に会った。" } });
  editNode(d, "memories", "ev4", { gist: { zh: "我梦见电子羊。", en: "I dreamt of electric sheep." } });
  editNode(d, "psyche", "hab1", { gist: { ja: "いつも再生紙のノートを持ち歩く。" } });
  return d;
})();

// a lived memory dated after the preset's present (ED-01): never `after-now` for a preset that lists it; the same date authored is
F.livedLate = (() => {
  const d = lightCopy("lived-late");
  editNode(d, "memories", "ev3", { origin: "lived", when: { date: "2099-01-01" } });
  editNode(d, "memories", "ev4", { origin: "authored", when: { date: "2099-01-01" } });
  return d;
})();

// a lived memory of an adult present listed by every preset (what 1.2.2's `memory add --from-agent` writes) — 1.2.3: never seen by
// a young preset (en-12, a preset of unknown age); lv1 lived at 29 (age + date), lv2 a 1.2.2 file (date only), lv3 lived at 65 (an
// adult preset at 29 reads it `after-now`: beyond the one-year tolerance), lv4 lived in en-12 at 12 (named there: kept there)
F.livedEverywhere = (() => {
  const d = lightCopy("lived-everywhere");
  const N = { lv1: { age: { value: 29, unit: "years" }, date: "2026-11-10" }, lv2: { date: "2026-11-10" }, lv3: { age: { value: 65, unit: "years" }, date: "2062-05-01" },
    lv4: { age: { value: 12, unit: "years" }, date: "2009-06-01" } };
  editManifest(d, m => {
    for (const [vid, when] of Object.entries(N)) {
      m.elements.memories.variants[vid] = { kind: "moment", label: vid + " launch", memory: `elements/memories/${vid}/memory.json`, identity: "id1" };
      fs.mkdirSync(path.join(d, "elements/memories", vid), { recursive: true });
      fs.writeFileSync(path.join(d, "elements/memories", vid, "memory.json"), JSON.stringify({ gist: { en: `LIVED ${vid}: we talked late about the launch.` },
        when, origin: "lived", visibility: "personal", disclosure: "open", fidelity: "clear" }));
    }
    for (const p of Object.keys(m.presets)) {
      const sl = m.presets[p].slots = m.presets[p].slots || {};
      sl.memories = (sl.memories || []).concat(["lv1", "lv2", "lv3"].concat(p === "en-12" ? ["lv4"] : []));
    }
    m.presets.unk = { identity: "id1", label: "no age", slots: { memories: ["ev3", "lv1", "lv2", "lv3"] } };
  });
  return d;
})();

// a lived revision (the player's): val9 derives from val3, personal, origin lived (ED-04) — with the personal flag it supersedes val3 (hab2, core, is never superseded)
F.livedHeir = (() => {
  const d = lightCopy("lived-heir");
  editManifest(d, m => {
    m.elements.psyche.variants.val9 = { kind: "value", label: "val3 (lived)", node: "elements/psyche/val9/psyche-node.json", derives_from: "val3", strength: 40 };
    m.elements.psyche.variants.hab9 = { kind: "habit", label: "hab2 (lived)", node: "elements/psyche/hab9/psyche-node.json", derives_from: "hab2", strength: 90 };
    const sl = m.presets.default.slots.psyche; sl.splice(sl.indexOf("val3") + 1, 0, "val9"); sl.push("hab9");
  });
  for (const [vid, of] of [["val9", "val3"], ["hab9", "hab2"]]) {
    fs.mkdirSync(path.join(d, "elements/psyche", vid), { recursive: true });
    fs.writeFileSync(path.join(d, "elements/psyche", vid, "psyche-node.json"), JSON.stringify({ gist: { en: "lived revision of " + of }, origin: "lived", visibility: "personal", disclosure: "open", strength: 40 }));
  }
  return d;
})();

// a preset of unknown age with an `inappropriate` node (ED-16): out only when unknown_age_minor
F.unknownAge = (() => {
  const d = lightCopy("unknown-age");
  editNode(d, "psyche", "taste1", { risk: "inappropriate" });
  editManifest(d, m => { for (const p of Object.values(m.presets)) delete p.age_override; for (const e of Object.values(m.elements)) for (const v of Object.values(e.variants || {})) delete v.age; });
  return d;
})();

// « adult, no specific age » (1.2.3, decision A of 13 Nov.): a safety floor of 18, never a « now » — bare (no variant age: nothing is
// after-now) and with the variants' ages kept (they bound the life); en-12 keeps its own age and stays a minor
const AGELESS = { value: 18, unit: "years", basis: "declared", ageless_adult: true };
F.agelessBare = (() => {
  const d = lightCopy("ageless-bare");
  editManifest(d, m => { for (const p of Object.values(m.presets)) delete p.age_override; for (const e of Object.values(m.elements)) for (const v of Object.values(e.variants || {})) delete v.age;
    m.presets.default.age_override = Object.assign({}, AGELESS); });
  return d;
})();
F.agelessFace = (() => {
  const d = lightCopy("ageless-face");
  editManifest(d, m => { m.presets.default.age_override = Object.assign({}, AGELESS); });
  return d;
})();

// hard rule 1 (1.2.3.1): conversations the import flagged as mentioning sexual content (tag mentions:sexual) — ev2 (canon) and ev3
// (personal), listed by every preset, ev2 by `unk` (no age); never selected in en-12 (12) nor in `unk`, nor with minorScene; the
// adult default keeps them
F.flagged = (() => {
  const d = lightCopy("flagged");
  editNode(d, "memories", "ev2", { tags: ["sillytavern", "imported", "mentions:sexual"] });
  editNode(d, "memories", "ev3", { tags: ["imported", "mentions:sexual"], visibility: "personal" });
  editManifest(d, m => {
    for (const p of Object.values(m.presets)) { const sl = p.slots = p.slots || {}; sl.memories = [...new Set((sl.memories || []).concat(["ev2", "ev3"]))]; }
    m.presets.unk = { identity: "id1", label: "no age", slots: { memories: ["ev2", "ep1"] } };   // ev3 / ev4 show her at 29: a known age
  });
  return d;
})();

// ---- cases -------------------------------------------------------------------------------------------------------
const cases = [];
const add = (file, o) => cases.push(Object.assign({ file, preset: null, context: "", focus: [], now: null, budget: 12, unit: "items", temperature: 0, seed: null,
  personal: false, keep_secrets: false, host_acts: true, allow_explicit: false, period_cap: 2 }, o));
const contexts = [CONTEXT, "", "Parle-moi de Lyon, de ton carnet et de l'agence.", "the AI war: briefing with Miss Tral, then the chase",
  "Quelle est ta plus grande peur ? Et ton premier matin à l'atelier ?", "Électrique, ÉLAN — légèreté, sobriété, écran lourd"];
for (const preset of ["default", "en-manga", "en-12", "en-65", "en-future", "en-agent"]) {
  for (const context of contexts) {
    add("clara", { preset, context, budget: 10 });
    add("clara", { preset, context, budget: 8, temperature: 8, seed: 7 });
    add("clara", { preset, context, budget: 400, unit: "tokens" });
    add("clara", { preset, context, budget: 300, unit: "tokens", temperature: 6, seed: 4242 });
  }
}
for (let s = 0; s < 25; s++) add("clara", { preset: "default", context: CONTEXT, budget: 6 + (s % 7), temperature: [0.5, 3, 8, 20, 100][s % 5], seed: s * 2654435761 % 4294967296 });
add("clara", { preset: "default", context: CONTEXT, budget: 1 });
add("clara", { preset: "default", now: "20", budget: 40 });
add("clara", { preset: "default", now: 50, budget: 40 });
add("clara", { preset: "default", now: "2010", budget: 40 });
add("clara", { preset: "default", now: "2026-03-15", budget: 40, context: CONTEXT });
add("clara", { preset: "en-future", context: "the AI war: briefing with Miss Tral, then the chase", budget: 40, period_cap: 1 });
add("clara", { preset: "default", focus: ["psyche/contra1", "tag:self"], budget: 9 });
add("clara", { preset: "default", focus: ["label:the notebook", "appearance/x1"], budget: 40 });
add("clara", { preset: "default", focus: ["user", "id1", "lyon", "memories/ev3"], context: "hello", budget: 14, temperature: 4, seed: 99 });
add("clara", { preset: "default", budget: 40, host_acts: false, keep_secrets: true, personal: true });
for (const o of [{}, { personal: true }, { keep_secrets: true }, { host_acts: false }, { allow_explicit: true }, { allow_explicit: true, personal: true, keep_secrets: true, host_acts: false }]) {
  for (const preset of ["default", "en-12"]) {
    add("edited", Object.assign({ preset, context: CONTEXT, budget: 40 }, o));
    add("edited", Object.assign({ preset, context: CONTEXT, budget: 9, temperature: 7, seed: 11 }, o));
    add("edited", Object.assign({ preset, context: "", budget: 500, unit: "tokens" }, o));
  }
}
for (const f of ["realNoConsent", "realExpired", "realConsent", "realGranted", "realExpSpace", "realUnder18", "realGhost", "ghostRootFictional", "ghostUnresolved"]) add(f, { preset: "default", context: CONTEXT, budget: 10 });
for (const f of ["ficString", "ficNull", "ficZero", "ficAbsent", "ficAbsentReal", "ficAbsentRealExpired", "ficNamed", "ficBoth", "ficBothGood"]) add(f, { preset: "default", context: CONTEXT, budget: 40 });
for (const f of ["r6", "r6Intimate", "r6Nudity", "r6Flag", "r6NoScope"]) for (const allow_explicit of [false, true]) add(f, { preset: "default", context: "", budget: 40, allow_explicit });
for (const personal of [false, true]) add("namedRealNoGranted", { preset: "default", context: CONTEXT, budget: 40, personal });
for (const f of ["realPublic", "realPublicConsent", "realPublicFlagNotTrue", "realPublicUnder18Consent"]) for (const preset of ["default", "en-12"]) add(f, { preset, context: CONTEXT, budget: 10 });
for (const budget of [40, 3]) add("namedPublic", { preset: "default", context: CONTEXT, budget, personal: true });
for (const context of ["火星人在里昂吗？", "火星人", "火", "ノートとリヨン", "Lyon里昂 electric羊", "いつもノートを持っていますか", "してています"]) add("cjk", { preset: "default", context, budget: 10 });
for (const now of ["2020-13-45", "2026-02-30", -3, "2024-02-29"]) add("clara", { preset: "default", now, budget: 12 });
for (const now of [null, "2030", 12]) add("livedLate", { preset: "default", now, budget: 40 });
for (const preset of ["default", "en-12", "fr-12", "en-65", "unk"]) for (const now of [null, 29, "2026-11-12", 70]) add("livedEverywhere", { preset, now, personal: true, context: "launch", budget: 40 });
for (const personal of [false, true]) { add("livedHeir", { preset: "default", budget: 40, personal }); add("livedHeir", { preset: "default", context: CONTEXT, budget: 8, temperature: 5, seed: 21, personal }); }
for (const f of ["agelessBare", "agelessFace"]) for (const preset of ["default", "en-12"]) for (const now of [null, 29, "2026-11-12"]) add(f, { preset, now, context: CONTEXT, budget: 40, unknown_age_minor: true });
for (const unknown_age_minor of [false, true]) add("unknownAge", { preset: "default", budget: 40, unknown_age_minor });
for (const preset of ["default", "en-12", "unk"]) for (const minor_scene of [false, true]) for (const personal of [false, true]) for (const unknown_age_minor of [false, true])
  add("flagged", { preset, context: CONTEXT, budget: 40, minor_scene, personal, unknown_age_minor });
add("cast", { budget: 1000, unit: "tokens" }); add("cast", { budget: 20, unit: "tokens" });
for (const preset of ["default", "en-65"]) { add("loader", { preset, context: "grandmother house electric sheep wedding", budget: 40 }); add("loader", { preset, budget: 300, unit: "tokens" }); }
for (const preset of ["default", "fr", "m1-default"]) for (const context of ["", "Martien Lyon", "souvenir"]) {
  add("duo", { preset, context });
  add("duo", { preset, context, temperature: 5, seed: 3, budget: 100, unit: "tokens" });
}
for (const context of ["", "school", "summer holidays at the sea"]) {
  add("memfix", { context });
  add("memfix", { context, temperature: 2, seed: 5, budget: 2 });
}

// ---- Python: the reference --------------------------------------------------------------------------------------
const casesFile = path.join(WORK, "cases.json");
fs.writeFileSync(casesFile, JSON.stringify({ files: Object.fromEntries(Object.entries(F).map(([k, v]) => [k, v])), cases, today: TODAY }));
const PY = `
import json, sys
from pathlib import Path
from cof_cli.selection import select
spec = json.load(open(sys.argv[1], encoding="utf-8"))
out = []
for c in spec["cases"]:
    d = Path(spec["files"][c["file"]])
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    try:
        r = select(d, m, c["preset"], context=c["context"], focus=c["focus"], now=c["now"], budget=c["budget"], budget_unit=c["unit"],
                   temperature=c["temperature"], seed=c["seed"], personal=c["personal"], keep_secrets=c["keep_secrets"], host_acts=c["host_acts"],
                   allow_explicit=c["allow_explicit"], period_cap=c["period_cap"], today=spec["today"], unknown_age_minor=c.get("unknown_age_minor", False),
                   minor_scene=c.get("minor_scene", False))
    except Exception as e:
        r = {"error": str(e)}
    out.append(r)
json.dump(out, sys.stdout, ensure_ascii=False)
`;
const pyOut = JSON.parse(execFileSync("python3", ["-c", PY, casesFile], { cwd: path.join(ROOT, "cli"), maxBuffer: 1 << 28, encoding: "utf-8" }));

// ---- JavaScript ----------------------------------------------------------------------------------------------------
const loaded = {};
function loadCof(dir) {
  if (loaded[dir]) return loaded[dir];
  const manifest = readJson(path.join(dir, "manifest.json"));
  const cof = { manifest, memories: {}, psyche: {} };
  for (const { category, id, path: rel } of COFSELECT.nodePaths(manifest)) {
    try { const n = COFSELECT.parseJson(fs.readFileSync(path.join(dir, rel))); if (n && typeof n === "object" && !Array.isArray(n)) cof[category][id] = n; } catch (e) { }   // the loader rule, as the player reads
  }
  return (loaded[dir] = cof);
}
function runJs(c) {
  try {
    return COFSELECT.select(loadCof(F[c.file]), { preset: c.preset, context: c.context, focus: c.focus, now: c.now, budget: c.budget, budgetUnit: c.unit,
      temperature: c.temperature, seed: c.seed, personal: c.personal, keepSecrets: c.keep_secrets, hostActs: c.host_acts, allowExplicit: c.allow_explicit,
      periodCap: c.period_cap, today: TODAY, unknownAgeMinor: !!c.unknown_age_minor, minorScene: !!c.minor_scene });
  } catch (e) { return { error: e.message }; }
}
function compare(py, js, label) {
  if (py.error || js.error) { assert.ok(py.error && js.error, `${label}: one side failed — py: ${py.error || "-"} js: ${js.error || "-"}`); return; }
  assert.strictEqual(js.preset, py.preset, label + " preset");
  assert.deepStrictEqual(js.now, py.now, label + " now");
  assert.deepStrictEqual(js.budget, py.budget, label + " budget");
  assert.strictEqual(js.seed, py.seed, label + " seed");
  assert.deepStrictEqual(js.psyche, py.psyche, label + " psyche ids");
  assert.deepStrictEqual(js.memories, py.memories, label + " memory ids");
  assert.deepStrictEqual(js.selected.map(s => [s.category, s.id, s.kind, s.label, s.score, s.reason, s.cost, s.hits]),
    py.selected.map(s => [s.category, s.id, s.kind, s.label, s.score, s.reason, s.cost, s.hits]), label + " selected");
  for (let i = 0; i < py.selected.length; i++) {
    const a = py.selected[i].features, b = js.selected[i].features;
    assert.deepStrictEqual(Object.keys(b).sort(), Object.keys(a).sort(), label + " feature names " + py.selected[i].id);
    for (const k of Object.keys(a)) assert.ok(a[k] === b[k], `${label} feature ${py.selected[i].id}.${k}: ${a[k]} vs ${b[k]}`);
  }
  assert.deepStrictEqual(js.ranking, py.ranking, label + " ranking");
  assert.deepStrictEqual(js.excluded, py.excluded, label + " excluded");
  assert.deepStrictEqual(js.warnings, py.warnings, label + " warnings");
  assert.deepStrictEqual(js.filters, py.filters, label + " filters");
  assert.strictEqual(js.person, py.person, label + " person status");
}

let n = 0, sel = 0;
cases.forEach((c, i) => {
  const label = `#${i} ${c.file}/${c.preset || "(default)"} τ=${c.temperature} seed=${c.seed} budget=${c.budget}${c.unit === "tokens" ? "t" : ""} « ${c.context.slice(0, 24)} »`;
  compare(pyOut[i], runJs(c), label);
  n++; sel += (pyOut[i].selected || []).length;
});
console.log(`ok   ${n} cases identical in Python and JavaScript (${sel} selected items compared)`);

// r31 R8, the expected verdicts (both sides are equal above; here, what they are)
{
  const st = f => { const r = COFSELECT.select(loadCof(F[f]), { preset: "default", context: CONTEXT, budget: 40, today: TODAY }); return [r.person, r.selected.length, r.warnings.some(w => /hard rule 2/.test(w))]; };
  for (const f of ["ficString", "ficNull", "ficZero", "ficAbsent"]) assert.deepStrictEqual(st(f), ["unresolved", 0, true], "R8 " + f);
  assert.deepStrictEqual(st("ficAbsentReal").slice(0, 1), ["private"], "R8 subject_is_real_person with fictional absent: real");
  assert.ok(st("ficAbsentReal")[1] > 0, "R8: real with a valid consent: selectable");
  assert.deepStrictEqual(st("ficAbsentRealExpired"), ["private", 0, true], "R8: real, consent expired: refused");
  const nm = COFSELECT.select(loadCof(F.ficNamed), { preset: "default", context: CONTEXT, budget: 40, today: TODAY });
  assert.strictEqual(nm.excluded["memories/ev3"], "consent", "R8: a named person whose fictional is malformed: the memory left out");
  console.log("ok   R8: a non-boolean `fictional` is unresolved (refused) on both sides; subject_is_real_person with `fictional` absent is real");
}

// r31 R6, the expected verdicts
{
  const r = f => COFSELECT.select(loadCof(F[f]), { preset: "default", context: "", budget: 40, allowExplicit: true, today: TODAY });
  const a = r("r6"), b = r("r6Intimate");
  assert.ok(!a.memories.includes("x1") && a.excluded["memories/x1"] === "explicit" && a.memories.includes("m2"), JSON.stringify(a.memories));
  assert.ok(b.memories.includes("x1"), JSON.stringify(b.memories));
  for (const f of ["r6Nudity", "r6Flag"]) assert.ok(r(f).memories.includes("x1"), f + ": " + JSON.stringify(r(f).memories));
  const c = r("r6NoScope");
  assert.ok(!c.memories.includes("x1") && c.excluded["memories/x1"] === "explicit", JSON.stringify(c.memories));
  console.log("ok   R6: a real person's explicit memory needs the scope `intimate` (left out without it, selected with it), both sides");
  console.log("ok   r31-C: `explicit: nudity` (or only the variant's nudity) needs `nudity` or `intimate` — selected with `nudity`, left out with neither, both sides");
}

// hard rule 1 (1.2.3.1), the expected verdicts: a flagged conversation is never selected in a minor's preset, an unknown-age one or a
// scene with a minor; the adult preset keeps it
{
  const r = (preset, o) => COFSELECT.select(loadCof(F.flagged), Object.assign({ preset, context: CONTEXT, budget: 40, personal: true, today: TODAY }, o || {}));
  const ad = r("default");
  assert.ok(ad.memories.includes("ev2") && ad.memories.includes("ev3"), "adult preset: the flagged conversations stay selectable " + JSON.stringify(ad.memories));
  for (const [p, o] of [["en-12"], ["unk"], ["unk", { unknownAgeMinor: true }], ["default", { minorScene: true }]]) {
    const x = r(p, o), ids = p === "unk" ? ["ev2"] : ["ev2", "ev3"];
    assert.ok(ids.every(v => !x.memories.includes(v) && x.excluded["memories/" + v] === "inappropriate-minor"),
      `${p} ${JSON.stringify(o || {})}: flagged left out ` + JSON.stringify([x.memories, x.excluded]));
  }
  console.log("ok   1.2.3.1: a conversation flagged « mentions sexual content » is left out of a minor's preset, an unknown-age one and a scene with a minor (inappropriate-minor), kept in an adult preset — both sides");
}

// the worked example of § 7 quater, in JavaScript alone
{
  const r = COFSELECT.select(loadCof(CLARA), { preset: "default", context: CONTEXT, budget: 10 });
  const s = Object.fromEntries(r.ranking.map(x => [x.id, x.score]));
  assert.strictEqual(s.ev3, 58.78125); assert.strictEqual(s.ev4, 48.75); assert.strictEqual(s.val1, 47.777778);
  assert.strictEqual(s.ev2, 46.665165); assert.strictEqual(s.bel1, 41.111111); assert.strictEqual(s.stance1, 39.027778);
  assert.deepStrictEqual(r.psyche, ["wound1", "val1", "val2", "bel1", "bel2", "want1", "hab2"]);
  assert.deepStrictEqual(r.memories, ["ev2", "ev3", "ev4"]);
  const r8 = COFSELECT.select(loadCof(CLARA), { preset: "default", context: CONTEXT, budget: 10, temperature: 8, seed: 7 });
  assert.deepStrictEqual(r8.psyche, ["wound1", "val1", "val2", "val4", "bel2", "need1", "stance2", "hab2"]);
  assert.deepStrictEqual(r8.memories, ["ev3", "ev4"]);
  const rng = COFSELECT.mulberry32(1);
  assert.deepStrictEqual([rng(), rng(), rng()], [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  assert.strictEqual(COFSELECT.fold("  Électrique\tÉLAN "), "electrique elan");
  assert.deepStrictEqual([...COFSELECT.tokens(CONTEXT)].sort(), ["dream", "electric", "martian", "sheep"]);
  console.log("ok   worked example, sampled example, PRNG vector, folding and tokens (§ 7 quater point 8)");
}

// three cases through the real CLI (`cof select --json`), the way a user runs it
for (const [file, args, opts] of [
  [CLARA, ["--context", CONTEXT, "--budget", "10"], { preset: "default", context: CONTEXT, budget: 10 }],
  [CLARA, ["--preset", "en-65", "--budget", "300t", "--temperature", "6", "--seed", "1"], { preset: "en-65", budget: 300, budgetUnit: "tokens", temperature: 6, seed: 1 }],
  [F.edited, ["--context", CONTEXT, "--budget", "40", "--keep-secrets", "--keep-dangerous", "--personal"], { preset: "default", context: CONTEXT, budget: 40, keepSecrets: true, hostActs: false, personal: true }],
]) {
  const py = JSON.parse(execFileSync("python3", ["-m", "cof_cli.cli", "select", file, ...args, "--json"], { cwd: path.join(ROOT, "cli"), maxBuffer: 1 << 26, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }));
  const today = new Date(); const td = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const js = COFSELECT.select(loadCof(file), Object.assign({ today: td, unknownAgeMinor: true }, opts));   // the CLI reads an unknown age as a minor by default (ED-16)
  compare(py, js, "cli " + args.join(" "));
}
console.log("ok   3 cases identical through `cof select --json`");

function shortOf(t) { return COFSELECT.shortClause(t).slice(0, 25); }
// the compact renderer: no intro paragraph, markers, secrets as one line, rules as the character's own
{
  const cof = loadCof(F.edited);
  const r = COFSELECT.select(cof, { preset: "default", context: CONTEXT, budget: 40, keepSecrets: true, personal: true });
  const txt = COFSELECT.renderCompact(cof, r);
  assert.ok(!/Rendered from the psyche nodes/.test(txt), "no intro paragraph");
  const bel2 = require(path.join(F.edited, "elements/psyche/bel2/psyche-node.json")).gist.en;
  const bel2Line = txt.split("\n").find(l => l.includes(shortOf(bel2)) && l.includes("belief"));
  assert.ok(bel2Line && /secret — context only, never say or quote it/.test(bel2Line), "H5-11: with keepSecrets a secret psyche node is context, marked like a secret memory");
  assert.ok(!txt.includes("There are things she does not tell."), "no more « one line » for a node kept as context");
  assert.ok(/secret — context only, never say or quote it/.test(txt), "secret memory marked");
  const off = COFSELECT.renderCompact(cof, COFSELECT.select(cof, { preset: "default", context: CONTEXT, budget: 40, personal: true }));
  assert.ok(!off.includes(shortOf(bel2)) && !/secret — context only/.test(off), "H5-11: without keepSecrets neither a secret node nor a secret memory is written");
  assert.ok(/\[value · core\]/.test(txt) && /lived with this user/.test(txt) && /about: you, the user/.test(txt));
  assert.ok(txt.split("\n").length < 50);
  console.log("ok   compact renderer");
}
// ---- PA-15 (regression check): a 3 MB gist read by 6 000 variants — bounded like selection.py (MAX_TEXT, MAX_CANDIDATES)
{
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, "spec/examples/01-clara-text-only/manifest.json"), "utf8"));
  const pid = m.default_preset || Object.keys(m.presets)[0], W = [];
  for (let i = 0; i < 3000; i++) W.push((i * 7919).toString(36) + "word");
  const g = []; for (let i = 0; i < 300000; i++) g.push(W[(i * 31) % 3000]);
  const big = { gist: { en: "hello " + g.join(" ") } }, mem = {};
  m.elements = m.elements || {}; m.elements.memories = { variants: {} }; m.presets[pid].slots = m.presets[pid].slots || {}; m.presets[pid].slots.memories = [];
  for (let i = 0; i < 6000; i++) { m.elements.memories.variants["m" + i] = { kind: "moment", label: "m" + i, memory: "x.json" }; m.presets[pid].slots.memories.push("m" + i); mem["m" + i] = big; }
  const t = Date.now(), r = COFSELECT.select({ manifest: m, memories: mem, psyche: {} }, { preset: pid, context: "hello", today: "2026-11-13" });
  const caps = Object.values(r.excluded).filter(x => x === "cap").length;
  assert.ok(Date.now() - t < 15000 && caps === 1000 && r.warnings.some(w => /\(cap\)/.test(w)), `PA-15: ${Date.now() - t} ms, ${caps} capped`);
  console.log(`ok   PA-15: 6 000 variants of a 3 MB gist selected in ${Date.now() - t} ms, 1 000 over the cap`);
}
// audit n° 2: « fictional » + a real person's consent — the same reading, use by use, in both (fictionBoth, personStatus, personUse)
{
  const PYB = `import json,sys\nfrom cof_cli.selection import fiction_both, person_status, person_use\nout={}\nfor k,d in json.loads(sys.argv[1]).items():\n    m=json.load(open(d+"/manifest.json",encoding="utf-8"))\n    out[k]=[fiction_both(m,"id1"),person_status(m,"id1"),[list(person_use(m,"id1",u,today="${TODAY}")) for u in ("persona","images","nudity","intimate")]]\nprint(json.dumps(out))`;
  const dirs = { ficBoth: F.ficBoth, ficBothGood: F.ficBothGood, realConsent: F.realConsent };
  const pyB = JSON.parse(execFileSync("python3", ["-c", PYB, JSON.stringify(dirs)], { cwd: path.join(ROOT, "cli"), encoding: "utf-8" }));
  for (const [k, d] of Object.entries(dirs)) {
    const m = readJson(path.join(d, "manifest.json"));
    const js = [COFSELECT.fictionBoth(m, "id1"), COFSELECT.personStatus(m, "id1"), ["persona", "images", "nudity", "intimate"].map(u => COFSELECT.personUse(m, "id1", u, TODAY))];
    assert.deepStrictEqual(js, pyB[k], `audit n° 2 parity for ${k}`);
  }
  assert.strictEqual(pyB.ficBoth[0], true); assert.strictEqual(pyB.ficBoth[1], "private"); assert.strictEqual(pyB.ficBoth[2][0][0], "refused");
  assert.strictEqual(pyB.ficBothGood[1], "private"); assert.strictEqual(pyB.ficBothGood[2][0][0], "allowed"); assert.strictEqual(pyB.realConsent[0], false);
  console.log("ok   audit n° 2: « fictional » + a real person's consent — read as a real non-public person, the same in JS and Python, use by use");
}
fs.rmSync(WORK, { recursive: true, force: true });
console.log(`\ncofselect parity: all passed`);
