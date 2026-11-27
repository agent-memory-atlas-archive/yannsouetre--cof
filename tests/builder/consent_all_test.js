#!/usr/bin/env node
/* Builder — every character's consent is written back (review of lot 2 r35, B-2; hard rule 2).
   The Rights form shows ONE character's consent (« Identité concernée »). A real person's consent recorded on ANOTHER character of an
   opened file was dropped at « Construire » and « Exporter le .cof » (« ✓ Rien de sensible à retirer. »), its proof left unreferenced.
   On example 11 (Clara Mercier + the Martian), the Martian declared a real person with a consent and a proof file:
   - « Construire »: the Martian's consent is written exactly as recorded (scopes in their order, date, jurisdictions, proof) and the proof
     stays referenced; Clara (fictional, no consent) gets none; both command lines say what they say for the source;
   - « Exporter le .cof » of the Martian's preset alone (the form showing Clara): his consent and its proof travel with him;
     « Exporter le .cof » of Clara's preset alone: his proof file does not travel without him;
   - « Identité concernée » switched to the Martian: the form shows HIS consent; a scope added there is written on him, Clara's stays
     as it was (none), and switching back and forth loses nothing;
   - a file whose default character (Clara) carries the consent: the scope order of the record is kept (not the form's option order).
   Usage: node tests/builder/consent_all_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), crypto = require("crypto"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-consentall-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const PY = process.env.PYTHON || "python3", CLI = path.join(ROOT, "cli");
const REL = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
const PROOF = Buffer.from("%PDF-1.4 test consent proof\n"), SHA = crypto.createHash("sha256").update(PROOF).digest("hex");
const CONS = { subject_is_real_person: true, scope: ["likeness-image", "conversational-persona"], granted: "2024-01-01", jurisdictions: ["FR"], proof: [{ type: "signed-document", path: "rights/consent-proof.pdf", sha256: SHA }] };
function packed(name, edit) {
  const d = path.join(WORK, "src-" + name); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec/examples/11-duo-clara-martien"), d, { recursive: true });
  const p = path.join(d, "manifest.json"), m = JSON.parse(fs.readFileSync(p, "utf8")); edit(m); fs.writeFileSync(p, JSON.stringify(m, null, 1));
  fs.mkdirSync(path.join(d, "rights"), { recursive: true }); fs.writeFileSync(path.join(d, "rights/consent-proof.pdf"), PROOF);
  const out = path.join(WORK, name + ".cof"); const r = spawnSync(PY, ["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"], { encoding: "utf8", cwd: CLI });
  fs.rmSync(d, { recursive: true, force: true }); if (r.status !== 0) throw new Error("pack " + name + ": " + r.stdout + r.stderr); return out;
}
const FACTS = `import json,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read("manifest.json"))
print(json.dumps({"root":(m.get("rights") or {}).get("consent"),"ids":{k:{"fictional":I.get("fictional"),"consent":I.get("consent")} for k,I in (m.get("identities") or {}).items()},"proof":[n for n in z.namelist() if n.startswith("rights/")]}))`;
const facts = f => JSON.parse(spawnSync(PY, ["-c", FACTS, f], { encoding: "utf8" }).stdout);
const val = (f, cli) => { const c = path.join(WORK, "v.cof"); fs.copyFileSync(f, c); const r = spawnSync(PY, ["-m", "cof_cli.cli", "validate", c], { cwd: cli, encoding: "utf8" }); fs.rmSync(c); return r.status; };
const REAL = packed("real", m => { m.identities.martien.fictional = false; m.identities.martien.consent = JSON.parse(JSON.stringify(CONS)); });
const REALDEF = packed("realdef", m => { m.fictional = false; m.identities["clara-mercier"].fictional = false; m.identities["clara-mercier"].consent = JSON.parse(JSON.stringify(CONS)); m.rights.consent = JSON.parse(JSON.stringify(CONS)); });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r)); const B = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async file => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!127)/, r => r.abort());
    await ctx.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(B + "builder/?nowelcome"); await p.waitForTimeout(700); await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 90000 }); await p.waitForTimeout(800);
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); return p; };
  const write = async (p, act, name) => { await p.evaluate(() => { window.__dl.length = 0; }); await p.evaluate(a => { go("build"); if (a === "build") document.getElementById("btnBuild").click(); else exportPresets(a, "X"); }, act);
    for (let i = 0; i < 16; i++) { await p.waitForTimeout(500); const st = await p.evaluate(() => ({ d: !!document.querySelector("#dlg.on"), done: window.__dl.some(b => /zip/.test(b.type)) && !_building })); if (st.done) break; if (st.d) await p.evaluate(() => document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]')?.click()); }
    await p.waitForTimeout(800);
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => /zip/.test(x.type)).pop(); if (!b) return null; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    if (!b64) return null; const f = path.join(WORK, name + ".cof"); fs.writeFileSync(f, Buffer.from(b64, "base64")); return f; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* final check (F-1): a non-default real person with a valid consent, file untouched — the Checks say neither « … n'est pas repris à la
     reconstruction … » (the consent IS written back) nor « … sans consentement valable … » (his own record has the scope) */
  { const p = await open(REAL); const L = await p.evaluate(() => runChecks().filter(i => /onsentement|consent/.test(i.msg)).map(i => i.sev + ": " + i.msg));
    check(!L.some(x => /n'est pas repris à la reconstruction/.test(x)) && !L.some(x => /martien.*sans consentement valable/.test(x)), "F-1: no false line about the Martian's consent " + JSON.stringify(L).slice(0, 400));
    await p.context().close(); }

  /* final check (F-2, hard rule 2): a partial consent on the Martian (date cleared, or every scope unselected), the form switched back to
     Clara — the Checks refuse it naming him, and « Construire » writes no file (cof validate would refuse it) */
  for (const [how, clear, re] of [["date cleared", 'document.getElementById("c_granted").value = ""', /Consentement de « [^»]*artien[^»]* » : « Accordé le » est vide/],
                                  ["every scope unselected", 'for (const o of document.getElementById("c_scope").options) o.selected = false', /Consentement de « [^»]*artien[^»]* » : « Portée accordée » est vide/]]) {
    const p = await open(REAL);
    await p.evaluate(js => { go("rights"); const ci = document.getElementById("c_identity"); ci.value = "martien"; ci.dispatchEvent(new Event("change")); (new Function(js))();
      ci.value = "clara-mercier"; ci.dispatchEvent(new Event("change")); }, clear);
    const L = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
    const f = await write(p, "build", "real-partial-" + how.split(" ")[0]);
    check(L.some(x => re.test(x)) && !f, `F-2: ${how} on the Martian, form back on Clara — the Checks refuse it naming him, no file written ${JSON.stringify(L).slice(0, 300)} file=${!!f}`);
    await p.context().close(); }

  { const p = await open(REAL); const f = await write(p, "build", "real-build"); const F = f ? facts(f) : {};
    check(f && same(F.ids.martien.consent, CONS) && F.ids.martien.fictional === false && !F.ids["clara-mercier"].consent && F.proof.includes("rights/consent-proof.pdf") && F.root === null,
      "« Construire »: the Martian's consent written exactly as recorded, the proof file kept and referenced; Clara none; root none " + JSON.stringify(F));
    check(f && val(f, CLI) === val(REAL, CLI) && (!REL || val(f, REL) === val(REAL, REL)), "« Construire »: both command lines give the source's verdict");
    const pm = await p.evaluate(() => Object.keys(S.presets).filter(k => ownerP(k) === "martien")), pc = await p.evaluate(() => Object.keys(S.presets).filter(k => ownerP(k) === "clara-mercier"));
    const fm = await write(p, [pm[0]], "real-part-martien"), FM = fm ? facts(fm) : {};
    check(fm && FM.ids && same((FM.ids.martien || {}).consent || FM.root, CONS) && FM.proof.includes("rights/consent-proof.pdf"), "« Exporter le .cof » of the Martian's preset (form on Clara): his consent and proof travel with him " + JSON.stringify(FM));
    const fc = await write(p, [pc[0]], "real-part-clara"), FC = fc ? facts(fc) : {};
    /* lot 2 (4.a), with F-3 here: the Martian, named by a kept memory, keeps his identity record — so his consent and its proof travel with it */
    check(fc && (FC.ids.martien ? same(FC.ids.martien.consent, CONS) && FC.ids.martien.fictional === false && FC.proof.includes("rights/consent-proof.pdf") : !FC.proof.includes("rights/consent-proof.pdf")),
      "« Exporter le .cof » of Clara's preset: the Martian's proof travels only with his record (lot 2: his cited record keeps his consent as recorded) " + JSON.stringify(FC));
    await p.context().close(); }

  { const p = await open(REAL);
    const shown = await p.evaluate(() => { const ci = document.getElementById("c_identity"); ci.value = "martien"; ci.dispatchEvent(new Event("change")); return { scope: [...document.getElementById("c_scope").selectedOptions].map(o => o.value).sort(), granted: document.getElementById("c_granted").value, real: document.getElementById("c_real").value }; });
    check(same(shown.scope, ["conversational-persona", "likeness-image"]) && shown.granted === "2024-01-01" && shown.real === "yes", "« Identité concernée » = the Martian: the form shows his consent " + JSON.stringify(shown));
    await p.evaluate(() => { for (const o of document.getElementById("c_scope").options) if (o.value === "voice-synthesis") o.selected = true; const ci = document.getElementById("c_identity"); ci.value = "clara-mercier"; ci.dispatchEvent(new Event("change")); ci.value = "martien"; ci.dispatchEvent(new Event("change")); ci.value = "clara-mercier"; ci.dispatchEvent(new Event("change")); });
    const back = await p.evaluate(() => ({ scope: [...document.getElementById("c_scope").selectedOptions].map(o => o.value), granted: document.getElementById("c_granted").value }));
    check(!back.scope.length && !back.granted, "back on Clara: her form is empty, as her record (no consent invented) " + JSON.stringify(back));
    const f = await write(p, "build", "real-switch"), F = f ? facts(f) : {};
    check(f && same(F.ids.martien.consent.scope, ["likeness-image", "conversational-persona", "voice-synthesis"]) && same(F.ids.martien.consent.proof, CONS.proof) && F.ids.martien.consent.granted === "2024-01-01" && !F.ids["clara-mercier"].consent,
      "a scope added on the Martian's form is written on him (recorded order kept, proof kept); Clara still none " + JSON.stringify(F.ids));
    await p.context().close(); }

  { const p = await open(REALDEF); const f = await write(p, "build", "realdef-build"), F = f ? facts(f) : {};
    check(f && same(F.ids["clara-mercier"].consent, CONS) && same(F.root, CONS) && F.proof.includes("rights/consent-proof.pdf"), "the default character's consent: written with the scope order of the record " + JSON.stringify(F.ids["clara-mercier"]));
    await p.context().close(); }

  check(!errors.length, "no page error " + JSON.stringify(errors));
  await browser.close(); server.close();
  console.log(ok ? "\nconsent of every character: all passed" : "\nconsent of every character: FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
