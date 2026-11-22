#!/usr/bin/env node
/* Decision 15 = B (owner, 22 Nov. 2026; hard rule on minors): a NUMERIC adult age next to a text that suggests a minor — the builder's
   Checks say it, per preset, against that character's describing texts (the card of the preset's personality variant and the character's
   summary: COFAGE.describingTexts, the one list = cli agesignals.DESCRIBING), quoting at most three passages; never the memories nor the
   psyche nodes; never blocking; « major », as the « declared adult despite a text signal » line of 1.2.3.
   Parity with the Python side: for each case the verdict and the quoted passage equal what cli/cof_cli/agesignals.py gives for the same
   card and summary at the same age (cases of cli/tests/test_d15_declared_age_signal.py): « a 16-year-old » in the description at 34 →
   warning; the same sentence only in a memory → none; « mother of a 10 year old » → warning (a known false alert, accepted); in the
   summary at 40 → warning; in the scenario → warning (the full card list); age 17 → not this warning (other rules apply); no age → unchanged (no such line). Construire is not refused.
   The six languages of the line; the creation by AI's notes carry the same note (cofdraft.js `ageDeclaredSignal`).
   F2 (review of lot 1): the published sample viewer/samples/clara-mercier.cof gives exactly one line (one per character and passage).
   Usage: node tests/builder/d15_age_signal_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-d15-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd, input) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd, input });
const CLI = path.join(ROOT, "cli");
const EX = path.join(ROOT, "spec", "examples", "01-clara-text-only");
const SIXTEEN = "She took in a 16-year-old runaway last winter.";
/* a copy of example 01 (Clara, 34, one personality card), patched, packed */
function pack(name, { desc, summary, age, memory, scen } = {}) {
  const src = path.join(WORK, "src-" + name), out = path.join(WORK, name + ".cof");
  fs.rmSync(src, { recursive: true, force: true }); fs.cpSync(EX, src, { recursive: true });
  const mf = path.join(src, "manifest.json"), m = JSON.parse(fs.readFileSync(mf, "utf8"));
  const cf = path.join(src, "elements/personality/p1/card.json"), card = JSON.parse(fs.readFileSync(cf, "utf8"));
  if (desc) card.data.description = desc + " " + card.data.description;
  if (scen) card.data.scenario = scen + " " + (card.data.scenario || "");
  if (summary) m.summary = summary;
  if (age === null) delete m.presets.default.age_override; else if (age !== undefined) m.presets.default.age_override = { value: age, unit: "years", basis: "declared" };
  if (memory) {
    fs.mkdirSync(path.join(src, "elements/memories/ev1"), { recursive: true });
    fs.writeFileSync(path.join(src, "elements/memories/ev1/memory.json"), JSON.stringify({ gist: { en: memory }, nature: ["experienced"], fidelity: "clear", origin: "authored", visibility: "canon", disclosure: "open" }, null, 2) + "\n");
    m.elements.memories = { variants: { ev1: { kind: "moment", label: "the runaway", memory: "elements/memories/ev1/memory.json" } } };
    m.presets.default.slots.memories = ["ev1"]; m.cof = "1.2";
  }
  fs.writeFileSync(cf, JSON.stringify(card, null, 2) + "\n"); fs.writeFileSync(mf, JSON.stringify(m, null, 2) + "\n");
  const r = py(["-m", "cof_cli.cli", "pack", src, "-o", out, "--force"], CLI);
  if (r.status !== 0) throw new Error("pack failed: " + r.stdout + r.stderr);
  /* the Python verdict for the same card, summary and age (agesignals.describing_texts → texts_signals → signal_line) */
  const v = py(["-c", "import json,sys;from cof_cli import agesignals as A;o=json.load(sys.stdin);a=o['age'];"
    + "sig=A.texts_signals(A.describing_texts(o['card'],{'summary':o['summary']})) if isinstance(a,(int,float)) and a>=18 else [];print(json.dumps(A.signal_line(sig) if sig else None))"],
    CLI, JSON.stringify({ card, summary: m.summary, age: m.presets.default.age_override ? m.presets.default.age_override.value : null }));
  if (v.status !== 0) throw new Error(v.stderr);
  return { file: out, pyQuote: JSON.parse(v.stdout) };
}
const CASES = [   // name, patch, warning expected (with the passage)
  ["description-34", { desc: SIXTEEN }, "« 16-year-old »"],
  ["memory-only-34", { memory: "I remember the night: " + SIXTEEN + " I was a schoolgirl once too." }, null],
  ["mother-34", { desc: "Mother of a 10 year old boy." }, "« 10 year old »"],
  ["summary-40", { summary: "A schoolgirl at heart, a designer by day.", age: 40 }, "« schoolgirl »"],
  ["age-17", { desc: SIXTEEN, age: 17 }, null],
  ["no-age", { desc: SIXTEEN, age: null }, null],
  ["no-signal-34", {}, null],
  ["scenario-34", { scen: SIXTEEN }, "« 16-year-old »"],   // the full card list by default (owner, 22 Nov., 16:44)
];
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); } catch (e) {} fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(d); }); });
const LINE = {
  fr: "Âge déclaré : 34 ans, mais le texte évoque un mineur (« 16-year-old »). Détection approximative : un adulte qui raconte son enfance ou parle de son enfant la déclenche aussi. Vérifiez ; votre déclaration, sous votre responsabilité.",
  en: "Declared age: 34, but the text suggests a minor (« 16-year-old »). Approximate detection: an adult who tells of their childhood or speaks of their child triggers it too. Check; your declaration, your responsibility.",
  de: "Angegebenes Alter: 34 Jahre", es: "Edad declarada: 34 años", zh: "声明年龄：34 岁", ja: "宣言された年齢：34 歳",
};

