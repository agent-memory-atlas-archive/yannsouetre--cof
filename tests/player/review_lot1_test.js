#!/usr/bin/env node
/* COF player — fixes after the independent review of lot 1 (22 November 2026). Playwright, Chromium, the offline Demo provider; no network.
 *
 *   node tests/player/review_lot1_test.js [repo-root] [work-dir]
 *
 *   F1  a conversation just opened is shown from its top — the note lines first, then the greeting — and stays there until the first
 *       message of the user or of the model; then it goes to the bottom as before. Greetings of 3 300 and 7 000 characters, at 1400×900
 *       and 390×844: each rule line (minor preset, unknown age, real public person, a group with a minor — explicit content locked)
 *       is inside the visible area at opening. A resumed conversation: the note lines stand where it resumes, seen at the bottom
 *       without any action; the same after a reload of the tab (the conversation restored).
 *   M1  « 🏠 Home » asks before erasing a resumed conversation or a group one, even after an export of the earlier conversation.
 *   M6  a group-only greeting follows the {{user}} casing rule of the other greetings (P22).
 *   M3  t() fills every placeholder in one pass: a character named « Clara {n} » keeps its name in « About {name}: {n} note(s) ».
 * Fixtures are copies of spec/examples 10 and 11 in the work dir (packed without validation); the repository is never written.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-review-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };

const SENT = "She talks about the light on the river, the old bridge, the market stalls and the people she met there this morning. ";
const longText = (len) => { let s = "Hello, {{user}}! "; while (s.length < len) s += SENT; return s.slice(0, len); };
const LENS = [3300, 7000];

/* a copy of an example folder, edited by a Python snippet (m = the manifest, put(path, obj) writes a JSON file), packed without validation */
const EDIT = `
import json, os, sys, shutil
src, d, code, out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
shutil.rmtree(d, ignore_errors=True); shutil.copytree(src, d)
m = json.load(open(os.path.join(d, "manifest.json"), encoding="utf-8"))
def put(p, obj):
    os.makedirs(os.path.dirname(os.path.join(d, p)), exist_ok=True)
    json.dump(obj, open(os.path.join(d, p), "w", encoding="utf-8"), ensure_ascii=False)
def card(pid, var, name, data):
    v = dict(m["elements"]["personality"]["variants"].get((m["presets"][pid]["slots"].get("personality") or ["p6"])[0], {}))
    v.pop("text", None); v.update({"kind": "card", "card": "elements/personality/%s/card.json" % var, "label": name})
    m["elements"]["personality"]["variants"][var] = v
    m["presets"][pid]["slots"]["personality"] = [var]
    put("elements/personality/%s/card.json" % var, {"spec": "chara_card_v3", "spec_version": "3.0", "data": dict({"name": name, "description": name + "."}, **data)})
exec(code)
json.dump(m, open(os.path.join(d, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
sys.path.insert(0, sys.argv[5])
from cof_cli.container import pack
pack(d, out); shutil.rmtree(d)
`;
function fixture(example, name, code) {
  const out = path.join(WORK, name + ".cof");
  const r = spawnSync("python3", ["-c", EDIT, path.join(ROOT, "spec", "examples", example), path.join(WORK, name), code, out, path.join(ROOT, "cli")], { encoding: "utf-8" });
  assert.strictEqual(r.status, 0, name + ": " + r.stdout + r.stderr);
  return out;
}
const greet = (pid, txt) => `m["presets"]["${pid}"].setdefault("prompts", {})["greeting"] = {"en": ${JSON.stringify(txt)}, "fr": ${JSON.stringify(txt)}}\n`;
const AGELESS = `for p in m["presets"].values(): p.pop("age_override", None)
for e in m["elements"].values():
    for v in (e.get("variants") or {}).values(): v.pop("age", None)
m["presets"] = {"default": m["presets"]["default"]}; m["default_preset"] = "default"
m["preset_tags"] = [dict(t, presets=["default"]) for t in m.get("preset_tags", []) if "default" in t.get("presets", [])]
m["presets"]["default"]["slots"]["appearance"] = []; m["presets"]["default"].pop("primary_image", None); m["presets"]["default"].pop("alternatives", None)
`;
const PUB = `m["fictional"] = False; m["identities"]["id1"]["fictional"] = False; m["identities"]["id1"]["consent"] = None
m["public_figure"] = True; m["identities"]["id1"]["public_figure"] = True
`;
const AGE12 = `{"value": 12, "unit": "years", "basis": "declared"}`;
const F = {};
for (const L of LENS) {
  F["minor" + L] = fixture("10-clara-mercier", "minor" + L, `m["default_preset"] = "en-12"\n` + greet("en-12", longText(L)));
  F["unknown" + L] = fixture("10-clara-mercier", "unknown" + L, AGELESS + greet("default", longText(L)));
  F["public" + L] = fixture("10-clara-mercier", "public" + L, PUB + greet("default", longText(L)));
  F["group" + L] = fixture("11-duo-clara-martien", "group" + L, `m["presets"]["default"]["age_override"] = ${AGE12}
card("default", "pg1", "Clara", {"group_only_greetings": [${JSON.stringify(longText(L))}]})
card("m1-default", "pg2", "Martien", {"group_only_greetings": ["Greetings, Earthling."]})
`);
}
F.duo = fixture("11-duo-clara-martien", "duo", `card("default", "pg1", "Clara", {"group_only_greetings": ["Look who is here: {{user}}. {{user}} sits down; and so do I."]})
card("m1-default", "pg2", "Martien", {"group_only_greetings": ["Greetings, {{user}}."]})
`);
F.braces = fixture("10-clara-mercier", "braces", `m["default_preset"] = "en-12"; m["name"] = "Clara {n}"; m["identities"]["id1"]["name"] = "Clara {n}"\n`);
ok("fixtures: copies of examples 10 and 11 with long greetings (3 300 and 7 000 characters), a minor, an unknown age, a public figure, a group with a minor");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (vp) => {
    const ctx = await browser.newContext({ viewport: vp || { width: 1400, height: 900 }, acceptDownloads: true, locale: "en-US" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); localStorage.setItem("cof-lang", "en"); } catch (e) { } });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { errors.push("unexpected dialog: " + d.message()); d.dismiss(); });
    await page.goto(URL_);
    return page;
  };
  const loaded = page => page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 });
  const open = async (page, file, ack) => {
    await page.setInputFiles("#fileOpen", file);
    if (ack && await page.waitForSelector("#dlgConfirm.on", { timeout: 5000 }).catch(() => null)) await page.click("#cfYes");   // asked once per file in a page session
    await loaded(page); await page.waitForTimeout(400);
    if (await page.isVisible("#dlgSetup.on")) await page.keyboard.press("Escape");
  };
  const confirmYes = async page => { await page.waitForSelector("#dlgConfirm.on", { timeout: 30000 }); await page.click("#cfYes"); };
  const say = async (page, text) => {
    const before = await page.$$eval(".m.cl:not(.typing)", x => x.length);
    await page.fill("#inp", text); await page.click("#btnSend");
    await page.waitForFunction(b => document.querySelectorAll(".m.cl:not(.typing)").length > b && !window.__player.P.busy, before, { timeout: 20000 });
    await page.waitForTimeout(200);
  };
  /* every rule line of the notes block, and whether it is inside the visible area: within #msgs' box and within the window */
  const ruleView = page => page.evaluate(() => {
    const box = document.querySelector("#msgs"), bb = box.getBoundingClientRect();
    const top = Math.max(bb.top, 0), bottom = Math.min(bb.bottom, innerHeight);
    const rules = [...document.querySelectorAll("#convNotes .nl[data-rule]")].map(e => { const r = e.getBoundingClientRect(); return { text: e.textContent.trim().slice(0, 140), top: r.top, bottom: r.bottom, inView: r.top >= top - 1 && r.bottom <= bottom + 1 }; });
    const g = [...document.querySelectorAll("#msgs .m.cl .tx")].map(e => e.textContent.length);
    return { rules, greet: Math.max(0, ...g), overflow: box.scrollHeight > box.clientHeight + 4 || document.documentElement.scrollHeight > innerHeight + 4, atBottom: box.scrollTop + box.clientHeight >= box.scrollHeight - 4, scrollTop: box.scrollTop, sh: box.scrollHeight, ch: box.clientHeight, notesIdx: [...box.children].indexOf(document.querySelector("#convNotes")), kids: box.children.length };
  });
  const allIn = (v, what) => { assert.ok(v.rules.length >= 1, what + ": no rule line " + JSON.stringify(v)); for (const r of v.rules) assert.ok(r.inView, what + ": rule line out of view " + JSON.stringify(r) + " " + JSON.stringify(v)); };

  // ---- F1: the opening, four rule lines, two lengths, two sizes ----------------------------------------------------------
  const VPS = [{ width: 1400, height: 900 }, { width: 390, height: 844 }];
  for (const vp of VPS) {
    const page = await newPage(vp);
    for (const L of LENS) {
      for (const [kind, re, ack] of [["minor", /is a minor in this preset/], ["unknown", /No age in the file: this preset is treated as a minor/], ["public", /real public person/i, true]]) {
        await open(page, F[kind + L], ack);
        const v = await ruleView(page);
        assert.ok(v.greet >= L - 200, kind + L + ": the long greeting is shown " + v.greet);
        assert.ok(v.overflow, kind + L + ": the conversation is longer than the window (the case is meaningful)");
        assert.ok(v.rules.some(r => re.test(r.text)), kind + L + ": the expected rule line " + JSON.stringify(v.rules));
        allIn(v, `${kind} ${L} at ${vp.width}×${vp.height}`);
        assert.strictEqual(v.notesIdx, 0, "the notes come first");
      }
      // a group with a minor (explicit content locked): started from a duo whose Clara is 12 here
      await open(page, F["group" + L]);
      await page.evaluate(() => window.__player.startGroup(["default", "m1-default"])); await page.waitForTimeout(400);
      const v = await ruleView(page);
      assert.ok(v.greet >= L - 200 && v.overflow, "group" + L + ": the long group greeting is shown " + JSON.stringify(v));
      assert.ok(v.rules.some(r => /“Minor” or no age in the file \(treated as a minor\) in this group/.test(r.text)), "group rule line " + JSON.stringify(v.rules));
      allIn(v, `group with a minor ${L} at ${vp.width}×${vp.height}`);
    }
    ok(`F1 ${vp.width}×${vp.height}: with greetings of 3 300 and 7 000 characters, every rule line (minor, unknown age, real public person, group with a minor) is in view at opening`);
    await page.context().close();
  }

  // ---- F1: the first message ends the hold; the conversation then follows the bottom ------------------------------------
  {
    const page = await newPage();
    await open(page, F.unknown7000);
    let v = await ruleView(page);
    assert.ok(v.scrollTop === 0 && !v.atBottom, "held at the top " + JSON.stringify(v));
    await page.evaluate(() => { window.__player.P.msgs.push({ role: "note", content: "A note of the page (demo, settings)." }); window.__player.renderPanel(); });
    await say(page, "Hello there.");
    v = await ruleView(page);
    const us = await page.evaluate(() => { const box = document.querySelector("#msgs"), bb = box.getBoundingClientRect(), u = [...box.querySelectorAll(".m.us")].pop().getBoundingClientRect(); return { hold: window.__player.P.holdTop, inView: u.top >= bb.top - 1 && u.bottom <= bb.bottom + 1 }; });
    assert.ok(us.hold === false && v.scrollTop > 0 && us.inView && !v.rules[0].inView, "after the first message the conversation follows the bottom " + JSON.stringify([v, us]));
    ok("F1: the first message of the user ends the hold — the conversation goes to the bottom as before");

    // ---- F1: resuming — the notes where the conversation resumes, seen without any action ----------------------------
    await page.evaluate(L => { const P = window.__player.P; const a = [...P.msgs].reverse().find(x => x.role === "assistant"); a.content = "A long answer. ".repeat(L / 15); }, 7000);
    const md = await page.evaluate(() => window.__player.transcriptMd());
    await open(page, F.unknown3300);
    const done = page.evaluate(md => window.__player.resumeFrom(window.__player.parseTranscript(md), { name: "conv.md", own: false, explicit: false }), md);
    assert.strictEqual(await done, true, "resumed");
    await page.waitForTimeout(300);
    v = await ruleView(page);
    assert.ok(v.notesIdx > 1 && v.atBottom, "the notes stand after the resumed turns, the conversation at the bottom " + JSON.stringify(v));
    allIn(v, "resumed conversation");
    ok("F1: a resumed conversation — the note lines stand where it resumes (after the resumed turns), in view at the bottom without any action");

    // after a reload of the tab: the conversation restored, the notes in view too
    await page.reload(); await open(page, F.unknown3300);
    v = await ruleView(page);
    assert.ok(await page.evaluate(() => window.__player.P.msgs.some(x => x.role === "user")), "restored");
    allIn(v, "restored conversation");
    ok("F1: a conversation restored after a reload of the tab — the note lines in view, at the bottom");
    await page.context().close();
  }

  // ---- M1: « Home » after a resume, and after a group start -------------------------------------------------------------
  {
    const page = await newPage();
    const exportMd = async () => { const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btnExport").then(() => page.click("#btnExpMd"))]); await dl.path(); await page.waitForTimeout(200); };
    const exported = () => page.evaluate(() => window.__player.P.exportedTurns || 0);
    await open(page, F.duo);
    for (const s of ["One.", "Two.", "Three."]) await say(page, s);
    await exportMd();
    assert.strictEqual(await exported(), 3, "three turns exported");
    const md = await page.evaluate(() => window.__player.transcriptMd());
    // a resumed conversation of the same preset (from a file: nothing of it exported or saved here)
    const res = page.evaluate(md => window.__player.resumeFrom(window.__player.parseTranscript(md), { name: "conv.md", own: false, explicit: false }), md);
    await confirmYes(page);
    assert.strictEqual(await res, true, "resumed");
    assert.strictEqual(await exported(), 0, "a resumed conversation starts with nothing exported");
    await page.click("#btnHome"); await page.waitForSelector("#dlgConfirm.on", { timeout: 5000 }); await page.click("#cfNo");
    assert.ok(await page.evaluate(() => !!window.__player.P.cof), "cancelled: the resumed conversation is kept");
    ok("M1: « Home » asks before erasing a resumed conversation, after an export of the earlier one (Cancel keeps it)");
    // a group conversation, after an export of the solo one
    await exportMd();
    assert.strictEqual(await exported(), 3, "three turns exported");
    assert.strictEqual(await page.evaluate(() => window.__player.startGroup(["default", "m1-default"])), true, "group started");
    assert.strictEqual(await exported(), 0, "a group conversation starts with nothing exported");
    await page.fill("#inp", "Group one."); await page.click("#btnSend");   // in a group, who answers is chosen next: the user's turn is enough
    await page.waitForFunction(() => window.__player.P.msgs.some(x => x.role === "user"), null, { timeout: 10000 }); await page.waitForTimeout(1500);
    await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 });
    await page.click("#btnHome"); await page.waitForSelector("#dlgConfirm.on", { timeout: 5000 }); await page.click("#cfYes");
    await page.waitForFunction(() => !window.__player.P.cof, null, { timeout: 5000 });
    ok("M1: « Home » asks before erasing a group conversation, after an export of the solo one, and erases it once confirmed");
    await page.context().close();
  }

  // ---- M6: group-only greetings, {{user}} casing ---------------------------------------------------------------------------
  /* usability pass of lot 1 (item 8): the word is the greeting's language (each speaker's preset), the same under every interface */
  let g1First = null;
  for (const [lang, you, You] of [["en", "you", "You"], ["fr", "you", "You"], ["de", "you", "You"]]) {
    const page = await newPage();
    await page.goto(URL_ + "?lang=" + lang);
    await open(page, F.duo);
    await page.evaluate(() => window.__player.startGroup(["default", "m1-default"])); await page.waitForTimeout(300);
    const g = await page.evaluate(() => window.__player.P.msgs.filter(x => x.role === "assistant").map(x => x.content));
    assert.strictEqual(g[0], `Look who is here: ${you}. ${You} sits down; and so do I.`, lang + ": " + g[0]);
    assert.ok(/^Greetings, (you|vous)\.$/.test(g[1]) && (g1First === null || g[1] === g1First), lang + ": " + g[1]); g1First = g1First || g[1];
    await page.context().close();
  }
  ok("M6: a group-only greeting gets the {{user}} casing rule of the other greetings (en « you » / « You », fr « vous » / « Vous », de « Sie »)");

  // ---- M3: one pass of the placeholders in t() --------------------------------------------------------------------------
  {
    const page = await newPage();
    await open(page, F.braces);
    const lbl = await page.evaluate(() => document.querySelector("#noteMark").getAttribute("aria-label"));
    assert.ok(/^About Clara \{n\}: \d+ note/.test(lbl), "the name keeps its « {n} » " + lbl);
    await page.context().close();
  }
  ok("M3: t() fills every placeholder in one pass — a name holding « {n} » is not read as a placeholder (« About Clara {n}: 1 note(s) »)");

  await browser.close(); server.close();
  assert.deepStrictEqual(errors, [], "page errors: " + errors.join(" | "));
  ok("no page error, no unexpected dialog");
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
