#!/usr/bin/env node
/* Builder — the gaps between the screens and the file on rights and consent (audit of 23 Nov. 2026, lot 1 of 1.2.3.1; hard rules 2 and 3).
   n° 1: a consent the author did not enter is never written — nothing entered: no consent record (a real person WITHOUT consent, its
   protections), the Checks say no scope and no date; a scope without a date, or a date without a scope: refused, the missing answer named.
   n° 2: « Fictif ? » at step 1 leads — a fictional character gets no consent block (one line says where to change it), a real one gets it;
   a file that says both « fictional » and a real person's consent is read as a real person by the builder (step 1 unanswered, an error
   naming both answers until answered), the player (said in its refusal or its notes) and the explorer (as the same file with
   « fictional: false » — a real person with the consent recorded — plus one line that says why: corrections after the merge, item 1').
   n° 3: licences of files the author did not make — a card's picture imported in the builder is LicenseRef-Unknown (as `cof import`),
   a file the author adds takes the default of the Rights step, the window before writing counts the files under an unknown licence,
   the Rights step shows an opened file's own default; the 9 examples and 3 samples rebuilt unchanged keep every licence, consent and origin.
   n° 5 / n° 6: one term for `original: false` with no work named — « non original — œuvre non précisée » — in the builder (step 1, the
   import bar), the player (header, refusal), the explorer (next to the licence mark) and the import page; « original » with a work
   still typed: the Checks' line, word for word, under the control at step 1, the work kept.
   n° 12 / n° 13 and the other free fields of the identity, rights and psyche steps: a consent date is a date, a Big Five value stays in 0–1
   and an emptied box writes nothing, a psyche date is YYYY[-MM[-DD]], a relation's « since » age is not negative — a message next to the
   field, an error in the Checks, never a file the validator refuses.
   n° 16: the window before writing says how its boxes stand (kept / left out), the defaults unchanged.
   Usage: node tests/builder/rights_gaps_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-rightsgaps-")));
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const want = n => !process.env.COF_ONLY || process.env.COF_ONLY.split(",").includes(String(n));   // COF_ONLY=1,3: only those sections (a quick rerun)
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
const GOOD = { subject_is_real_person: true, scope: ["conversational-persona"], granted: "2026-01-01", proof: [{ type: "other", uri: "https://example.org/proof" }] };
const BOTH = packed("both", "10-clara-mercier", m => { m.identities.id1.consent = GOOD; m.rights.consent = GOOD; });
const UNNAMED = packed("unnamed", "10-clara-mercier", m => { m.tags.ip = { original: false, franchise: null, based_on: null }; m.rights.permissions.avatarPermission = "everyone"; });
const UNNAMED_OA = packed("unnamed-oa", "10-clara-mercier", m => { m.tags.ip = { original: false, franchise: null, based_on: null }; m.rights.permissions.avatarPermission = "onlyAuthor"; });
const REAL_C = packed("real-c", "10-clara-mercier", m => { m.identities.id1.fictional = false; m.identities.id1.consent = GOOD; m.rights.consent = GOOD; });   /* the same file, « fictional: false » (corrections after the merge, item 1') */
const BOTH_NUDE = packed("both-nude", "10-clara-mercier", m => { const c = Object.assign({}, GOOD, { scope: ["nudity"] }); m.identities.id1.consent = c; m.rights.consent = c; });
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
    for (let i = 0; i < 300 && !(await page.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))); i++) {
      if (alerts.length > a0) return null;
      await page.waitForTimeout(300);
      const more = await page.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns .primary"); return b && !b.disabled ? (b.click(), true) : (document.querySelector("#dlg.on") ? document.querySelector("#dlg.on").innerText.slice(0, 300) : false); });
      if (typeof more === "string" && i > 20) { console.log("     (window stays: " + more.replace(/\s+/g, " ") + ")"); return null; }
    }
    if (!(await page.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip")))) return null;
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); return out;
  };
  const issues = page => page.evaluate(() => runChecks().map(i => [i.sev, i.msg, i.code || ""]));
  /* a real non-public person at step 1, without the « Personne réelle » pop-up */
  const makeReal = (page, pub) => page.evaluate(pub => { const I = S.identities[S.defaultIdentity]; I.fictional = false; I.public = !!pub; delete I._fictionBoth; go("identity"); renderIdentities(); go("rights"); const r = document.getElementById("c_real"); if (r) { r.value = "yes"; r.dispatchEvent(new Event("change")); } }, pub);
  const setConsent = (page, scope, granted) => page.evaluate(([scope, granted]) => { for (const o of document.getElementById("c_scope").options) o.selected = scope.includes(o.value); document.getElementById("c_scope").dispatchEvent(new Event("change")); const g = document.getElementById("c_granted"); g.value = granted; g.dispatchEvent(new Event("input")); }, [scope, granted]);

  // ======== n° 1 — a consent the author did not enter is never written ========================================================
  if (want(1)) {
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

  // ======== n° 2 — « Fictif : oui » and « Personne réelle : oui » at the same time ==========================================
  if (want(2)) {
    let page = await newPage();
    await openCof(page, CLARA);
    await page.evaluate(() => go("rights"));
    let r = await page.evaluate(() => ({ real: document.getElementById("c_real").value, realShown: !document.getElementById("c_real").closest("div").hidden && document.getElementById("c_real").offsetParent !== null, scopeShown: document.getElementById("c_scope").offsetParent !== null, line: (document.getElementById("c_fictLine") || {}).textContent || "", lineShown: !!document.getElementById("c_fictLine") && !document.getElementById("c_fictLine").hidden }));
    check(r.real === "no" && !r.realShown && !r.scopeShown && r.lineShown && /« Clara Mercier » est déclaré fictif \(étape 1, « Fictif \? »\) : pas de consentement de personne réelle à enregistrer/.test(r.line), "n° 2: a fictional character — no consent block, no second « Personne réelle ? » control, one line says where to change it " + JSON.stringify(r));
    await page.evaluate(() => go("identity"));
    await page.selectOption('#step-identity [data-i="fictional"]', "false");
    await page.waitForTimeout(300); await page.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Plus tard/.test(x.textContent)); if (b) b.click(); });
    await page.evaluate(() => go("rights"));
    r = await page.evaluate(() => ({ real: document.getElementById("c_real").value, scopeShown: document.getElementById("c_scope").offsetParent !== null, grantedShown: document.getElementById("c_granted").offsetParent !== null, lineShown: !document.getElementById("c_fictLine").hidden }));
    check(r.real === "yes" && r.scopeShown && r.grantedShown && !r.lineShown, "n° 2: declared a real person at step 1 — the consent block is offered " + JSON.stringify(r));
    await setConsent(page, ["conversational-persona", "nudity"], "2026-10-01");
    await page.evaluate(() => go("identity"));
    await page.selectOption('#step-identity [data-i="fictional"]', "true"); await page.waitForTimeout(200);
    let is = await issues(page);
    check(is.some(i => i[2] === "consent-fictional" && /le consentement saisi à l'étape Droits ne sera pas écrit/.test(i[1])), "n° 2: back to fictional with a consent typed — the Checks say it will not be written");
    let out = await build(page, path.join(WORK, "n2-fict.cof"));
    if (out) { const m = manifestOf(out); check(m.identities.id1.fictional === true && !m.identities.id1.consent && !m.rights.consent, "n° 2: a fictional character never gets a consent written beside « fictional: true »"); }
    else check(false, "n° 2: the fictional build goes ahead");
    await page.close();

    // a file that says both: the builder
    page = await newPage();
    await openCof(page, BOTH);
    await page.evaluate(() => go("identity"));
    r = await page.evaluate(() => { const s = document.querySelector('#step-identity [data-i="fictional"]'); return { value: s.value, first: s.options[0].textContent, hint: (document.querySelector("#step-identity [data-both-hint]") || {}).textContent || "", fict: S.identities.id1.fictional }; });
    check(r.value === "" && r.first === "— à choisir —" && r.fict === false && /il est lu comme une personne réelle/.test(r.hint), "n° 2: a file with both — read as a real person, « Fictif ? » left unanswered, a line under it " + JSON.stringify(r));
    is = await issues(page);
    const both = is.filter(i => i[2] === "fiction-both");
    check(both.length === 1 && both[0][0] === "error" && /« Fictif : oui » et « personne réelle »/.test(both[0][1]) && /« non » garde le consentement, « oui » le retire/.test(both[0][1]), "n° 2: the Checks — an error naming both answers " + JSON.stringify(both));
    check(!(await build(page, path.join(WORK, "n2-both.cof"))), "n° 2: the Build is refused until it is answered");
    await page.evaluate(() => go("identity"));
    await page.selectOption('#step-identity [data-i="fictional"]', "false");
    await page.waitForTimeout(300); await page.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Plus tard/.test(x.textContent)); if (b) b.click(); });
    is = await issues(page);
    check(!is.some(i => i[2] === "fiction-both") && await page.evaluate(() => !document.querySelector('#step-identity [data-i="fictional"] option[value=""]') && !document.querySelector("#step-identity [data-both-hint]")), "n° 2: « non » answered — the error and the line go");
    out = await build(page, path.join(WORK, "n2-real.cof"));
    if (out) { const m = manifestOf(out); check(m.identities.id1.fictional === false && JSON.stringify(m.identities.id1.consent.scope) === '["conversational-persona"]' && m.identities.id1.consent.granted === "2026-01-01", "n° 2: « non » — written a real person, the consent kept as the file had it"); }
    else check(false, "n° 2: the build after « non » goes ahead");
    await page.close();
    page = await newPage();
    await openCof(page, BOTH);
    await page.evaluate(() => go("identity"));
    await page.selectOption('#step-identity [data-i="fictional"]', "true"); await page.waitForTimeout(200);
    out = await build(page, path.join(WORK, "n2-fict2.cof"));
    if (out) { const m = manifestOf(out); check(m.identities.id1.fictional === true && !m.identities.id1.consent && !m.rights.consent, "n° 2: « oui » — written fictional, the consent removed (as the line said)"); }
    else check(false, "n° 2: the build after « oui » goes ahead");
    const langs = await page.evaluate(() => { const out = []; for (const l of ["en", "de", "es", "zh", "ja"]) { setLang(l); for (const k of ["Le fichier dit à la fois « Fictif : oui » et « personne réelle » (il porte un consentement de personne réelle) : il est lu comme une personne réelle. Choisissez la réponse à « Fictif ? » : « non » garde le consentement, « oui » le retire.", "— à choisir —", "« {n} » est déclaré fictif (étape 1, « Fictif ? ») : pas de consentement de personne réelle à enregistrer. Pour une personne réelle, changez la réponse à l'étape 1.", "« {n} » est déclaré fictif : le consentement saisi à l'étape Droits ne sera pas écrit. Pour une personne réelle, changez la réponse à l'étape 1, « Fictif ? »."]) out.push([l, k.slice(0, 20), t(k) !== k]); } setLang("fr"); return out; });
    check(langs.every(x => x[2]), "n° 2: the builder's new lines in five other languages " + JSON.stringify(langs.filter(x => !x[2])));
    await page.close();

    // the player: refused (the consent lacks « conversational-persona ») and says why; allowed with a valid consent, and says it
    const playerOpen = async (file) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-FR" });
      await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } });
      const p = await ctx.newPage(); p.on("pageerror", e => errors.push("player: " + e.message));
      await p.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.toString()) && !/^(data|blob):/.test(u.toString()), rr => rr.abort());
      await p.goto(`http://127.0.0.1:${server.address().port}/player/`);
      await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 }); await p.waitForTimeout(400);
      return p;
    };
    let pp = await playerOpen(BOTH_NUDE);
    let pr = await pp.evaluate(() => ({ refusal: (document.getElementById("refusal") || {}).textContent || "", real: window.__player.P.gate.real, sub: document.getElementById("charSub").textContent }));
    check(pr.real && /Le fichier dit à la fois que Clara Mercier est fictif et que Clara Mercier est une personne réelle/.test(pr.refusal) && /personne réelle non publique/.test(pr.refusal) && !/fictif/.test(pr.sub.replace(/^.*?·/, "")), "n° 2: the player — read as a real person, refused (no « conversational-persona »), and says why " + JSON.stringify(pr));
    await pp.context().close();
    pp = await playerOpen(BOTH);
    pr = await pp.evaluate(() => ({ notes: window.__player.P.gate.notes.map(n => n.text).join(" | "), block: window.__player.P.gate.block, real: window.__player.P.gate.real }));
    check(pr.real && !pr.block && /Le fichier dit à la fois/.test(pr.notes), "n° 2: the player — with a valid consent, played as a real person with consent, and the note says it " + JSON.stringify(pr));
    await pp.context().close();
    // the explorer — corrections after the merge (item 1', replacing 2.c): « fictif » + a real person's consent is shown as the player
    // reads it, a real person with the consent recorded: the whole page compared with the same file « fictional: false », one line apart
    const vctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });
    const vp = await vctx.newPage(); vp.on("pageerror", e => errors.push("explorer: " + e.message));
    const shown = async f => { await vp.goto(`http://127.0.0.1:${server.address().port}/viewer/?lang=fr`); await vp.setInputFiles("#file", f);
      await vp.waitForSelector("#main .badges [data-person]", { timeout: 60000 }); await vp.waitForTimeout(800);
      return vp.evaluate(() => ({ person: document.querySelector("#main .badges [data-person]").dataset.person, badges: [...document.querySelectorAll("#main .badges .badge")].map(b => (b.className + " " + b.textContent).replace(/\d+\/100/, "N/100")), html: document.getElementById("main").innerHTML.replace(/blob:[^"')\s]+/g, "blob:").replace(/\d+\/100/g, "N/100"), both: (() => { const b = document.querySelector("#main [data-both]"); return b ? { text: b.textContent, nextToBadges: b.previousElementSibling === document.querySelector("#main .badges"), count: document.querySelectorAll("#main [data-both]").length } : null; })(), htmlWithoutBoth: (() => { const m = document.getElementById("main").cloneNode(true); m.querySelectorAll("[data-both]").forEach(e => e.remove()); return m.innerHTML.replace(/blob:[^"')\s]+/g, "blob:").replace(/\d+\/100/g, "N/100"); })() })); };
    const vb = await shown(BOTH), vr = await shown(REAL_C);
    check(vb.person === "private" && vb.badges.some(b => /^badge ok consentement enregistré$/.test(b)) && !vb.badges.some(b => /pas de consentement/.test(b)), "n° 2: the explorer — a real non-public person with the consent the file records, as the player reads it: « personne réelle non publique », « consentement enregistré » " + JSON.stringify(vb.badges));
    check(JSON.stringify(vb.badges) === JSON.stringify(vr.badges) && vb.htmlWithoutBoth === vr.html, "n° 2: the explorer — exactly what it shows for the same file with « fictional: false » apart from one line (same badges, same page; the completeness score, computed by cof pack from the file, aside) " + JSON.stringify([vb.badges, vr.badges]));
    // corrections after the merge (item 1): ONE neutral line next to the badges says why — the builder's and the player's wording
    check(vb.both && vb.both.count === 1 && vb.both.nextToBadges && vb.both.text === "Le fichier dit à la fois « fictif » et « personne réelle » : lu comme une personne réelle." && vr.both === null, "n° 2: the explorer — one line next to the badges says the file says both, only for that file " + JSON.stringify([vb.both, vr.both]));
    const bl = await vp.evaluate(() => ["fr", "en", "de", "es", "zh", "ja"].map(l => [l, (T[l] || {}).bothNote || ""]));
    check(bl.every(([, v]) => !!v) && new Set(bl.map(([, v]) => v)).size === 6, "n° 2: the explorer — that line in the six languages " + JSON.stringify(bl));
    await vctx.close();
  }

  // ======== n° 3 — licences of files the author did not make =================================================================
  if (want(3)) {
    const CARD = path.join(ROOT, "tests", "fixtures", "platform-import", "caitools-card.png");
    let page = await newPage("?nowelcome&lang=fr");
    await page.evaluate(() => setMode("advanced"));
    const cb64 = fs.readFileSync(CARD).toString("base64");                // the path a dropped or opened card takes (routeFiles → importCardFile)
    page.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "caitools-card.png", { type: "image/png" }); await importCardFile(f); }, cb64).catch(() => {});
    for (let i = 0; i < 40 && !(await page.evaluate(() => S.assets.length)); i++) await page.waitForTimeout(300);
    await page.waitForTimeout(800);
    for (let i = 0; i < 4; i++) { if (await page.$("#dlg.on")) { await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(600); } }
    let st = await page.evaluate(() => ({ lic: S.assets.map(a => [a.role, a.license]), field: document.getElementById("r_license").value }));
    check(st.lic.length >= 1 && st.lic.every(x => x[1] === "LicenseRef-Unknown") && st.field === "CC-BY-4.0", "n° 3: a card imported in the builder — its picture is LicenseRef-Unknown, the default field untouched " + JSON.stringify(st));
    await page.evaluate(() => go("rights"));
    const hint = await page.textContent("#r_licenseHint");
    check(/^Pour les fichiers que vous ajoutez\. Les fichiers déjà là gardent la leur : LicenseRef-Unknown \(\d+\)\.$/.test(hint), "n° 3: the line under « Licence par défaut » says what the files already there carry: " + hint);
    // a file the author adds himself: the default
    await page.evaluate(async () => { const fv = addVariant("appearance", { kind: "body", label: "mine", age: 30, age_basis: "apparent" }); const c = document.createElement("canvas"); c.width = c.height = 64; c.getContext("2d").fillRect(0, 0, 64, 64); const b = await new Promise(r => c.toBlob(r, "image/png")); await onFiles("appearance", fv, variants("appearance")[fv], "image", [new File([b], "body.front.png", { type: "image/png" })]); });
    st = await page.evaluate(() => S.assets.map(a => [a.role, a.license, a._name || ""]));
    check(st.filter(x => x[1] === "CC-BY-4.0").length === 1, "n° 3: a file the author adds in this session takes the default licence " + JSON.stringify(st));
    const plan = await page.evaluate(async () => (await writePlan("cof")).lines);
    const ul = plan.filter(l => /licence inconnue \(LicenseRef-Unknown\)/.test(l));
    check(ul.length === 1 && /^\d+ fichiers? venus? d'une carte ou d'un fichier sans licence part(ent)? sous une licence inconnue/.test(ul[0]), "n° 3: the window before writing says how many files go out under an unknown licence: " + JSON.stringify(ul));
    // build it (declared adult as the card's adult reading requires) and compare with cof import
    await page.evaluate(() => { for (const v of Object.values(variants("appearance"))) if (v.age === undefined || v.age === null || v.age === "") { v.age = 30; v.age_basis = "apparent"; } });   /* an invented adult: the card's face given an apparent age */
    await page.evaluate(() => go("presets")); await page.evaluate(() => { const b = document.querySelector('#presetList [data-agecls="adult"]'); if (b) b.click(); }); await page.waitForTimeout(600);
    for (let i = 0; i < 3; i++) { if (await page.$("#dlg.on")) { await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(500); } }
    const out = await build(page, path.join(WORK, "n3-card.cof"));
    if (out) {
      const m = manifestOf(out);
      const lic = Object.fromEntries(m.assets.map(a => [a.id, a.license]));
      const imported = m.assets.filter(a => a.role === "view" && a.license === "LicenseRef-Unknown");
      check(imported.length >= 1 && m.assets.filter(a => a.role === "view" && a.license === "CC-BY-4.0").length === 1 && (!lic.thumbnail || ["LicenseRef-Unknown", "CC-BY-4.0"].includes(lic.thumbnail)), "n° 3: written — the card's picture LicenseRef-Unknown, the author's own CC-BY-4.0 " + JSON.stringify(lic));
      const ci = path.join(WORK, "n3-cli"); fs.rmSync(ci, { recursive: true, force: true });
      const r = py(["-m", "cof_cli.cli", "import", CARD, "-o", ci, "--age", "30", "--apparent"]);
      const mc = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(ci, "manifest.json"), "utf8")) : { assets: [] };
      check(mc.assets.length >= 1 && mc.assets.every(a => a.license === "LicenseRef-Unknown"), "n° 3: cof import writes the same card LicenseRef-Unknown — the builder and the command line agree " + JSON.stringify(mc.assets.map(a => a.license)));
      fs.rmSync(ci, { recursive: true, force: true });
    } else check(false, "n° 3: the card's build goes ahead " + alerts.slice(-1));
    await page.close();
    // the 9 examples and the 3 samples, rebuilt unchanged: no licence, consent or origin changes; the field shows the file's default
    const files = fs.readdirSync(path.join(ROOT, "spec", "examples")).filter(d => /^\d\d-/.test(d)).map(d => ["ex " + d, packed("rt-" + d, d)]).concat(fs.readdirSync(path.join(ROOT, "viewer", "samples")).filter(f => f.endsWith(".cof")).map(f => { const c = path.join(WORK, "rt-" + f); fs.copyFileSync(path.join(ROOT, "viewer", "samples", f), c); return ["sample " + f, c]; }));
    /* per character (a 1.0 file's root is its default character): fictional, public figure, consent (a single character's root record is its own) */
    const chars = m => { const ids = m.identities && Object.keys(m.identities).length ? m.identities : { [m.default_identity || "id1"]: { fictional: m.fictional, public_figure: m.public_figure } }; const one = Object.keys(ids).length === 1; return Object.fromEntries(Object.entries(ids).map(([k, I]) => [k, [I.fictional, I.public_figure || null, I.consent || (one && m.rights && m.rights.consent) || null]])); };
    const pick = m => ({ lic: Object.fromEntries((m.assets || []).filter(a => a.id !== "thumbnail").map(a => [a.id, a.license])), consent: JSON.stringify(Object.values(chars(m)).map(x => x[2])), origin: JSON.stringify([Object.values(chars(m)).map(x => x.slice(0, 2)), m.tags && m.tags.ip]) });
    let same = 0; const diffs = [];
    for (const [name, f] of files) {
      const src = manifestOf(f);
      page = await newPage();
      await openCof(page, f);
      const field = await page.evaluate(() => document.getElementById("r_license").value);
      const counts = {}; for (const a of src.assets || []) if (a.id !== "thumbnail") counts[a.license] = (counts[a.license] || 0) + 1;
      const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
      if (top && field !== top[0]) diffs.push(name + ": field " + field + " ≠ " + top[0]);
      const o = await build(page, path.join(WORK, "rt-out.cof"), true);
      if (!o) { diffs.push(name + ": build refused " + (alerts.slice(-1)[0] || "").slice(0, 160)); await page.close(); continue; }
      const v1 = validate(o), rel = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? py(["-m", "cof_cli.cli", "validate", o], process.env.COF_REL_CLI) : null;
      if (v1.status !== 0 || (rel && rel.status !== 0)) diffs.push(name + ": rebuilt file refused — this CLI " + v1.status + (rel ? ", 1.2.2 CLI " + rel.status : "") + " " + ((v1.stdout + (rel ? rel.stdout : "")).match(/ERROR.*$/m) || [""])[0]);
      const ages = f => { const r = py(["-c", "import sys,json,zipfile\nsys.path.insert(0,'.')\nfrom cof_cli.model import preset_age\nm=json.loads(zipfile.ZipFile(sys.argv[1]).read('manifest.json'))\nprint(json.dumps({p: preset_age(m,p) for p in sorted(m.get('presets') or {})}))", f]); return r.stdout.trim() || r.stderr.slice(-120); };   /* merge into lot 1: the ages too */
      const a = Object.assign(pick(src), { age: ages(f) }), b = Object.assign(pick(manifestOf(o)), { age: ages(o) });
      const lostLic = Object.entries(a.lic).filter(([k, v]) => k in b.lic && b.lic[k] !== v);
      if (lostLic.length || a.consent !== b.consent || a.origin !== b.origin || a.age !== b.age) diffs.push(name + ": " + JSON.stringify({ lostLic, consent: a.consent !== b.consent ? [a.consent, b.consent] : undefined, origin: a.origin !== b.origin ? [a.origin, b.origin] : undefined, age: a.age !== b.age ? [a.age, b.age] : undefined }));
      else same++;
      await page.close();
    }
    check(same === files.length && !diffs.length, `n° 3: ${same} of ${files.length} examples and samples rebuilt unchanged keep every age, licence, consent and origin, and validate with this CLI${process.env.COF_REL_CLI ? " and the released 1.2.2 CLI" : ""}; the field shows the file's own default ` + JSON.stringify(diffs));
  }

  // ======== n° 5 / n° 6 — non original, no work named; « original » with a work typed ======================================
  if (want(4)) {
    const NU = "non original — œuvre non précisée";
    let page = await newPage();
    await openCof(page, CLARA);
    await page.evaluate(() => go("identity"));
    await page.selectOption('#step-identity [data-i="ip"]', "franchise"); await page.waitForTimeout(150);
    let h = await page.evaluate(() => { const x = document.querySelector("#step-identity [data-ip-hint]"); return x && !x.hidden ? x.textContent : ""; });
    check(h === "Le fichier dira : « " + NU + " ».", "n° 5: step 1, a licensed character with no work — the one term under the control: " + h);
    await page.fill('#step-identity [data-i="franchise"]', "Marvel"); await page.waitForTimeout(150);
    h = await page.evaluate(() => { const x = document.querySelector("#step-identity [data-ip-hint]"); return x && !x.hidden ? x.textContent : ""; });
    check(h === "", "n° 5: a work named — the named case keeps its wording (no line) " + JSON.stringify(h));
    await page.selectOption('#step-identity [data-i="ip"]', "original"); await page.waitForTimeout(150);
    h = await page.evaluate(() => { const x = document.querySelector("#step-identity [data-ip-hint]"); return x && !x.hidden ? x.textContent : ""; });
    const chk = (await issues(page)).filter(i => i[2] === "ip-conflict").map(i => i[1]);
    const kept = await page.inputValue('#step-identity [data-i="franchise"]');
    check(chk.length === 1 && h === chk[0] && /le fichier sera donc déclaré « non original »/.test(h) && kept === "Marvel", "n° 6: « original » with a work still typed — under the control, the Checks' line word for word, the work kept: " + JSON.stringify({ h, chk, kept }));
    const langs = await page.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); const r = [t("non original — œuvre non précisée"), t("Le fichier dira : « non original — œuvre non précisée »."), t("Non cochée : non original — œuvre non précisée (tags.ip.original faux) — les exports le signalent et le player ne l'incarne que si ses droits l'ouvrent à tous. Cochez si ce personnage est votre création.")]; setLang("fr"); return [l, r.every(x => !/œuvre non précisée/.test(x))]; }));
    check(langs.every(x => x[1]), "n° 5: the builder's term in five other languages " + JSON.stringify(langs));
    await page.close();
    // the import bar of a card
    page = await newPage();
    await page.evaluate(() => setMode("advanced"));
    await page.evaluate(async () => { const f = new File([JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "Lou Test", description: "Lou plays the cello.", personality: "calm", scenario: "", first_mes: "Hi.", mes_example: "", tags: [], creator: "x", character_version: "1", extensions: {} } })], "lou.json", { type: "application/json" }); await importCardFile(f); });
    await page.waitForSelector("#importOrigin:not([hidden])", { timeout: 15000 });
    const why = await page.textContent("#io_why");
    check(why.includes("Non cochée : " + NU + " (tags.ip.original faux)") && !/origine inconnue/.test(why), "n° 5: the builder's import bar, the same term: " + why.slice(0, 90));
    await page.close();
    // the player: in the header (played: rights open to everyone) and in the refusal (only the author)
    const pOpen = async (file) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-FR" }); await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } }); const p = await ctx.newPage(); p.on("pageerror", e => errors.push("player: " + e.message)); await p.route(u => !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.toString()) && !/^(data|blob):/.test(u.toString()), rr => rr.abort()); await p.goto(`http://127.0.0.1:${server.address().port}/player/`); await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 }); await p.waitForTimeout(500); return p; };
    let pp = await pOpen(UNNAMED);
    const sub = await pp.textContent("#charSub");
    check(sub.includes(NU), "n° 5: the player's header, where a named work is shown: " + sub);
    await pp.context().close();
    pp = await pOpen(UNNAMED_OA);
    const ref = await pp.evaluate(() => window.__player.P.gate.block || "");
    check(ref.startsWith("Clara Mercier : " + NU + " ;"), "n° 5: the player's refusal, the same term: " + ref);
    await pp.context().close();
    // the explorer, next to the licence mark
    const vctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });
    const vp = await vctx.newPage(); vp.on("pageerror", e => errors.push("explorer: " + e.message));
    await vp.goto(`http://127.0.0.1:${server.address().port}/viewer/?lang=fr`); await vp.setInputFiles("#file", UNNAMED);
    await vp.waitForSelector("#main .rsum", { timeout: 60000 });
    const vb = await vp.evaluate(() => { const b = document.querySelector('#main .rsum [data-licensed="unnamed"]'); return b ? b.textContent : ""; });
    check(vb === NU, "n° 5: the explorer, where it shows the licence mark: " + vb);
    await vctx.close();
    // the import page
    const ip = fs.readFileSync(path.join(ROOT, "import", "index.html"), "utf8");
    check(ip.includes("Non cochée : " + NU + " (tags.ip.original faux)") && !ip.includes("origine inconnue") && ip.includes("Unticked: not original — work not specified"), "n° 5: the import page, the same term (French source, English shown by default)");
  }

  // ======== n° 12 / n° 13 — free fields that the validator would refuse =====================================================
  if (want(5)) {
    let page = await newPage();
    await openCof(page, CLARA);
    await makeReal(page, false);
    const pdf = path.join(WORK, "proof5.pdf"); fs.writeFileSync(pdf, "%PDF-1.4\n% test proof\n%%EOF\n");
    await page.setInputFiles("#c_proof", pdf); await page.waitForTimeout(300);
    await setConsent(page, ["conversational-persona"], "hier");
    await page.fill("#c_expires", "demain");
    let msg = await page.evaluate(() => [...document.querySelectorAll("#consentFs [data-fieldmsg]")].map(x => x.textContent));
    check(msg.length === 2 && msg.every(x => /^Date attendue : AAAA-MM-JJ, un jour qui existe/.test(x)) && /« hier »/.test(msg[0]) && /« demain »/.test(msg[1]), "n° 12: a consent date typed as free text — a message next to each field " + JSON.stringify(msg));
    let is = await issues(page);
    const cd = is.filter(i => i[2] === "consent-date");
    check(cd.length === 2 && cd.every(i => i[0] === "error") && /« Accordé le » n'est pas une date \(« hier »\)/.test(cd[0][1]) && /« Expire le » n'est pas une date \(« demain »\)/.test(cd[1][1]), "n° 12: the Checks — an error for each date the validator would refuse " + JSON.stringify(cd));
    check(!(await build(page, path.join(WORK, "n12.cof"))), "n° 12: nothing written");
    await page.evaluate(() => go("rights"));
    await setConsent(page, ["conversational-persona"], "2026-02-30");
    check((await issues(page)).some(i => i[2] === "consent-date" && /2026-02-30/.test(i[1])), "n° 12: a day that does not exist (30 February) is refused too");
    await setConsent(page, ["conversational-persona"], "2026-10-01"); await page.fill("#c_expires", "2029-10-01");
    msg = await page.evaluate(() => [...document.querySelectorAll("#consentFs [data-fieldmsg]")].length);
    let out = await build(page, path.join(WORK, "n12-ok.cof"));
    check(msg === 0 && !!out && validate(out).status === 0, "n° 12: real dates — the messages go, the file is written and validates");
    // Big Five
    await page.evaluate(() => { go("elements"); curCat = "personality"; renderTabs(); renderPanel(); });
    const vid = await page.evaluate(() => { const el = document.querySelector('[data-big5="openness"]'); return el ? el.closest(".variant").dataset.vid : null; });
    await page.evaluate(() => { const d = document.querySelector('[data-big5="openness"]').closest("details"); if (d) d.open = true; });
    const setB5 = (v, x) => page.evaluate(([v, x]) => { const el = document.querySelector(`.variant[data-vid="${v}"] [data-big5="openness"]`); el.value = x; el.dispatchEvent(new Event("input", { bubbles: true })); }, [v, x]);   /* the box sits in a folded card: typed through its own event */
    await setB5(vid, "1.7");
    msg = await page.evaluate(v => (document.querySelector(`.variant[data-vid="${v}"] [data-big5="openness"]`).nextElementSibling || {}).textContent || "", vid);
    is = await issues(page);
    check(/^Une valeur entre 0 et 1/.test(msg) && is.some(i => i[2] === "big5-range" && i[0] === "error" && /« openness » : 1\.7/.test(i[1])), "n° 13: a Big Five value out of bounds — a message next to the box, an error in the Checks " + JSON.stringify([msg, is.filter(i => i[2] === "big5-range")]));
    check(!(await build(page, path.join(WORK, "n13-oob.cof"))), "n° 13: nothing written");
    await page.evaluate(() => { go("elements"); renderPanel(); const d = document.querySelector('[data-big5="openness"]').closest("details"); if (d) d.open = true; });
    await setB5(vid, "");
    out = await build(page, path.join(WORK, "n13-empty.cof"));
    if (out) {
      const ps = py(["-c", "import sys,zipfile,json\nz=zipfile.ZipFile(sys.argv[1])\nfor n in z.namelist():\n  if n.endswith('psyche.json') and '/personality/' in n: print(n, json.dumps(json.loads(z.read(n)).get('traits',{}).get('big5')))", out]).stdout;
      check(/big5/.test(ps) || ps.trim().length > 0, "n° 13: the personality's psyche.json is written");
      check(!/"openness"/.test(ps.split("\n").filter(l => l.includes("/" + vid + "/")).join("")), "n° 13: an emptied box writes nothing (no « openness: 0 ») " + ps.trim().slice(0, 300));
      check(validate(out).status === 0, "n° 13: that file validates");
    } else check(false, "n° 13: the build after emptying the box goes ahead");
    await page.close();
    // a psyche date, a relation's « since » age
    page = await newPage();
    await openCof(page, CLARA);
    await page.evaluate(() => { go("psyche"); renderPsyche(); });
    const pv = await page.evaluate(() => { const el = document.querySelector('[data-ps="date"]'); if (!el) return null; el.closest("details") && (el.closest("details").open = true); el.value = "hier"; el.dispatchEvent(new Event("change")); return [el.closest("[data-vid]") && el.closest("[data-vid]").dataset.vid, (el.nextElementSibling || {}).textContent || ""]; });
    is = await issues(page);
    check(pv && /^Date attendue : AAAA, AAAA-MM ou AAAA-MM-JJ/.test(pv[1]) && is.some(i => i[0] === "error" && /« Depuis \(date\) » n'est pas une date/.test(i[1]) && /« hier »/.test(i[1])), "psyche step: a date typed as free text — a message next to the field, an error in the Checks " + JSON.stringify([pv, is.filter(i => /n'est pas une date/.test(i[1]))]));
    check(!(await build(page, path.join(WORK, "psy-date.cof"))), "psyche step: nothing written (the validator would refuse « hier »)");
    await page.close();
    page = await newPage();
    const DUO = packed("duo5", "11-duo-clara-martien");
    await openCof(page, DUO);
    await page.evaluate(() => { go("identity"); const I = S.identities[S.defaultIdentity]; I.relations = I.relations || []; if (!I.relations.length) I.relations.push({ to: Object.keys(S.identities).find(k => k !== S.defaultIdentity), type: "friend", label: "" }); renderIdentities(); });
    const setRs = x => page.evaluate(x => { const el = document.querySelector("#step-identity [data-rsince]"); el.value = x; el.dispatchEvent(new Event("input", { bubbles: true })); }, x);   /* the relation row sits in a folded card */
    await setRs("-3");
    const rs = await page.evaluate(() => (document.querySelector("#step-identity [data-rsince]").nextElementSibling || {}).textContent || "");
    is = await issues(page);
    check(/^Un âge de 0 ou plus/.test(rs) && is.some(i => i[2] === "relation-since" && i[0] === "error"), "identity step: a negative « since » age of a relation — a message, an error " + JSON.stringify([rs, is.filter(i => i[2] === "relation-since")]));
    await setRs("12");
    check(!(await issues(page)).some(i => i[2] === "relation-since"), "identity step: 12 — accepted");
    await page.close();
  }

  // ======== n° 16 — the window before writing says how its boxes stand =====================================================
  if (want(6)) {
    const page = await newPage();
    const RISK = packed("risk", "10-clara-mercier", (m, d) => { const p = path.join(d, "elements", "psyche", "bel1", "psyche-node.json"); const n = JSON.parse(fs.readFileSync(p, "utf8")); n.risk = "dangerous"; fs.writeFileSync(p, JSON.stringify(n, null, 1)); });
    await openCof(page, RISK);
    await page.evaluate(() => { const k = Object.keys(S.psyche).find(x => x !== "bel1"); S.psyche[k].node.visibility = "personal"; });   /* a node made personal in this session: left out by default */
    const P = await page.evaluate(async () => { const P = await writePlan("cof"); return { items: P.items.map(x => [x.id, x.kept, x.adj]), html: planHtml(P) }; });
    const line = (P.html.match(/<p class="hint" data-wdefault>([^<]*)<\/p>/) || [])[1] || "";
    const kept = P.items.filter(x => x[2] && x[1]).map(x => x[0]), left = P.items.filter(x => x[2] && !x[1]).map(x => x[0]);
    check(kept.includes("dangerous") && left.includes("personal") && !/ce qui relève d'un choix est laissé de côté/.test(line) && /^Case cochée = gardé dans le fichier\. Par défaut, gardé : « Nœuds de psyché inappropriés ou dangereux »\. Laissé de côté : « Souvenirs et nœuds de psyché personnels/.test(line.replace(/&laquo;|&raquo;/g, "")), "n° 16: the sentence says what is kept and what is left out, as the boxes stand (defaults unchanged: dangerous kept, personal left out): " + line + " " + JSON.stringify(P.items));
    const soul = await page.evaluate(async () => { const P = await writePlan("soul"); return ((planHtml(P).match(/<p class="hint" data-wdefault>([^<]*)<\/p>/) || [])[1] || "").replace(/&#39;/g, "'"); });
    check(/Par défaut, ce qui relève d'un choix est laissé de côté ; cochez pour le garder\./.test(soul), "n° 16: SOUL.md, where every box starts unticked, keeps the sentence that is true there: " + soul);
    const langs = await page.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); const k = "Case cochée = gardé dans le fichier. Par défaut, gardé : {k}. Laissé de côté : {l}.", k2 = "Case cochée = gardé dans le fichier. Par défaut, tout est gardé ; décochez ce que vous voulez laisser de côté."; const r = t(k) !== k && t(k2) !== k2 && t(k).includes("{k}") && t(k).includes("{l}"); setLang("fr"); return [l, r]; }));
    check(langs.every(x => x[1]), "n° 16: in five other languages " + JSON.stringify(langs));
    await page.close();
  }

  check(!errors.length, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