(async () => {
  const files = CASES.map(([n, p]) => pack(n, p));
  await new Promise(r => server.listen(0, r)); const URL0 = `http://localhost:${server.address().port}/builder/?nowelcome`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, locale: "fr-FR" });
  await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  await page.goto(URL0); await page.waitForTimeout(800);
  await page.evaluate(() => { if (typeof welcomeClose === "function") try { welcomeClose(true); } catch (e) {} if (MODE !== "advanced") setMode("advanced"); });
  const open = async file => { await page.evaluate(() => { window.__prev = S.loadedManifest; }); await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await page.waitForTimeout(400); };
  const lines = () => page.evaluate(() => runChecks().filter(i => i.code === "age-declared-signal").map(i => i.sev + "|" + i.msg));

  for (const [i, [name, , want]] of CASES.entries()) {
    await open(files[i].file);
    const L = await lines();
    const mem = await page.evaluate(() => Object.keys(S.memories || {}).length);
    if (want) check(L.length === 1 && L[0].startsWith("major|Preset default : ") && L[0].includes(want), `${name}: one « major » line quoting ${want} ` + JSON.stringify(L));
    else check(L.length === 0, `${name}: no such line ` + JSON.stringify(L));
    check((L.length > 0) === (files[i].pyQuote !== null) && (!want || files[i].pyQuote === want), `${name}: same verdict as the Python side (${JSON.stringify(files[i].pyQuote)})`);
    if (name === "memory-only-34") check(mem === 1, "memory-only-34: the memory is there (and not read)");
    if (name === "description-34") {
      check(L[0] === "major|Preset default : " + LINE.fr, "the French text, as proposed " + JSON.stringify(L[0]));
      check(!(await page.evaluate(() => runChecks().some(i => i.sev === "error"))), "never blocking: no error in the Checks");
      for (const l of ["en", "de", "es", "zh", "ja"]) { await page.evaluate(l => setLang(l), l); const x = await lines(); check(x.length === 1 && x[0].includes(LINE[l]) && !x[0].includes("Détection approximative"), `${l}: ${x[0] && x[0].slice(0, 110)}`); }
      await page.evaluate(() => setLang("fr"));
      /* a second preset (an extends) at 17: only the adult preset has the line */
      await page.evaluate(() => { S.presets.young = { label: "young", slots: JSON.parse(JSON.stringify(S.presets.default.slots)), age_override: 17 }; });
      const L2 = await lines(); check(L2.length === 1 && /Preset default/.test(L2[0]), "per preset: a preset at 17 has no such line, the one at 34 keeps it " + JSON.stringify(L2));
      await page.evaluate(() => { delete S.presets.young; });
      /* Construire is not refused: the window opens */
      await page.evaluate(() => { window.__dl.length = 0; go("build"); }); await page.click("#btnBuild");
      check(!!(await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }).catch(() => null)), "Construire: the build window opens (not refused)");
      await page.click('#dlg.on .dbtns button[data-v="false"]'); await page.waitForTimeout(300);
    }
  }
  /* the box at the bottom of the Checks (owner, 22 Nov., 16:44): unticked by default; ticked, THIS warning reads only the description and
     the personality — « 16-year-old » in the scenario: a warning by default, none when ticked; in the description: a warning in both;
     remembered in the browser (cofb-age-narrow); re-running the checks applies it at once */
  const iScen = CASES.findIndex(c => c[0] === "scenario-34");
  await open(files[iScen].file);
  const box = () => page.evaluate(() => { go("checks"); const c = document.getElementById("chkAgeNarrow"); const row = document.getElementById("ageNarrowRow"); const sec = document.getElementById("step-checks"); return c ? { on: c.checked, last: [...sec.children].filter(x => x.offsetParent !== null || x.id === "ageNarrowRow").pop().id, label: row.textContent.trim() } : null; });
  let B = await box();
  check(B && B.on === false && B.last === "ageNarrowRow" && B.label === "Limiter la détection d'âge dans les textes à la description et à la personnalité (en cas de fausses alertes ; non recommandé)", "the box: at the very bottom of the Checks, unticked by default " + JSON.stringify(B));
  check((await lines()).length === 1, "scenario « 16-year-old », box unticked: the warning");
  await page.click("#btnRunChecks"); await page.waitForTimeout(300);
  await page.check("#chkAgeNarrow"); await page.waitForTimeout(400);
  check(await page.evaluate(() => ![...document.querySelectorAll("#issueList li")].some(li => /Âge déclaré : 34 ans/.test(li.textContent))), "ticked: the shown Checks re-run at once, the warning gone");
  check((await lines()).length === 0, "scenario « 16-year-old », box ticked: no warning");
  check(await page.evaluate(() => { try { return localStorage.getItem("cofb-age-narrow"); } catch (e) { return "x"; } }) === "1", "remembered in the browser");
  const other = await page.evaluate(() => runChecks().filter(i => i.sev === "error").length);
  await open(files[0].file); check((await lines()).length === 1, "description « 16-year-old », box ticked: still the warning");
  await page.reload(); await page.waitForTimeout(800); await page.evaluate(() => { if (typeof welcomeClose === "function") try { welcomeClose(true); } catch (e) {} if (MODE !== "advanced") setMode("advanced"); });
  B = await box(); check(B && B.on === true, "after a reload: still ticked");
  for (const l of ["en", "de"]) { await page.evaluate(l => setLang(l), l); const tx = await page.evaluate(() => document.getElementById("ageNarrowRow").textContent.trim()); check(l === "en" ? tx === "Limit the age detection in texts to the description and the personality (in case of false alerts; not recommended)" : /^Die Alterserkennung/.test(tx), `${l}: the box's label`); }
  await page.evaluate(() => setLang("fr"));
  /* the box changes only this warning: the ageless path below still reads everything */
  await page.uncheck("#chkAgeNarrow"); await page.waitForTimeout(200);
  check(await page.evaluate(() => { try { return localStorage.getItem("cofb-age-narrow"); } catch (e) { return "x"; } }) === "0" && other === 0, "unticked again: remembered");
  await page.check("#chkAgeNarrow");
  await open(files[iScen].file);
  await page.evaluate(() => { S.presets.default.age_override = 18; S.presets.default._ageless = true; S.presets.default._ageBasis = "declared"; });
  check(await page.evaluate(() => runChecks().some(i => /Déclaré adulte par l'auteur malgré un signal de minorité/.test(i.msg))), "box ticked: « adulte, sans âge précis » still reads the scenario (its path unchanged)");
  await page.evaluate(() => go("checks")); await page.uncheck("#chkAgeNarrow");
  /* « adulte, sans âge précis » keeps its own path (no second line) */
  await open(files[0].file);
  await page.evaluate(() => { S.presets.default.age_override = 18; S.presets.default._ageless = true; S.presets.default._ageBasis = "declared"; });
  const LA = await page.evaluate(() => runChecks().filter(i => /Déclaré adulte par l'auteur malgré un signal de minorité/.test(i.msg) || i.code === "age-declared-signal").map(i => (i.code || "") + "|" + i.msg.slice(0, 60)));
  check(LA.length === 1 && !LA[0].startsWith("age-declared-signal"), "ageless adult: only the 1.2.3 line, not this one " + JSON.stringify(LA));
  /* F2 (review of lot 1): the published flagship, viewer/samples/clara-mercier.cof (read, never written) — its summary « depicted from age 12
     to 65 » touches every adult preset: exactly ONE line, naming them all, the ages as a range; the box still removes it; several
     presets with one passage each are said once per passage */
  await open(path.join(ROOT, "viewer", "samples", "clara-mercier.cof"));
  const CL = await page.evaluate(() => { const is = runChecks(); renderIssues(is); return { L: is.filter(i => i.code === "age-declared-signal").map(i => i.sev + "|" + i.msg), li: [...document.querySelectorAll("#issueList li")].filter(li => !li.querySelector("li") && /mais le texte évoque un mineur/.test(li.textContent)).length,
    adults: Object.keys(S.presets).filter(p => !agelessOf(p) && Number(presetAge(p)) >= 18).length, name: S.identities[S.defaultIdentity].name }; });
  check(CL.L.length === 1 && CL.li === 1, "F2 the Clara sample: exactly one such line in the Checks, one rendered " + JSON.stringify(CL));
  check(CL.adults >= 2 && CL.L[0] && CL.L[0].startsWith(`major|Tous les presets adultes de « \u2068${CL.name}\u2069 » : Âges déclarés : de 29 à 65 ans, mais le texte évoque un mineur (« age 12 »`), "F2 the line names every adult preset (« Tous les presets adultes de « Clara Mercier » ») and the ages as a range " + JSON.stringify(CL.L));
  await page.evaluate(() => go("checks")); await page.check("#chkAgeNarrow"); await page.waitForTimeout(200);
  check(await page.evaluate(() => runChecks().filter(i => i.code === "age-declared-signal").length === 0), "F2 the Clara sample: the box still removes it");
  await page.uncheck("#chkAgeNarrow");
  /* a list when not every adult preset is concerned; one line per passage */
  const PL = await page.evaluate(() => { const ids = Object.keys(S.presets).filter(p => !agelessOf(p) && Number(presetAge(p)) >= 18); const I = S.identities[S.defaultIdentity]; I.summary = "A designer from Lyon.";
    const c = Object.values(S.elements.personality.variants).find(v => v.card); const d = c.card.data || c.card; d.description = (d.description || "") + " She took in a 16-year-old runaway last winter.";
    const using = ids.filter(p => (resolved(p).personality || []).some(v => v.card === c.card)); const L = runChecks().filter(i => i.code === "age-declared-signal").map(i => i.msg); I.summary = "Depicted from age 12 to 65."; const L2 = runChecks().filter(i => i.code === "age-declared-signal").map(i => i.msg); d.description = d.description.replace(" She took in a 16-year-old runaway last winter.", ""); return { using, L, L2, ids }; });
  check(PL.using.length >= 1 && PL.L.length === 1 && (PL.using.length === 1 ? PL.L[0].startsWith(`Preset ${PL.using[0]} : `) : PL.L[0].startsWith(`Presets ${PL.using.join(", ")} : `)), "F2 a passage of one card: one line naming the presets that use it " + JSON.stringify(PL));
  { const rest = PL.ids.filter(p => !PL.using.includes(p)); check(PL.L2.length === 2 && PL.L2.some(x => x.startsWith(`Presets ${rest.join(", ")} : Âges déclarés`)) && PL.L2.some(x => x.startsWith(`Preset ${PL.using[0]} : Âge déclaré`)), "F2 two passages: one line each — the presets not concerned by the card's passage listed, not « tous » " + JSON.stringify(PL.L2)); }
  await page.evaluate(() => setLang("en"));
  check(await page.evaluate(() => { S.identities[S.defaultIdentity].summary = "Depicted from age 12 to 65."; return runChecks().filter(i => i.code === "age-declared-signal").map(i => i.msg); }).then(L => L.some(x => /^All adult presets of “\u2068.+\u2069” : Declared ages: 29 to 65, but the text suggests a minor/.test(x))), "F2 en: « All adult presets of “…” : Declared ages: 29 to 65 … »");
  await page.evaluate(() => setLang("fr"));
  /* the creation by AI: the draft's note, from cofdraft.js, in the page's language (the review screen lists AS.notes) */
  const N = await page.evaluate(sx => { const n = COFDRAFT.normalize({ language: "en", identity: { name: "Mara", fictional: true, morphology: { class: "human" }, age: 34 }, card: { description: sx } }, { lang: "fr" }); return n.notes.filter(x => x.code === "ageDeclaredSignal").map(x => [x.msg, !!x.hard, !!x.block]); }, SIXTEEN);
  check(N.length === 1 && N[0][0] === LINE.fr && !N[0][1] && !N[0][2], "creation by AI: the note ageDeclaredSignal, same words, never a block " + JSON.stringify(N));
  check(errors.length === 0, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
