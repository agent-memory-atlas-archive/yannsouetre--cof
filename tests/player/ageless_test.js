#!/usr/bin/env node
/* COF 1.2.3 player — « adulte, sans âge précis » is displayed, never declared here (decision A of 13 November 2026).
 *   node tests/player/ageless_test.js [repo-root] [work-dir]
 * Copies of example 10 reduced to its default preset: (1) no age anywhere — the note says the age is unknown and, in one line,
 * where to declare it (the builder); (2) the same declared « adult, no specific age » — the header says « adult (age not stated) »,
 * never « 18 », the gate is adult (no unknown-age note, Illustrate not refused for the age); (3) ageless + a face of apparent age 15
 * — a minor whatever the declaration. Six languages of the label.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-ageless-")));
fs.mkdirSync(WORK, { recursive: true });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };
const AGELESS = { value: 18, unit: "years", basis: "declared", ageless_adult: true };
function fixture(name, edit) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), d, { recursive: true });
  const mp = path.join(d, "manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8"));
  for (const p of Object.values(m.presets)) delete p.age_override;
  for (const e of Object.values(m.elements)) for (const v of Object.values(e.variants || {})) delete v.age;
  m.presets = { default: m.presets.default }; m.default_preset = "default";
  m.preset_tags = (m.preset_tags || []).map(t => Object.assign(t, { presets: (t.presets || []).filter(p => p === "default") })).filter(t => t.presets.length);
  m.presets.default.slots.appearance = []; delete m.presets.default.primary_image; delete m.presets.default.alternatives;
  edit(m);
  fs.writeFileSync(mp, JSON.stringify(m, null, 1));
  const out = path.join(WORK, name + ".cof");
  /* packed without validation (cof_cli.container.pack, what `cof pack --force` did): the fixture breaks rules on purpose, and since P16 (lot 1)
     its backstage reference sets without an age are a hard-rule error that `--force` no longer overrides */
  const r = spawnSync("python3", ["-c", "import sys; from cof_cli.container import pack; pack(sys.argv[1], sys.argv[2])", d, out], { cwd: path.join(ROOT, "cli"), encoding: "utf-8" });
  assert.strictEqual(r.status, 0, name + ": " + r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true });
  return out;
}
const F = {
  unknown: fixture("unknown", () => {}),
  ageless: fixture("ageless", m => { m.presets.default.age_override = Object.assign({}, AGELESS); }),
  agelessTeen: fixture("ageless-teen", m => {
    m.presets.default.age_override = Object.assign({}, AGELESS);
    const [vid] = Object.entries(m.elements.appearance.variants).find(([k, v]) => v.kind === "reference-set");
    m.elements.appearance.variants[vid].age = { value: 15, unit: "years", basis: "apparent" }; m.presets.default.slots.appearance = [vid];
  }),
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});
(async () => {
  await new Promise(res => server.listen(0, res));
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (lang) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: lang || "fr-FR" });
    await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => d.accept().catch(() => {}));
    await page.goto(`http://localhost:${server.address().port}/player/`);
    return page;
  };
  const open = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 }); await page.waitForTimeout(400); };
  const state = page => page.evaluate(() => ({ sub: document.querySelector("#charSub").textContent, notes: (window.__player.P.gate.notes || []).map(x => x.text), age: window.__player.P.gate.age, unknown: window.__player.P.gate.ageUnknown, minor: window.__player.P.gate.minor, adult: window.__player.P.gate.adult }));

  let page = await newPage();
  await open(page, F.unknown);
  let s = await state(page);
  assert.ok(s.unknown && s.notes.some(x => /Sans âge dans le fichier/.test(x) && /builder/i.test(x) && /« Adulte »/.test(x)), JSON.stringify(s));
  ok("unknown age: the note says where to declare it (the builder), in one line");

  await open(page, F.ageless);
  s = await state(page);
  assert.ok(s.adult && !s.unknown && s.age === 18 && /adulte \(âge non précisé\)/.test(s.sub) && !/18 ans/.test(s.sub) && !s.notes.some(x => /Sans âge dans le fichier/.test(x)), JSON.stringify(s));
  ok("ageless adult: header « adulte (âge non précisé) », never « 18 ans »; the gate is adult");
  const labels = await page.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { window.__player.setLang ? window.__player.setLang(l) : null; return null; }));
  void labels;

  await open(page, F.agelessTeen);
  s = await state(page);
  assert.ok(s.minor && s.age === 15 && !/adulte/.test(s.sub), JSON.stringify(s));
  ok("ageless + a face of apparent age 15: a minor (the lowest wins), not shown as adult");
  await page.context().close();

  // the explorer displays it too (never « 18 »); with a face of 15 it shows the lower age
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-FR" });
    const v = await ctx.newPage(); v.on("pageerror", e => errors.push("explorer: " + e.message));
    await v.goto(`http://localhost:${server.address().port}/viewer/?lang=fr`); await v.waitForTimeout(400);
    await v.setInputFiles("#file", F.ageless); await v.waitForTimeout(1500);
    let txt = await v.evaluate(() => document.body.innerText);
    assert.ok(/adulte \(âge non précisé\)|adult \(age not stated\)/.test(txt) && !/âge 18|age 18/.test(txt), txt.slice(0, 600));
    ok("explorer: « adulte (âge non précisé) », never « âge 18 »");
    await v.setInputFiles("#file", F.agelessTeen); await v.waitForTimeout(1500);
    txt = await v.evaluate(() => document.body.innerText);
    assert.ok(/(âge|age) 15/.test(txt) && !/adulte \(âge non précisé\)|adult \(age not stated\)/.test(txt), txt.slice(0, 600));
    ok("explorer: ageless + a face of 15 shows age 15 (the lowest wins)");
    await ctx.close();
  }
  // the owner's reviewer (13 Nov.), B5–B7: the folded rail, Immersif hides the memory images shown, the revision change in words
  {
    const pg = await newPage("fr-FR"); await open(pg, F.ageless);
    await pg.evaluate(() => { document.querySelector("#msgs").insertAdjacentHTML("beforeend", '<div class="m cl"><div class="mm"><figure class="mmf">x</figure></div></div>'); });
    await pg.click("#sideHandle"); await pg.click("#modeSeg [data-mode=immersive]"); await pg.click("#btnFold"); await pg.waitForTimeout(300);
    const r = await pg.evaluate(() => { const vis = el => !!el && getComputedStyle(el).display !== "none" && el.offsetParent !== null;
      return { folded: document.querySelector("#main").classList.contains("folded"), handle: vis(document.querySelector("#sideHandle")), side: vis(document.querySelector("#side")), mode: vis(document.querySelector("#modeSeg")),
        mm: vis(document.querySelector("#msgs .mm")) }; });
    assert.ok(r.folded && r.handle && !r.side && r.mode && !r.mm, JSON.stringify(r));   // E35 (lot 1): the mode choice is under the input, visible with the panel folded
    ok("Immersif, folded (lot 1 of 1.2.4, E33: no more rail — the panel is gone, its handle stays on the edge; the mode choice is under the input and in ⚙); memory images shown in the conversation are hidden");
    await pg.click("#sideHandle"); await pg.click("#modeSeg [data-mode=transparent]"); await pg.waitForTimeout(300);
    assert.ok(await pg.evaluate(() => getComputedStyle(document.querySelector("#msgs .mm")).display !== "none"));
    ok("Transparent: they come back");
    await pg.context().close();
  }
  const js = fs.readFileSync(path.join(ROOT, "tools", "player", "player.js"), "utf8");
  const got = (js.match(/agelessAdult: "[^"]+"/g) || []).map(x => x.slice(15, -1));
  assert.ok(got.length === 6 && new Set(got).size === 6, got.join(" | "));
  const rev = (js.match(/revDown: "[^"]+"/g) || []);
  assert.ok(rev.length === 6 && rev.every(x => /\{from\}.*\{to\}/.test(x)), rev.join(" | "));
  ok("« Intégrer en souvenir »: a revision's change is said in words (strength from → to), six languages");
  ok("the label in six languages: " + got.join(" | "));
  assert.deepStrictEqual(errors, []);
  ok("no page errors");
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true }); else for (const f of Object.values(F)) fs.rmSync(f, { force: true });
  console.log(`player ageless: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
