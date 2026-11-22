#!/usr/bin/env node
/* Builder (COF 1.2.3) — r32-E: « Importer un personnage (.cof) » (#fileMerge) with two rich files, the public samples Wren Calloway (1.1, one
   character, no `identities` and no `default_identity`, 4 memories in a period) and Clara Mercier (1.2, 16 memories, 23 psyche nodes, a psyche
   node illustrated by a memory's picture). A merge must never give one character's presets, memories or media to the other:
   P1 the presets of a file without `default_identity` went to the open file's character; P2 its memories (and psyche nodes) likewise;
   P3 the merged file's memory renames were applied to the part-of links of the OPEN file's memories (its moments became children of the other
   character's period); P4 a renamed memory's media ids were not followed by the psyche nodes that borrow them (« image introuvable », the build
   refused); and a child preset placed before its parent kept the bare parent id (the other character's preset).
   Each scenario: open one file, merge the other, build (no « Corrigez d'abord… » refusal), the file passes `cof validate` of this worktree AND of
   the published 1.2.2 CLI, and r32_merge_check.py finds every preset of each source with the same content inside its own character.
   Usage: node tests/builder/r32_merge_test.js [repo-root] [work-dir]. Exit code 1 on failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-r32merge-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const CLI_122 = process.env.COF_REL_CLI || "/home/claude/cof-work/cof-psyche/cli";   /* COF_REL_CLI: as guided_test.js */
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
fs.mkdirSync(WORK, { recursive: true });
const wren = path.join(WORK, "wren-calloway.cof"), clara = path.join(WORK, "clara-mercier.cof");
fs.copyFileSync(path.join(ROOT, "viewer/samples/wren-calloway.cof"), wren); fs.copyFileSync(path.join(ROOT, "viewer/samples/clara-mercier.cof"), clara);
/* Clara with her children BEFORE their parents (en-manga… before default, fr-manga… before fr): unpacked, reordered, packed again (in WORK) */
const claraRe = path.join(WORK, "clara-reordered.cof");
{ const d = path.join(WORK, "clara-re"); fs.rmSync(d, { recursive: true, force: true });
  let r = py(["-c", `import json,sys,zipfile
from pathlib import Path
d=Path(sys.argv[2]); zipfile.ZipFile(sys.argv[1]).extractall(d)
m=json.loads((d/"manifest.json").read_text("utf-8")); P=m["presets"]
kids=[k for k,v in P.items() if v.get("extends")]; roots=[k for k in P if k not in kids]
m["presets"]={k:P[k] for k in kids+roots}
(d/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\\n","utf-8")`, clara, d]);
  if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  r = py(["-m", "cof_cli.cli", "pack", d, "-o", claraRe]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); }
