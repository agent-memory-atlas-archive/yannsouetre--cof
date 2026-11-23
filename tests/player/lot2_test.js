#!/usr/bin/env node
/* COF player — lot 2 (1.2.3.2): the player's quick wins from the list of planned developments. Playwright, Chromium, the
 * offline Demo provider; no network.
 *
 *   node tests/player/lot2_test.js [repo-root] [work-dir]
 *
 *   E19  « Resume a conversation » in a minor or unknown-age preset: a conversation whose text the intimate-word hint flags is
 *        refused (hard rule 1), whatever its origin (a transcript, a JSONL, a conversation saved in the file); an ordinary one is
 *        still resumed; an adult preset is unchanged.
 * The example file is read from viewer/samples (never written); derived copies and transcripts go to the work dir.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-lot2-")));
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
// a copy of a .cof with its manifest changed by a Python snippet (m = the manifest)
const DERIVE = `
import json, sys, zipfile
src, dst, code = sys.argv[1], sys.argv[2], sys.argv[3]
z = zipfile.ZipFile(src); files = {n: z.read(n) for n in z.namelist()}; m = json.loads(files["manifest.json"])
exec(code)
files["manifest.json"] = json.dumps(m, ensure_ascii=False).encode()
with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as o:
    o.writestr(zipfile.ZipInfo("mimetype"), files.pop("mimetype"), compress_type=zipfile.ZIP_STORED)
    for k, d in files.items(): o.writestr(k, d)
`;
const derive = (src, name, code) => { const f = path.join(WORK, name + ".cof"); const r = spawnSync("python3", ["-c", DERIVE, src, f, code], { encoding: "utf-8" }); assert.strictEqual(r.status, 0, r.stderr); return f; };
const transcript = (name, preset, userText) => {
  const f = path.join(WORK, name + ".transcript.md");
  fs.writeFileSync(f, `---\ncof_transcript: 1\nsource: cof-player\npresets: ["${preset}"]\nuser_persona: You\n---\n\n## 1 · Clara Mercier · 2026-11-01T10:00:00Z\n> Hello.\n\n## 2 · You · 2026-11-01T10:01:00Z\n> ${userText}\n\n## 3 · Clara Mercier · 2026-11-01T10:02:00Z\n> Let us talk about something else.\n`);
  return f;
};

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (o) => {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1400, height: 900 }, locale: o.locale || "en-US", colorScheme: o.dark ? "dark" : "light" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(([l]) => { try { sessionStorage.setItem("cof-player-demo", "1"); localStorage.setItem("cof-lang", l); } catch (e) { } }, [o.lang || "en"]);
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => d.dismiss().catch(() => { }));
    await page.goto(o.url || URL_); await page.waitForTimeout(300); page.ctx = ctx; return page;
  };
  const open = async (page, file) => { await page.setInputFiles("#fileOpen", file || CLARA); await page.waitForFunction(() => window.__player.P.cof && !window.__player.P.busy, null, { timeout: 60000 }); await page.waitForTimeout(150); };
  const resume = async (page, f) => {
    await page.click("#btnResume"); await page.setInputFiles("#resFile", f);
    await page.waitForFunction(() => !document.querySelector("#dlgResume").classList.contains("on") || document.querySelector("#resMsg").textContent, null, { timeout: 10000 });
    const st = await page.evaluate(() => ({ err: document.querySelector("#resMsg").textContent, users: window.__player.P.msgs.filter(x => x.role === "user").map(x => x.content), pid: window.__player.P.pid }));
    if (await page.isVisible("#dlgResume")) await page.click("#dlgResume .x");
    return st;
  };

  // ==== E19: « Resume a conversation » in a minor or unknown-age preset passes the text through the intimate-word hint =========
  {
    const minor = derive(CLARA, "minor", `m["default_preset"] = "en-12"`);
    const unknown = derive(CLARA, "unknown", `m["presets"]["unk"] = {"identity": "id1", "label": "Unknown age", "slots": {"personality": ["p6"], "memories": ["ev1"]}}; m["default_preset"] = "unk"`);
    const flagged = "Tell me the naked truth about your sketches.";     // a neutral sentence the hint flags (« naked »)
    for (const [file, pid, label] of [[minor, "en-12", "a 12-year preset"], [unknown, "unk", "an unknown-age preset"]]) {
      const page = await newPage(); await open(page, file);
      assert.strictEqual(await page.evaluate(() => window.__player.P.pid), pid);
      let st = await resume(page, transcript("flag-" + pid, pid, flagged));
      assert.ok(/words that look intimate/.test(st.err) && !st.users.includes(flagged), label + ": " + JSON.stringify(st));
      const jl = path.join(WORK, "flag-" + pid + ".chat.jsonl");
      fs.writeFileSync(jl, [JSON.stringify({ user_name: "You", character_name: "Clara Mercier" }), JSON.stringify({ name: "Clara Mercier", is_user: false, mes: "Hello." }), JSON.stringify({ name: "You", is_user: true, mes: flagged })].join("\n") + "\n");
      st = await resume(page, jl);
      assert.ok(/words that look intimate/.test(st.err) && !st.users.includes(flagged), label + " (JSONL): " + JSON.stringify(st));
      st = await resume(page, transcript("plain-" + pid, pid, "Tell me about your sketches."));
      assert.ok(st.err === "" && st.users.includes("Tell me about your sketches."), label + ", an ordinary conversation: " + JSON.stringify(st));
      ok(`E19: ${label} — a transcript and a JSONL whose text the hint flags are refused with the reason; an ordinary one is resumed`);
      await page.ctx.close();
    }
    const page = await newPage({ lang: "fr" }); await open(page, minor);
    const st = await resume(page, transcript("flag-fr", "en-12", flagged));
    assert.ok(/semblent intimes/.test(st.err), st.err);
    await page.ctx.close();
    const adult = await newPage(); await open(adult);
    const sa = await resume(adult, transcript("flag-adult", "default", flagged));
    assert.ok(sa.err === "" && sa.users.includes(flagged), "an adult preset is unchanged: " + JSON.stringify(sa));
    await adult.ctx.close();
    ok("E19: the reason in French; an adult preset resumes the same conversation as before");
    /* review 2 of lot 1 (T-1): the tools' hard-rule keyword pass (COFDRAFT.sexualHits) on every message, besides the « Illustrer » list */
    const PH = ["That night they made love by the fire.", "He felt horny all evening.", "She reached orgasm.", "They watched porn together.", "Let us do some nsfw roleplay.", "She gave him a blowjob.", "Ils ont fait l'amour toute la nuit.", "Elle a couché avec lui hier soir.",
      /* review 3 of lot 1 (M-2): the extended shared pass */ "He fucked her hard.", "Elle a joui deux fois.", "Ils ont couché ensemble.", "They made out on the couch.", "s\u0435x tonight"];
    const jsonl = (name, text) => { const f = path.join(WORK, name + ".chat.jsonl"); fs.writeFileSync(f, [JSON.stringify({ user_name: "You", character_name: "Clara Mercier" }), JSON.stringify({ name: "Clara Mercier", is_user: false, mes: "Hello." }), JSON.stringify({ name: "You", is_user: true, mes: text })].join("\n") + "\n"); return f; };
    const young = await newPage(); await open(young, minor);
    for (const [i, ph] of PH.entries()) {
      const y = await resume(young, jsonl("ph-y" + i, ph)); assert.ok(/words that look intimate/.test(y.err) && !y.users.includes(ph), "refused in a 12-year preset: " + ph + " " + JSON.stringify(y));
      const adultP = await newPage(); await open(adultP); const a = await resume(adultP, jsonl("ph-a" + i, ph)); assert.ok(a.err === "" && a.users.includes(ph), "resumed in the adult preset: " + ph + " " + JSON.stringify(a)); await adultP.ctx.close();
    }
    await young.ctx.close();
    ok("T-1 (review 2): the eight phrases of the review are refused in a young preset (the same reason) and resumed in an adult one");
  }

  assert.deepStrictEqual(errors, [], "no page error");
  ok("no page error");
  await browser.close(); server.close();
  console.log(`lot2_test: ${n} checks passed`);
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
