#!/usr/bin/env node
/* Builder (COF 1.2.3, lot 7, P7.1) — the forms show the state. After the owner's real « Riche » run the personality form showed empty
   structured fields (goals, fears, values, behavior, role, archetype) while the state and the built file had them: a panel drawn during
   the creation was not redrawn on entering « 2 · Éléments ». For every creation path (the bench's scenarios in a dry run — description
   sketch / standard / rich, the card, random with AI —, random without AI, « Guidé »), the [data-card] fields of the personality card
   equal the card object in S after a click on « 2 · Éléments », and an edit of one field keeps the others.
   Usage: node tests/builder/formstate_test.js [repo-root]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const FIELDS = ["description", "personality", "scenario", "first_mes", "mes_example", "goals", "fears", "values", "behavior", "role", "archetype"];

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const open = async q => { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); } } catch (e) { } });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => { })); await p.goto(BASE + "/builder/" + q); await p.waitForTimeout(400); p.ctx = ctx; return p; };
  /* the form after a click on « 2 · Éléments » vs the card in S */
  const compare = p => p.evaluate(F => { if (MODE !== "advanced") setMode("advanced"); document.querySelector('#nav [data-step="elements"]').click();
    if (curCat !== "personality") { const tb = [...document.querySelectorAll("#elTabs [data-cat], #elTabs button")].find(b => /personality/.test(b.dataset.cat || "") || /Personnalit/.test(b.textContent)); if (tb) tb.click(); }
    const v = Object.entries(S.elements.personality?.variants || {}).find(([k, x]) => x.kind === "card"); if (!v) return { none: true };
    const el = document.querySelector(`#elPanel [data-vid="${v[0]}"]`) || document.querySelector("#elPanel"); const diff = [];
    for (const f of F) { const inp = el.querySelector(`[data-card="${f}"]`); if (!inp) continue; const want = String(v[1].card[f] ?? ""); if (inp.value !== want) diff.push(f + ": form « " + inp.value.slice(0, 30) + " » vs state « " + want.slice(0, 30) + " »"); }
    const filled = F.filter(f => String(v[1].card[f] ?? "").trim()).length; return { diff, filled }; }, FIELDS);
  for (const sc of ["desc-sketch", "desc-standard", "card", "random-ai", "desc-rich"]) {
    const p = await open("?bench&nowelcome");
    await p.evaluate(id => { document.querySelector("[data-bdry]").checked = true; document.querySelectorAll("[data-bsc]").forEach(c => { c.checked = c.dataset.bsc === id; }); }, sc);
    await p.click("[data-brun]"); await p.waitForFunction(() => !BENCH.busy && BENCH.runs.length, null, { timeout: 240000 });
    const r = await compare(p);
    check(!r.none && r.diff.length === 0 && r.filled >= 5, `bench dry run « ${sc} » → « 2 · Éléments »: the card form equals the state (${r.filled || 0} fields filled) ${r.diff ? r.diff.join(" | ") : ""}`);
    if (sc === "desc-sketch") {   /* an edit of one field keeps the others (nothing empty written back) */
      const k = await p.evaluate(() => { const v = Object.values(S.elements.personality.variants).find(x => x.kind === "card"); const before = JSON.stringify([v.card.goals, v.card.values, v.card.behavior, v.card.archetype]);
        const inp = document.querySelector('#elPanel [data-card="scenario"]'); inp.value = "Un atelier, un mardi."; inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new Event("change", { bubbles: true }));
        return { kept: JSON.stringify([v.card.goals, v.card.values, v.card.behavior, v.card.archetype]) === before, scen: v.card.scenario }; });
      check(k.kept && k.scen === "Un atelier, un mardi.", "an edit of « Scénario » lands in the card and keeps goals / values / behavior / archetype");
    }
    await p.close(); await p.ctx.close();
  }
  { /* random without AI, from the welcome screen */
    const p = await open("");
    await p.click("#welcome [data-wtype=character]"); await p.click("#welcome [data-whow=random]"); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(150);
    await p.fill("[data-arnd=seed]", "7"); await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 });
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(400);
    const r = await compare(p); check(!r.none && r.diff.length === 0, "Aléatoire sans IA → « 2 · Éléments »: the card form equals the state " + (r.diff ? r.diff.join(" | ") : ""));
    await p.close(); await p.ctx.close(); }
  { /* « Guidé » then the advanced mode */
    const p = await open("?guide");
    await p.fill("#gq_name", "Ada"); await p.press("#gq_name", "Enter"); await p.click('#welcome [data-gch="human"]'); await p.click("#welcome [data-gok]");   /* lot 1 of 1.2.3.1: shape, then the age card */ await p.click('#welcome [data-gch="fiction"]'); await p.click("#welcome [data-gnext]");
    await p.fill("#gq_desc", "Une potière."); await p.click("#welcome [data-gok]"); await p.fill("#gq_pers", "Patiente."); await p.click("#welcome [data-gok]"); await p.click("#welcome [data-gskip]");
    await p.click("#welcome [data-gmore]"); await p.click("#welcome [data-gskip]"); await p.click("#welcome [data-gskip]"); await p.fill("#gq_goals", "Ouvrir un atelier"); await p.click("#welcome [data-gok]");
    await p.click("#welcome [data-gadv]"); await p.waitForTimeout(200);
    const r = await compare(p); check(!r.none && r.diff.length === 0 && r.filled >= 3, "Guidé → mode avancé → « 2 · Éléments »: the card form equals the state " + (r.diff ? r.diff.join(" | ") : ""));
    await p.close(); await p.ctx.close(); }
  { /* P4 (owner's capture): the card's text boxes have the same height; « Buts » / « Craintes » end with the « Valeurs » + « Rôle narratif » column */
    const p = await open("?nowelcome");
    const m = await p.evaluate(() => { setMode("advanced"); addVariant("personality", { kind: "card", card: { description: "x" } }); curCat = "personality"; go("elements"); const P = document.querySelector("#elPanel");
      const r = k => P.querySelector(`[data-card="${k}"]`).getBoundingClientRect(); const H = ["description", "personality", "scenario", "first_mes", "mes_example", "behavior", "system_prompt", "creator_notes"].map(k => Math.round(r(k).height));
      return { H, gb: Math.round(r("goals").bottom), fb: Math.round(r("fears").bottom), gh: Math.round(r("goals").height), col: Math.round(P.querySelector('[data-card="role"]').closest("div[style]").getBoundingClientRect().bottom) }; });
    check(new Set(m.H).size === 1 && m.gb === m.fb && m.gh === m.H[0], "P4 / lot 14 H13 (owner: every box as tall as « Buts »): every text box of the card the same height (" + m.H[0] + " px), « Buts » and « Craintes » too (" + m.gh + " px), side by side (" + m.gb + " / " + m.fb + ")");
    await p.close(); await p.ctx.close(); }
  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