/* a third character for the one-pick case: Wren renamed « Wren Twin » (labels too), her files one byte different (a likeness is never shared) */
const twin = path.join(WORK, "wren-twin.cof");
{ const d = path.join(WORK, "twin"); fs.rmSync(d, { recursive: true, force: true });
  let r = py(["-c", `import json,sys,zipfile,hashlib
from pathlib import Path
d=Path(sys.argv[2]); zipfile.ZipFile(sys.argv[1]).extractall(d)
m=json.loads((d/"manifest.json").read_text("utf-8")); m["name"]="Wren Twin"
for p in m["presets"].values(): p["label"]=(p.get("label") or "").replace("Wren Calloway","Wren Twin")
for a in m.get("assets") or []:
    f=d/a["path"] if a.get("path") else None
    if f and f.is_file() and a.get("role")!="derived": f.write_bytes(f.read_bytes()+b"\\0"); a["sha256"]=hashlib.sha256(f.read_bytes()).hexdigest(); a["bytes"]=f.stat().st_size
(d/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\\n","utf-8")`, wren, d]);
  if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  r = py(["-m", "cof_cli.cli", "pack", d, "-o", twin]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); }
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/builder/`;
  const browser = await chromium.launch(); const errors = [];
  /* open `first`, merge each of `more` (one pick each), build; returns { refused, out, issues, state } */
  const run = async (tag, first, more) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); localStorage.setItem("cof-mode", "advanced"); } } catch (e) {} window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    const p = await ctx.newPage(); const dialogs = []; p.on("pageerror", e => errors.push(tag + ": " + e.message)); p.on("dialog", d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
    await p.goto(BASE + "?nowelcome"); await p.waitForTimeout(500);
    await p.setInputFiles("#fileOpen", first); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(800);
    for (const f of more) { const n0 = await p.evaluate(() => Object.keys(S.presets).length), k = Array.isArray(f) ? f.length : 1; await p.setInputFiles("#fileMerge", f); await p.waitForFunction(([n, k]) => Object.keys(S.presets).length >= n + 4 * k, [n0, k], { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1200 * k); }
    const issues = await p.evaluate(() => (runChecks() || []).filter(x => x.sev === "error").map(x => x.msg));
    await p.evaluate(() => { window.__dl.length = 0; go("build"); }); await p.click("#btnBuild");
    for (let i = 0; i < 4; i++) { const has = await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }).then(() => true).catch(() => false); if (!has) break; await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(600); if (await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; }
    await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 }).catch(() => {});
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    const out = path.join(WORK, tag + ".cof"); if (b64) fs.writeFileSync(out, Buffer.from(b64, "base64"));
    await ctx.close();
    return { refused: dialogs.find(d => /Corrigez d'abord/.test(d)) || "", out: b64 ? out : "", issues };
  };
  const judge = (tag, r, sources, same) => {
    check(!r.refused && r.issues.length === 0, `${tag}: step 7 has no structural error and the build is not refused ${r.refused ? "(« " + r.refused.slice(0, 160) + " »)" : ""} ${r.issues.slice(0, 3).join(" | ").slice(0, 300)}`);
    if (!r.out) { check(false, `${tag}: a file was built`); return; }
    const v = py(["-m", "cof_cli.cli", "validate", r.out]);
    check(/^OK/m.test(v.stdout), `${tag}: cof validate (1.2.3) OK ` + ((v.stdout || "").match(/^ERROR.*$/m) || [""])[0].slice(0, 250) + ((v.stdout || "").match(/NOT CONFORMANT.*$/m) || [""])[0]);
    if (fs.existsSync(path.join(CLI_122, "cof_cli"))) { const v2 = py(["-m", "cof_cli.cli", "validate", r.out], CLI_122); check(/^OK/m.test(v2.stdout), `${tag}: cof validate (published 1.2.2) OK ` + ((v2.stdout || "").match(/^ERROR.*$/m) || [""])[0].slice(0, 250)); }
    const c = py([path.join(ROOT, "tests/builder/r32_merge_check.py"), r.out, ...sources, ...(same ? ["--same"] : [])]);
    let res = { problems: ["checker crashed: " + (c.stderr || "").slice(-400)] }; try { res = JSON.parse(c.stdout); } catch (e) { }
    check(res.problems.length === 0, `${tag}: each character keeps its presets, memories, psyche nodes and media, none part-of the other's period, every media reference resolves (${res.checked || 0} checks) ` + res.problems.slice(0, 3).join(" | ").slice(0, 500));
  };
  /* baseline: one file opened and built alone keeps its content (the checker's yardstick) */
  for (const [tag, f] of [["alone-wren", wren], ["alone-clara", clara]]) judge(tag, await run(tag, f, []), [f]);
  /* Wren then Clara: P3 (Wren's moments part-of Clara's renamed period) and P4 (psyche hab1 borrows a-mem-ev1-1, renamed with ev1) */
  judge("wren+clara", await run("wren+clara", wren, [clara]), [wren, clara]);
  /* Clara then Wren — the merged file has no `default_identity`: P1 (its presets) and P2 (its memories) */
  judge("clara+wren (no default_identity)", await run("clara+wren", clara, [wren]), [clara, wren]);
  /* a child preset placed before its parent in the merged file: its extends follows its own file's renamed parent */
  judge("wren+clara-reordered (children before parents)", await run("wren+clara-re", wren, [claraRe]), [wren, claraRe]);
  /* two files in ONE pick (« Importer un personnage » accepts several): each keeps its memories (the second used to replace the first's) */
  judge("clara+[wren, twin] (one pick)", await run("clara+wren+twin", clara, [[wren, twin]]), [clara, wren, twin]);
  /* the same file merged twice: one character (same name), kept conformant */
  judge("wren+wren (same file twice)", await run("wren+wren", wren, [wren]), [wren], true);
  check(errors.length === 0, "no page errors " + errors.join(" | ").slice(0, 400));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
