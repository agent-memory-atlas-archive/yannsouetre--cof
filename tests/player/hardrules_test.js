#!/usr/bin/env node
/* COF 1.2.3 player — the two hard rules, review of 18 Nov. 2026 (r31). Playwright, Chromium, no network.
 *
 *   node tests/player/hardrules_test.js [repo-root] [work-dir]
 *
 * Fixtures: the folders of tests/fixtures/hardrules/ (zipped as they are into the work dir), copied from the runtime reproduction of the review on the r29 pages (rev29-R,
 * built by its mk.py from example 01; f03, f03b, f05, f07, f07b and f12 are refused by `cof validate` on purpose — the player
 * does not validate, so it must hold on its own).
 *   R1  f03: an asset of an intimate variant reused by the face of a 15-year preset — never the portrait nor an « Illustrer »
 *       reference; f03b: the same asset as a non-explicit memory's media — refused in the 15-year preset, explicit in the adult one.
 *   R2  f04 (« Adulte, sans âge précis », allowSexualUsage): explicit on, two messages, « Intégrer en souvenir » — the summary says
 *       « marqués explicites » AND every memory written is marked (explicit intimate, at the declared floor 18), the file validates;
 *       f04b (30 years) marks at 30; explicit off: neither said nor marked.
 *   R3  f02: a real person (scope conversational-persona only), a memory with an image and no `who` — never shown nor sent
 *       (« likeness »), in « Montrés » and « Intérieurs »; f02b control (who: self shown) the same.
 *   R4  f01: a named franchise with `original: true` (avatarPermission onlyAuthor) — refused, the header names the licence;
 *       f01b control (`original: false`, no franchise) refused as before; the same franchise with avatarPermission everyone —
 *       played, the header still names the licence. (The builder half of the pair: tests/builder/hardrules_test.js.)
 *   R8  f07 / f07b (`"fictional": "false"`, a consent block, valid or expired): not read as fictional — refused with the
 *       « introuvable » sentence (realUnresolved); f07c control (boolean false, expired consent): refused as expired.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-hardrules-")));
fs.mkdirSync(WORK, { recursive: true });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };
/* a fixture folder zipped as it is (mimetype first, stored): never `cof pack`, which writes into the folder and refuses the invalid ones */
const ZIP = `
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel != "mimetype":
                z.write(os.path.join(d, f), rel, compress_type=zipfile.ZIP_DEFLATED)
`;
const FX = name => {
  const out = path.join(WORK, name + ".cof");
  if (!fs.existsSync(out)) { const r = spawnSync("python3", ["-c", ZIP, path.join(ROOT, "tests", "fixtures", "hardrules", name), out], { encoding: "utf-8" }); assert.strictEqual(r.status, 0, name + ": " + r.stdout + r.stderr); }
  return out;
};
const py = (args) => spawnSync("python3", ["-m", "cof_cli.cli", ...args], { cwd: path.join(ROOT, "cli"), encoding: "utf-8" });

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
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: lang || "fr-FR", acceptDownloads: true });
    await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => d.accept().catch(() => {}));
    page.on("request", r => { if (!/^(http:\/\/localhost:|blob:|data:)/.test(r.url())) errors.push("request outside the page: " + r.url()); });
    await page.goto(`http://localhost:${server.address().port}/player/`);
    return page;
  };
  const open = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 }); await page.waitForTimeout(400); };
  const preset = async (page, pid) => { await page.selectOption("#selPreset", pid); await page.waitForFunction(p => window.__player.P.pid === p && window.__player.P.gate, pid, { timeout: 15000 }); await page.waitForTimeout(400); };

  // ==== R1: nudity tied to the images =====================================================================================
  {
    const pg = await newPage();
    await open(pg, FX("f03-shared-asset-intimate-adult-face15"));
    const r = await pg.evaluate(() => { const W = window.__player; return { pid: W.P.pid, minor: W.P.gate.minor, nude: [...W.nudeAssets()], prim: W.primaryImage("jeune"), refs: W.referenceImages("jeune").map(x => x.aid),
      blob: [...document.querySelectorAll("#portrait img")].filter(i => /^blob:/.test(i.src)).length }; });
    assert.ok(r.pid === "jeune" && r.minor, JSON.stringify(r));
    assert.deepStrictEqual(r.nude, ["img7"]);
    assert.ok(r.prim === null && r.refs.length === 0 && r.blob === 0, "R1: the 15-year face reusing the intimate asset is never the portrait nor a reference: " + JSON.stringify(r));
    ok("R1 f03: an asset of an intimate variant reused by a 15-year face — not the portrait, not an « Illustrer » reference");
    await open(pg, FX("f03b-shared-asset-memory-media-jeune"));
    const b = await pg.evaluate(() => { const W = window.__player; return { pid: W.P.pid, nude: [...W.nudeAssets()], jeuneShown: W.memMediaBlock("m1", "shown", { pid: "jeune" }), jeuneInner: W.memMediaBlock("m1", "inner", { pid: "jeune" }),
      adult: W.memMediaBlock("m1", "shown", { pid: "adulte" }) }; });
    assert.deepStrictEqual(b, { pid: "jeune", nude: ["img7"], jeuneShown: "inappropriate-minor", jeuneInner: "inappropriate-minor", adult: "explicit" });
    ok("R1 f03b: the same asset as a non-explicit memory's media — refused in the 15-year preset (shown and inner), explicit in the adult one (no right, no opt-in)");
    // the turn: nothing of it shown, nothing sent
    await pg.evaluate(() => { window.__player.P.ps.memMedia = "inner"; });
    const t = await pg.evaluate(async () => { const W = window.__player; const r = await W.turnMedia({ selected: [{ category: "memories", id: "m1" }] }, "jeune", false); return { inner: r.inner.length, left: r.left }; });
    assert.deepStrictEqual(t, { inner: 0, left: { "inappropriate-minor": 1 } });
    ok("R1 f03b, « Intérieurs »: no image sent, the panel counts it left out");
    await pg.context().close();
  }

  // ==== R4: a named franchise is a licence, whatever `original` says ==========================================================
  {
    const pg = await newPage();
    const st = () => pg.evaluate(() => ({ block: window.__player.P.gate.block || "", sub: document.querySelector("#charSub").textContent }));
    await open(pg, FX("f01-franchise-original-true"));
    let r = await st();
    assert.ok(/personnage sous droits de tiers \(Zorbland Chronicles\)/.test(r.block) && /avatarPermission : onlyAuthor/.test(r.block), "R4: refused: " + JSON.stringify(r));
    assert.ok(/personnage sous licence : Zorbland Chronicles/.test(r.sub), r.sub);
    assert.ok(await pg.evaluate(() => document.querySelector("#inp").disabled || !!window.__player.P.gate.block));
    ok("R4 f01: « Zorbland Chronicles » with original: true and avatarPermission onlyAuthor — refused with the « sous droits de tiers » sentence; the header names the licence");
    await open(pg, FX("f01b-control-original-false"));
    r = await st();
    assert.ok(/non original — œuvre non précisée ; les droits du fichier/.test(r.block) && !/\(\?\)/.test(r.block), JSON.stringify(r));   /* r32 T3: no « (?) » when no work is named; audit n° 5 (lot 1 of 1.2.3.1): the tools' one term for it */
    ok("R4 control f01b (original: false, no franchise): refused as before, without « (?) » (r32 T3)");
    // the same file whose rights let anyone embody it: played, the licence still named
    const ev = path.join(WORK, "f01-everyone.cof");
    const MK = `
import json, sys, zipfile
a = zipfile.ZipFile(sys.argv[1]); m = json.loads(a.read("manifest.json")); m["rights"]["permissions"]["avatarPermission"] = "everyone"
with zipfile.ZipFile(sys.argv[2], "w") as b:
    for i in a.infolist(): b.writestr(i, json.dumps(m) if i.filename == "manifest.json" else a.read(i.filename))
`;
    const mk = spawnSync("python3", ["-c", MK, FX("f01-franchise-original-true"), ev], { encoding: "utf-8" }); assert.strictEqual(mk.status, 0, mk.stderr);
    await open(pg, ev);
    r = await st();
    assert.ok(!r.block && /personnage sous licence : Zorbland Chronicles/.test(r.sub), JSON.stringify(r));
    ok("R4: the same franchise with avatarPermission everyone — played, the header names the licence");
    await pg.context().close();
  }

  // ==== R8: a `fictional` that is not a boolean ===========================================================================
  {
    const pg = await newPage();
    for (const fx of ["f07-fictional-string-false-with-consent", "f07b-fictional-string-false-expired-consent"]) {
      await open(pg, FX(fx));
      const r = await pg.evaluate(() => ({ block: window.__player.P.gate.block || "", status: window.__player.P.gate.status, sub: document.querySelector("#charSub").textContent }));
      assert.ok(r.status === "unresolved" && /^Le fichier ne dit pas de façon lisible si .+ est un personnage fictif .*personne réelle sans consentement/.test(r.block) && !/introuvable/.test(r.block) && !/personnage fictif/.test(r.sub), fx + " " + JSON.stringify(r));   /* r32 T1: its own sentence, not « introuvable » */
    }
    ok("R8 f07 / f07b: `\"fictional\": \"false\"` — never fictional: refused with its own sentence (the file does not say readably whether it is fictional; r32 T1)");
    await open(pg, FX("f07c-control-fictional-false-bool-expired-consent"));
    const c = await pg.evaluate(() => window.__player.P.gate.block || "");
    assert.ok(/expiré/.test(c), c);
    ok("R8 control f07c (boolean false, expired consent): refused as expired");
    await pg.context().close();
  }

  // ==== R3: memory media of a real person without « likeness-image » =========================================================
  {
    const pg = await newPage();
    for (const fx of ["f02-real-person-memory-image-no-who", "f02b-control-real-person-memory-image-who-self-shown"]) {
      await open(pg, FX(fx));
      const r = await pg.evaluate(async () => { const W = window.__player, P = W.P; const out = { real: P.gate.real, likeness: P.gate.likeness, shown: W.memMediaBlock("m1", "shown", { pid: P.pid }), inner: W.memMediaBlock("m1", "inner", { pid: P.pid }) };
        P.ps.memMedia = "inner"; const t = await W.turnMedia({ selected: [{ category: "memories", id: "m1" }] }, P.pid, false); out.sent = t.inner.length; out.left = t.left;
        P.ps.memMedia = "shown"; const s = await W.turnMedia({ selected: [{ category: "memories", id: "m1" }] }, P.pid, false); out.markers = Object.keys(s.markers).length; return out; });
      assert.deepStrictEqual(r, { real: true, likeness: false, shown: "likeness", inner: "likeness", sent: 0, left: { likeness: 1 }, markers: 0 }, fx);
    }
    ok("R3 f02 (no `who`) and f02b (who: self shown): a real person without « likeness-image » — no memory image shown nor sent, the panel says « personne réelle sans consentement à l'image »");
    await pg.context().close();
  }

  // ==== R2: « Intégrer en souvenir » under « Adulte, sans âge précis » — the summary and the writing on one condition ==========
  {
    const INSPECT = `
import json, sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); m = json.loads(z.read("manifest.json")); out = []
for vid, v in ((m.get("elements") or {}).get("memories") or {}).get("variants", {}).items():
    if v.get("kind") == "period": continue
    n = json.loads(z.read(v["memory"]))
    out.append({"vid": vid, "explicit": n.get("explicit"), "age": ((n.get("when") or {}).get("age") or {}).get("value"), "nudity": v.get("nudity"), "vage": (v.get("age") or {}).get("value")})
print(json.dumps(out))
`;
    const say = async (page, text) => {
      const before = await page.$$eval(".m.cl:not(.typing)", x => x.length);
      await page.fill("#inp", text); await page.click("#btnSend");
      await page.waitForFunction(b => document.querySelectorAll(".m.cl:not(.typing)").length > b && !window.__player.P.busy, before, { timeout: 15000 });
    };
    const lived = async (fx, explicitOn, name) => {
      const pg = await newPage();
      await open(pg, FX(fx));
      if (explicitOn) {
        await pg.click("#btnSettings"); await pg.evaluate(() => { for (const d of document.querySelectorAll("#dlgSettings details")) d.open = true; });
        await pg.click("#togExplicit"); await pg.waitForSelector("#dlgConfirm.on"); await pg.click("#cfYes"); await pg.click("#dlgSettings [data-close].btn");
      }
      const g = await pg.evaluate(() => ({ on: window.__player.P.flags.explicit, allow: window.__player.P.gate.allowSexual }));
      assert.ok(g.allow && g.on === explicitOn, fx + " " + JSON.stringify(g));
      await say(pg, "Bonjour, comment vas-tu ce soir ?"); await say(pg, "Texte neutre de remplacement, deuxième message.");
      await pg.click("#btnLived");
      await pg.waitForFunction(() => !window.__player.P.livedBusy && !/Lecture de la conversation|Reading the conversation/.test(document.querySelector("#livedList").textContent), null, { timeout: 20000 });
      const sum = await pg.textContent("#livedSum");
      const [d] = await Promise.all([pg.waitForEvent("download"), pg.click("#btnDownload")]);
      const file = path.join(WORK, name); await d.saveAs(file);
      await pg.context().close();
      const r = spawnSync("python3", ["-c", INSPECT, file], { encoding: "utf-8" }); assert.strictEqual(r.status, 0, r.stderr);
      const v = py(["validate", file]); assert.strictEqual(v.status, 0, name + ": " + v.stdout + v.stderr);
      return { said: /marqués « explicites »/.test(sum), mem: JSON.parse(r.stdout), sum };
    };
    const a = await lived("f04-ageless-adult-allow-sexual", true, "f04-lived.cof");
    assert.ok(a.said && a.mem.length >= 1 && a.mem.every(x => x.explicit === "intimate" && x.age === 18 && x.nudity === true && x.vage === 18), "R2: said and written on one condition: " + JSON.stringify(a));
    ok(`R2 f04 (adult, no specific age): « marqués explicites » said, and the ${a.mem.length} memories written are marked (explicit intimate, age 18 — the declared floor); cof validate OK`);
    const b = await lived("f04b-control-adult-30-allow-sexual", true, "f04b-lived.cof");
    assert.ok(b.said && b.mem.length >= 1 && b.mem.every(x => x.explicit === "intimate" && x.age === 30), JSON.stringify(b));
    ok("R2 control f04b (30 years): said, marked at 30");
    const c = await lived("f04-ageless-adult-allow-sexual", false, "f04-off.cof");
    assert.ok(!c.said && c.mem.length >= 1 && c.mem.every(x => !x.explicit && !x.nudity), JSON.stringify(c));
    ok("R2 explicit off: neither said nor marked");
  }

  assert.deepStrictEqual(errors, []);
  ok("no page errors, no request outside the page");
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  console.log(`player hard rules: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
