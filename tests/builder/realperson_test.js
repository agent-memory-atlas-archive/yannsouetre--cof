#!/usr/bin/env node
/* Builder — real persons in three statuses and « C'est ma création » (decision of 13 November 2026).
   « Fictif ? » offers three choices (six languages); the Droits step marks consent « requis » / « recommandé »; the Checks warn
   (never block) for a non-public person without consent and give an information line for a public figure; the export
   confirmations follow the table (SOUL.md and « Ouvrir dans le player » refused for a non-public person without consent,
   allowed with a warning for a public figure); `public_figure: true` survives Build → reopen and validates with this CLI and
   with the 1.2.2 CLI (read-only worktree, when present); an old file with `fictional: false` and nothing else opens as
   non-public; the assisted mode asks which of the two (never decides « public »); a card import shows the « C'est ma création
   originale » box, unticked (origin unknown), and ticking it writes tags.ip.original true.
   Usage: node tests/builder/realperson_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-realperson-")));
fs.mkdirSync(WORK, { recursive: true });
const PSYCHE_122 = process.env.COF_REL_CLI || path.resolve(ROOT, "..", "cof-psyche", "cli");   /* COF_REL_CLI: as guided_test.js */          // the released 1.2.2 CLI, read only (never written)
/* lot 15: the released CLI is imported from its folder (cwd) — `-I` used to skip that folder and run the editable install (1.2.0); its version is checked once */
if (fs.existsSync(path.join(PSYCHE_122, "cof_cli"))) { const vv = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "--version"], { encoding: "utf8", cwd: PSYCHE_122 }); if (!/^cof-cli 1\.2\.2\b/.test((vv.stdout || "").trim())) { console.log("FAIL the released CLI in " + PSYCHE_122 + " is not 1.2.2: " + (vv.stdout + vv.stderr).trim()); process.exit(1); } else console.log("ok   the released CLI is " + vv.stdout.trim()); }
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
function packed(name, edit) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), d, { recursive: true });
  if (edit) { const p = path.join(d, "manifest.json"); const m = JSON.parse(fs.readFileSync(p, "utf8")); edit(m); fs.writeFileSync(p, JSON.stringify(m, null, 1)); }
  const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true }); return out;
}
const CLARA = packed("clara");
const OLD_REAL = packed("old-real", m => { m.fictional = false; m.identities.id1.fictional = false; });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
(async () => {
  await new Promise(r => server.listen(0, r)); const browser = await chromium.launch();
  const errors = [];
  const newPage = async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });   // the builder in French (J14: it follows the browser)
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(`http://localhost:${server.address().port}/builder/?nowelcome`); await page.waitForTimeout(700);
    return page;
  };
  const openCof = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1200); };
  const build = async (page, out) => {
    await page.evaluate(() => { window.__dl.length = 0; go("build"); });
    await page.click("#btnBuild"); await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); await page.click("#dlg.on .dbtns .primary");
    await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64"));
  };
  const manifestOf = f => JSON.parse(py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f]).stdout);
  const fictSel = page => page.$eval('#step-identity [data-i="fictional"]', s => ({ value: s.value, options: [...s.options].map(o => [o.value, o.textContent]) }));

  // ---- the three choices, in six languages ----------------------------------------------------------------------------
  let page = await newPage();
  await openCof(page, CLARA);
  await page.evaluate(() => go("identity"));
  let fs0 = await fictSel(page);
  check(JSON.stringify(fs0.options.map(o => o[0])) === '["true","false","public"]' && fs0.value === "true", "« Fictif ? » has three choices, fictional selected for Clara: " + JSON.stringify(fs0.options));
  check(/oui — personnage fictif/.test(fs0.options[0][1]) && /non — personne réelle non publique \(consentement requis\)/.test(fs0.options[1][1]) && /non — personne réelle publique \(consentement recommandé\)/.test(fs0.options[2][1]), "the owner's wording, in French");
  const langs = await page.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); go("identity"); return [l, [...document.querySelectorAll('#step-identity [data-i="fictional"] option')].map(o => o.textContent)]; }));
  for (const [l, opts] of langs) check(opts.length === 3 && opts.every(o => !/personne|personnage/.test(o)) && new Set(opts).size === 3, `the three choices in ${l}: ${opts.join(" | ")}`);
  await page.evaluate(() => { setLang("fr"); go("identity"); });

  // ---- non-public: Checks warn, never block; Droits « requis »; exports refused -----------------------------------------
  await page.selectOption('#step-identity [data-i="fictional"]', "false");
  await page.waitForTimeout(300); await page.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Plus tard/.test(x.textContent)); if (b) b.click(); });
  let st = await page.evaluate(() => ({ f: S.identities.id1.fictional, p: S.identities.id1.public, hint: document.querySelector("#step-identity [data-real-hint]")?.textContent || "" }));
  check(st.f === false && st.p === false && /ne pourra être ni jouée ni exportée/.test(st.hint), "non-public: state and the hint under the field");
  let issues = await page.evaluate(() => runChecks().map(i => [i.sev, i.msg || i.text || JSON.stringify(i)]));
  const priv = issues.filter(i => /personne réelle non publique/.test(i[1]));
  check(priv.length === 1 && priv[0][0] === "major" && /ni joué ni exporté/.test(priv[0][1]) && !issues.some(i => i[0] === "error" && /personne réelle/.test(i[1])), "Checks: one warning (major, not an error) — neither played nor exported " + JSON.stringify(priv));
  await page.evaluate(() => go("rights"));
  check(await page.evaluate(() => { const b = document.querySelector("#consentNeed"); return !b.hidden && b.textContent === "requis" && /requis pour la jouer ou l'exporter/.test(document.querySelector("#consentWhy").textContent); }), "Droits: the consent section says « requis »");
  let plan = await page.evaluate(async () => ({ soul: (await writePlan("soul")).blocks.map(b => b.msg), player: (await writePlan("player")).blocks.map(b => b.msg), cof: (await writePlan("cof")) }));
  check(plan.soul.length === 1 && /^Personne réelle non publique sans consentement valable/.test(plan.soul[0]), "SOUL.md refused for a non-public person without consent: " + plan.soul[0]);
  check(plan.player.length === 1, "« Ouvrir dans le player » refused too (the player would refuse it)");
  check(!plan.cof.blocks.length && plan.cof.lines.some(l => /ni joué ni exporté/.test(l)), "Construire: not blocked, one line says it can be neither played nor exported");

  // ---- public: information line, « recommandé », exports with a warning --------------------------------------------------
  await page.evaluate(() => go("identity"));
  await page.selectOption('#step-identity [data-i="fictional"]', "public");
  await page.waitForTimeout(300); await page.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Plus tard/.test(x.textContent)); if (b) b.click(); });
  issues = await page.evaluate(() => runChecks().map(i => [i.sev, i.msg || i.text || JSON.stringify(i)]));
  const pub = issues.filter(i => /personne réelle publique/.test(i[1]));
  check(pub.length === 1 && pub[0][0] === "info" && /votre déclaration/.test(pub[0][1]) && !issues.some(i => /personne réelle non publique/.test(i[1])), "Checks: an information line for a public figure " + JSON.stringify(pub));
  await page.evaluate(() => go("rights"));
  check(await page.evaluate(() => document.querySelector("#consentNeed").textContent === "recommandé"), "Droits: « recommandé »");
  plan = await page.evaluate(async () => { const s = await writePlan("soul"), p = await writePlan("player"); return { soul: s.blocks.length, soulLines: s.lines, player: p.blocks.length, playerLines: p.lines }; });
  check(plan.soul === 0 && plan.soulLines.some(l => /Personne réelle publique \(déclarée par l'auteur\).*incarnation/.test(l)), "SOUL.md allowed for a public figure, with the warning line");
  check(plan.player === 0 && plan.playerLines.some(l => /confirmation et affichera un bandeau/.test(l)), "« Ouvrir dans le player »: allowed, says the player will ask and show a banner");

  // ---- round trip: Build → validate (this CLI, the 1.2.2 CLI) → reopen ---------------------------------------------------
  const out = path.join(WORK, "public.cof");
  await build(page, out);
  const m = manifestOf(out);
  check(m.identities.id1.public_figure === true && m.identities.id1.fictional === false && m.public_figure === true && m.fictional === false, "built: public_figure true beside fictional false (identity and root copy)");
  let v = py(["-m", "cof_cli.cli", "validate", out]);
  check(/^OK/m.test(v.stdout) && /real public person \(declared by the author/.test(v.stdout), "cof validate OK and names the status");
  if (fs.existsSync(path.join(PSYCHE_122, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", out], PSYCHE_122); check(v.status === 0 && /^OK/m.test(v.stdout), "the 1.2.2 CLI (released) still validates it " + (v.stdout.match(/ERROR.*$/m) || [""])[0]); }
  await page.close(); page = await newPage();
  await openCof(page, out); await page.evaluate(() => go("identity"));
  check((await fictSel(page)).value === "public", "reopened: « non — personne réelle publique » selected");
  const out2 = path.join(WORK, "public2.cof"); await build(page, out2);
  check(manifestOf(out2).identities.id1.public_figure === true, "rebuilt untouched: the declaration stays");
  await page.evaluate(() => go("identity"));
  await page.selectOption('#step-identity [data-i="fictional"]', "true"); await page.waitForTimeout(200);
  const out3 = path.join(WORK, "fict.cof"); await build(page, out3);
  const m3 = manifestOf(out3);
  check(!("public_figure" in m3.identities.id1) && !("public_figure" in m3) && m3.fictional === true, "back to fictional: public_figure gone from the identity and the root");

  // ---- an old file (fictional false, nothing else): non-public ---------------------------------------------------------
  await page.close(); page = await newPage();
  await openCof(page, OLD_REAL); await page.evaluate(() => go("identity"));
  check((await fictSel(page)).value === "false", "an old file with fictional false and no declaration opens as non-public");

  // ---- assisted mode: the author says which -----------------------------------------------------------------------------
  const asked = page.evaluate(() => { AS.draft = { identity: { name: "Someone", fictional: false, real_person_named: "Someone" } }; return asIdentityQuestions(); });
  await page.waitForSelector("#dlg.on .dbtns button", { timeout: 10000 });
  const btns = await page.$$eval("#dlg.on .dbtns button", b => b.map(x => x.textContent));
  check(btns.length === 3 && btns.some(x => /non publique/.test(x)) && btns.some(x => /publique \(ma déclaration\)/.test(x)), "assisted: three answers, the builder never decides « public » itself: " + btns.join(" | "));
  await page.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /ma déclaration/.test(x.textContent)).click());
  check(await asked && await page.evaluate(() => AS.draft.identity.fictional === false && AS.publicFigure === true), "assisted: « public » recorded only on the author's answer");

  // ---- « C'est ma création originale » at a card import ----------------------------------------------------------------
  await page.close(); page = await newPage();
  const card = path.join(WORK, "lou.json");
  fs.writeFileSync(card, JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "Lou Test", description: "Lou plays the cello.", personality: "calm", scenario: "", first_mes: "Hi.", mes_example: "", tags: [], creator: "x", character_version: "1", extensions: {} } }));
  await page.evaluate(() => setMode("advanced"));
  const b64 = fs.readFileSync(card).toString("base64");                    // the path a dropped or opened card takes (routeFiles → importCardFile)
  await page.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "lou.json", { type: "application/json" }); await importCardFile(f); }, b64);
  await page.waitForSelector("#importOrigin:not([hidden])", { timeout: 15000 });
  check(await page.evaluate(() => { const b = document.getElementById("importOrigin"); return b.getBoundingClientRect().height > 20 && getComputedStyle(b).display === "flex" && /C'est ma création originale/.test(b.textContent); }), "T4: the origin bar, no longer hidden, is displayed with its content (the global [hidden] rule does not hide it)");
  let bar = await page.evaluate(() => ({ checked: document.querySelector("#io_orig").checked, label: document.querySelector("#importOrigin label").textContent, why: document.querySelector("#io_why").textContent, ip: S.identities[S._originFor].ip }));
  check(!bar.checked && /C'est ma création originale/.test(bar.label) && /non original — œuvre non précisée/.test(bar.why) && bar.ip === "franchise", "card import: the box is shown, unticked, origin unknown " + JSON.stringify(bar));
  const langBar = await page.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return document.querySelector("#importOrigin label").textContent.trim(); }));
  check(langBar.every(x => x && !/C'est ma création/.test(x)), "the box in five other languages: " + langBar.join(" | "));
  await page.evaluate(() => setLang("fr"));
  await page.click("#io_orig");
  bar = await page.evaluate(() => ({ ip: S.identities[S._originFor].ip, why: document.querySelector("#io_why").textContent }));
  check(bar.ip === "original" && /vous déclarez en être l'auteur/.test(bar.why), "ticked: original, the sentence says what it changes");
  const out4 = path.join(WORK, "lou.cof"); await build(page, out4);
  check(manifestOf(out4).tags.ip.original === true, "built: tags.ip.original true");

  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true }); else for (const f of [CLARA, OLD_REAL, out, out2, out3, out4, card]) fs.rmSync(f, { force: true });
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
