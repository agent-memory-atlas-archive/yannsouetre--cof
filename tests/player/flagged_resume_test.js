#!/usr/bin/env node
/* COF player — hard rule 1 (1.2.3.1): a conversation the import flagged as mentioning sexual content (tag mentions:sexual on its memory,
   never `explicit`) is not resumed in a preset of a minor or of unknown age, nor in a group with one; nor is a conversation marked
   explicit. Playwright, Chromium, the offline Demo provider; no network; the transcripts are innocent (a kitten at the vet).
 *
 *   node tests/player/flagged_resume_test.js [repo-root] [work-dir]
 *
 *   « Resume a conversation »: the flagged conversation stays listed, disabled, its reason written under it (not only a tooltip:
 *   seen at 390 px too) — in a minor's preset (12), an unknown-age preset, a group with a minor; a conversation marked explicit
 *   likewise; the plain conversation stays resumable there; in the adult preset the flagged one is resumable and resumed.
 *   resumeFrom called directly with a flagged conversation in a minor's preset refuses with the same reason.
 *   The memory selection: in a minor's preset and in a group with a minor (minorScene), the flagged conversation is left out
 *   (inappropriate-minor); in the adult preset alone it is selectable. The six languages carry the new strings.
 * Fixtures are copies of spec/examples 10 and 11 in the work dir (packed without validation); the repository is never written.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-flagged-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };

/* a copy of an example folder with three saved conversations of Clara (moments with a COF transcript): evf flagged « mentions sexual
   content », evp plain, evx marked explicit (variant nudity: true, as the format asks) — all listed by every preset; then `code` */
const EDIT = `
import json, os, sys, shutil
src, d, code, out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
shutil.rmtree(d, ignore_errors=True); shutil.copytree(src, d)
m = json.load(open(os.path.join(d, "manifest.json"), encoding="utf-8"))
def put(p, data):
    os.makedirs(os.path.dirname(os.path.join(d, p)), exist_ok=True)
    open(os.path.join(d, p), "w", encoding="utf-8").write(data if isinstance(data, str) else json.dumps(data, ensure_ascii=False))
def conv(vid, label, lines, tags, extra_v=None, extra_n=None, cid=None):
    tr = "---\\ncof_transcript: 1\\nsource: import:sillytavern/jsonl\\n" + ("conversation: %s\\n" % cid if cid else "") + "character: Clara Mercier\\nuser_persona: Sam\\n---\\n"
    for i, x in enumerate(lines):
        tr += "\\n## %d · %s · undated\\n> %s\\n" % (i + 1, "Sam" if i % 2 else "Clara Mercier", x)
    p = "elements/memories/%s/chat-1.md" % vid
    put(p, tr)
    m["assets"].append({"id": "a-mem-%s-chat-1" % vid, "path": p, "role": "memory-media", "mediaType": "text/markdown", "language": "en", "bytes": len(tr.encode()), "sha256": "0" * 64, "license": "LicenseRef-Personal"})
    v = {"kind": "moment", "label": label, "memory": "elements/memories/%s/memory.json" % vid, "media": ["a-mem-%s-chat-1" % vid], "identity": "id1"}
    v.update(extra_v or {})
    m["elements"]["memories"]["variants"][vid] = v
    node = {"gist": {"en": "Conversation with Sam."}, "nature": ["experienced"], "origin": "lived", "visibility": "personal", "disclosure": "guarded", "tags": tags}
    node.update(extra_n or {})
    put("elements/memories/%s/memory.json" % vid, node)
    for pr in m["presets"].values():
        sl = pr.setdefault("slots", {})
        if "memories" in sl: sl["memories"] = list(sl["memories"]) + [vid]
conv("evf", "The kitten at the vet", ["The vet says we cannot tell the kitten's sex yet.", "Then we wait.", "We wait, and we name it later."], ["sillytavern", "imported", "mentions:sexual"])
conv("evp", "The orchard", ["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."], ["sillytavern", "imported"])
conv("evi", "The sketches", ["Show me your sketches.", "Tell me the naked truth about them.", "They are not finished."], ["imported"])   # review of lot 1, F2: no flag, no mark, an intimate word
conv("evx", "A marked conversation", ["The light on the river was lovely.", "It was.", "Let us walk back."], ["imported"], {"nudity": True}, {"explicit": "nudity"}, "cofp-00000000000000aa")
exec(code)
json.dump(m, open(os.path.join(d, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
sys.path.insert(0, sys.argv[5])
from cof_cli.container import pack
pack(d, out); shutil.rmtree(d)
`;
function fixture(example, name, code) {
  const out = path.join(WORK, name + ".cof");
  const r = spawnSync("python3", ["-c", EDIT, path.join(ROOT, "spec", "examples", example), path.join(WORK, name), code || "", out, path.join(ROOT, "cli")], { encoding: "utf-8" });
  assert.strictEqual(r.status, 0, name + ": " + r.stdout + r.stderr);
  return out;
}
const AGELESS = `for p in m["presets"].values(): p.pop("age_override", None)
for e in m["elements"].values():
    for v in (e.get("variants") or {}).values(): v.pop("age", None)
m["presets"] = {"default": m["presets"]["default"]}; m["default_preset"] = "default"
m["preset_tags"] = [dict(t, presets=["default"]) for t in m.get("preset_tags", []) if "default" in t.get("presets", [])]
m["presets"]["default"]["slots"]["appearance"] = []; m["presets"]["default"].pop("primary_image", None); m["presets"]["default"].pop("alternatives", None)
`;
const F = {
  adult: fixture("10-clara-mercier", "adult"),
  minor: fixture("10-clara-mercier", "minor", `m["default_preset"] = "en-12"\nm["presets"]["en-12"]["slots"]["memories"] = ["ev1", "evf", "evp", "evx"]\n`),
  unknown: fixture("10-clara-mercier", "unknown", AGELESS),
  group: fixture("11-duo-clara-martien", "group", `m["presets"]["default"]["age_override"] = {"value": 12, "unit": "years", "basis": "declared"}
m["presets"]["default"]["slots"]["memories"] = list(m["presets"]["default"]["slots"].get("memories") or []) + ["evf", "evp", "evx"]
`),
  groupAdult: fixture("11-duo-clara-martien", "groupadult", `m["presets"]["default"]["slots"]["memories"] = list(m["presets"]["default"]["slots"].get("memories") or []) + ["evf", "evp", "evx"]\n`),
};
ok("fixtures: copies of examples 10 and 11 with a flagged, a plain and an explicit-marked conversation; a minor's preset, an unknown age, a group with a minor");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});

