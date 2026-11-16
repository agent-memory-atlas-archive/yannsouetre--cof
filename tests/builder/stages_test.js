#!/usr/bin/env node
/* M1 (owner's first real generations, 15 Nov. 2026) — a failed stage never blocks a creation (demo provider, crafted answers):
   failure at « Psyché » → « Passer cette étape » → the file builds and validates, the note says what is missing; « Identité » failed →
   only « Réessayer » / « Retour »; « Voir le résumé » after a failure (the AI stages not run listed as missing); « Images et décor » refused →
   skipped automatically, the reason on its row and in the notes, the kit instead; a cut, unreadable answer → ONE retry with a doubled
   limit, said on the row; cut twice → a LENGTH message; « Arrêter » keeps what exists. Screenshot of the error panel in <work>/shots.
   Usage: node tests/builder/stages_test.js [repo-root] [shots-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-stages-"));
const SHOTS = process.argv[3] ? path.resolve(process.argv[3]) : null;
process.on("exit", () => { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = args => spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli"].concat(args), { encoding: "utf8", cwd: path.join(ROOT, "cli") });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const DESC = "Margaux Vidal, 41 ans, boulangère à Lyon, rieuse et têtue, qui rêve d'ouvrir une école de pâtisserie.";

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/builder/`;
  const browser = await chromium.launch(); const errors = [];
  async function open() {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => { })); p.ctx = ctx;
    await p.goto(BASE); await p.waitForTimeout(300);
    await p.evaluate(() => { COFAI.settings.save({ provider: "mock" }); _aiTouched = true; window.__calls = [];
      COFAI.mock.respond = o => { const m = (o.messages[0] || {}).content || ""; const st = (m.match(/^STEP: (\w+)/m) || [])[1]; if (!st) return null; window.__calls.push({ step: st, max: o.maxTokens });
        const n = window.__calls.filter(c => c.step === st).length; const x = window.__extra ? window.__extra(st, o, n) : undefined; if (x instanceof Error) throw x; return x !== undefined ? x : COFDRAFT.mockRespond(o); }; });
    return p;
  }
  const extra = (p, fn) => p.evaluate(src => { window.__extra = src ? eval("(" + src + ")") : null; }, fn ? String(fn) : null);
  const start = async (p, level) => {
    await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await p.click("#welcome [data-whow=source]"); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
    await p.fill("#welcome #aDesc", DESC); await p.evaluate(() => { AS.choices.audience = "adult"; }); if (level) await p.click(`#welcome [data-alevel=${level}]`);
    await p.click("#welcome [data-astart]");
  };
  const idle = p => p.waitForFunction(() => !AS.busy && (AS.phase === "done" || AS.err), null, { timeout: 30000 });
  const answerDialogs = async p => { for (let i = 0; i < 4; i++) { const d = await p.$("#dlg.on"); if (!d) return; const b = await p.$('#dlg.on .dbtns button[data-v="fiction"]') || await p.$("#dlg.on .dbtns .primary"); await b.click(); await p.waitForTimeout(150); } };
  const build = async p => {
    await p.evaluate(() => { window.__dl.length = 0; go("build"); }); await p.click("#btnBuild");
    if (!(await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 8000 }).catch(() => null))) return null;
    await p.click("#dlg.on .dbtns .primary"); await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 30000 }).catch(() => { });
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    if (!b64) return null; const f = path.join(WORK, "out-" + Date.now() + ".cof"); fs.writeFileSync(f, Buffer.from(b64, "base64")); return { f, valid: py(["validate", f]).status === 0 };
  };

  /* 1. « Psyché » fails → the error panel offers « Passer cette étape »; skipped → the next stages run; the file builds and validates */
  { const p = await open();
    await extra(p, (st) => st === "psyche" ? new COFAI.errors.CofAIError("server", "provider error: boom") : undefined);
    await start(p, "sketch"); await idle(p);
    const ui = await p.evaluate(() => ({ err: AS.err, psy: AS.prog.psyche && AS.prog.psyche.st, skip: !!document.querySelector("#welcome [data-askipstage]"), retry: !!document.querySelector("#welcome [data-aretry]"), fin: !document.querySelector("#welcome [data-afinish]").disabled, row: document.querySelector('#welcome [data-ap="psyche"]').textContent }));
    check(ui.psy === "err" && ui.skip && ui.retry && ui.fin && /boom|fournisseur/i.test(ui.err), "« Psyché » failed: « Réessayer », « Passer cette étape » and « Voir le résumé » (identity exists) are offered " + JSON.stringify(ui).slice(0, 200));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, "1-error-panel-passer-cette-etape-fr-1440.png") }); }
    await p.click("#welcome [data-askipstage]"); await idle(p); await answerDialogs(p); await idle(p);
    const r = await p.evaluate(() => ({ phase: AS.phase, psy: AS.prog.psyche, mem: AS.prog.memories && AS.prog.memories.st, notes: (AS.notes || []).map(n => n.msg).join(" | ") }));
    check(r.phase === "done" && r.psy.st === "skip" && r.mem === "done" && /Étape « Psyché » passée après une erreur : à compléter dans le builder/.test(r.notes), "skipped: marked « passé », the next stages ran, the note says what is missing");
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(600);
    const land = await p.evaluate(() => ({ step: S._step, mode: MODE, note: (document.getElementById("rndNote") || {}).textContent || "" }));
    check(land.step === "identity" && /🤖 Brouillon généré : \d+ points à relire — voir les Contrôles/.test(land.note), "M2: an AI draft opens on step 1 « Personnage(s) », with the line to the Checks (" + land.note + ")");
    await p.click("#rndNote [data-rndchecks]"); check(await p.evaluate(() => S._step === "checks"), "M2: the line opens the Checks"); await p.evaluate(() => go("identity"));
    const chk = await p.evaluate(() => (S._draftReview && S._draftReview.notes || []).map(n => n.msg).join(" | ") + " || " + runChecks().map(i => i.msg).join(" | "));
    check(/Psyché » passée après une erreur/.test(chk), "the builder's review notes / Checks carry the missing stage");
    const b = await build(p); check(!!b && b.valid, "the file builds and validates without the psyche stage");
    if (b) { const cj = JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);n=[x for x in z.namelist() if x.endswith('card.json')][0];sys.stdout.write(z.read(n).decode())", b.f], { encoding: "utf8" }).stdout || "{}");
      check(/^Brouillon écrit avec un modèle de langage dans le builder COF/.test((cj.data || {}).creator_notes || ""), "M6: « Notes du créateur » in the character's language (" + ((cj.data || {}).creator_notes || "").slice(0, 60) + ")"); }
    const m6 = await p.evaluate(() => { go("checks"); document.getElementById("btnRunChecks").click(); const txt = document.getElementById("step-checks").innerText; go("elements"); curCat = "personality"; renderTabs(); renderPanel(); S._fold = S._fold || {}; for (const k of Object.keys(S.elements.personality.variants)) S._fold["v:personality:" + k] = false; renderPanel();
      const lab = [...document.querySelectorAll("#elPanel label")].map(l => l.textContent).find(x => /Ali:Chat/.test(x)) || ""; return { dbl: /ℹ\s*ⓘ/.test(txt), lab }; });
    check(!m6.dbl && /\(format Ali:Chat, <START>\)/.test(m6.lab), "M6: one info icon per Checks line; the label reads « Exemples de dialogue (format Ali:Chat, <START>) » (" + m6.lab + ")");
    await p.ctx.close(); }

  /* 2. « Identité » fails → only « Réessayer » / « Retour » */
  { const p = await open();
    await extra(p, (st) => st === "identity" ? new COFAI.errors.CofAIError("server", "provider error: no identity") : undefined);
    await start(p, "sketch"); await idle(p);
    const ui = await p.evaluate(() => ({ skip: !!document.querySelector("#welcome [data-askipstage]"), retry: !!document.querySelector("#welcome [data-aretry]"), back: !!document.querySelector("#welcome [data-aback]"), fin: !document.querySelector("#welcome [data-afinish]").disabled }));
    check(!ui.skip && ui.retry && ui.back && !ui.fin, "« Identité » failed: only « Réessayer » and « Retour » (nothing can continue without it)");
    await p.ctx.close(); }

  /* 3. « Voir le résumé » after a failure: finishes with what exists, the AI stages not run listed as missing */
  { const p = await open();
    await extra(p, (st) => st === "card" ? new COFAI.errors.CofAIError("server", "provider error: card") : undefined);
    await start(p, "sketch"); await idle(p);
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(400); await answerDialogs(p);
    /* P6.1 (tester, 15 Nov.): the SUMMARY screen first — what exists, what is missing —, then « Ouvrir le builder » */
    await p.waitForSelector("#welcome .aready [data-amiss]", { timeout: 30000 }).catch(() => { });
    const sm = await p.evaluate(() => ({ w: welcomeIsOn(), ready: !!document.querySelector("#welcome .aready"), miss: (document.querySelector("#welcome [data-amiss]") || {}).innerText || "", spin: !!document.querySelector("#welcome .ap.run") }));
    check(sm.w && sm.ready && /Fiche \(personnalité\) — sautée : après une erreur/.test(sm.miss) && /Psyché — non lancée/.test(sm.miss) && !sm.spin, "« Voir le résumé » after a failure: the summary screen (« Ce qui manque » : the failed stage « sautée », the others « non lancée »), no row spinning");
    await p.evaluate(() => { const b = document.querySelector('#welcome [data-aopen="easy"]'); if (b) b.click(); }); await p.click("#welcome [data-afinish]"); await p.waitForTimeout(400);
    const r = await p.evaluate(() => ({ w: welcomeIsOn(), mode: MODE, ename: (document.querySelector("#e_name") || {}).value, step: S._step, notes: (S._draftReview && S._draftReview.notes || []).map(n => n.msg).join(" | "), name: (S.identities[S.defaultIdentity] || {}).name }));
    check(!r.w && r.name && /Fiche \(personnalité\) » passée après une erreur/.test(r.notes) && /Psyché » non lancée/.test(r.notes) && /Souvenirs » non lancée/.test(r.notes), "« Ouvrir le builder »: the builder opens with what exists; the failed and not-run stages are listed as missing");
    check(r.mode !== "easy" || r.ename === r.name, "Mode simple's form shows the state when it opens (name « " + r.ename + " » = « " + r.name + " », mode " + r.mode + ")");
    if (r.mode === "easy") await p.evaluate(() => setMode("advanced"));
    const b = await build(p); check(!!b && b.valid, "that draft builds and validates");
    await p.ctx.close(); }

  /* 4. « Images et décor » refused → skipped automatically, the reason on its row and in the notes, the kit portrait instead */
  { const p = await open();
    await p.evaluate(() => { COFAI.image = async () => { throw new COFAI.errors.CofAIError("bad-request", "request refused: models/gemini-old-image is not found for API version v1beta"); }; });
    await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await p.click("#welcome [data-whow=source]"); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
    await p.fill("#welcome #aDesc", DESC); await p.evaluate(() => { AS.choices.audience = "adult"; AS.images = true; }); await p.click("#welcome [data-alevel=sketch]");
    if (await p.$("#welcome [data-aimg]")) await p.check("#welcome [data-aimg]");
    await p.click("#welcome [data-astart]"); await idle(p); await answerDialogs(p); await idle(p);
    const r = await p.evaluate(() => ({ phase: AS.phase, err: AS.err, media: AS.prog.media, notes: (AS.notes || []).map(n => n.msg).join(" | "), faces: (S.assets || []).length }));
    await p.evaluate(() => { AS.add = false; }); 
    const set = await p.evaluate(async () => { const pr = openAiSettings(); await new Promise(r => setTimeout(r, 200)); const d = document.querySelector("#dlg.on"); const out = { fail: (d.querySelector("[data-aiimgfail]") || {}).textContent || "", reset: !!d.querySelector("[data-aiimgreset]"), use: !!d.querySelector("[data-aiusemodel]") }; d.querySelector(".dx").click(); return out; });
    check(/Le modèle pour les images a été refusé/.test(set.fail) && set.reset && !set.use, "M6: the settings say the IMAGE model was refused and offer « remettre le modèle d'images par défaut », never « Utiliser <id> » for it");
    const missTxt = await p.evaluate(() => (document.querySelector("#welcome [data-amiss]") || {}).innerText || "");
    check(/Images et décor — sautée — images non générées \(Le modèle pour les images a été refusé.*not found/.test(missTxt) && (missTxt.match(/non générées/gi) || []).length === 1 && !/Erreur :/.test(missTxt), "P6.4 / lot 9 N2: before leaving, the summary shows « Images et décor — sautée — images non générées (…) » once, with the provider's reason (" + missTxt.replace(/\n/g, " / ").slice(0, 140) + ")");
    check(r.phase === "done" && !r.err && r.media.st === "skip" && /^images non générées \(.*not found.*\)$/.test(r.media.msg || "") && /Images non générées/.test(r.notes) && r.faces > 0, "« Images et décor » refused: never stops — skipped, the provider's reason on its row and in the notes, the kit portrait instead (" + r.faces + " asset(s))");
    await p.ctx.close(); }

  /* 5. a cut, unreadable answer → ONE retry with a doubled limit, said on the row; cut twice → a LENGTH message */
  { const p = await open();
    await extra(p, (st, o, n) => st === "psyche" && n === 1 ? { __truncated: true, text: "{\"psyche\": [{\"id\": \"val1\", \"kind\": \"val" } : undefined);
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p);
    const r = await p.evaluate(() => ({ phase: AS.phase, calls: window.__calls.filter(c => c.step === "psyche").map(c => c.max), row: AS.prog.psyche }));
    check(r.phase === "done" && r.calls.length === 2 && r.calls[1] === r.calls[0] * 2 && /relancée avec une limite plus haute/.test(r.row.msg || ""), "a cut, unreadable « Psyché »: one automatic retry with a doubled limit (" + r.calls.join(" → ") + "), said on the row");
    await p.ctx.close(); }
  { const p = await open();
    await extra(p, (st) => st === "psyche" ? { __truncated: true, text: "{\"psyche\": [{\"id\": \"val1\", \"kind\": \"val" } : undefined);
    await start(p, "sketch"); await idle(p);
    const r = await p.evaluate(() => ({ err: AS.err, n: window.__calls.filter(c => c.step === "psyche").length, row: (AS.prog.psyche || {}).msg || "" }));
    check(r.n === 2 && /limite de longueur\) : réessayez, ou baissez le niveau de détail/.test(r.err + " " + r.row) && !/plus capable/.test(r.err), "cut twice: a LENGTH message (« réponse coupée par le modèle (limite de longueur) »), not « a more capable model »");
    await p.ctx.close(); }
  /* 5b. cut and under the level's minimum → the same single retry, the better kept */
  { const p = await open();
    await extra(p, (st, o, n) => st === "memories" && n === 1 ? { __truncated: true, text: JSON.stringify({ memories: COFDRAFT.mockRespond(o).memories.slice(0, 2) }) } : undefined);
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p);
    const r = await p.evaluate(() => ({ phase: AS.phase, n: window.__calls.filter(c => c.step === "memories").length, mem: (AS.draft.memories || []).length }));
    check(r.phase === "done" && r.n === 2 && r.mem >= 5, "cut with 2 memories (Esquisse wants 5–8): one retry, the better answer kept (" + r.mem + ")");
    await p.ctx.close(); }

  /* 6. « Arrêter » during a run: keeps what exists (the summary, as « Voir le résumé ») */
  { const p = await open();
    await p.evaluate(() => { const c0 = COFAI.complete; COFAI.complete = o => o && o.stage === "memories" ? new Promise((res, rej) => o.signal.addEventListener("abort", () => rej(new COFAI.errors.CofAIError("aborted", "cancelled")))) : c0(o); });   /* a stage that never answers */
    await start(p, "sketch");
    await p.waitForFunction(() => AS.prog.memories && AS.prog.memories.st === "run", null, { timeout: 15000 });
    await p.click("#welcome [data-acancel]"); await p.waitForTimeout(500); await answerDialogs(p);
    await p.waitForSelector("#welcome .aready", { timeout: 30000 }).catch(() => { });
    const sm = await p.evaluate(() => ({ ready: !!document.querySelector("#welcome .aready"), miss: (document.querySelector("#welcome [data-amiss]") || {}).innerText || "", spin: !!document.querySelector("#welcome .ap.run") }));
    check(sm.ready && /Souvenirs — arrêtée par vous/.test(sm.miss) && !/après une erreur/.test(sm.miss) && !sm.spin, "« Arrêter »: the summary screen; the stopped stage « arrêtée par vous » (not « après une erreur »), the rest « non lancée », nothing spinning (" + sm.miss.replace(/\n/g, " / ") + ")");
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(400);
    const r = await p.evaluate(() => ({ w: welcomeIsOn(), mode: MODE, ename: (document.querySelector("#e_name") || {}).value, name: (S.identities[S.defaultIdentity] || {}).name, notes: (S._draftReview && S._draftReview.notes || []).map(n => n.msg).join(" | ") }));
    check(!r.w && !!r.name && /Souvenirs » arrêtée par vous/.test(r.notes) && (r.mode !== "easy" || r.ename === r.name), "« Arrêter » then « Ouvrir le builder »: what exists is kept and opened, the stopped stage said (" + r.name + ")");
    await p.ctx.close(); }

  /* M5: what the generation consumed — per stage on its row, in total in the summary (requests, tokens sent / received, images), no price */
  { const p = await open();
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p);
    const u = await p.evaluate(() => ({ sum: (document.querySelector("#welcome [data-ausage]") || {}).textContent || "", rows: (() => { const d = document.createElement("div"); d.innerHTML = asAutoHtml(); return [...d.querySelectorAll("[data-atok]")].map(x => x.textContent); })(), tot: COFAI.log.usage(asCalls()) }));
    check(/Consommation : 6 requêtes · [\d\s\u00a0\u202f]+ jetons envoyés · [\d\s\u00a0\u202f]+ reçus · 0 image\(s\)/.test(u.sum) && /Le prix dépend de votre fournisseur/.test(u.sum) && u.rows.length === 6 && u.rows.every(r => /^1 req\. · ↑/.test(r)) && u.tot.input > 0, "M5: the summary says « Consommation : 6 requêtes · X jetons envoyés · Y reçus · 0 image(s) » and « le prix dépend de votre fournisseur »; each stage row its own count (" + u.sum.slice(0, 90) + ")");
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "2-summary-consumption-line-fr-1440.png") });
    await p.ctx.close(); }

  /* M3: an AI draft fills the sheet's structured fields — goals / fears / values from the psyche; archetype, secondary, role, behaviours
     from the model's closed lists (a lying answer outside the lists dropped, never invented); the psyche skipped → goals / fears / values empty */
  const sheet = p => p.evaluate(() => { const v = Object.values(S.elements.personality.variants).find(x => x.card && typeof x.card === "object") || {}; const c = v.card || {}; return { arch: c.archetype || "", sec: c.archetype_secondary || "", role: c.role || "", beh: c.behavior || "", goals: c.goals || "", fears: c.fears || "", values: c.values || "" }; });
  { const p = await open();
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p); await p.click("#welcome [data-afinish]"); await p.waitForTimeout(600);
    const c = await sheet(p);
    check(c.arch && c.role === "protagonist" && c.beh.split("\n").length === 3 && c.goals && c.fears && c.values, "M3: the demo's answer fills Archétype, Rôle narratif, Comportements, Buts, Craintes, Valeurs " + JSON.stringify(c).slice(0, 160));
    if (SHOTS) { await p.evaluate(() => { go("identity"); }); await p.waitForTimeout(300); await p.screenshot({ path: path.join(SHOTS, "3-step1-after-ai-draft-line-to-checks-fr-1440.png") });
      await p.evaluate(() => { go("elements"); curCat = "personality"; renderTabs(); renderPanel(); S._fold = S._fold || {}; for (const k of Object.keys(S.elements.personality.variants)) S._fold["v:personality:" + k] = false; renderPanel(); }); await p.waitForTimeout(300);
      await p.evaluate(() => { const el = document.querySelector('#elPanel [data-card="archetype"]'); if (el) el.scrollIntoView({ block: "center" }); }); await p.waitForTimeout(200);
      await p.screenshot({ path: path.join(SHOTS, "3b-structured-fields-filled-fr-1440.png") }); }
    await p.ctx.close(); }
  { const p = await open();
    await extra(p, (st, o) => st === "card" ? Object.assign({}, COFDRAFT.mockRespond(o), { card: Object.assign({}, COFDRAFT.mockRespond(o).card, { archetype: "dragon-lord", archetype_secondary: ["sage", "dragon", "sage"], role: "wizard", behaviors: ["Tapote la table", "Chantonne en pétrissant", "Range tout par couleur"] }) }) : undefined);
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p); await p.click("#welcome [data-afinish]"); await p.waitForTimeout(600);
    const c = await sheet(p);
    check(c.arch === "" && c.sec === "sage" && c.role === "" && c.beh === "Tapote la table\nChantonne en pétrissant\nRange tout par couleur", "M3: a lying answer (« dragon-lord », « wizard ») is dropped, never invented; the valid secondary and the behaviours kept " + JSON.stringify(c).slice(0, 160));
    await p.ctx.close(); }
  { const p = await open();
    await extra(p, (st) => st === "psyche" ? new COFAI.errors.CofAIError("server", "provider error: psyche") : undefined);
    await start(p, "sketch"); await idle(p); await p.click("#welcome [data-askipstage]"); await idle(p); await answerDialogs(p); await idle(p); await p.click("#welcome [data-afinish]"); await p.waitForTimeout(600);
    const c = await sheet(p);
    check(!c.goals && !c.fears && !c.values, "M3: the psyche skipped — Buts, Craintes, Valeurs left empty (no invention)");
    await p.ctx.close(); }

  /* lot 6 (N5): the prompts state the age as the upper bound; an item dated after it (a lying answer) is clamped, kept, said in the notes */
  { const p = await open();
    await extra(p, (st, o) => { if (st === "psyche") { const r = COFDRAFT.mockRespond(o); r.psyche[0].since_age = 99; return r; } if (st === "memories") { const r = COFDRAFT.mockRespond(o); const m = r.memories.find(x => x.when && typeof x.when.age === "number"); if (m) m.when.age = 98; return r; } return undefined; });
    await p.evaluate(() => { window.__users = []; const c0 = COFAI.mock.respond; COFAI.mock.respond = o => { window.__users.push((o.messages[0] || {}).content || ""); return c0(o); }; });
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p);
    const r = await p.evaluate(() => ({ ask: window.__users.filter(u => /^STEP: (psyche|memories)/m.test(u)).every(u => /AGE NOW: the character is 41 — every dated item/.test(u)), psy: Math.max(...(AS.draft.psyche || []).map(x => x.since_age || 0)), mem: Math.max(...(AS.draft.memories || []).map(x => (x.when && (x.when.age || x.when.to_age)) || 0)), notes: (AS.notes || []).map(n => n.msg).join(" | ") }));
    check(r.ask && r.psy <= 41 && r.mem <= 41 && /élément\(s\) daté\(s\) après l'âge du personnage \(41 ans\) : ramené\(s\) à 41 ans/.test(r.notes), "N5: the psyche and memories requests say « AGE NOW: 41 »; a trait at 99 and a memory at 98 are clamped to 41, said in the notes " + JSON.stringify({ psy: r.psy, mem: r.mem }));
    await p.ctx.close(); }

  /* lot 6 (N6): « Auteur / créateur (crédit) » on the creation screen → the rights' author; the warning gone; remembered on this device */
  { const p = await open();
    await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await p.click("#welcome [data-whow=source]"); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
    await p.fill("#welcome #aDesc", DESC); await p.evaluate(() => { AS.choices.audience = "adult"; }); await p.click("#welcome [data-alevel=sketch]");
    await p.fill("#welcome [data-acreator]", "Yann Exemple"); await p.click("#welcome [data-astart]"); await idle(p); await answerDialogs(p); await idle(p);
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(600);
    const r = await p.evaluate(() => ({ cr: (document.getElementById("r_creator") || {}).value || "", warn: runChecks().some(i => /aucun auteur n'est indiqué/.test(i.msg)), mem: localStorage.getItem("cof-creator") }));
    check(r.cr === "Yann Exemple" && !r.warn && r.mem === "Yann Exemple", "N6: the creation screen's « Auteur / créateur » fills the rights' author, the « crédit requis » warning is gone, remembered on this device " + JSON.stringify(r));
    const sc = await p.evaluate(() => { welcomeOpen(0); welcomeGo("create"); return true; }); await p.click("#welcome [data-whow=random]"); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
    check(await p.inputValue("#welcome [data-acreator]") === "Yann Exemple", "N6: the field is on « Aléatoire » too, pre-filled from this device");
    await p.ctx.close(); }

  check(!errors.length, "no page error" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "stages: ALL OK" : "stages: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
