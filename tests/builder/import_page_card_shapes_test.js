#!/usr/bin/env node
/* import/ — two card shapes the page wrote into a file `cof validate` then refused (final check of lots 1 and 2, m-3).
   A 2 MB extensions.export.exporter_version (the card kept it whole: « suspicious compression ratio (> 100:1) ») and « extensions » given as a
   list or a string (the card schema wants an object). The page now writes the version token it records (40 characters at most) and reads a
   non-object « extensions » as missing; « ✓ Fichier prêt » then announces a file both command lines accept. Same as `cof import`
   (cli/tests/test_final_import_card_shapes.py).
   Usage: node tests/builder/import_page_card_shapes_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), zlib = require("zlib"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-impshape-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const PY = process.env.PYTHON || "python3";
const py = (args, cwd) => spawnSync(PY, args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const REL = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
const valid = (f, cli) => { const c = path.join(WORK, "v.cof"); fs.copyFileSync(f, c); const r = py(["-m", "cof_cli.cli", "validate", c], cli); fs.rmSync(c, { force: true }); return r.status === 0 ? "OK" : (r.stdout + r.stderr).split("\n").filter(l => /ERROR/.test(l)).slice(0, 2).join(" | "); };
const card = ext => ({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "Wren Calloway", description: "Wren Calloway is a bookbinder.", personality: "Calm.", scenario: "", first_mes: "Hello.", mes_example: "", creator_notes: "", system_prompt: "", post_history_instructions: "", alternate_greetings: [], tags: [], creator: "", character_version: "", extensions: ext } });
const CASES = { big: card({ source: "personatext", personatext: { appearance: "Brown hair.", sex: "female", nsfw: false }, export: { exporter_version: "9".repeat(2000000) } }),
  list_pt: card([{ source: "personatext" }]), list: card(["a", "b"]), string: card("x") };
const FILES = {}; for (const [k, c] of Object.entries(CASES)) { const f = path.join(WORK, k + ".json"); fs.writeFileSync(f, JSON.stringify(c)); FILES[k] = f; }
const CARD = `import json,sys,zipfile
c=json.loads(zipfile.ZipFile(sys.argv[1]).read("elements/personality/p1/card.json"));e=c["data"]["extensions"]
v=(e.get("export") or {}).get("exporter_version") if isinstance(e,dict) else None
print(json.dumps({"obj":isinstance(e,dict),"ev":v if not isinstance(v,str) or len(v)<=40 else "%d characters" % len(v)}))`;
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r)); const BASE = `http://127.0.0.1:${server.address().port}/import/`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); await ctx.route(/^https?:\/\/(?!127)/, r => r.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.addInitScript(() => { try { localStorage.setItem("cofi-lang", "fr"); } catch (e) {} }); await p.goto(BASE); await p.waitForTimeout(400); return p; };
  const confirmAsk = async p => { for (let i = 0; i < 15; i++) { if (await p.evaluate(() => !!document.querySelector("#askBox.on"))) { await p.click('#askBox [data-ask="1"]'); return; } await p.waitForTimeout(60); } };
  for (const k of Object.keys(FILES)) {
    const p = await newPage();
    await p.setInputFiles("#file", FILES[k]); await p.waitForFunction(() => window.cofImport.ST.ready, null, { timeout: 15000 }); await p.waitForTimeout(300);
    await p.evaluate(() => { const a = document.getElementById("adult"); if (a && !a.checked) a.click(); else { const b = document.querySelector('#ageSeg [data-agecls="adult"]'); if (b) b.click(); } });
    await p.waitForTimeout(200);
    let f = null; try { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), p.click("#dlMine").then(() => confirmAsk(p))]); f = path.join(WORK, k + ".cof"); await d.saveAs(f); } catch (e) { f = null; }
    const said = await p.evaluate(() => document.body.innerText.includes("Fichier prêt"));
    const C = f ? JSON.parse(py(["-c", CARD, f]).stdout) : null;
    const v1 = f ? valid(f, path.join(ROOT, "cli")) : "no file", v2 = f && REL ? valid(f, REL) : "OK";
    check(said ? (f && v1 === "OK" && v2 === "OK" && C.obj && (k !== "big" || C.ev === "9".repeat(40))) : !f,
      `${k}: « ✓ Fichier prêt » only for a file both command lines accept — said ${said}, file ${!!f}, validate « ${v1} » / « ${v2} », card ${JSON.stringify(C)}`);
    await p.context().close();
  }
  check(!errors.length, "no page error " + JSON.stringify(errors));
  await browser.close(); server.close();
  console.log(ok ? "\nimport page, card shapes: all passed" : "\nimport page, card shapes: FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