const EN = {
  flag: "Flagged at import: this conversation mentions sexual content.", exp: "This conversation is marked explicit.", intim: "This conversation has words that look intimate.",
  minor: "This preset is “Minor”: it cannot be resumed here.", unknown: "No age in the file: this preset is treated as a minor, so it cannot be resumed here.",   // review of lot 1, M4: the builder's words
  group: "A participant is “Minor” or has no age in the file (treated as a minor), so the whole conversation is treated as with a minor: it cannot be resumed here.",
};

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (vp, lang) => {
    const ctx = await browser.newContext({ viewport: vp || { width: 1400, height: 900 }, locale: "en-US" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(l => { try { sessionStorage.setItem("cof-player-demo", "1"); localStorage.setItem("cof-lang", l); } catch (e) { } }, lang || "en");
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { errors.push("unexpected dialog: " + d.message()); d.dismiss(); });
    await page.goto(URL_);
    return page;
  };
  const loaded = page => page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 });
  const open = async (page, file) => {
    await page.setInputFiles("#fileOpen", file);
    await loaded(page); await page.waitForTimeout(400);
    if (await page.isVisible("#dlgSetup.on")) await page.keyboard.press("Escape");
    await page.evaluate(() => { window.__player.P.flags.personal = true; });   // the imported conversations are personal memories
  };
  /* the list of « Resume a conversation »: each item with its state and the reason written under it */
  const resList = async page => {
    await page.click("#btnResume"); await page.waitForSelector("#resList [data-res]");
    return page.evaluate(() => [...document.querySelectorAll("#resList [data-res]")].map(b => {
      const why = document.querySelector(`#resList [data-res-why="${b.dataset.res}"]`), r = why ? why.getBoundingClientRect() : null;
      return { label: b.textContent, disabled: b.disabled, why: why ? why.textContent : null, whyVisible: !!(r && r.width > 0 && r.height > 0 && r.right <= innerWidth + 1 && getComputedStyle(why).visibility !== "hidden"), describedBy: b.getAttribute("aria-describedby") };
    }));
  };
  const item = (L, re) => L.find(x => re.test(x.label));
  const close = page => page.click("#dlgResume .x");

  // ---- a minor's preset (12) ----------------------------------------------------------------------------------------------
  for (const vp of [{ width: 1400, height: 900 }, { width: 390, height: 844 }]) {
    const page = await newPage(vp);
    await open(page, F.minor);
    assert.ok(await page.evaluate(() => window.__player.P.pid === "en-12" && window.__player.P.gate.minor));
    const L = await resList(page);
    const f = item(L, /kitten/), p = item(L, /orchard/), x = item(L, /marked conversation/);
    assert.ok(f && f.disabled && f.why === EN.flag + " " + EN.minor && f.whyVisible && f.describedBy, vp.width + " flagged, minor: " + JSON.stringify(f));
    assert.ok(x && x.disabled && x.why === EN.exp + " " + EN.minor && x.whyVisible, vp.width + " explicit, minor: " + JSON.stringify(x));
    assert.ok(p && !p.disabled && p.why === null, vp.width + " plain, minor: resumable " + JSON.stringify(p));
    { const i = item(L, /sketches/); assert.ok(i && i.disabled && i.why === EN.intim + " " + EN.minor && i.whyVisible, vp.width + " intimate words, minor (review of lot 1, F2): " + JSON.stringify(i)); }
    ok(`minor's preset (${vp.width} px): the flagged conversation and the explicit one listed, disabled, the reason written under each (visible); the plain one resumable`);
    if (vp.width === 1400) {
      await page.click("#resList [data-res][disabled]", { force: true }).catch(() => {}); await page.waitForTimeout(200);
      assert.ok(await page.evaluate(() => !window.__player.P.msgs.some(m => /kitten/.test(m.content || ""))), "a click on the disabled item resumes nothing");
      const said = await page.evaluate(async () => { const all = await window.__player.savedConversations(); const c = all.find(x => x.flagged); const r = await window.__player.resumeFrom(c.parsed, { name: c.label, own: true, explicit: c.explicit, flagged: c.flagged }); return [r, document.querySelector("#resMsg").textContent]; });
      assert.deepStrictEqual(said, [false, EN.flag + " " + EN.minor], "resumeFrom itself refuses: " + JSON.stringify(said));
      ok("minor's preset: neither a click on the disabled item nor resumeFrom called directly resumes it (the same reason)");
      /* review 2 of lot 1 (T-1): a transcript loaded from a file whose conversation id is a marked conversation of this file takes its mark */
      const same = await page.evaluate(async () => { const pr = window.__player.parseTranscript("---\ncof_transcript: 1\nconversation: cofp-00000000000000aa\nuser_persona: Sam\n---\n\n## 1 · Clara Mercier · undated\n> The light on the river was lovely.\n\n## 2 · Sam · undated\n> It was.\n"); const r = await window.__player.resumeFrom(pr, { name: "x.transcript.md", own: false, explicit: false }); return [r, document.querySelector("#resMsg").textContent]; });
      assert.deepStrictEqual(same, [false, EN.exp + " " + EN.minor], "a loaded transcript of a marked conversation: " + JSON.stringify(same));
      ok("minor's preset: a transcript loaded from a file with the id of a conversation of this file marked explicit is refused with that reason");
      await close(page);
      const sel = await page.evaluate(() => window.__player.selectionFor("the kitten at the vet", "en-12"));
      assert.strictEqual(sel.excluded["memories/evf"], "inappropriate-minor", JSON.stringify(sel.excluded));
      assert.ok(!sel.memories.includes("evf"), JSON.stringify(sel.memories));
      ok("minor's preset: the memory selection leaves the flagged conversation out (inappropriate-minor)");
    }
    await page.context().close();
  }

  // ---- a preset of unknown age ------------------------------------------------------------------------------------------
  {
    const page = await newPage();
    await open(page, F.unknown);
    assert.ok(await page.evaluate(() => window.__player.P.gate.ageUnknown));
    const L = await resList(page);
    const f = item(L, /kitten/), p = item(L, /orchard/);
    assert.ok(f && f.disabled && f.why === EN.flag + " " + EN.unknown && f.whyVisible, "flagged, unknown age: " + JSON.stringify(f));
    assert.ok(p && !p.disabled, "plain, unknown age: resumable");
    await close(page);
    const sel = await page.evaluate(() => window.__player.selectionFor("the kitten at the vet", "default"));
    assert.strictEqual(sel.excluded["memories/evf"], "inappropriate-minor", JSON.stringify(sel.excluded));
    ok("unknown-age preset: the flagged conversation disabled with « treated as a minor's » under it; the selection leaves it out");
    await page.context().close();
  }

  // ---- a group with a minor ---------------------------------------------------------------------------------------------
  {
    const page = await newPage();
    await open(page, F.group);
    await page.evaluate(() => window.__player.startGroup(["default", "m1-default"])); await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => window.__player.P.group && window.__player.P.group.minorScene));
    const L = await resList(page);
    const f = item(L, /kitten/);
    assert.ok(f && f.disabled && f.why === EN.flag + " " + EN.group && f.whyVisible, "flagged, group with a minor: " + JSON.stringify(f));
    await close(page);
    ok("group with a minor: the flagged conversation disabled, « the whole conversation is treated as with a minor » under it");
    await page.context().close();
  }
  /* the selection in a group with a minor: the adult member's flagged conversation stays out too (minorScene) */
  {
    const page = await newPage();
    await open(page, F.groupAdult);
    const alone = await page.evaluate(() => window.__player.selectionFor("the kitten at the vet", "default"));
    assert.ok(alone.memories.includes("evf") || alone.excluded["memories/evf"] !== "inappropriate-minor", "adult alone: selectable " + JSON.stringify(alone.excluded));
    await page.evaluate(() => { const m = window.__player.P.cof.manifest; m.presets["m1-default"].age_override = { value: 12, unit: "years", basis: "declared" }; });
    await page.evaluate(() => window.__player.startGroup(["default", "m1-default"])); await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => window.__player.P.group && window.__player.P.group.minorScene));
    const sc = await page.evaluate(() => window.__player.selectionFor("the kitten at the vet", "default"));
    assert.strictEqual(sc.excluded["memories/evf"], "inappropriate-minor", "the adult member, in a scene with a minor: " + JSON.stringify(sc.excluded));
    ok("group with a minor: the adult member's flagged conversation is left out of the selection too (minorScene); alone, it is selectable");
    await page.context().close();
  }

  // ---- the adult preset: resumable, resumed -----------------------------------------------------------------------------
  {
    const page = await newPage();
    await open(page, F.adult);
    assert.ok(await page.evaluate(() => window.__player.P.gate.adult && !window.__player.P.gate.minor));
    const L = await resList(page);
    const f = item(L, /kitten/);
    assert.ok(f && !f.disabled && f.why === null, "flagged, adult: resumable " + JSON.stringify(f));
    const idx = L.indexOf(f);
    await page.click(`#resList [data-res="${idx}"]`); await page.waitForTimeout(500);
    assert.ok(await page.evaluate(() => window.__player.P.msgs.some(m => m.role === "assistant" && /kitten/.test(m.content || ""))), "resumed in the adult preset");
    const sel = await page.evaluate(() => window.__player.selectionFor("the kitten at the vet", "default"));
    assert.notStrictEqual(sel.excluded["memories/evf"], "inappropriate-minor");
    ok("adult preset: the flagged conversation resumable and resumed; the selection does not exclude it on that ground");
    await page.context().close();
  }

  // ---- the new strings in the six languages -----------------------------------------------------------------------------
  {
    const page = await newPage();
    const miss = await page.evaluate(() => { const I = typeof I18N !== "undefined" ? I18N : null; return I ? ["fr", "en", "de", "es", "zh", "ja"].flatMap(l => ["resLeadFlag", "resLeadExplicit", "resTailMinor", "resTailUnknown", "resTailGroup"].filter(k => !(I[l] && typeof I[l][k] === "string" && I[l][k].trim())).map(k => l + ":" + k)) : ["no I18N"]; });
    assert.deepStrictEqual(miss, [], "missing strings " + JSON.stringify(miss));
    ok("the five new strings exist in the six languages");
    await page.context().close();
  }

  assert.deepStrictEqual(errors, [], "page errors: " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(`flagged_resume_test: ${n} ok`);
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
