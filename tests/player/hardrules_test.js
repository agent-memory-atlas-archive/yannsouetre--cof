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

  assert.deepStrictEqual(errors, []);
  ok("no page errors, no request outside the page");
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  console.log(`player hard rules: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
