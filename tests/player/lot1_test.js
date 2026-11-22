#!/usr/bin/env node
/* COF player — lot 1 of 1.2.4 (owner's decisions of 21 November 2026). Playwright, Chromium, the offline Demo provider; no network.
 *
 *   node tests/player/lot1_test.js [repo-root] [work-dir]
 *
 *   E29  « Integrate as a memory »: one conversation = one memory by default — the proposed memories are unticked optional
 *        extras (revisions keep their default, unticked); confirming untouched writes exactly one conversation memory; a ticked
 *        proposal is still written; no counter on the button.
 * The example file is read from viewer/samples (never written); saved files go to the work dir.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-lot1-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };
const CLARA = path.join(ROOT, "viewer", "samples", "clara-mercier.cof");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});

// the memory variants a saved file adds to the original: [kind, origin, nature] per new variant
const NEWMEM = `
import json, sys, zipfile
a, b = zipfile.ZipFile(sys.argv[1]), zipfile.ZipFile(sys.argv[2])
m0, m = json.loads(a.read("manifest.json")), json.loads(b.read("manifest.json"))
v0, v = m0["elements"]["memories"]["variants"], m["elements"]["memories"]["variants"]
out = []
for k, x in v.items():
    if k in v0: continue
    node = json.loads(b.read(x["memory"])) if x.get("memory") else {}
    out.append({"id": k, "kind": x.get("kind"), "transcript": any(str(l.get("to", "")).startswith("transcripts/") or l.get("type") == "transcript" for l in node.get("links", [])) or bool(node.get("transcript")), "tags": node.get("tags", [])})
print(json.dumps(sorted(out, key=lambda o: o["id"])))
`;
const newMems = (file) => { const r = spawnSync("python3", ["-c", NEWMEM, CLARA, file], { encoding: "utf-8" }); assert.strictEqual(r.status, 0, r.stderr); return JSON.parse(r.stdout); };

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (o) => {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1400, height: 900 }, locale: o.locale || "en-US", acceptDownloads: true });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(([l, demo]) => { try { if (demo) sessionStorage.setItem("cof-player-demo", "1"); if (l) localStorage.setItem("cof-lang", l); } catch (e) { } }, [o.lang || "en", o.demo !== false]);
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { page.dialogs.push(d.message()); d.dismiss().catch(() => { }); });
    await page.goto(o.url || URL_); await page.waitForTimeout(300); page.ctx = ctx; return page;
  };
  const open = async (page, file) => { await page.setInputFiles("#fileOpen", file || CLARA); await page.waitForFunction(() => window.__player.P.cof && !window.__player.P.busy, null, { timeout: 60000 }); await page.waitForTimeout(150); };
  const say = async (page, text) => {
    const before = await page.$$eval(".m.cl:not(.typing)", x => x.length);
    await page.fill("#inp", text); await page.click("#btnSend");
    await page.waitForFunction(b => document.querySelectorAll(".m.cl:not(.typing)").length > b && !window.__player.P.busy, before, { timeout: 30000 });
  };
  // the Demo's proposals made deterministic: two memories (one ordinary, one sensitive) and one revision of a revisable node
  const stubProposals = (page) => page.evaluate(() => { COFAI.mock.respond = o => {
    if (!/propose what THIS character lived/.test(o.system || "")) return null;
    const rev = (o.system.match(/REVISABLE: ([a-z0-9.-]+)/) || [])[1];
    return { memories: [{ gist: "Someone asked me about my varnish recipes, and I told them.", label: "Varnish recipes", when: "2026-11-21", salience: 60 },
      { gist: "They told me about their health worries.", label: "Health", when: "2026-11-21", sensitive: true }],
      revisions: rev ? [{ of: rev, gist: "I trust people a little more.", strength_delta: 5, reason: "kind talk" }] : [] }; }; });
  const openLived = async (page) => { await page.click("#btnLived"); await page.waitForSelector("#livedList .mem", { timeout: 20000 }); await page.waitForFunction(() => !window.__player.P.livedBusy); };
  const download = async (page, name) => {
    const [d] = await Promise.all([page.waitForEvent("download"), page.click("#btnDownload")]);
    const f = path.join(WORK, name); await d.saveAs(f);
    await page.waitForFunction(() => /Saved|Enregistr/.test(document.querySelector("#livedDone").textContent), null, { timeout: 20000 });
    return f;
  };

  // ==== E29: « Integrate as a memory » — one conversation = one memory, by default ==========================================
  {
    const page = await newPage(); await open(page); await stubProposals(page);
    assert.strictEqual(await page.$$eval("#livedCnt, #btnLived .cnt", x => x.length), 0, "no counter on the button");
    await say(page, "Hello Clara, how do you make your varnish?"); await say(page, "And do you still keep your notebook?");
    assert.ok(!/\d/.test(await page.textContent("#btnLived")), "the button carries no number: " + await page.textContent("#btnLived"));
    ok("E29: « Integrate as a memory » carries no counter (it read as a number of memories)");
    await openLived(page);
    const st = await page.evaluate(() => ({ a: document.querySelector("#intAOn").checked, b: document.querySelector("#intBOn").checked, sub: document.querySelector("[data-t=livedSub]").textContent,
      mems: [...document.querySelectorAll("#livedList .mem:not(.rev)")].map(e => ({ on: e.querySelector("input").checked, sens: e.classList.contains("sens") })),
      revs: [...document.querySelectorAll("#livedList .mem.rev")].map(e => e.querySelector("input").checked), btn: document.querySelector("#btnDownload").textContent }));
    assert.ok(st.a && st.b, "part A ticked, part B open: " + JSON.stringify(st));
    assert.ok(st.mems.length === 2 && st.mems.every(x => !x.on), "every proposed memory unticked by default: " + JSON.stringify(st.mems));
    assert.ok(st.revs.length === 1 && st.revs.every(x => !x), "the proposed revision keeps its default (unticked): " + JSON.stringify(st.revs));
    assert.ok(/kept as one memory/.test(st.sub) && /optional extras/.test(st.sub), st.sub);
    assert.strictEqual(st.btn, "Confirm and download the .cof (1)", "the confirm button's count is exact: one conversation memory");
    ok("E29: the window's defaults — the conversation as one memory ticked, the proposals unticked (revision too, as before), the explanation says so, the confirm count is 1");
    const f1 = await download(page, "e29-untouched.cof");
    const m1 = newMems(f1), moments1 = m1.filter(x => x.kind === "moment");
    assert.ok(moments1.length === 1 && m1.filter(x => x.kind !== "moment" && x.kind !== "period").length === 0 && m1.filter(x => x.kind === "period").length <= 1, "exactly one conversation memory, no extra lived memory: " + JSON.stringify(m1));
    ok("E29: confirmed without touching anything — exactly one new memory (the conversation, " + moments1[0].id + "), no extra lived memory");
    await page.click("#dlgLived .x");
    // ticking a proposal still writes it
    await say(page, "Thank you for the recipe.");
    await openLived(page);
    await page.check("#livedList .mem:not(.rev):not(.sens) input[type=checkbox]");
    assert.strictEqual(await page.textContent("#btnDownload"), "Confirm and download the .cof (2)");
    const f2 = await download(page, "e29-ticked.cof");
    const m2 = newMems(f2).filter(x => x.kind === "moment");
    assert.strictEqual(m2.length, 2, "the conversation memory (updated, not doubled) and the ticked proposal: " + JSON.stringify(m2));
    ok("E29: a proposal ticked by the user is still written (2 new memories against the original: the conversation, updated, and the ticked one)");
    await page.ctx.close();
  }

  assert.deepStrictEqual(errors, [], "page errors: " + errors.join("\n"));
  ok("no page error");
  await browser.close(); server.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
