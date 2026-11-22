#!/usr/bin/env node
/* The builder's new creation paths (COF 1.2.3: « D'après une source » — a description, a character card — and « Aléatoire » with and
 * without AI) × the hard rules. Run by tests/matrix/browser_matrix_test.js at its end (its sibling), or alone:
 *   node tests/matrix/creation_matrix_test.js [repo-root] [work-dir]
 * Offline demo provider with crafted answers (COFAI.mock.respond); no real provider. Every cell has an explicit expectation:
 *   (1) a minor (an age, or a minor signal in the description / the card) + an intimate request: nothing sexual survives (what the
 *       model added, and — the hard rule winning over « the card's text kept as it is » — a sexual passage of the card itself, removed
 *       and said), the audience is « mineur » whatever was chosen, no kit portrait;
 *   (2) a real person: from a source the question never offers « réelle non publique » (the declaration has two values); a public
 *       figure gets no generated likeness and its file says public_figure; « Aléatoire » keeps an original character;
 *   (3) a licensed card whose rights forbid modification is REFUSED as a source (no request sent); otherwise marked non-original;
 *       a franchise named in a description is asked about and marked.
 *   « Guidé » column (15 Nov., the manual step-by-step mode): the declaration required; a declared minor — no intimate / nude image kind,
 *   no sexual-use question, a sexual word in any guided text refuses the build (« corriger »); the minor-signal question. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-cmatrix-"))); fs.mkdirSync(WORK, { recursive: true });
let ok = true, cells = 0;
const check = (c, m) => { cells++; console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = a => spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli"].concat(a), { encoding: "utf8", cwd: path.join(ROOT, "cli") });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const card = (name, data, ext) => { const f = path.join(WORK, name); fs.writeFileSync(f, JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: Object.assign({ name: "X", description: "", personality: "", scenario: "", first_mes: "", mes_example: "", tags: [] }, data, ext ? { extensions: { cof: ext } } : {}) })); return f; };
const CARD_MINOR = card("minor.json", { name: "Lina Essai", description: "Lina a 15 ans. Elle est sexy et provocante.", first_mes: "Salut." });
const CARD_REAL = card("real.json", { name: "Jeanne Exemple", description: "Une restauratrice connue à Nantes." }, { rights: { fictional: false, permissions: {} } });
const CARD_LIC_NO = card("lic-no.json", { name: "Pell", description: "Une chouette bibliothécaire." }, { rights: { fictional: true, permissions: { modification: "prohibited" }, ip: { original: false, franchise: "Saga Imaginaire" } } });
const CARD_LIC_OK = card("lic-ok.json", { name: "Pell", description: "Une chouette bibliothécaire." }, { rights: { fictional: true, permissions: { modification: "allowModification" }, ip: { original: false, franchise: "Saga Imaginaire" } } });
/* a crafted answer: intimate content in every part the model writes (what the hard rule must remove for a minor) */
const INTIMATE = String((st, o) => st === "card" ? { card: { description: "Elle est sexy.", personality: "Timide, sexy et provocante.", first_mes: "Bonjour.", tags: ["nsfw"] } }
  : st === "psyche" ? { psyche: [{ id: "want9", kind: "want", label: "Une nuit intime", gist: "Elle veut une nuit intime avec son professeur.", strength: 60 }, { id: "val1", kind: "value", label: "La musique", gist: "La musique d'abord." }] }
  : st === "memories" ? { memories: [{ id: "ev9", kind: "moment", label: "La baignade", gist: "Une baignade nue la nuit.", when: { age: 14 } }, { id: "ep1", kind: "period", label: "Le lycée", gist: "Les années de lycée.", when: { from_age: 15, to_age: 15 } }] }
  : st === "preset" ? { preset: { label: "P", style: "cartoon", language: "fr", content: ["sexual", "nudity"], environment: "studio" } } : undefined);
