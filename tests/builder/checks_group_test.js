#!/usr/bin/env node
/* Builder (COF 1.2.3, lot 7, P2 / P7.2) — the Checks no longer frighten. A lying psyche answer (links to ids it never defined, a
   contradiction with one side) → the links are still removed (no guessing) and the notes say it ONCE (« N liens retirés… », ids folded);
   when the clean-up drops a trait under the level's minimum, a note says so; the psyche request states the id pattern, the link rule and a
   valid example. The Checks: one first line in plain words, « À corriger » / « À relire » / « Pour information » (folded, with its
   count), identical findings grouped (« 5 souvenirs : sans image ni son… »), one icon per line; a single generated portrait without
   clothing: information, not a warning. Usage: node tests/builder/checks_group_test.js [repo-root] [work-dir]. */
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
  /* the lying psyche answer: 6 traits (the sketch minimum), three links to undefined ids, a contradiction with only one existing side */
  const LIE = String((st, o) => {
    if (st !== "psyche") return undefined;
    const P = [{ id: "val1", kind: "value", label: "La transmission", gist: "Elle veut transmettre.", strength: 80, links: [{ to: "psyche/wound_scolarite", type: "because" }] },
      { id: "fear1", kind: "fear", label: "L'échec", gist: "Elle craint d'échouer.", strength: 60, links: [{ to: "psyche/val_transmission", type: "about" }] },
      { id: "want1", kind: "want", label: "Son école", gist: "Elle veut ouvrir une école.", strength: 70, links: [{ to: "psyche/bel_travail", type: "supports" }] },
      { id: "hab1", kind: "habit", label: "Levée à 4 h", gist: "Elle se lève à 4 h.", strength: 50 },
      { id: "stance1", kind: "stance", label: "Envers vous", gist: "Curieuse de vous.", strength: 40, about: "user", valence: 30 },
      { id: "contra1", kind: "contradiction", label: "Rire et rigueur", gist: "Rieuse mais intransigeante.", strength: 50, links: [{ to: "psyche/val1", type: "conflicts" }, { to: "psyche/rigueur", type: "conflicts" }] }];
    return { psyche: P };
  });
  { const p = await open(); await extra(p, LIE);
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p);
    const prm = await p.evaluate(() => (window.__calls.find(c => c.step === "psyche") ? COFDRAFT.prompt("psyche", { description: "x", draft: { language: "fr" } }).messages[0].content : ""));
    check(/IDS AND LINKS/.test(prm) && /val1, bel1, want1/.test(prm) && /never a word id such as "wound_school"/.test(prm) && /a contradiction names exactly two nodes that exist/i.test(prm) && /"to": "psyche\/want1", "type": "conflicts"/.test(prm), "the psyche request states the id pattern, the link rule (only ids of this answer or already decided), the contradiction rule and a valid example");
    const r = await p.evaluate(() => ({ phase: AS.phase, n: Object.keys(AS.draft.psyche || {}).length, notes: (AS.notes || []).map(x => x.code + ":" + x.msg), html: (() => { const d = document.createElement("div"); d.innerHTML = asNotesHtml(); return { text: d.innerText, li: [...d.querySelectorAll(":scope > ul > li")].map(x => x.firstChild.textContent) }; })() }));
    const bad = r.notes.filter(x => /^badLink:/.test(x));
    check(r.phase === "done" && bad.length === 4 && !bad.some(x => /wound1|val1»/.test(x)), "lying answer: the four links to undefined ids (one of them the contradiction's second side) are removed (no guess at a close label) (" + bad.length + ")");
    check(r.html.li.filter(x => /liens retirés : ils visaient des traits absents du brouillon/.test(x)).length === 1 && !r.html.li.some(x => /lien vers « psyche\/wound_scolarite »/.test(x)), "the summary says it ONCE: « 4 liens retirés : ils visaient des traits absents du brouillon », the details folded");
    check(r.notes.some(x => /^levelCleanPsyche:.*5 traits de psyché après le nettoyage \(1 retirés.*cible \(6 à 8\)/.test(x)), "P7.2: the incomplete contradiction left out puts the sketch under its minimum: a note says 5 after the clean-up, 1 removed, target 6 to 8");
    check(!/[ⓘℹ]\s*[ⓘℹ]/.test(r.html.text), "one icon per note (no « ℹ ⓘ »)");
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(500);
    const c = await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("checks"); const ul = document.querySelector("#issueList"); return { head: (ul.querySelector("[data-checkshead]") || {}).textContent || "", blocks: [...ul.querySelectorAll(".iblk > b, .iblk summary > b")].map(b => b.textContent), infoOpen: !!(ul.querySelector("[data-checksinfo]") || {}).open, text: ul.innerText, mem: [...ul.querySelectorAll(".iblk > ul > li, .iblk details[data-checksinfo] > ul > li")].filter(l => /souvenirs : sans image ni son/.test(l.firstChild.textContent)).length, memEach: [...ul.querySelectorAll(".iblk > ul > li, .iblk details[data-checksinfo] > ul > li")].filter(l => /memories\.ev\d : sans image/.test(l.firstChild.textContent)).length, links: [...ul.querySelectorAll(".iblk > ul > li, .iblk details[data-checksinfo] > ul > li")].filter(l => /liens retirés/.test(l.firstChild.textContent)).length }; });
    check(/^✔ Aucune erreur : le fichier peut être construit\. \d+ points? à relire\.$/.test(c.head.trim()), "the Checks' first line in plain words: « " + c.head.trim() + " »");
    check(c.blocks.join("|") === "À relire|Pour information" && !c.infoOpen, "three kinds of blocks — here « À relire » and « Pour information », the latter FOLDED (" + c.blocks.join(" | ") + ")");
    { const g = await p.evaluate(() => [...document.querySelectorAll("#issueList details.gids")].map(d => { const m = d.querySelector("summary [data-gmore]"); return { txt: m ? m.textContent : "", n: d.querySelectorAll(":scope > ul > li").length, before: m ? getComputedStyle(m, "::before").content : "" }; }));
      check(g.length && g.every(x => x.txt === "voir le détail (" + x.n + ")" && /▸/.test(x.before)), "N8 (lot 9): each grouped line's fold shows « ▸ voir le détail (n) » " + JSON.stringify(g.slice(0, 3))); }
    check(c.mem === 1 && c.memEach === 0 && c.links === 1, "identical findings are one line with a count (« N souvenirs : sans image ni son… », « N liens retirés… »), ids folded " + JSON.stringify([c.mem, c.memEach, c.links]));
    check(!/ℹ\s*ⓘ|ⓘ\s*ℹ/.test(c.text), "one icon per line in the Checks (no « ℹ ⓘ »)");
    if (SHOTS) { await p.evaluate(() => { const d = document.querySelector("[data-checksinfo]"); if (d) d.open = true; }); await p.screenshot({ path: path.join(SHOTS, "1c-checks-grouped-info-open-fr-1440.png"), fullPage: true }); }
    await p.ctx.close(); }
  /* the rich level: the same lie at a larger scale is cleaned and said the same way (unit check of the shared module) */
  { const p = await open();
    const r = await p.evaluate(() => { const P = []; for (let i = 1; i <= 25; i++) P.push({ id: "val" + i, kind: "value", label: "V" + i, gist: "g", links: i <= 13 ? [{ to: "psyche/x_" + i, type: "because" }] : [] });
      P.push({ id: "contra1", kind: "contradiction", label: "C", gist: "g", links: [{ to: "psyche/val1", type: "conflicts" }] }); P.push({ id: "contra2", kind: "contradiction", label: "C2", gist: "g", links: [] });
      const src = { language: "fr", identity: { name: "R", fictional: true, morphology: { class: "human" }, age: { value: 40 } }, psyche: P.slice(0, 25).concat(P.slice(25)) };
      const n = COFDRAFT.normalize(src, { lang: "fr", audience: "adult" }); const lc = COFDRAFT.levelAfterClean({ psyche: P.slice(0, 26) }, n.draft, "rich", { lang: "fr" });
      return { bad: n.notes.filter(x => x.code === "badLink").length, n: n.draft.psyche.length, lc: lc.map(x => x.msg), grouped: groupFindings(n.notes.map(x => ({ sev: "info", msg: x.msg, code: x.code }))).filter(x => /liens retirés/.test(x.msg)).map(x => x.msg) }; });
    check(r.bad === 13 && r.grouped.length === 1 && /^13 liens retirés/.test(r.grouped[0]), "Riche: 13 links to undefined ids removed, said in one line (« 13 liens retirés… »)");
    check(r.n === 25 && r.lc.length === 0, "Riche: 25 traits kept after leaving out the two incomplete contradictions — at the minimum, no note");
    const r2 = await p.evaluate(() => COFDRAFT.levelAfterClean({ psyche: new Array(26).fill(0).map((_, i) => ({ id: "v" + i })) }, { psyche: new Array(24).fill(0) }, "rich", { lang: "fr" }).map(x => x.msg));
    check(r2.length === 1 && /24 traits de psyché après le nettoyage \(2 retirés.*\(25 à 30\)/.test(r2[0]), "Riche: 26 written, 24 left → the note (the owner's « 24 for 25–30 »)");
    await p.ctx.close(); }
  /* P3: the voice label follows the generated profile and the character (Margaux, 41), the kit base chosen by the nearest age band */
  { const p = await open();
    await extra(p, (st, o) => st === "looks" ? Object.assign(COFDRAFT.mockRespond(o), { voice: { description: "Une voix chaude et posée.", gender_presentation: "feminine", age_perceived: "40s", pitch: "medium", rate: "medium", timbre: ["warm"], register: "posée" } }) : st === "identity" ? (() => { const r = COFDRAFT.mockRespond(o); r.identity.age = { value: 41, basis: "canonical" }; r.identity.gender = "female"; delete r.identity.apparent_age; return r; })() : undefined);
    await start(p, "sketch"); await idle(p); await answerDialogs(p); await idle(p); await p.click("#welcome [data-afinish]"); await p.waitForTimeout(500);
    const v = await p.evaluate(() => { const x = Object.values(S.elements.voice.variants)[0]; return { label: x.label, kit: x._prof && x._prof.kit && x._prof.kit.id, notes: (S._draftReview.notes || []).map(n => n.msg).join(" | "), warn: runChecks().filter(i => /la voix .* paraît avoir/.test(i.msg)).length }; });
    check(/^Voix de .+ — décrite \(féminine, quarantaine\)$/.test(v.label) && v.kit !== "warm-elder-feminine" && /profil du kit « .+ » pris comme base/.test(v.notes) && v.warn === 0, "P3: a generated voice is labelled from its profile and the character (« " + v.label + " »), its kit base by the nearest age band (" + v.kit + "), said in the notes; no warning");
    const w = await p.evaluate(() => { const x = Object.values(S.elements.voice.variants)[0]; x.label = "Aînée chaleureuse, féminine (70 ans) — description only"; x.age_perceived = "elderly"; return runChecks().filter(i => /la voix .* paraît avoir environ 72 ans, le personnage en a 41/.test(i.msg)).map(i => i.sev); });
    check(w.length >= 1 && w.every(x => x === "major"), "P3: a voice whose band is 15+ years away from the character's age → a warning (« À relire »)");
    await p.ctx.close(); }
  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "checks_group: ALL OK" : "checks_group: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
