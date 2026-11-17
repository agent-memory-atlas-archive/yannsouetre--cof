#!/usr/bin/env node
/* Builder (COF 1.2.3) — « + Ajouter un personnage » (Identity step) offers Manuel · Assisté · Aléatoire · D'après une source (owner's requests of 13 Nov.):
   the chooser is built from the same cards as welcome step 2; Manuel adds an empty identity as before; Assisté / Aléatoire / D'après une source run their
   screens and the result is ADDED to the open file as a new identity through the merge path of « Importer un personnage (.cof) » (ids
   renumbered, the open character untouched), with no loss confirmation; « Retour » comes back to the open file unchanged. Welcome step 2
   says its choices set the first character only. On a copy of example 10 (Clara) with the offline demo answering the Inès draft;
   the built file passes `cof validate`. Usage: node tests/builder/add_character_test.js [repo-root] [work-dir]. Exit code 1 on failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-addchar-")));
const OWN_WORK = !process.argv[3];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const src = path.join(WORK, "src10"); fs.rmSync(src, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), src, { recursive: true });   /* cof pack rewrites the folder it packs: never the repo's copy */
const clara = path.join(WORK, "clara.cof");
let r = py(["-m", "cof_cli.cli", "pack", src, "-o", clara]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
const DRAFT = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/shared/drafts/ines-marchand.json"), "utf8"));
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/builder/`;
  const browser = await chromium.launch(); const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); localStorage.setItem("cof-mode", "advanced"); } } catch (e) {} window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  const p = await ctx.newPage(); const dialogs = []; p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
  /* welcome step 2 says its choices set the first character only */
  await p.goto(BASE); await p.waitForTimeout(500); await p.click("#welcome [data-wtype=character]");
  check(/premier personnage du fichier : d'autres personnages pourront être ajoutés ensuite/.test(await p.textContent("#welcome .wscreen .lead")), "welcome step 2: « d'autres personnages pourront être ajoutés ensuite »");
  await p.goto(BASE + "?nowelcome"); await p.waitForTimeout(500);
  await p.setInputFiles("#fileOpen", clara); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(800);
  await p.evaluate(d => { go("identity"); COFAI.settings.save({ provider: "mock" }); COFAI.mock.respond = o => { const st = (((o.messages[0] || {}).content || "").match(/STEP: (\w+)/) || [])[1]; return st ? COFDRAFT.part(d, st) : null; }; }, DRAFT);
  const state = () => p.evaluate(() => JSON.stringify({ ids: Object.keys(S.identities).sort(), names: Object.values(S.identities).map(I => I.name).sort(), presets: Object.keys(S.presets).length, mem: Object.keys(S.memories).length, psy: Object.keys(S.psyche).length, def: S.defaultIdentity, dp: S.defaultPreset, loaded: S.loadedManifest && S.loadedManifest.name }));
  const s0 = await state();
  /* the chooser */
  await p.click("#btnAddIdentity"); await p.waitForSelector("#dlg.on .wpick");
  const ch = await p.evaluate(() => ({ h: document.querySelector("#dlg.on h3").textContent, picks: [...document.querySelectorAll("#dlg .wpick")].map(b => b.dataset.whow), labels: [...document.querySelectorAll("#dlg .wpick b")].map(b => b.textContent).join("|"), cls: !!document.querySelector("#dlg .wpicks.four") }));
  check(ch.h === "Ajouter un personnage" && ch.picks.join() === "manual,random,source" && ch.labels === "Avancé|Aléatoire|D'après un texte ou un fichier" && ch.cls, "« + Ajouter un personnage »: a chooser Avancé · Aléatoire · D'après un texte ou un fichier (lot 13: the welcome's names) (« Guidé » makes the first character only; « Assisté » is now the stepwise option of the source), the cards of welcome step 2 (" + ch.picks.join() + ")");
  await p.click("#dlg [data-whow=manual]"); await p.waitForTimeout(200);
  const s1 = JSON.parse(await state());
  check(s1.ids.length === JSON.parse(s0).ids.length + 1 && dialogs.length === 0, "Manuel: an empty identity added, as before, no confirmation");
  await p.evaluate(() => { const k = Object.keys(S.identities).find(k => !S.identities[k].name); delete S.identities[k]; renderIdentities(); });
  /* D'après une source, then Retour: unchanged (no « Déroulement » when adding: always in one go) */
  await p.click("#btnAddIdentity"); await p.click("#dlg [data-whow=source]"); await p.waitForSelector("#welcome.on #aDesc");
  check(!(await p.$("#welcome [data-aflowbox]")), "adding a character: no « étape par étape » (the merged result comes from the one-go run)");
  check(dialogs.length === 0 && /ajouté au fichier ouvert/.test(await p.textContent("#welcome .wscreen .lead")) && /Création d'après un texte ou un fichier/.test(await p.textContent("#wcTitle")), "D'après une source: its screen, says the result is added to the open file; no loss confirmation");
  await p.click("#welcome [data-aback]"); await p.waitForTimeout(200);
  check(!(await p.evaluate(() => welcomeIsOn())) && await state() === s0 && await p.evaluate(() => S._step === "identity"), "« Retour »: back to the open file, unchanged");
  /* D'après une source (ma description): added, nothing of Clara lost */
  await p.click("#btnAddIdentity"); await p.click("#dlg [data-whow=source]"); await p.waitForSelector("#welcome.on #aDesc");
  await p.fill("#aDesc", "Une restauratrice de meubles à Nantes."); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("#welcome [data-astart]");
  await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 });
  const rd = await p.evaluate(() => ({ btn: document.querySelector("#welcome [data-afinish]").textContent, line: (document.querySelector("#welcome [data-aaddline]") || {}).textContent || "", modes: document.querySelectorAll("#welcome [data-aopen]").length, unchanged: Object.values(S.identities).every(I => I.name !== "Inès Marchand") }));
  check(rd.btn === "Ajouter au fichier" && /rien du personnage ouvert n'est modifié/.test(rd.line) && rd.modes === 0 && rd.unchanged, "the summary: « Ajouter au fichier », the open file not touched yet");
  check(await state() === s0, "while the screens run, the open file is the same");
  await p.click("#welcome [data-afinish]"); await p.waitForTimeout(800);
  const s2 = JSON.parse(await state()), a = JSON.parse(s0);
  check(s2.names.includes("Inès Marchand") && a.names.every(n => s2.names.includes(n)) && s2.ids.length === a.ids.length + 1 && s2.def === a.def && s2.dp === a.dp && s2.loaded === a.loaded, "Ajouter: Inès is a new identity of the file; Clara, the default identity and preset stay (" + JSON.stringify(s2.names) + ")");
  check(s2.presets > a.presets && s2.mem > a.mem && s2.psy > a.psy && dialogs.length === 0, "her presets, memories and psyche nodes added beside Clara's (" + [a.presets, s2.presets, a.mem, s2.mem, a.psy, s2.psy].join("/") + ")");
  check(await p.evaluate(() => MODE === "advanced" && S._step === "identity" && !welcomeIsOn()), "back on the Identity step, advanced mode");
  /* Aléatoire sans IA (COF 1.2.3, C6): the same four choices; the starter sheet added as one more identity, no key needed */
  const sB = JSON.parse(await state());
  await p.click("#btnAddIdentity"); await p.click("#dlg [data-whow=random]"); await p.waitForSelector("#welcome.on [data-arnd=seed]");
  await p.fill("#welcome [data-arnd=seed]", "777"); await p.click("#welcome [data-astart]");
  await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 });
  const rn = await p.evaluate(() => ({ btn: document.querySelector("#welcome [data-afinish]").textContent, name: AS.draft.identity.name }));
  check(rn.btn === "Ajouter au fichier" && JSON.stringify(JSON.parse(await state())) === JSON.stringify(sB), "Aléatoire sans IA from « + Ajouter un personnage »: « Ajouter au fichier », the open file untouched until then (" + rn.name + ")");
  await p.click("#welcome [data-afinish]"); await p.waitForTimeout(800);
  const s3 = JSON.parse(await state());
  check(s3.ids.length === sB.ids.length + 1 && s3.names.includes(rn.name) && sB.names.every(n => s3.names.includes(n)) && s3.def === sB.def && s3.psy === sB.psy + 8 && s3.mem === sB.mem, "the drawn sheet is a third identity (8 psyche nodes of its archetype, no memory); the others stay (" + JSON.stringify(s3.names) + ")");
  /* the file builds and validates */
  await p.evaluate(() => { window.__dl.length = 0; go("build"); }); await p.click("#btnBuild"); await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); await p.click("#dlg.on .dbtns .primary");
  await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 }).catch(() => {});
  const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
  const out = path.join(WORK, "two.cof"); if (b64) fs.writeFileSync(out, Buffer.from(b64, "base64"));
  const v = b64 ? py(["-m", "cof_cli.cli", "validate", out]) : { stdout: "no file" };
  check(/^OK/m.test(v.stdout), "the file with three characters builds and passes cof validate " + ((v.stdout || "").match(/ERROR.*$/m) || [""])[0]);
  /* L5 (R4 in « + Ajouter un personnage »): D'après une source, a card with a picture → that picture is the added character's portrait */
  { await p.evaluate(() => { if (document.querySelector("#dlg.on .dx")) document.querySelector("#dlg.on .dx").click(); go("identity"); }); await p.waitForTimeout(300); const sC = JSON.parse(await state());
    const faces0 = await p.evaluate(() => Object.keys(variants("appearance")).length);
    await p.click("#btnAddIdentity"); await p.click("#dlg [data-whow=source]"); await p.waitForSelector("#welcome.on [data-asrc=card]");
    await p.click("#welcome [data-asrc=card]"); await p.setInputFiles("#welcome [data-acardfile]", path.join(ROOT, "tests/fixtures/platform-import/caitools-card.png")); await p.waitForTimeout(400);
    await p.evaluate(() => { AS.choices.audience = "adult"; });   /* L1 / R2: declared by the user */
    await p.click("#welcome [data-astart]");
    for (let i = 0; i < 6; i++) { const w = await Promise.race([p.waitForSelector("#dlg.on", { timeout: 30000 }).then(() => "dlg"), p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 }).then(() => "end")]).catch(() => "t"); if (w !== "dlg") break;
      const mi = await p.$("#dlg.on [data-minage]"); if (mi) { await mi.fill("40"); await p.click('#dlg.on .dbtns button[data-v="adult"]'); } else { const b = await p.$('#dlg.on .dbtns button[data-v="fiction"]') || await p.$("#dlg.on .dbtns .primary"); await b.click(); } await p.waitForTimeout(200); }
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(1200);
    const r = await p.evaluate(ids0 => { const added = Object.keys(S.identities).filter(k => !ids0.includes(k)); const pids = Object.keys(S.presets).filter(pid => added.includes(ownerP(pid)));
      const faceIds = new Set(pids.flatMap(pid => (S.presets[pid].slots || {}).appearance || [])); const faces = [...faceIds].map(id => variants("appearance")[id]).filter(v => v && v.kind === "face");
      return { added: added.length, pids: pids.length, faces: faces.length, kit: faces.some(v => /kit/i.test(JSON.stringify(v.source || v.generator || ""))), n: Object.keys(variants("appearance")).length }; }, sC.ids);
    check(r.added === 1 && r.pids > 0 && r.faces >= 1 && r.n > faces0, "R4 in « + Ajouter un personnage »: the card's picture becomes the added character's portrait (" + JSON.stringify(r) + ")"); }
  /* six languages: the chooser */
  for (const [l, h] of [["en", "Add a character"], ["de", "Eine Figur hinzufügen"], ["es", "Añadir un personaje"], ["zh", "添加角色"], ["ja", "キャラクターを追加"]]) {
    await p.evaluate(x => { setLang(x); go("identity"); }, l); await p.click("#btnAddIdentity"); await p.waitForSelector("#dlg.on .wpick");
    const t = await p.evaluate(() => [document.querySelector("#dlg.on h3").textContent, document.querySelector("#dlg [data-whow=manual] b").textContent]);
    check(t[0] === h && t[1] !== "Manuel", `${l}: « ${t[0]} », « ${t[1]} »`); await p.evaluate(() => document.querySelector("#dlg.on .dx").click());
  }
  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
