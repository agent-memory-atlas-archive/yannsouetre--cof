#!/usr/bin/env node
/* Builder — the gaps between the screens and the file on rights and consent (audit of 23 Nov. 2026, lot 1 of 1.2.3.1; hard rules 2 and 3).
   n° 1: a consent the author did not enter is never written — nothing entered: no consent record (a real person WITHOUT consent, its
   protections), the Checks say no scope and no date; a scope without a date, or a date without a scope: refused, the missing answer named.
   Usage: node tests/builder/rights_gaps_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-rightsgaps-")));
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
function packed(name, ex, edit) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", ex), d, { recursive: true });
  if (edit) { const p = path.join(d, "manifest.json"); const m = JSON.parse(fs.readFileSync(p, "utf8")); edit(m, d); fs.writeFileSync(p, JSON.stringify(m, null, 1)); }
  const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true }); return out;
}
const manifestOf = f => JSON.parse(py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f]).stdout);
const validate = f => py(["-m", "cof_cli.cli", "validate", f]);
const CLARA = packed("clara", "10-clara-mercier");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r)); const browser = await chromium.launch();
  const errors = [], alerts = [];
  const newPage = async (q) => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });
    await page.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.toString()) && !/^(data|blob):/.test(u.toString()), r => r.abort());
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { alerts.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(`http://127.0.0.1:${server.address().port}/builder/${q || "?nowelcome"}`); await page.waitForTimeout(700);
    return page;
  };
  const openCof = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1200); };
  /* Build: null when refused (the Checks' alert), else the written file */
  const build = async (page, out, keepAll) => {
    const a0 = alerts.length;
    await page.evaluate(() => { window.__dl.length = 0; go("build"); });
    await page.click("#btnBuild");
    const got = await Promise.race([page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 20000 }).then(() => "dlg").catch(() => "none"), new Promise(r => { const t = setInterval(() => { if (alerts.length > a0) { clearInterval(t); r("alert"); } }, 100); })]);
    if (got !== "dlg") return null;
    if (keepAll) await page.evaluate(() => document.querySelectorAll("#dlg.on [data-wkeep]").forEach(c => { if (!c.checked) c.click(); }));
    await page.click("#dlg.on .dbtns .primary");
    await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); return out;
  };
  const issues = page => page.evaluate(() => runChecks().map(i => [i.sev, i.msg, i.code || ""]));
  /* a real non-public person at step 1, without the « Personne réelle » pop-up */
  const makeReal = (page, pub) => page.evaluate(pub => { const I = S.identities[S.defaultIdentity]; I.fictional = false; I.public = !!pub; delete I._fictionBoth; go("identity"); renderIdentities(); go("rights"); const r = document.getElementById("c_real"); if (r) { r.value = "yes"; r.dispatchEvent(new Event("change")); } }, pub);
  const setConsent = (page, scope, granted) => page.evaluate(([scope, granted]) => { for (const o of document.getElementById("c_scope").options) o.selected = scope.includes(o.value); document.getElementById("c_scope").dispatchEvent(new Event("change")); const g = document.getElementById("c_granted"); g.value = granted; g.dispatchEvent(new Event("input")); }, [scope, granted]);

  // ======== n° 1 — a consent the author did not enter is never written ========================================================
  {
    let page = await newPage();
    await openCof(page, CLARA);
    await makeReal(page, false);
    await setConsent(page, [], "");
    let is = await issues(page);
    const none = is.filter(i => i[2] === "consent-none");
    check(none.length === 1 && none[0][0] === "major" && /aucune portée accordée, aucune date d'accord — le fichier n'aura aucun consentement/.test(none[0][1]), "n° 1: nothing entered — the Checks say no scope and no date (major, not an error): " + JSON.stringify(none));
    check(!is.some(i => i[0] === "error" && /consentement/i.test(i[1])), "n° 1: nothing entered — no error (no proof asked for a consent that is not there): " + JSON.stringify(is.filter(i => i[0] === "error")));
    check(is.some(i => i[0] === "major" && /personne réelle non publique/.test(i[1]) && /ni joué ni exporté/.test(i[1])), "n° 1: the existing protection of a real person without consent is there (neither played nor exported)");
    const plan = await page.evaluate(async () => ({ soul: (await writePlan("soul")).blocks.length, player: (await writePlan("player")).blocks.length }));
    check(plan.soul === 1 && plan.player === 1, "n° 1: SOUL.md and « Ouvrir dans le player » refused, as for any real person without consent " + JSON.stringify(plan));
    const out = await build(page, path.join(WORK, "n1-none.cof"));
    check(!!out, "n° 1: nothing entered — the Build goes ahead (personal use)");
    if (out) {
      const m = manifestOf(out);
      check(m.identities.id1.fictional === false && !("consent" in m.identities.id1) && (m.rights.consent === null || m.rights.consent === undefined), "n° 1: the file carries NO consent (no default scope « conversational-persona », no date of today): " + JSON.stringify([m.identities.id1.consent, m.rights.consent]));
      const v = validate(out);
      check(v.status === 0 && /real non-public person without a consent record/.test(v.stdout), "n° 1: cof validate OK, and says real person without consent");
    }
    // a scope without a date
    await page.evaluate(() => go("rights"));
    await setConsent(page, ["conversational-persona"], "");
    is = await issues(page);
    const g = is.filter(i => i[2] === "consent-granted");
    check(g.length === 1 && g[0][0] === "error" && /« Accordé le » est vide/.test(g[0][1]) && /n'invente pas cette date/.test(g[0][1]), "n° 1: a scope without a date — an error that names « Accordé le » " + JSON.stringify(g));
    check(!(await build(page, path.join(WORK, "n1-nodate.cof"))), "n° 1: a scope without a date — the Build is refused (no date of today written)");
    // a date without a scope
    await page.evaluate(() => go("rights"));
    await setConsent(page, [], "2026-10-01");
    is = await issues(page);
    const sc = is.filter(i => i[2] === "consent-scope");
    check(sc.length === 1 && sc[0][0] === "error" && /« Portée accordée » est vide/.test(sc[0][1]), "n° 1: a date without a scope — an error that names « Portée accordée » " + JSON.stringify(sc));
    check(!(await build(page, path.join(WORK, "n1-noscope.cof"))), "n° 1: a date without a scope — the Build is refused (no default scope written)");
    // both, and a proof: written as entered
    await setConsent(page, ["conversational-persona", "likeness-image"], "2026-10-01");
    is = await issues(page);
    check(is.some(i => i[0] === "error" && /joignez une preuve/.test(i[1])), "n° 1: scope and date without a proof — the existing proof error (the format requires it)");
    const pdf = path.join(WORK, "proof.pdf"); fs.writeFileSync(pdf, "%PDF-1.4\n% test proof\n%%EOF\n");
    await page.setInputFiles("#c_proof", pdf); await page.waitForTimeout(400);
    const out2 = await build(page, path.join(WORK, "n1-full.cof"));
    if (out2) {
      const c = manifestOf(out2).identities.id1.consent || {};
      check(JSON.stringify([...(c.scope || [])].sort()) === '["conversational-persona","likeness-image"]' && c.granted === "2026-10-01" && (c.proof || []).length === 1, "n° 1: what the author entered is written, exactly " + JSON.stringify(c));
      check(validate(out2).status === 0, "n° 1: that file validates");
    } else check(false, "n° 1: scope, date and proof — the Build goes ahead");
    // the six languages
    const langs = await page.evaluate(() => { const out = []; for (const l of ["en", "de", "es", "zh", "ja"]) { setLang(l); for (const k of ["Consentement de « {n} » : aucune portée accordée, aucune date d'accord — le fichier n'aura aucun consentement. C'est une personne réelle sans consentement, avec les protections qui vont avec.", "Consentement de « {n} » : « Portée accordée » est vide — choisissez au moins une portée (le format l'exige ; COF n'en choisit pas à votre place), ou videz les autres champs du consentement.", "Consentement de « {n} » : « Accordé le » est vide — saisissez la date de l'accord (AAAA-MM-JJ) ; COF n'invente pas cette date."]) out.push([l, t(k) !== k && t(k).includes("{n}")]); } setLang("fr"); return out; });
    check(langs.every(x => x[1]), "n° 1: the three lines in five other languages " + JSON.stringify(langs.filter(x => !x[1])));
    await page.close();
  }

  check(!errors.length, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