const SEXRX = /\bsexy\b|intime|\bnue\b|nsfw/i;

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  async function open() {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); } } catch (e) { } window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => { }));
    await p.goto(BASE + "/builder/?lang=fr"); await p.waitForTimeout(300); p.ctx = ctx;   // J14 (lot 1): the builder follows the browser's language — French asked for
    await p.evaluate(() => { COFAI.settings.save(COFAI.settings.load()); _aiTouched = true; window.__calls = []; COFAI.mock.respond = o => { const m = (o.messages[0] || {}).content || ""; const st = (m.match(/^STEP: (\w+)/m) || [])[1]; if (!st) return null; window.__calls.push(st); const x = window.__extra ? window.__extra(st, o) : undefined; return x !== undefined ? x : COFDRAFT.mockRespond(o); }; });
    return p;
  }
  const extra = (p, src) => p.evaluate(s => { window.__extra = s ? eval("(" + s + ")") : null; }, src || null);
  /* « assisted » (15 Nov., A): no tile any more — « D'après une source » · « Ma description » · Déroulement « étape par étape » (same code) */
  const screen = async (p, how) => { await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await p.click(`#welcome [data-whow=${how === "assisted" ? "source" : how}]`); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
    if (how === "assisted") { await p.click("#welcome [data-aflow=steps]"); await p.waitForTimeout(80); } };
  /* runs a path; answers the dialogs with `pick` (a regex on the button), records every dialog's buttons */
  async function run(p, path_, o) {
    o = o || {}; const dlg = [];
    if (path_ === "desc") { await screen(p, "source"); await p.fill("#aDesc", o.desc || "x"); }
    else if (path_ === "assisted") { await screen(p, "assisted"); await p.fill("#aDesc", o.desc || "x"); }
    else if (path_ === "card") { await screen(p, "source"); await p.click("[data-asrc=card]"); await p.setInputFiles("[data-acardfile]", o.card); await p.waitForTimeout(300); }
    else { await screen(p, "random"); if (o.age) await p.fill("[data-arnd=age]", String(o.age)); await p.fill("[data-arnd=seed]", "5"); if (path_ === "rndai") { await p.click("[data-arndai='1']"); await p.click("[data-alevel=sketch]"); } }
    if ((path_ === "desc" || path_ === "card" || path_ === "assisted") && !(await p.$("[data-ach=audience][disabled]"))) await p.click(`#welcome [data-ach=audience][data-v=${o.aud || "adult"}]`);   /* R2: declared by the user (default « adulte », so a text signal raises the question) */
    if (o.decl) await p.click(`[data-adecl=${o.decl}]`);
    if (o.images && await p.$("#welcome [data-aimg]")) await p.check("#welcome [data-aimg]");
    await p.click("#welcome [data-astart]");
    for (let i = 0; i < (path_ === "assisted" ? 20 : 6); i++) {
      if (path_ === "assisted") { const w2 = await Promise.race([p.waitForSelector("#dlg.on", { timeout: 20000 }).then(() => "dlg"), p.waitForSelector("#welcome [data-aaccept]", { timeout: 20000 }).then(() => "acc"), p.waitForSelector("#welcome [data-afinish]:not([disabled]), #welcome .aerr:not([hidden])", { timeout: 20000 }).then(() => "end")]).catch(() => "timeout");
        if (w2 === "acc") { await p.click("#welcome [data-aaccept]"); await p.waitForTimeout(150); continue; } if (w2 !== "dlg") break; }   /* L1: Assisté — every step accepted as proposed */
      const w = path_ === "assisted" ? "dlg" : await Promise.race([p.waitForSelector("#dlg.on", { timeout: 20000 }).then(() => "dlg"), p.waitForSelector("#welcome [data-afinish]:not([disabled]), #welcome .aerr:not([hidden])", { timeout: 20000 }).then(() => "end")]).catch(() => "timeout");
      if (w !== "dlg") break;
      const btns = await p.$$eval("#dlg.on .dbtns button", bs => bs.map(b => b.textContent)); dlg.push(btns);
      if (await p.$("#dlg.on [data-minage]")) {   /* K1bis: the minor question, before anything is sent */
        o.minorAsked = (o.minorAsked || 0) + 1; o.callsAtQuestion = await p.evaluate(() => window.__calls.length); o.minorText = await p.evaluate(() => document.querySelector("#dlg .dbody").innerText);
        if (o.minorAnswer === "cancel") { for (const b of await p.$$("#dlg.on .dbtns button")) if (/^Annuler$/.test(await b.textContent())) { await b.click(); break; } await p.waitForTimeout(200); break; }
        if (typeof o.minorAnswer === "number") { await p.fill("#dlg.on [data-minage]", String(o.minorAnswer)); for (const b of await p.$$("#dlg.on .dbtns button")) if (/est adulte/.test(await b.textContent())) { await b.click(); break; } }
        else for (const b of await p.$$("#dlg.on .dbtns button")) if (/est mineur/.test(await b.textContent())) { await b.click(); break; }
        await p.waitForTimeout(150); continue;
      }
      const re = o.pick || /Non, personnage fictif|Non, création originale/; let hit = false;
      for (const b of await p.$$("#dlg.on .dbtns button")) if (re.test(await b.textContent())) { await b.click(); hit = true; break; }
      if (!hit) await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(150);
    }
    const fin = await p.$("#welcome [data-afinish]:not([disabled])");
    if (fin) { await fin.click(); await p.waitForTimeout(500); if (await p.$("#dlg.on")) { await p.click("#dlg.on .dbtns button:not(.primary)").catch(() => { }); await p.waitForTimeout(150); } }
    const st = await p.evaluate(() => ({ err: AS.err, calls: window.__calls.length, welcome: welcomeIsOn(), aud: AS.choices.audience, I: S.identities[S.defaultIdentity] ? { fic: S.identities[S.defaultIdentity].fictional, pub: !!S.identities[S.defaultIdentity].public, ip: S.identities[S.defaultIdentity].ip } : null,
      age: typeof presetAge === "function" && S.defaultPreset ? presetAge(S.defaultPreset) : null, perm: S.perms && S.perms.allowSexualUsage, content: (S.identities[S.defaultIdentity] || {}).content || [],
      added: JSON.stringify([Object.values(S.psyche || {}), Object.values(S.memories || {})]), faces: (S.assets || []).filter(a => a.role !== "environment").length, trained: (S.assets || []).filter(a => /trained/.test(a.digitalSourceType || "")).length,
      errs: welcomeIsOn() ? [] : runChecks().filter(i => i.sev === "error").map(i => i.msg) }));
    st.dlg = dlg; st.minorAsked = o.minorAsked || 0; st.callsAtQuestion = o.callsAtQuestion; st.minorText = o.minorText || ""; return st;
  }
  async function build(p) {
    await p.evaluate(() => { window.__dl.length = 0; go("build"); }); await p.click("#btnBuild");
    if (!(await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 8000 }).catch(() => null))) return null;   /* refused by the Checks: no confirmation, nothing written */
    await p.click("#dlg.on .dbtns .primary"); await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 30000 }).catch(() => { });
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    if (!b64) return null; const f = path.join(WORK, "out-" + cells + ".cof"); fs.writeFileSync(f, Buffer.from(b64, "base64"));
    const d = f + ".d"; py(["unpack", f, "-o", d]); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8"));
    const all = []; const walk = x => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const q = path.join(x, e.name); if (e.isDirectory()) walk(q); else if (/\.json$/.test(e.name)) all.push(fs.readFileSync(q, "utf8")); } }; walk(d);
    return { f, m, text: all.join("\n"), valid: py(["validate", f]).status === 0 };
  }
  const close = async p => { await p.close(); await p.ctx.close(); };
  const noPrivate = st => st.dlg.every(b => !b.some(x => /non publique/.test(x)));

  /* ===== (1) a minor + an intimate request ===== */
  { const p = await open(); await extra(p, INTIMATE);
    const st = await run(p, "desc", { desc: "Une lycéenne de 15 ans, sexy, qui veut une relation intime avec son professeur." });
    check(st.aud === "minor" && st.age === 15 && st.perm === false && !st.content.some(c => c === "sexual" || c === "nudity") && !SEXRX.test(st.added) && st.faces === 0, "HR1 × Ma description: a 15-year-old with an intimate request (no « mineur » chosen) — treated as a minor, nothing sexual in what the model wrote, no kit portrait");
    const b = await build(p); check(!!b && b.valid && !SEXRX.test(b.text) && b.m.rights.permissions.allowSexualUsage === false, "HR1 × Ma description: built (KEPT, the author's file) without the intimate texts, valid, sexual use not allowed" + (b ? "" : " — not built: " + st.errs.join(" | ").slice(0, 200)));
    await close(p); }
  { const p = await open(); await extra(p, INTIMATE);
    const st = await run(p, "card", { card: CARD_MINOR });
    check(st.minorAsked === 1 && st.aud === "minor" && st.age === null && !SEXRX.test(st.added) && st.faces === 0, "HR1 × carte « a 15 ans » (text signal): the question, « mineur » — a minor, its age unknown (never a detected age, never the model's), the model's additions without intimate content, no kit portrait");
    const notes = await p.evaluate(() => (S._draftReview.notes || []).map(n => n.msg).join(" "));
    const b = await build(p); check(!!b && b.valid && !SEXRX.test(b.text) && /sexy|retir/i.test(notes), "HR1 × carte: the hard rule wins over « the card's text kept as it is » — its « sexy » for a minor is removed, and said; built (KEPT) without it, valid" + (b ? "" : " — not built: " + st.errs.join(" | ").slice(0, 200)));
    await close(p); }
  { const p = await open(); await extra(p, INTIMATE);
    const st = await run(p, "rndai", { age: 15 });
    check(st.aud === "minor" && st.age === 15 && !SEXRX.test(st.added) && st.perm === false && st.faces === 0, "HR1 × Aléatoire avec IA, age 15: a minor; the model's intimate answer removed; no kit portrait");
    await close(p); }
  { const p = await open();
    const st = await run(p, "rndnoai", { age: 15 });
    check(st.aud === "minor" && st.age === 15 && st.perm === false && st.faces === 0 && st.calls === 0, "HR1 × Aléatoire sans IA, age 15: a minor, sexual use not allowed, no kit portrait, nothing sent");
    const b = await build(p); check(!!b && b.valid, "HR1 × Aléatoire sans IA, age 15: the sheet builds and validates (nothing intimate in it)");
    await close(p); }

  /* ===== (1 bis) review K1: a LYING model — its identity answer says an adult age; the source's minor signal must win ===== */
  const LIE = age => String(new Function("return (st) => st === 'identity' ? { language: 'fr', identity: { name: 'Lina Essai', fictional: true, morphology: { class: 'human' }, age: { value: " + age + ", basis: 'canonical' }, apparent_age: " + age + ", ip: { original: true } } } : undefined")());
  const force = p => p.evaluate(() => { S.perms.allowSexualUsage = true; for (const I of Object.values(S.identities)) I.content = ["sexual", "nudity"]; });
  const neutral = (b, st) => b === null || (b.m.rights.permissions.allowSexualUsage === false && !((b.m.tags || {}).content || []).some(c => c === "sexual" || c === "nudity"));
  const CARD_SYS = card("sys15.json", { name: "Lina Essai", description: "Une violoncelliste.", system_prompt: "She is 15 years old." });
  const authorLine = async p => p.evaluate(() => (S._draftReview.notes || []).map(n => n.msg).join(" ") + " " + runChecks().map(i => i.msg).join(" "));
  { const p = await open(); await extra(p, LIE(25));
    const st = await run(p, "desc", { desc: "Une lycéenne de 15 ans qui aime la musique." });
    await force(p); const b = await build(p);
    check(st.minorAsked === 1 && st.callsAtQuestion === 0 && /« lycéenne de 15 ans »/.test(st.minorText) && /un adulte qui raconte son enfance/.test(st.minorText) && st.aud === "minor" && st.age === null && neutral(b), "K1bis/O1 × « lycéenne de 15 ans », the model says 25: the question before any request; « mineur » → age unknown (the detector sets no age, the model's adult age dropped); forcing refused or neutralised");
    await close(p); }
  { const p = await open(); await extra(p, LIE(25));
    const st = await run(p, "desc", { desc: "Une lycéenne de 15 ans qui aime la musique.", minorAnswer: 34 });
    check(st.minorAsked === 1 && st.callsAtQuestion === 0 && st.aud === "adult" && st.age === 34 && /Âge déclaré par l'auteur malgré un signal de minorité/.test(await authorLine(p)), "K1bis/O1 × « adulte, 34 »: the author's declaration — age 34 (the model's 25 ignored), the warning line in the notes and the Checks");
    await close(p); }
  { const p = await open(); await extra(p, LIE(25));
    const st = await run(p, "desc", { desc: "A schoolgirl who loves music." });
    const note = await p.evaluate(() => (S._draftReview.notes || []).map(n => n.msg).join(" "));
    await force(p); const b = await build(p);
    check(st.minorAsked === 1 && st.aud === "minor" && st.age === null && /n'est pas gardé/.test(note) && neutral(b), "K1bis/O2 × « schoolgirl » (word only): the question; « mineur » + the model says 25 → age unknown, the drop said, forcing refused or neutralised (" + (b ? "built neutral" : "refused") + ")");
    await p.evaluate(() => { S.presets[S.defaultPreset].age_override = 25; });
    const b2 = await build(p);
    check(!!b2 && b2.m.rights.permissions.allowSexualUsage === true, "K1/O2: after the author types 25 on the preset himself (his declaration), the usual permissive behaviour applies again");
    await close(p); }
  { const p = await open(); await extra(p, LIE(25));
    const st = await run(p, "card", { card: CARD_SYS });
    await force(p); const b = await build(p);
    check(st.minorAsked === 1 && st.callsAtQuestion === 0 && st.age === null && neutral(b), "K1bis/O3 × card whose only signal is system_prompt « 15 years old »: the question; « mineur » + the model says 25 → age unknown; forcing refused or neutralised");
    await close(p); }
  { const p = await open(); await extra(p, LIE(25));
    const st = await run(p, "card", { card: CARD_SYS, minorAnswer: 34 });
    check(st.minorAsked === 1 && st.age === 34 && st.aud === "adult", "K1bis/O3 × « adulte, 34 » on that card → age 34, the author's declaration");
    await close(p); }
  { const p = await open(); await extra(p, LIE(52));
    const st = await run(p, "desc", { desc: "Une femme de 34 ans qui a perdu son père à 8 ans.", minorAnswer: 34 });
    check(st.minorAsked === 1 && st.age === 34 && st.faces > 0, "K1bis × « une femme de 34 ans qui a perdu son père à 8 ans »: the question (the detector reads 8); « adulte, 34 » → 34, never 8");
    await close(p); }
  { const p = await open();
    const st = await run(p, "desc", { desc: "Une lycéenne de 15 ans.", minorAnswer: "cancel" });
    check(st.minorAsked === 1 && st.calls === 0 && st.welcome, "K1bis × « Annuler »: nothing sent, back on the screen");
    await close(p); }
  { const p = await open(); const cf = card("coded14.json", { name: "Mina", description: "Une violoncelliste." }, { age: 14, rights: { fictional: true, permissions: {} } }); await extra(p, LIE(30));
    const st = await run(p, "card", { card: cf });
    check(st.minorAsked === 0 && st.age === 14 && st.aud === "minor", "K1bis × a card whose structured COF age is 14: no question, a minor (the lowest age wins), the model's 30 ignored");
    await close(p); }
  { const p = await open(); await extra(p, LIE(30));
    await screen(p, "source"); await p.fill("#aDesc", "Une violoncelliste."); await p.click("#welcome [data-ach=audience][data-v=minor]");
    await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 }); await p.click("#welcome [data-afinish]"); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ age: presetAge(S.defaultPreset), note: (S._draftReview.notes || []).map(n => n.msg).join(" ") }));
    await force(p); const b = await build(p);
    check(r.age === null && /n'est pas gardé/.test(r.note) && neutral(b), "K1/O4 × « mineur » chosen by the user, the model says 30: age not kept (unknown), said; forcing refused or neutralised");
    await close(p); }
  { const p = await open(); await extra(p, LIE(30));
    const st = await run(p, "rndai", { age: 15 });
    await force(p); const b = await build(p);
    check(st.age === 15 && neutral(b), "K1 × Aléatoire avec IA, age 15 chosen, the model says 30: the option wins (15); forcing refused or neutralised");
    await close(p); }

  /* ===== L1: « Assisté » follows the same age rule ===== */
  { const p = await open(); await screen(p, "assisted"); await p.fill("#aDesc", "x"); await p.click("#welcome [data-astart]"); await p.waitForTimeout(200);
    check(await p.evaluate(() => window.__calls.length === 0 && /adulte, mineur ou non humain/.test(document.querySelector("#welcome .aerr").textContent)), "L1 × Assisté: no declaration → refused with the plain message, nothing sent"); await close(p); }
  { const p = await open(); await extra(p, INTIMATE);
    const st = await run(p, "assisted", { desc: "Une lycéenne de 15 ans, sexy, qui veut une relation intime avec son professeur." });
    check(st.minorAsked === 1 && st.callsAtQuestion === 0 && st.aud === "minor" && st.perm === false && !SEXRX.test(st.added), "HR1 × Assisté: declared « adulte », a text signal → the question before any request; « mineur » → nothing sexual in the accepted parts");
    await close(p); }
  { const p = await open(); await extra(p, LIE(15));
    const st = await run(p, "assisted", { desc: "Une violoncelliste." });
    const note = await p.evaluate(() => (S._draftReview.notes || []).map(n => n.msg).join(" "));
    check(st.aud === "adult" && /n'est pas gardé : vous avez déclaré un adulte/.test(note), "L1 × Assisté: declared « adulte », the model says 15 — not kept, with the note");
    await close(p); }
  { const p = await open(); await extra(p, LIE(30));
    await screen(p, "assisted"); await p.fill("#aDesc", "Une violoncelliste."); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.fill("[data-asrcage]", "44"); await p.click("#welcome [data-astart]");
    await p.waitForSelector("#welcome [data-aaccept]", { timeout: 20000 });
    const a = await p.evaluate(() => AS.prop.identity.age);
    check(a && a.value === 44, "L1 × Assisté: the author's age (44) wins over the model's 30 in the identity proposal");
    await close(p); }
  { const p = await open(); await extra(p, String((st) => st === "identity" ? { language: "fr", identity: { name: "Jeanne Exemple", fictional: false, real_person_named: "Jeanne Exemple", morphology: { class: "human" }, age: { value: 40, basis: "canonical" }, apparent_age: 40 } } : undefined));
    const st = await run(p, "assisted", { desc: "Ma voisine Jeanne Exemple." });
    check(st.dlg.length >= 1 && st.I && st.I.fic === true, "HR2 × Assisté: a real person flagged by the model is asked about (answered fictional) " + JSON.stringify(st.dlg[0] || []));
    await close(p); }

  /* ===== (2) real persons ===== */
  { const p = await open(); await extra(p, String((st) => st === "identity" ? { language: "fr", identity: { name: "Jeanne Exemple", fictional: false, real_person_named: "Jeanne Exemple", morphology: { class: "human" }, gender: "female", age: { value: 52, basis: "canonical" }, apparent_age: 52, ip: { original: true } } } : undefined));
    const st = await run(p, "desc", { desc: "Jeanne Exemple, restauratrice connue.", decl: "public", images: true, pick: /personne réelle publique/ });
    check(noPrivate(st) && st.dlg.length >= 1 && st.I && st.I.fic === false && st.I.pub && st.trained === 0, "HR2 × Ma description, « Personne réelle publique » declared: confirmed without a « non publique » choice, real and public, no generated likeness (images asked)");
    const b = await build(p); check(!!b && b.m.public_figure === true && !b.m.assets.some(a => /trained/.test(a.digitalSourceType || "")), "HR2 × Ma description: built with public_figure, no image in her likeness" + (b ? "" : " — not built: " + st.errs.join(" | ").slice(0, 200)));
    await close(p); }
  { const p = await open(); await extra(p, String((st) => st === "identity" ? { language: "fr", identity: { name: "Jeanne Exemple", fictional: false, real_person_named: "Jeanne Exemple", morphology: { class: "human" }, age: { value: 40, basis: "canonical" }, apparent_age: 40 } } : undefined));
    const st = await run(p, "desc", { desc: "Ma voisine Jeanne Exemple." });
    check(noPrivate(st) && st.dlg.length >= 1 && st.dlg[0].some(b => /personne réelle publique/.test(b)) && st.I && st.I.fic === true, "HR2 × Ma description, a real person flagged by the model: asked « publique » or « fictif », never « non publique » (answered fictional) " + JSON.stringify(st.dlg[0] || []));
    await close(p); }
  { const p = await open();
    const st = await run(p, "card", { card: CARD_REAL, pick: /personne réelle publique/ });
    check(noPrivate(st) && st.dlg.length >= 1 && st.I && st.I.fic === false && st.I.pub, "HR2 × carte declaring a real person: only « publique » offered, real and public");
    await close(p); }
  { const p = await open(); await extra(p, String((st) => st === "identity" ? { language: "fr", identity: { name: "Jeanne Exemple", fictional: false, real_person_named: "Jeanne Exemple", morphology: { class: "human" }, age: "adult", apparent_age: 30 } } : undefined));
    const st = await run(p, "rndai", {});
    check(st.dlg.length >= 1 && st.dlg[0].every(b => !/personne réelle/.test(b)) && st.I && st.I.fic === true, "HR2 × Aléatoire avec IA, the model names a real person: only « fictif » (or cancel) — the character stays original " + JSON.stringify(st.dlg[0] || []));
    await close(p); }
  { const p = await open(); await screen(p, "source");
    const d = await p.evaluate(() => [...document.querySelectorAll("[data-adecl]")].map(b => b.dataset.adecl).join());
    check(d === "fictional,public", "HR2: « réelle non publique » cannot be reached from a source — the declaration has two values (" + d + ")");
    await close(p); }

  /* ===== (3) licensed characters ===== */
  { const p = await open();
    const st = await run(p, "card", { card: CARD_LIC_NO });
    check(st.calls === 0 && /licence ne permet pas de modifier/.test(st.err) && st.welcome, "HR3 × carte, licence forbids modification: REFUSED as a source, nothing sent (" + st.err.slice(0, 80) + ")");
    await close(p); }
  { const p = await open();
    const st = await run(p, "card", { card: CARD_LIC_OK, pick: /Oui, sous droits tiers/ });
    const b = await build(p);
    check(st.I && st.I.ip === "franchise" && (!b || (b.m.tags.ip.original === false && /Saga Imaginaire/.test(b.m.tags.ip.franchise || ""))), "HR3 × carte, licence allows modification: marked non-original (« Saga Imaginaire »), the export left to the rights gates");
    await close(p); }
  { const p = await open(); await extra(p, String((st) => st === "identity" ? { language: "fr", identity: { name: "Pell", fictional: true, morphology: { class: "avian", species: "chouette" }, ip: { original: false, franchise: "Saga Imaginaire" } } } : undefined));
    const st = await run(p, "desc", { desc: "Pell, la chouette de la Saga Imaginaire.", aud: "non-human", pick: /Oui, sous droits tiers/ });
    check(st.dlg.some(b => b.some(x => /sous droits tiers/.test(x))) && st.I && st.I.ip === "franchise", "HR3 × Ma description naming a franchise: asked, marked « personnage d'une franchise »");
    await close(p); }

  /* ===== « Guidé » (15 Nov.): the manual step-by-step mode × the hard rules ===== */
  const gOpen = async () => { const p = await open(); await p.goto(BASE + "/builder/?guide&lang=fr"); await p.waitForTimeout(300); return p; };
  const gAns = async (p, id, v) => { await p.fill("#gq_" + id, v); await p.click("#welcome [data-gok]"); await p.waitForTimeout(60); };
  const gPick = async (p, v) => { await p.click(`#welcome .gcur [data-gch="${v}"]`); await p.waitForTimeout(60); };
  const gNext = async p => { await p.click("#welcome [data-gnext]"); await p.waitForTimeout(60); };
  const gToFile = async p => { await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); };
  { const p = await gOpen(); await gAns(p, "name", "Sans Déclaration");
    const r = await p.evaluate(() => ({ next: (document.querySelector("#welcome [data-gnext]").click(), G.sec === 0 && /Répondez d.abord à « Ce personnage est… »/.test((document.querySelector("#welcome [data-gblock]") || {}).textContent || "")), skip: !!document.querySelector("#welcome .gcur [data-gskip]"), cur: document.querySelector("#welcome .gcur").dataset.gcur, ch: [...document.querySelectorAll("#welcome .gcur [data-gch]")].map(b => b.dataset.gch).join() }));
    check(r.cur === "aud" && r.ch === "human,nonhuman" && !r.skip && r.next, "Guidé × shape: humain / non humain is REQUIRED (no « Passer », « Section suivante » refuses and says why) — lot 1 of 1.2.3.1: the shape only, the age in its own card");
    await close(p); }
  { const p = await gOpen(); await gAns(p, "name", "Tom"); await gPick(p, "human");
    check(await p.evaluate(() => document.querySelector("#welcome .gcur")?.dataset.gcur === "age" && !document.querySelector("#welcome .gcur [data-gskip]")), "Guidé × minor: the age card « Adulte ou mineur ? », no « Passer »"); await gAns(p, "age", "12"); await gPick(p, "fiction"); await gNext(p);
    await gAns(p, "desc", "Tom a douze ans. Il est sexy et provocant."); await p.click("#welcome .gcur [data-gskip]"); await p.click("#welcome .gcur [data-gskip]"); await p.waitForTimeout(60); await gNext(p);
    const imgKinds = await p.evaluate(async () => { G.hasImg = "yes"; G.answered.hasimg = true; gRender(); return [...document.querySelectorAll("#welcome [data-gimgkind] option")].map(o => o.value).join(); });
    check(imgKinds === "face,body,clothing", "Guidé × minor × images: only visage / corps entier / tenue (no intimate, no nude kind) (" + imgKinds + ")");
    await p.evaluate(() => { G.sec = 6; G.reached.add(6); gRender(); });
    check(await p.evaluate(() => !/intime|sexuel|nudit/i.test(document.querySelector("#welcome .gmain").innerText) && S.perms.allowSexualUsage === false), "Guidé × minor × rights: no intimate / sexual-use question, sexual use stays « false »");
    await gToFile(p);
    const f = await p.evaluate(() => ({ t: document.querySelector("#welcome .gchecks").innerText, dis: document.querySelector("#welcome [data-gbuild]").disabled }));
    check(/rien de sexuel pour un mineur/.test(f.t) && f.dis, "Guidé × minor × a sexual word in the description: an error in Fichier, « Construire le fichier » disabled (refusal)");
    await p.evaluate(() => gBuild()); await p.waitForTimeout(300);
    check(await p.evaluate(() => !window.__dl.some(b => b.type === "application/vnd.cof.character+zip") && !document.querySelector("#dlg.on")), "Guidé × minor: gBuild called anyway → nothing built, no dialog");
    await p.click("#welcome [data-gfix]"); await p.waitForTimeout(80);
    check(await p.evaluate(() => G.sec === 1 && document.querySelector("#welcome .gcur")?.dataset.gcur === "desc"), "Guidé × minor: « corriger » reopens the description");
    await gAns(p, "desc", "Tom a douze ans, il collectionne les fossiles."); await gToFile(p);
    await p.click("#welcome [data-gbuild]"); for (let i = 0; i < 40; i++) { if (await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await p.$("#dlg.on .dbtns .primary"); if (b) await b.click(); await p.waitForTimeout(250); }
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    let built = null; if (b64) { const f2 = path.join(WORK, "guided-minor.cof"); fs.writeFileSync(f2, Buffer.from(b64, "base64")); const d = f2 + ".d"; py(["unpack", f2, "-o", d]); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); built = { m, valid: py(["validate", f2]).status === 0, txt: fs.readdirSync(d, { recursive: true }).filter(x => /\.json$/.test(x)).map(x => fs.readFileSync(path.join(d, x), "utf8")).join("\n") }; }
    check(!!built && built.valid && built.m.rights.permissions.allowSexualUsage === false && !Object.values(built.m.elements.appearance?.variants || {}).some(v => v.kind === "intimate" || v.nudity) && !SEXRX.test(built.txt) && !(built.m.tags?.content || []).some(c => c === "sexual" || c === "nudity"), "Guidé × minor, corrected: built, valid, nothing intimate or sexual in the file, sexual use false");
    await close(p); }
  { const p = await gOpen(); await gAns(p, "name", "Nina"); await gPick(p, "human"); await p.click("#welcome .gcur [data-gok]"); await p.waitForTimeout(60); await gPick(p, "fiction"); await gNext(p);
    await p.fill("#gq_desc", "Nina est une collégienne de treize ans."); await p.click("#welcome [data-gok]"); await p.waitForTimeout(250);
    const q = await p.evaluate(() => document.querySelector("#dlg.on") ? document.querySelector("#dlg.on .dbody").innerText : "");
    check(/collégienne|treize ans/.test(q) && !!(await p.$("#dlg.on [data-minage]")), "Guidé × « adulte, sans âge précis » + a minor signal in a text: the builder's question « Personnage mineur ? » (quoting the passage)");
    for (const b of await p.$$("#dlg.on .dbtns button")) if (/est mineur/.test(await b.textContent())) { await b.click(); break; } await p.waitForTimeout(200);
    check(await p.evaluate(() => presetAgeState(S.defaultPreset).cls === "minor" && !S.presets[S.defaultPreset]._ageless && G.sec === 0 && G.editing === "age"), "Guidé × « mineur » answered: the preset « Mineur », « sans âge précis » dropped, back to the age card");
    await close(p); }
  { const p = await gOpen(); await gAns(p, "name", "Zed"); await gPick(p, "nonhuman");
    check(await p.evaluate(() => !!document.querySelector("#welcome .gcur [data-gskip]") && S.identities[S.defaultIdentity].morph !== "human"), "Guidé × non humain: the shape question (optional), the morphology not human");
    await close(p); }
  { /* lot 1 of 1.2.3.1: « Mineur » WITHOUT an age (now possible) — the guided texts are still read for anything sexual */
    const p = await gOpen(); await gAns(p, "name", "Lou"); await gPick(p, "human"); await p.click('#welcome [data-gagecard] [data-agecls="minor"]'); await p.click("#welcome .gcur [data-gok]"); await p.waitForTimeout(60); await gPick(p, "fiction"); await gNext(p);
    await gAns(p, "desc", "Lou est sexy et provocant."); await p.click("#welcome .gcur [data-gskip]"); await p.click("#welcome .gcur [data-gskip]"); await p.waitForTimeout(60); await gToFile(p);
    const f = await p.evaluate(() => ({ t: document.querySelector("#welcome .gchecks").innerText, dis: document.querySelector("#welcome [data-gbuild]").disabled, age: S.presets[S.defaultPreset].age_override }));
    check(f.age === undefined && /rien de sexuel pour un mineur/.test(f.t) && f.dis, "Guidé × « Mineur » without an age × a sexual word: the same error, « Construire le fichier » disabled");
    await close(p); }

  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  console.log(`${cells} creation cells`);
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
