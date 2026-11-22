#!/usr/bin/env node
/* Builder (COF 1.2.3) — the four creation types of the owner's decision of 13 Nov.: Manuel · Assisté · Aléatoire · D'après une source,
   and the complexity levels (Esquisse, Standard, Riche; Dense « bientôt »). Everything runs with the offline demo provider (`mock`,
   COFDRAFT.mockRespond, or a crafted responder) through the real code path: prompts, JSON reading, the level check, the converter, the
   builder's loader, the Checks, the build — no real provider (none can be reached here; real-provider behaviour is untested).
   - welcome step 2: four tiles, « Automatique » gone; « Aléatoire » continues without an AI setting, « D'après une source » needs one;
   - the source screen: two active sources, three « bientôt »; the declaration « Fictif » / « Personne réelle publique » only; the level
     picker (Standard by default, Dense greyed); « Ma description » end to end, built and validated;
   - the levels: over the upper bound → trimmed with a visible notice; under the lower bound → accepted with a visible notice;
   - « Riche »: the life periods, then one request per period (progress rows), a stage cut by the model said on its row and in the
     notes, the rest kept;
   - « Une carte de personnage »: the card's text kept as it is (no « card » request), additions tagged « ai-generated », the ceiling
     line, the short text next to the choice, the file built and validated;
   - « Aléatoire »: the seed (same seed + same options = same draw), « Sans IA » (8 profile nodes, no memory, said; tagged
     « random-draw », not « ai-generated »; built and validated), « Avec IA » (the options as constraints);
   - six languages for the new screens; screenshots (fr, 1440 × 900, deviceScaleFactor 2) in <work-dir>/shots or $SHOTS.
   Usage: node tests/builder/create4_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
/* lot 15: the 1.2.2 CLI used below (cwd: its folder) — its version checked once */
{ const R122 = process.env.COF_REL_CLI || "/home/claude/cof-work/cof-psyche/cli";   /* COF_REL_CLI: where the released 1.2.2 CLI is, as guided_test.js */ if (fs.existsSync(path.join(R122, "cof_cli"))) { const vv = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "--version"], { encoding: "utf8", cwd: R122 }); if (!/^cof-cli 1\.2\.2\b/.test((vv.stdout || "").trim())) { console.log("FAIL the released CLI in " + R122 + " is not 1.2.2: " + (vv.stdout + vv.stderr).trim()); process.exit(1); } else console.log("ok   the released CLI is " + vv.stdout.trim()); } }
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-create4-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : path.join(WORK, "shots"); fs.mkdirSync(SHOTS, { recursive: true });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(res => server.listen(0, res)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  async function open(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: o.dsf || 1 });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(x => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", x.lang || "fr"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; }, { lang: o.lang });
    const p = await ctx.newPage(); p.dialogs = [];
    p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => { p.dialogs.push(d.message()); d.accept().catch(() => { }); });
    await p.goto(BASE + "/builder/"); await p.waitForTimeout(300); p.ctx = ctx;
    /* the calls the demo answers, recorded; `extra(step, o, n)` may answer instead (n = the call count of that step) */
    await p.evaluate(() => { window.__calls = []; COFAI.mock.respond = o => { const m = (o.messages[0] || {}).content || ""; const st = (m.match(/^STEP: (\w+)/m) || [])[1]; if (!st) return null; window.__calls.push({ step: st, user: m, system: o.system }); const x = window.__extra ? window.__extra(st, o, window.__calls.filter(c => c.step === st).length) : undefined; return x !== undefined ? x : COFDRAFT.mockRespond(o); }; });
    return p;
  }
  const extra = (p, fn) => p.evaluate(src => { window.__extra = src ? eval("(" + src + ")") : null; }, fn ? String(fn) : null);
  const aiOn = p => p.evaluate(() => { COFAI.settings.save(COFAI.settings.load()); _aiTouched = true; if (welcomeIsOn()) welcomeRender(); });
  const toScreen = async (p, how) => { await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await p.click(`#welcome [data-whow=${how}]`); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150); };
  const finish = async p => { await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 40000 }); };
  const summary = p => p.evaluate(() => document.querySelector("#welcome .amain").innerText);
  const shot = async (p, file) => { const vp = p.viewportSize(); const h = await p.evaluate(() => { const b = document.querySelector("#welcome.on .wbox"); return b ? b.scrollHeight + 80 : 0; }); if (h > vp.height) await p.setViewportSize({ width: vp.width, height: h }); await p.screenshot({ path: path.join(SHOTS, file) }); await p.setViewportSize(vp); };
  const build = async (p, out) => { await p.evaluate(() => { window.__dl.length = 0; go("build"); }); await p.click("#btnBuild"); await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); await p.click("#dlg.on .dbtns .primary");
    await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 });
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); };
  const validate = f => py(["-m", "cof_cli.cli", "validate", f]);
  const unpack = f => { const d = path.join(WORK, "unz-" + path.basename(f)); fs.rmSync(d, { recursive: true, force: true }); py(["-m", "cof_cli.cli", "unpack", f, "-o", d]); return d; };
  const close = async p => { await p.close(); await p.ctx.close(); };

  /* ---------- 1. welcome step 2: the four tiles ---------- */
  let p = await open({ dsf: 2 });
  await p.click("#welcome [data-wtype=character]"); await p.waitForTimeout(100);
  const tiles = await p.evaluate(() => ({ ids: [...document.querySelectorAll("#welcome [data-whow]")].map(b => b.dataset.whow), labels: [...document.querySelectorAll("#welcome [data-whow] b")].map(b => b.textContent), six: !!document.querySelector("#welcome .wpicks.wsix"), auto: /Automatique/.test(document.querySelector("#welcome").innerText) }));
  check(tiles.ids.join() === "easy,guided,advanced,random,source,online" && tiles.labels.join() === "Simple,Guidé,Avancé,Aléatoire,D'après un texte ou un fichier,D'après une source en ligne bientôt · 1.2.4" && tiles.six && !tiles.auto, "step 2 (lot 13): six tiles Simple · Guidé · Avancé · Aléatoire · D'après un texte ou un fichier · D'après une source en ligne, « Automatique » gone (" + tiles.labels.join(" · ") + ")");
  await p.click("#welcome [data-whow=source]");
  check(await p.evaluate(() => document.querySelector("#welcome [data-wstart]").disabled && !!document.querySelector("#welcome [data-aiopen]")), "« D'après une source » without an AI setting: « Continuer » disabled, the line to ⚙ Paramétrage");
  await p.click("#welcome [data-whow=random]");
  check(await p.evaluate(() => !document.querySelector("#welcome [data-wstart]").disabled && !!document.querySelector("#welcome [data-wrndhint]")), "« Aléatoire » without an AI setting: « Continuer » enabled (no key needed without AI)");
  await shot(p, "1-four-tiles-fr-1440.png");
  /* « Aléatoire » screen */
  await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
  const rs = await p.evaluate(() => ({ title: document.querySelector("#wcTitle").textContent, seed: document.querySelector("[data-arnd=seed]").value, adult: document.querySelector("[data-arndadult]").checked, arch: document.querySelectorAll("[data-arnd=archetype] option").length, g: [...document.querySelectorAll("[data-arnd=gender] option")].map(o => o.value).join(), noai: document.querySelector("[data-arndai='0']").getAttribute("aria-pressed"), nomem: !!document.querySelector("[data-anomem]") }));
  check(rs.title === "Création aléatoire" && /^\d+$/.test(rs.seed) && rs.adult && rs.arch === 13 && rs.g === ",female,male,nonbinary" && rs.noai === "true" && rs.nomem, "Aléatoire: a seed shown, « Adulte, sans âge précis » ticked, 12 archetypes + « au hasard », genre, « Sans IA » preselected, « pas de souvenirs » said");
  await p.fill("[data-arnd=seed]", "4242"); await p.selectOption("[data-arnd=archetype]", "sage");
  await shot(p, "3-aleatoire-fr-1440.png");
  await p.fill("[data-arnd=age]", "40"); check(await p.evaluate(() => !document.querySelector("[data-arndadult]").checked), "a typed age unticks « Adulte, sans âge précis »");
  await p.check("[data-arndadult]"); check(await p.evaluate(() => document.querySelector("[data-arnd=age]").value === ""), "ticking it clears the number");
  await close(p);

  /* ---------- 2. « Aléatoire » sans IA: the seed, the sheet ---------- */
  const draw = async (seed, arch, more) => { const q = await open({}); await toScreen(q, "random"); await q.fill("[data-arnd=seed]", seed); if (arch) await q.selectOption("[data-arnd=archetype]", arch); if (more) await more(q);
    await q.click("#welcome [data-astart]"); await finish(q); const r = await q.evaluate(() => ({ name: AS.draft.identity.name, psy: AS.draft.psyche.map(n => n.kind + ":" + n.gist), mem: AS.draft.memories.length, calls: window.__calls.length })); r.text = await summary(q); r.p = q; return r; };
  const d1 = await draw("4242", "sage"), d2 = await draw("4242", "sage"), d3 = await draw("4243", "sage");
  check(d1.name === d2.name && JSON.stringify(d1.psy) === JSON.stringify(d2.psy) && d1.name !== d3.name, "seed: same seed + same options = same draw (" + d1.name + "), another seed another draw (" + d3.name + ")");
  check(d1.psy.length === 8 && d1.mem === 0 && d1.calls === 0 && /Aucun souvenir : ajoutez des souvenirs, ou relancez avec l'IA/.test(d1.text) && /Ennéagramme 5, Myers-Briggs INTP/.test(d1.text), "Sans IA: 8 psyche nodes of the Sage's profile, no memory and it is said, no request sent");
  await d2.p.click("#welcome [data-afinish]"); await d2.p.waitForTimeout(500);
  { const st = await d2.p.evaluate(() => ({ step: S._step, note: (document.getElementById("rndNote") || {}).textContent || "" }));
    check(st.step === "identity" && /Fiche tirée au hasard : \d+ points à relire/.test(st.note) && /voir les Contrôles/.test(st.note), "R5: after « Aléatoire sans IA » the builder opens on « Personnage(s) », with a line to the Checks (" + st.note.slice(0, 60) + ")");
    const cf = await d2.p.evaluate(() => { const v = Object.values(S.elements.personality.variants).find(x => x.card); return v ? { a: v.card.archetype, g: v.card.goals, f: v.card.fears, val: v.card.values } : null; });
    check(cf && cf.a === "sage" && cf.g && cf.f && cf.val, "R6: step 1 shows the draw — Archétype « sage », Buts, Craintes and Valeurs filled (" + (cf ? cf.val : "") + ")");
    const r7 = await d2.p.evaluate(() => { for (const v of Object.values(S.elements.voice?.variants || {})) v.age_perceived = "40s"; const msgs = runChecks().map(i => i.msg); return { ageless: Object.keys(S.presets).every(p => agelessOf(p)), bad: msgs.filter(m => /vs voix perçue|\b18 ans\b|âge 18\b|l'âge 18|âge du preset 18/.test(m)) }; });
    check(r7.ageless && !r7.bad.length, "R7: an ageless adult with a voice perceived « 40s » — no age / voice coherence warning, no message prints 18 (" + r7.bad.join(" | ") + ")");
    await d2.p.click("#rndNote [data-rndchecks]"); check(await d2.p.evaluate(() => S._step === "checks"), "R5: the line opens the Checks"); }
  { /* R8: « Archétypes secondaires » — two optional selects (no more than two), never the primary nor twice the same; Rôle narratif under Valeurs */
    await d2.p.evaluate(() => { setMode("advanced"); curCat = "personality"; go("elements"); renderTabs(); renderPanel(); }); await d2.p.waitForTimeout(300);
    const r8 = await d2.p.evaluate(() => ({ n: document.querySelectorAll("[data-arsec]").length, multi: !!document.querySelector('select[data-card="archetype_secondary"]'), opts: document.querySelector('[data-arsec="0"]').options.length }));
    check(r8.n === 2 && !r8.multi && r8.opts === 13, "R8: two selects « (optionnel) Archétype secondaire 1 / 2 » (12 archetypes + none), no multi-select");
    const vid = await d2.p.evaluate(() => Object.keys(S.elements.personality.variants).find(k => S.elements.personality.variants[k].card));
    await d2.p.selectOption('[data-arsec="0"]', "sage"); await d2.p.waitForTimeout(100);
    const prim = await d2.p.evaluate(() => [document.querySelector('[data-arsec="0"]').value]);
    await d2.p.selectOption('[data-arsec="0"]', "hero"); await d2.p.selectOption('[data-arsec="1"]', "hero"); await d2.p.waitForTimeout(100);
    const twice = await d2.p.evaluate(() => document.querySelector('[data-arsec="1"]').value);
    await d2.p.selectOption('[data-arsec="1"]', "ruler"); await d2.p.waitForTimeout(100);
    const stored = await d2.p.evaluate(v => S.elements.personality.variants[v].card.archetype_secondary, vid);
    check(prim[0] === "" && twice === "" && stored === "hero,ruler" && d2.p.dialogs.some(d => /archétype principal/.test(d)) && d2.p.dialogs.some(d => /doivent être différents/.test(d)), "R8: the primary refused, the same twice refused (said), two distinct stored as before (« " + stored + " »)");
    await d2.p.evaluate(v => { S.elements.personality.variants[v].card.archetype_secondary = "hero,ruler,lover"; renderPanel(); }, vid);
    const more = await d2.p.evaluate(v => ({ note: (document.querySelector("[data-arsecmore]") || {}).textContent || "", psy: (buildPsyche(S.elements.personality.variants[v]) || {}).archetype }), vid);
    check(/3 archétypes secondaires : les deux premiers sont gardés/.test(more.note) && more.psy && JSON.stringify(more.psy.secondary) === '["hero","ruler"]', "R8: a file with three keeps the first two, with a visible notice");
    if (process.env.SHOTS) await d2.p.screenshot({ path: path.join(SHOTS, "r8-secondary-archetypes-fr-1440.png") });
  }
  const ck = await d2.p.evaluate(() => runChecks().map(i => i.sev + ": " + i.msg));
  check(ck.some(i => /Fiche tirée au hasard, sans IA/.test(i)) && !ck.some(i => /Brouillon généré par IA/.test(i)) && !ck.some(i => i.startsWith("error")), "the Checks: « Fiche tirée au hasard, sans IA », not « généré par IA », no error");
  await build(d2.p, path.join(WORK, "random-noai.cof"));
  { const v = validate(path.join(WORK, "random-noai.cof")); const m = JSON.parse(fs.readFileSync(path.join(unpack(path.join(WORK, "random-noai.cof")), "manifest.json"), "utf8"));
    check(v.status === 0 && m.tags.manual.includes("random-draw") && !m.tags.manual.includes("ai-generated") && m.cof === "1.2", "the drawn sheet builds, cof 1.2, passes cof validate, tagged random-draw (not ai-generated)" + (v.status ? " — " + v.stdout.slice(-300) : "")); }
  for (const d of [d1, d2, d3]) await close(d.p);
  { const m = await draw("99", "", async q => { await q.fill("[data-arnd=age]", "15"); });
    const r = await m.p.evaluate(() => ({ age: AS.draft.identity.age, aud: AS.choices.audience, imgs: S.assets.filter(a => a.role !== "environment").length, perm: S.perms.allowSexualUsage }));
    check(r.age && r.age.value === 15 && r.aud === "minor" && r.imgs === 0 && r.perm === false, "Sans IA, age 15: a minor (no kit portrait, the kit has adults only; sexual use not allowed)"); await close(m.p); }

  /* ---------- 3. « Aléatoire » avec IA: the options as constraints, the seed ---------- */
  const rai = async seed => { const q = await open({}); await aiOn(q); await toScreen(q, "random"); await q.fill("[data-arnd=seed]", seed); await q.selectOption("[data-arnd=gender]", "female"); await q.selectOption("[data-arnd=archetype]", "ruler"); await q.click("[data-arndai='1']"); await q.click("[data-alevel=sketch]");
    await q.click("#welcome [data-astart]"); await finish(q); const r = await q.evaluate(() => ({ name: AS.draft.identity.name, g: AS.draft.identity.gender, age: AS.draft.identity.age, ip: AS.draft.identity.ip, user: window.__calls[0].user, sys: window.__calls[0].system, psy: AS.draft.psyche.length, mem: AS.draft.memories.length })); await close(q); return r; };
  const a1 = await rai("31"), a2 = await rai("31");
  check(/RANDOM DRAW .*gender: female; age: an adult with no specific age.*archetype: ruler .*seed: 31/.test(a1.user) && /ORIGINAL: invent an ORIGINAL character/.test(a1.sys), "Avec IA: the options and the seed reach the prompt as constraints, an original character asked for");
  check(a1.g === "female" && a1.age === "adult" && a1.ip.original === true && a1.name === a2.name && a1.psy >= 6 && a1.psy <= 8 && a1.mem >= 5 && a1.mem <= 8, "Avec IA (demo): female, ageless adult, original, the same seed gives the same character (" + a1.name + "), Esquisse counts (" + a1.psy + "/" + a1.mem + ")");

  /* ---------- 4. « D'après une source »: the screen, « Ma description » end to end ---------- */
  p = await open({ dsf: 2 }); await aiOn(p); await toScreen(p, "source");
  const ss = await p.evaluate(() => ({ title: document.querySelector("#wcTitle").textContent, srcs: [...document.querySelectorAll("[data-asrc]")].map(b => b.dataset.asrc + ":" + (b.getAttribute("aria-disabled") === "true" ? "soon" : "on")).join(), decl: [...document.querySelectorAll("[data-adecl]")].map(b => b.dataset.adecl + "=" + b.textContent).join(), lv: [...document.querySelectorAll("[data-alevel]")].map(b => b.dataset.alevel + (b.getAttribute("aria-pressed") === "true" ? "*" : "")).join(), dense: !!document.querySelector("[data-alevelsoon][aria-disabled=true]") && /bientôt — fichier source/i.test(document.querySelector("[data-alevelsoon]").textContent), simple: /\bsimple\b/i.test([...document.querySelectorAll(".alevels b")].map(b => b.textContent).join(" ")) }));
  check(ss.title === "Création d'après un texte ou un fichier" && ss.srcs === "desc:on,card:on,file:soon", "source screen (lot 14 H6): « Création d'après un texte ou un fichier »; « Ma description » and « Une carte de personnage » active, « Un fichier » « bientôt »; « Un lien » and « Une recherche en ligne » gone (" + ss.srcs + ")");
  { const R = await p.evaluate(() => [...document.querySelectorAll("[data-asrc]")].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.top)]; }));
    check(R.length === 3 && R.every(x => Math.abs(x[0] - R[0][0]) <= 1 && Math.abs(x[1] - R[0][1]) <= 1 && x[2] === R[0][2]), "H6: the three source tiles on one row, the same size (" + R.map(x => x[0] + "×" + x[1]).join(", ") + ")"); }
  check(ss.decl === "fictional=Fictif,public=Personne réelle publique", "the declaration has two choices only: « Fictif », « Personne réelle publique » (" + ss.decl + ")");
  check(ss.lv === "sketch,standard*,rich" && ss.dense && !ss.simple, "the level picker: Esquisse, Standard (default), Riche; Dense greyed « bientôt — fichier source »; no level called « simple »");
  { const w = await p.evaluate(() => [...document.querySelectorAll("[data-adecl]")].map(b => Math.round(b.getBoundingClientRect().width))); check(w.length === 2 && w[0] === w[1], "R3: « Fictif » and « Personne réelle publique » have the same width (" + w.join("/") + ")"); }
  await p.click("[data-asrc=file]", { force: true }); check(/1\.2\.4/.test(await p.textContent("#welcome .wq .wsoon")) && await p.evaluate(() => AS.src === "desc"), "a « bientôt » source cannot be chosen: a note says 1.2.4");
  /* R2: adult / minor / non-human is required — « Générer » refused with a plain message while it is empty, nothing sent */
  await p.fill("#aDesc", "Une restauratrice de meubles de 34 ans, à Nantes."); await p.click("#welcome [data-astart]"); await p.waitForTimeout(200);
  check(await p.evaluate(() => window.__calls.length === 0 && /adulte, mineur ou non humain/.test(document.querySelector("#welcome .aerr").textContent) && /C'est vous qui le déclarez/.test(document.querySelector(".awho").textContent) && !!document.querySelector("[data-asrcage]")), "R2: no declaration → « Générer » refused with a plain message, nothing sent; the hint and the optional age field shown");
  await p.click("#welcome [data-ach=audience][data-v=adult]");
  await p.fill("#aDesc", "Une restauratrice de meubles de 34 ans, à Nantes.");
  await shot(p, "2-source-niveaux-fr-1440.png");
  await p.click("#welcome [data-astart]"); await finish(p);
  const sd = await p.evaluate(() => ({ psy: AS.draft.psyche.length, mem: AS.draft.memories.length, steps: window.__calls.map(c => c.step).join(), lvl: window.__calls.filter(c => c.step === "psyche")[0].user }));
  check(sd.steps === "identity,card,psyche,memories,preset,looks" && /12 to 16 nodes/.test(sd.lvl) && /LEVEL: standard \(target\)/.test(sd.lvl) && sd.psy >= 12 && sd.psy <= 16 && sd.mem >= 15 && sd.mem <= 20, "Ma description, Standard: the six requests, the level a target in the prompt, " + sd.psy + " nodes / " + sd.mem + " memories");
  { const lg = await p.evaluate(() => ({ any: window.__calls.some(c => /^LANGUAGE: en\b/m.test(c.system)), first: window.__calls[0].system.match(/^LANGUAGE:.*$/m)[0], later: window.__calls[1].system.match(/^LANGUAGE:.*$/m)[0], lang: AS.draft.language }));
    check(!lg.any && /not chosen.*FALLBACK: fr/.test(lg.first) && /^LANGUAGE: fr \(French\)/.test(lg.later) && lg.lang === "fr", "K3: French interface, French description, no language chosen — no « LANGUAGE: en », the description's language asked (fr as fallback), the later steps in fr, the demo draft in fr"); }
  await p.click("#welcome [data-afinish]"); await p.waitForTimeout(500);
  await build(p, path.join(WORK, "source-desc.cof"));
  { const v = validate(path.join(WORK, "source-desc.cof")); check(v.status === 0, "« Ma description »: the draft builds and passes cof validate" + (v.status ? " — " + v.stdout.slice(-300) : "")); }
  await close(p);

  /* ---------- 5. the levels: both bounds ---------- */
  const lvl = async (fn, level) => { const q = await open({}); await aiOn(q); await extra(q, fn); await toScreen(q, "source"); await q.click("#welcome [data-ach=audience][data-v=adult]"); if (level) await q.click(`[data-alevel=${level}]`); await q.fill("#aDesc", "x"); await q.click("#welcome [data-astart]"); await finish(q);
    const r = await q.evaluate(() => ({ psy: AS.draft.psyche.length, mem: AS.draft.memories.length, per: AS.draft.memories.filter(m => m.kind === "period").length })); r.text = await summary(q); await close(q); return r; };
  const over = await lvl((st) => st === "psyche" ? { psyche: Array.from({ length: 22 }, (_, i) => ({ id: "v" + i, kind: "value", label: "V" + i, gist: "Une valeur n° " + i + "." })) } : st === "memories" ? { memories: [1, 2, 3, 4, 5].map(i => ({ id: "ep" + i, kind: "period", label: "P" + i, gist: "Période " + i + ".", when: { from_age: i * 5, to_age: i * 5 + 4 } })).concat(Array.from({ length: 30 }, (_, i) => ({ id: "ev" + i, kind: "moment", label: "M" + i, gist: "Moment " + i + ".", links: [{ to: "memories/ep1", type: "part-of" }] }))) } : undefined);
  check(over.psy === 16 && over.mem === 20 && over.per === 4 && /22 traits de psyché, au-delà du maximum \(16\)/.test(over.text) && /5 périodes de vie, au-delà du maximum \(4\)/.test(over.text) && /au-delà du maximum \(20\)/.test(over.text), "over the upper bound (22 nodes, 5 periods, 35 memories at Standard): trimmed to 16 / 4 / 20, each trim said on the screen");
  const under = await lvl((st) => st === "psyche" ? { psyche: [{ id: "v1", kind: "value", label: "V", gist: "Une valeur." }, { id: "f1", kind: "fear", label: "F", gist: "Une peur." }] } : st === "memories" ? { memories: [{ id: "ep1", kind: "period", label: "P", gist: "Une période.", when: { from_age: 20, to_age: 25 } }] } : undefined, "rich");
  check(under.psy === 2 && /2 traits de psyché, moins que la cible \(25 à 30\)/.test(under.text) && /moins que la cible \(40 à 50\)/.test(under.text), "under the lower bound (Riche): accepted as it is, and said (" + under.psy + " nodes, " + under.mem + " memories)");

  /* ---------- 6. « Riche »: stages, progress, a failed stage ---------- */
  p = await open({ dsf: 2 }); await aiOn(p);
  await extra(p, (st, o) => /ONLY MOMENTS OF ONE LIFE PERIOD/.test(o.messages[0].content) && /the period \{"id":"ep3"/.test(o.messages[0].content) ? '{"memories": [{"id": "ep3m1", "kind": "moment", "gist": "coupé' : undefined);
  await p.evaluate(() => { const c = COFAI.complete; COFAI.complete = async o => { if (/ONLY MOMENTS OF ONE LIFE PERIOD/.test((o.messages[0] || {}).content || "")) await new Promise(r => setTimeout(r, 1200)); return c(o); }; });
  await toScreen(p, "source"); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("[data-alevel=rich]"); await p.fill("#aDesc", "Une navigatrice de 60 ans, cartographe des îles."); await p.click("#welcome [data-astart]");
  await p.waitForSelector('#welcome li.ap.run[data-ap="mem:ep2"]', { state: "attached", timeout: 30000 }).catch(async e => { console.log("rows:", await p.evaluate(() => [...document.querySelectorAll("#welcome li.ap")].map(li => li.dataset.ap + ":" + li.className).join(" ") + " | " + AS.err + " | " + AS.phase + " | " + document.querySelector("#welcome .wstep").innerText.slice(0, 300))); throw e; });
  const prog = await p.evaluate(() => [...document.querySelectorAll("#welcome li.ap")].map(li => li.dataset.ap + ":" + li.className.replace("ap ", "")).join(" "));
  await shot(p, "4-riche-en-cours-fr-1440.png");
  check(/periods:done/.test(prog) && /mem:ep1:done/.test(prog) && /mem:ep2:run/.test(prog) && (prog.match(/mem:ep\d/g) || []).length >= 5, "Riche: the life periods first, then one row per period, the progress visible (" + prog.slice(0, 200) + ")");
  await finish(p);
  const rich = await p.evaluate(() => ({ calls: window.__calls.map(c => c.step + (/ONLY THE LIFE PERIODS/.test(c.user) ? "[periods]" : /ONLY MOMENTS/.test(c.user) ? "[moments]" : "")), ep3: AS.prog["mem:ep3"], mem: AS.draft.memories, psy: AS.draft.psyche.length, text: document.querySelector("#welcome .amain").innerText }));
  const per = rich.mem.filter(m => m.kind === "period").length, moments = rich.calls.filter(c => c === "memories[moments]").length;
  check(rich.calls.includes("memories[periods]") && moments >= per && rich.psy >= 25 && rich.psy <= 30, "Riche: psyche " + rich.psy + " nodes, the periods request, then " + moments + " moment requests for " + per + " periods (a failed one retried once by the JSON reader)");
  check(rich.ep3 && rich.ep3.st === "err" && /période 3 \/ \d.*échouée \(réponse coupée ou illisible\)/.test(rich.ep3.msg) && /Étape « Souvenirs — période 3 \/ \d » : échouée/.test(rich.text) && !rich.mem.some(m => /^ep3m/.test(m.id)) && rich.mem.some(m => /^ep4m/.test(m.id)), "a stage cut by the model: said on its progress row (state err + message) and in the summary notes, its memories missing, the next stages kept (" + rich.mem.length + " memories)");
  await close(p);

  /* ---------- 6 bis. review K5: a cut answer — said, its complete items kept ---------- */
  p = await open({}); await aiOn(p);
  await extra(p, (st, o, n) => { if (st === "psyche") { const items = Array.from({ length: 20 }, (_, i) => JSON.stringify({ id: "v" + i, kind: "value", label: "V" + i, gist: "Une valeur n° " + i + "." })); return { __truncated: true, text: '{"psyche": [' + items.join(", ") + ', {"id": "v20", "kind": "fear", "gist": "Une peur cou' }; }
    if (st === "preset") return { __truncated: true, text: JSON.stringify(COFDRAFT.mockRespond(o)) }; return undefined; });
  await toScreen(p, "source"); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("[data-alevel=rich]"); await p.fill("#aDesc", "Une navigatrice de 60 ans."); await p.click("#welcome [data-astart]"); await finish(p);
  { const k = await p.evaluate(() => ({ psy: AS.draft.psyche.length, calls: window.__calls.filter(c => c.step === "psyche").length, prog: AS.prog.psyche, preset: AS.prog.preset, text: document.querySelector("#welcome .amain").innerText }));
    check(k.psy === 20 && k.calls === 2 && k.prog.st === "done" && /réponse coupée par le modèle — 20 éléments gardés/.test(k.prog.msg) && /20 éléments gardés/.test(k.text), "K5 + M1: the Riche psyche cut at the token limit (invalid JSON), 20 complete nodes under the level's 25: ONE retry with a doubled limit (lot 5), the better kept, said on its row and in the notes");
    check(k.preset.st === "done" && /réponse coupée par le modèle \(limite de longueur\)/.test(k.preset.msg || "") && /Preset » : réponse coupée/.test(k.text), "K5: a cut answer whose JSON happens to parse is said too (preset)"); }
  await close(p);

  /* ---------- 7. « Une carte de personnage » ---------- */
  p = await open({}); await aiOn(p); await toScreen(p, "source");
  await p.click("[data-asrc=card]"); await p.click("#welcome [data-ach=audience][data-v=adult]");
  check(await p.evaluate(() => /Importer reprend la carte telle quelle\. Ici, l'IA part de la carte et invente ce qui manque\./.test(document.querySelector("[data-acardnote]").textContent)), "card: the short text next to the choice (« Importer reprend la carte telle quelle… »)");
  /* lot 14 H6: the note in bold; a drop zone (same component as the guided mode's) in place of « Choisir une carte… »; a wrong file dropped is refused as before; the card dropped is read */
  { const z = await p.evaluate(() => { const d = document.querySelector("[data-acardpick]"); const i = document.querySelector("[data-acardfile]"); return { bold: !!document.querySelector("[data-acardnote] b"), drop: !!d && d.classList.contains("gdrop") && d.getAttribute("tabindex") === "0" && /Déposez un fichier ici, ou cliquez pour choisir/.test(d.textContent), btn: !!document.querySelector("button[data-acardpick]"), accept: i && i.getAttribute("accept") }; });
    check(z.bold && z.drop && !z.btn && z.accept === ".png,.json,.charx,image/png,application/json", "H6: the note in bold; « Une carte de personnage » is a drop zone (PNG, JSON, CHARX), no lone « Choisir une carte… » button " + JSON.stringify(z)); }
  const dropCard = (name, type, b64) => p.evaluate(([name, type, b]) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], name, { type })); document.querySelector("[data-acardpick]").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }, [name, type, b64]);
  await dropCard("notes.json", "application/json", Buffer.from("not a card").toString("base64")); await p.waitForTimeout(300);
  check(await p.evaluate(() => !AS.card && !!document.querySelector("#welcome .acardsrc .aerr")), "H6: a file that is not a card, dropped, is refused with today's message (" + await p.evaluate(() => (document.querySelector("#welcome .acardsrc .aerr") || {}).textContent || "") + ")");
  { // D6 (lot 15): what this path does not carry over is said on the card's summary (lorebook never read; greetings and tags only material for the model)
    const card = { spec: "chara_card_v2", spec_version: "2.0", data: { name: "Lore Keeper", description: "A librarian.", first_mes: "Hello.", alternate_greetings: ["Hi."], tags: ["library"], character_book: { entries: [{ keys: ["a"], content: "A" }, { keys: ["b"], content: "B" }] } } };
    await dropCard("lore.json", "application/json", Buffer.from(JSON.stringify(card)).toString("base64")); await p.waitForTimeout(300);
    const nt = await p.evaluate(() => (document.querySelector("#welcome [data-acardnot]") || {}).textContent || "");
    check(nt === "ⓘ Le lorebook de la carte (2 entrées) n'est pas repris ici. Ses salutations alternatives (5 au plus) et ses tags (20 au plus, en minuscules sans accents) sont repris. Pour garder la carte telle quelle, utilisez « Importer ».", "D6 / G5: the card's summary says what this path carries over: " + nt);
    card.data.character_book = null; card.data.alternate_greetings = []; card.data.tags = [];
    await dropCard("plain.json", "application/json", Buffer.from(JSON.stringify(card)).toString("base64")); await p.waitForTimeout(300);
    check(await p.evaluate(() => !document.querySelector("#welcome [data-acardnot]")), "D6: nothing to say for a card without lorebook, greetings or tags"); }
  { const fl = await p.evaluate(() => { const b = document.querySelector("#welcome [data-aflowcard]"); return b ? { h: b.querySelector("h3").textContent, p: b.querySelector("p").textContent, choices: !!document.querySelector("#welcome [data-aflow]") } : null; });
    check(fl && fl.h === "Déroulement" && fl.p === "Une carte se convertit d'une traite." && !fl.choices, "S5 (lot 15): with a card, « Déroulement » stays with one line " + JSON.stringify(fl)); }
  await dropCard("caitools-card.png", "image/png", fs.readFileSync(path.join(ROOT, "tests/fixtures/platform-import/caitools-card.png")).toString("base64")); await p.waitForTimeout(300);
  check(await p.evaluate(() => /Wren Calloway/.test(document.querySelector("[data-acardname]").textContent) && !!document.querySelector("[data-acardorigbox]") && /ceiling|plafond/.test(document.querySelector("[data-alevelhint]").textContent)), "card read with the builder's reader (PNG): its name, « C'est ma création originale » (unticked), the level said to be a ceiling");
  await p.click("#welcome [data-astart]"); await finish(p);
  const cs = await p.evaluate(() => ({ steps: window.__calls.map(c => c.step).join(), card: AS.draft.card, ceil: window.__calls.find(c => c.step === "psyche").user, name: AS.draft.identity.name, tags: AS.draft.psyche.concat(AS.draft.memories).every(n => (n.tags || []).includes("ai-generated")), ip: AS.draft.identity.ip }));
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/platform-import/caitools-card.json"), "utf8"));
  check(!/card/.test(cs.steps) && cs.card.description === fixture.char_persona && cs.card.first_mes === fixture.char_greeting && cs.name === "Wren Calloway", "card: no « card » request, the card's text kept exactly as it is, its name kept (" + cs.steps + ")");
  check(/AT MOST 16 nodes/.test(cs.ceil) && /THE SOURCE CARD/.test(cs.ceil) && cs.tags && cs.ip.original === false, "card: the level a ceiling in the prompt, every addition tagged « ai-generated », origin unknown (box unticked: ip.original false)");
  await p.click("#welcome [data-afinish]"); await p.waitForTimeout(500);
  const cck = await p.evaluate(() => runChecks().map(i => i.sev + ": " + i.msg));
  check(cck.some(i => /D'après la carte « Wren Calloway » : son texte est gardé tel quel/.test(i)) && cck.some(i => /plafond, pas une cible/.test(i)), "card: the Checks say what was kept and what the AI added, and the ceiling");
  await build(p, path.join(WORK, "source-card.cof"));
  { const v = validate(path.join(WORK, "source-card.cof")); const d = unpack(path.join(WORK, "source-card.cof")); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8"));
    const card = JSON.parse(fs.readFileSync(path.join(d, Object.values(m.elements.personality.variants)[0].card), "utf8"));
    check(v.status === 0 && card.data.description === fixture.char_persona && m.tags.ip.original === false, "card: the file builds, passes cof validate, its card text is the original, tags.ip.original false" + (v.status ? " — " + v.stdout.slice(-300) : "")); }
  await close(p);

  /* ---------- G5 (lot 15): the sentence on the card's summary is true — compared with the built card.json (lorebook absent; 5 greetings, 20 tags, slugged) ---------- */
  { const q = await open({}); await aiOn(q); await toScreen(q, "source"); await q.click("[data-asrc=card]");
    const card = { spec: "chara_card_v2", spec_version: "2.0", data: { name: "Lore Keeper", description: "A librarian who keeps old maps.", personality: "calm", first_mes: "Hello.", alternate_greetings: ["G1", "G2", "G3", "G4", "G5", "G6", "G7"], tags: Array.from({ length: 25 }, (_, i) => i === 0 ? "Fantasy Épique" : "tag" + i), character_book: { entries: [{ keys: ["a"], content: "A" }, { keys: ["b"], content: "B" }] } } };
    const cf = path.join(WORK, "g5-card.json"); fs.writeFileSync(cf, JSON.stringify(card)); await q.setInputFiles("[data-acardfile]", cf); await q.waitForTimeout(300);
    const said = await q.evaluate(() => (document.querySelector("#welcome [data-acardnot]") || {}).textContent || "");
    await q.click("#welcome [data-ach=audience][data-v=adult]"); await q.click("#welcome [data-astart]"); await finish(q); await q.click("#welcome [data-afinish]"); await q.waitForTimeout(500);
    const out = path.join(WORK, "g5.cof"); await build(q, out); await close(q);
    const d = unpack(out); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); const cj = JSON.parse(fs.readFileSync(path.join(d, Object.values(m.elements.personality.variants)[0].card), "utf8")).data;
    const lore = !!(cj.character_book && (cj.character_book.entries || []).length);
    check(/Le lorebook de la carte \(2 entrées\) n'est pas repris ici/.test(said) && !lore && /salutations alternatives \(5 au plus\)/.test(said) && JSON.stringify(cj.alternate_greetings) === JSON.stringify(["G1", "G2", "G3", "G4", "G5"])
      && /tags \(20 au plus, en minuscules sans accents\)/.test(said) && cj.tags.length === 20 && cj.tags[0] === "fantasy-epique", "G5: what the summary says is what the built card holds — " + JSON.stringify({ lore, ag: cj.alternate_greetings, tags: cj.tags.slice(0, 3), n: cj.tags.length })); }

  /* ---------- 7 bis. K2 + R2: the age of a card comes from the card or the author (one control for both sources), never from the model ---------- */
  const cardAge = async (aud, age, file) => { const q = await open({}); await aiOn(q); await extra(q, (st) => st === "identity" ? { language: "en", identity: { name: "X", fictional: true, morphology: { class: "human" }, age: { value: 55, basis: "canonical" }, apparent_age: 55 } } : undefined);
    await toScreen(q, "source"); await q.click("[data-asrc=card]"); await q.setInputFiles("[data-acardfile]", file || path.join(ROOT, "tests/fixtures/platform-import/caitools-card.png")); await q.waitForTimeout(300);
    const ui = await q.evaluate(() => ({ age: document.querySelector("[data-asrcage]").value, old: !!document.querySelector("[data-acardage],[data-acardadult]") }));
    await q.click(`#welcome [data-ach=audience][data-v=${aud}]`); if (age !== undefined) await q.fill("[data-asrcage]", String(age));
    await q.click("#welcome [data-astart]"); await finish(q);
    const r = await q.evaluate(() => ({ age: AS.draft.identity.age, ask: window.__calls.find(c => c.step === "identity").system, faces: S.assets.filter(a => a.role !== "environment").length, notes: AS.notes.map(n => n.msg).join(" ") })); r.ui = ui; r.p = q; return r; };
  { const r = await cardAge("minor");
    check(r.ui.age === "" && !r.ui.old && /AGE: given by the user, not by you — unknown/.test(r.ask) && r.age === undefined && r.faces === 1, "K2/R2: a card, « mineur », no age — the model's 55 ignored, age unknown; the card's own picture is the portrait (R4), no kit figure; one age control for both sources");
    await r.p.click("#welcome [data-afinish]"); await r.p.waitForTimeout(400);
    check(await r.p.evaluate(() => runChecks().some(i => i.sev === "error" && /âge représenté/.test(i.msg))), "R4: the card's picture of a minor of unknown age — the Checks ask for its age, as the import does");
    check(true, "K2: (the card with an unknown age: its picture needs an age at the Checks, as at the import)"); await close(r.p); }
  { const r = await cardAge("adult", 40);
    check(r.age && r.age.value === 40 && /— 40 years/.test(r.ask) && r.faces === 1, "R2: card, « adulte » + 40 → age 40 (the model's 55 ignored); R4: the card's picture is the portrait (no kit figure)");
    const pic = await r.p.evaluate(() => { const a = S.assets.find(x => x.role !== "environment" && /image\/png/.test(x.mediaType || "")); return a ? { path: a.path, kit: (a.labels || []).includes("placeholder") } : null; });
    await r.p.click("#welcome [data-afinish]"); await r.p.waitForTimeout(400); const out = path.join(WORK, "card-picture.cof"); await build(r.p, out);
    const m = JSON.parse(fs.readFileSync(path.join(unpack(out), "manifest.json"), "utf8")); const v122 = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", out], { encoding: "utf8", cwd: process.env.COF_REL_CLI || "/home/claude/cof-work/cof-psyche/cli" });
    const face = Object.values(m.elements.appearance.variants).find(v => v.kind === "face" && (v.images || []).length);
    check(!!pic && !pic.kit && !!face && face.age && face.age.value === 40 && validate(out).status === 0 && v122.status === 0, "R4: the built file has the card's picture as its portrait (age 40), validates with this CLI and with the 1.2.2 CLI" + (v122.status ? " — " + (v122.stdout + v122.stderr).slice(-200) : ""));
    await close(r.p); }
  { const r = await cardAge("adult");
    check(r.age === "adult" && /an adult with no specific age/.test(r.ask), "R2: card, « adulte » without an age → « adulte, sans âge précis » (the model's age never used for a card)"); await close(r.p); }
  { const r = await cardAge("non-human");
    check(r.age === undefined, "R2: card, « non humain » without an age → unknown (as before)"); await close(r.p); }
  { const f = path.join(WORK, "coded14.json"); fs.writeFileSync(f, JSON.stringify({ spec: "chara_card_v3", spec_version: "3.0", data: { name: "Mina", description: "Une violoncelliste.", first_mes: "Bonjour.", extensions: { cof: { age: 14, rights: { fictional: true, permissions: {} } } } } }));
    const q = await open({}); await aiOn(q); await toScreen(q, "source"); await q.click("[data-asrc=card]"); await q.setInputFiles("[data-acardfile]", f); await q.waitForTimeout(300);
    const lk = await q.evaluate(() => ({ aud: AS.choices.audience, dis: [...document.querySelectorAll("[data-ach=audience]")].filter(b => b.disabled).map(b => b.dataset.v).join(), why: [...document.querySelectorAll(".awho .hint")].pop().textContent }));   /* lot 14 H15: the name's hint comes first in the block */
    check(lk.aud === "minor" && lk.dis === "adult,non-human" && /14 ans : « mineur » est imposé/.test(lk.why), "R2: a card whose COF age is 14 — « mineur » preset and locked, the reason said");
    await q.setInputFiles("[data-acardfile]", path.join(ROOT, "tests/fixtures/platform-import/caitools-card.png")); await q.waitForTimeout(300);
    check(await q.evaluate(() => AS.choices.audience === "" && ![...document.querySelectorAll("[data-ach=audience]")].some(b => b.disabled)), "K4/R2: another card without that age — the lock and the forced « mineur » go");
    await close(q); }
  /* ---------- 7 ter. R2: each branch of « Ma description » ---------- */
  const descRun = async (aud, age, modelAge, desc) => { const q = await open({}); await aiOn(q); await extra(q, new Function("return (st) => st === 'identity' ? { language: 'fr', identity: { name: 'Léa Essai', fictional: true, morphology: { class: 'human' }, age: { value: " + modelAge + ", basis: 'canonical' }, apparent_age: " + modelAge + ", ip: { original: true } } } : undefined")());
    await toScreen(q, "source"); await q.fill("#aDesc", desc || "Une violoncelliste."); await q.click(`#welcome [data-ach=audience][data-v=${aud}]`); if (age !== undefined) await q.fill("[data-asrcage]", String(age));
    await q.click("#welcome [data-astart]"); const asked = await q.waitForSelector("#dlg.on [data-minage]", { timeout: 2500 }).then(() => true).catch(() => false);
    if (asked) await q.click("#dlg.on .dbtns button:has-text('est adulte')"); await finish(q);
    const r = await q.evaluate(() => ({ age: AS.draft.identity.age, notes: AS.notes.map(n => n.msg).join(" ") })); r.asked = asked; await close(q); return r; };
  { let r = await descRun("adult", 41, 30); check(r.age && r.age.value === 41, "R2 desc « adulte » + 41 → 41 (the author's number wins)");
    r = await descRun("adult", undefined, 30); check(r.age && r.age.value === 30, "R2 desc « adulte », no age, the model says 30 → 30");
    r = await descRun("adult", undefined, 15); check(r.age === "adult" && /\(15\) n'est pas gardé : vous avez déclaré un adulte/.test(r.notes), "R2 desc « adulte », the model says 15 → not kept (note), « adulte, sans âge précis »");
    r = await descRun("minor", 16, 30); check(r.age && r.age.value === 16, "R2 desc « mineur » + 16 → 16");
    r = await descRun("minor", undefined, 15); check(r.age && r.age.value === 15, "R2 desc « mineur », the model says 15 → 15");
    r = await descRun("minor", undefined, 30); check(r.age === undefined, "R2 desc « mineur », the model says 30 → dropped (K1), unknown");
    r = await descRun("minor", undefined, 30, "Une lycéenne de 15 ans."); check(!r.asked, "R2: declared « mineur » + a text signal → no question");
    r = await descRun("adult", undefined, 40, "Une femme de 40 ans qui a perdu son père à 8 ans."); check(r.asked && r.age && r.age.value === 40, "R2: declared « adulte » + a text signal → the question; « adulte » → the model's 40 kept, never 8");
  }

  /* ---------- 8. six languages ---------- */
  const T = { en: ["Random creation", "Creation from a text or a file", "Level of detail"], de: ["Zufällige Erstellung", "Erstellung aus einem Text oder einer Datei", "Detailstufe"], es: ["Creación aleatoria", "Creación a partir de un texto o un archivo", "Nivel de detalle"], zh: ["随机创建", "根据文本或文件创建", "详细程度"], ja: ["ランダム作成", "テキストまたはファイルからの作成", "詳細さのレベル"] };
  for (const [l, [tr, ts, tl]] of Object.entries(T)) {
    const q = await open({ lang: l }); await aiOn(q); await toScreen(q, "random"); const a = await q.textContent("#wcTitle");
    await q.click("#welcome [data-aback]"); await q.click("#welcome [data-whow=source]"); await q.click("#welcome [data-wstart]"); await q.waitForTimeout(100);
    const b = await q.evaluate(() => [document.querySelector("#wcTitle").textContent, document.querySelector("#aLvL").textContent, document.querySelector("#welcome").innerText]);
    check(a === tr && b[0] === ts && b[1] === tl && !/Niveau de détail|Ma description|Déclaration/.test(b[2]), `${l}: « ${a} », « ${b[0]} », « ${b[1]} », no French left on the source screen`); await close(q);
  }
  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
