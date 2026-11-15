#!/usr/bin/env node
/* L3 (player audit, docs/player-extension-points.md) — (c) a file with no memories and no psyche plays without a crash: the
   selection is empty, the panel says so, the demo answers, « Intégrer en souvenir » opens; (b) the character block keeps the order
   of CONTEXT_BLOCKS; (a) an identity whose `type` the player does not know is read as a character, with a neutral notice.
   Usage: node tests/player/extension_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-ext-"));
process.on("exit", () => { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = args => spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli"].concat(args), { encoding: "utf8", cwd: path.join(ROOT, "cli") });
const pack = (ex, edit) => { const d = path.join(WORK, ex); fs.cpSync(path.join(ROOT, "spec", "examples", ex), d, { recursive: true });
  if (edit) { const mp = path.join(d, "manifest.json"); const m = JSON.parse(fs.readFileSync(mp, "utf8")); edit(m); fs.writeFileSync(mp, JSON.stringify(m, null, 2)); }
  const out = path.join(WORK, ex + ".cof"); const r = py(["pack", d, "-o", out]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); return out; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".cof": "application/octet-stream" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  const bare = pack("01-clara-text-only");
  const agent = pack("10-clara-mercier", m => { for (const v of Object.values(m.identities || {})) v.type = "agent"; });
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async file => {
    const ctx = await browser.newContext({ locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("cof-lang", "fr"); sessionStorage.setItem("cof-player-demo", "1"); localStorage.setItem("cof-ai-settings", JSON.stringify({ v: 2, provider: "mock", providers: {} })); } } catch (e) { } });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.dismiss().catch(() => {}));
    await p.goto(BASE); await p.waitForTimeout(300);
    await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => window.__player.P.cof && !window.__player.P.busy, null, { timeout: 30000 }); await p.waitForTimeout(300);
    return p;
  };
  /* (c) no memories, no psyche */
  { const p = await open(bare);
    const c = await p.evaluate(() => ({ mem: Object.keys(window.__player.P.cof.memories).length, psy: Object.keys(window.__player.P.cof.psyche).length, kind: window.__player.participantKind(window.__player.P.pid), notice: window.__player.kindNotice() }));
    check(c.mem === 0 && c.psy === 0 && c.kind === "character" && c.notice === "", "a file with no memories and no psyche opens; the participant is a character, no notice");
    await p.fill("#inp", "Bonjour, qui es-tu ?"); await p.click("#btnSend"); await p.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 });
    const r = await p.evaluate(() => { const P = window.__player.P; const a = P.msgs.filter(x => x.role === "assistant" && !x.greeting).pop(); return { a: a ? a.content.length : 0, err: P.msgs.some(x => x.role === "error"), sel: P.lastSel ? P.lastSel.selected.length : -1, panel: document.getElementById("panel") ? document.getElementById("panel").textContent : "" }; });
    check(r.a > 0 && !r.err && r.sel === 0, "a turn with nothing to select: the demo answers, no error, an empty selection (" + r.a + " ch)");
    await p.click("#btnExport"); await p.waitForSelector("#dlgExport.on");
    const us = await p.textContent("#expUsage");
    check(/Cette conversation a consommé 1 requête\(s\) · \d+ jetons envoyés · \d+ reçus · 0 image\(s\)\. Le prix dépend de votre fournisseur\./.test(us), "M5: the export dialog says what the conversation consumed (" + us + ")");
    await p.click("#dlgExport [data-close]");
    const sys = await p.evaluate(async () => { const W = window.__player; return await W.buildSystem(W.P.lastSel, {}); });
    const idx = ["Name: ", "File language: ", "Description: "].map(k => sys.indexOf(k));
    check(idx.every(i => i > 0) && idx[0] < idx[1] && idx[1] < idx[2] && /SESSION RULES/.test(sys.slice(0, idx[0])), "the character block follows CONTEXT_BLOCKS (identity, then description), the session rules first");
    await p.click("#btnLived"); await p.waitForSelector("#dlgLived.on"); await p.waitForFunction(() => !window.__player.P.livedBusy, null, { timeout: 30000 });
    check(!(await p.$eval("#btnDownload", b => b.disabled)), "« Intégrer en souvenir » works on a file without memories (it would create the first ones)");
    await p.context().close(); }
  /* (a) an unknown identity type */
  { const p = await open(agent);
    const r = await p.evaluate(() => ({ kind: window.__player.participantKind(window.__player.P.pid), n: document.querySelector("#notices [data-kind-unknown]")?.textContent || "" }));
    check(r.kind === "character" && /« agent » inconnu de ce player : lu comme un personnage/.test(r.n), "an identity of type « agent »: read as a character, with a neutral notice (" + r.n + ")");
    await p.fill("#inp", "Bonjour Clara"); await p.click("#btnSend"); await p.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 });
    check(await p.evaluate(() => window.__player.P.msgs.some(x => x.role === "assistant" && !x.greeting) && !window.__player.P.msgs.some(x => x.role === "error")), "and it plays as a character");
    await p.context().close(); }
  check(!errors.length, "no page error" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "extension: ALL OK" : "extension: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
