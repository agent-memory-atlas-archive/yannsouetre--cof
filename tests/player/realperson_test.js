#!/usr/bin/env node
/* COF 1.2.3 player — real persons, three statuses (decision of 13 November 2026). Playwright, Chromium, no network.
 *
 *   node tests/player/realperson_test.js [repo-root] [work-dir]
 *
 * Fixtures derived from COPIES of examples 10 and 11 (`public_figure: true` beside `fictional: false`, the 1.2.3 convention of
 * docs/IMPLEMENTING.md « Real persons »): a real non-public person without consent (refused, the message names the status);
 * a public figure without consent (a confirmation at opening — declined: not played; accepted: plays, a permanent banner,
 * the session rule in the request sent to the stubbed provider, Illustrate off with the reason, explicit opt-in locked, the
 * transcript carries the status line); a public figure of 12 (non-public again: refused); a public figure with
 * `likeness-image` (Illustrate on); a duo whose Martian is a public figure (strictest wins: the confirmation, Illustrate off,
 * the banner named); the six languages of the new strings.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-real-")));
fs.mkdirSync(WORK, { recursive: true });
const py = (args) => spawnSync("python3", ["-m", "cof_cli.cli", ...args], { cwd: path.join(ROOT, "cli"), encoding: "utf-8" });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };

function packCopy(src, name) {
  const d = path.join(WORK, name);
  fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(src, d, { recursive: true });
  const out = path.join(WORK, name + ".cof");
  const r = py(["pack", d, "-o", out, "--force"]); assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true });
  return out;
}
const MK = `
import json, sys, zipfile
src, dst, code = sys.argv[1], sys.argv[2], sys.argv[3]
a = zipfile.ZipFile(src); m = json.loads(a.read("manifest.json"))
exec(code)
with zipfile.ZipFile(dst, "w") as b:
    for i in a.infolist():
        b.writestr(i, json.dumps(m, ensure_ascii=False, indent=2) if i.filename == "manifest.json" else a.read(i.filename))
`;
function derive(src, name, code) {
  const out = path.join(WORK, name + ".cof");
  const r = spawnSync("python3", ["-c", MK, src, out, code], { encoding: "utf-8" });
  assert.strictEqual(r.status, 0, name + ": " + r.stdout + r.stderr);
  return out;
}
const CLARA = packCopy(path.join(ROOT, "spec", "examples", "10-clara-mercier"), "clara");
const DUO = packCopy(path.join(ROOT, "spec", "examples", "11-duo-clara-martien"), "duo");
const REAL = `m["fictional"] = False; m["identities"]["id1"]["fictional"] = False; m["identities"]["id1"]["consent"] = None\n`;
const PUB = REAL + `m["public_figure"] = True; m["identities"]["id1"]["public_figure"] = True\n`;
const F = {
  private: derive(CLARA, "private", REAL),
  public: derive(CLARA, "public", PUB + `m["presets"]["default"]["permissions_override"] = {"allowSexualUsage": True}`),
  publicMinor: derive(CLARA, "public_minor", PUB + `m["default_preset"] = "en-12"`),
  publicLikeness: derive(CLARA, "public_likeness", PUB + `m["identities"]["id1"]["consent"] = {"subject_is_real_person": True, "scope": ["likeness-image"], "granted": "2026-01-01", "proof": [{"type": "other"}]}`),
  duo: derive(DUO, "duo_public", `m["identities"]["martien"]["fictional"] = False; m["identities"]["martien"]["public_figure"] = True`),
};
fs.unlinkSync(CLARA); fs.unlinkSync(DUO);
{
  const r = py(["validate", F.public]);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr); assert.ok(/real public person \(declared by the author/.test(r.stdout), r.stdout);
  ok("the public-figure fixture validates with cof validate, which names the status");
}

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
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, locale: "en-US" });
    await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { errors.push("unexpected dialog: " + d.message()); d.dismiss(); });
    page.on("request", r => { if (!/^(http:\/\/localhost:|blob:|data:)/.test(r.url())) errors.push("request outside the page: " + r.url()); });
    await page.goto(URL_);
    return page;
  };
  const openNoWait = (page, file) => page.setInputFiles("#fileOpen", file);
  const loaded = page => page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 });
  const confirmShown = page => page.waitForSelector("#dlgConfirm.on", { timeout: 30000 });
  const open = async (page, file) => { await openNoWait(page, file); await loaded(page); await page.waitForTimeout(300); };
  const stubFetch = page => page.evaluate(() => {
    window.__calls = [];
    COFAI.settings.save({ provider: "openai" }); COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: "sk-test-1234567890abcdef" }), { remember: false });
    COFAI._fetch = async (url, init) => { window.__calls.push({ url: String(url), body: typeof init.body === "string" ? init.body : "" });
      return new Response(JSON.stringify({ choices: [{ message: { content: "A line, in character." } }] }), { status: 200 }); };
  });
  const say = async (page, text) => {
    const before = await page.$$eval(".m.cl:not(.typing)", x => x.length);
    await page.fill("#inp", text); await page.click("#btnSend");
    await page.waitForFunction(b => document.querySelectorAll(".m.cl:not(.typing)").length > b && !window.__player.P.busy, before, { timeout: 20000 });
  };

  // ---- a real non-public person without consent: refused, the status named --------------------------------------------
  let page = await newPage();
  await open(page, F.private);
  let refusal = await page.textContent("#refusal");
  assert.ok(/real non-public person/.test(refusal) && /only the author can declare it/.test(refusal), refusal);
  assert.ok(!(await page.isVisible("#dlgConfirm.on")), "no confirmation for a refusal");
  assert.ok(await page.isHidden("#inputBar"));
  ok("non-public without consent: refused as before, the message names the status (« real non-public person »), nothing to type into");

  // ---- a public figure without consent: confirmation, declined -----------------------------------------------------------
  await openNoWait(page, F.public); await confirmShown(page);
  let cf = await page.textContent("#cfText");
  assert.ok(/real public person, declared by the author/.test(cf) && /caricature, satire/.test(cf) && /not their own words/.test(cf), cf);
  assert.strictEqual(await page.textContent("#cfYes"), "Play it knowingly");
  await page.click("#cfNo"); await loaded(page); await page.waitForTimeout(200);
  refusal = await page.textContent("#refusal");
  assert.ok(/declined to play a real public person/.test(refusal) && !/three hard rules/.test(refusal), refusal);
  ok("public without consent: a confirmation at opening (« … an embodiment — caricature, satire — and not their own words »); declined: not played, no hard-rule note");

  // ---- accepted: plays, banner, the session rule in the request, Illustrate off, explicit locked, transcript status -----
  await page.close(); page = await newPage();
  await openNoWait(page, F.public); await confirmShown(page); await page.click("#cfYes"); await loaded(page);
  await page.waitForSelector("#convNotes [data-public]");   // lot 1 of 1.2.4 (E30): said at the start of the conversation, no more frame in the input bar
  const banner = await page.textContent("#convNotes [data-public]");
  assert.ok(/real public person, as declared by the author \(not verified\)/.test(banner), banner);
  assert.ok(await page.isVisible("#convNotes [data-public]"), "the line is visible without any action");
  await page.click("#noteMark"); assert.ok(await page.isVisible("#notices [data-public]"), "E30: readable again behind the mark next to the name"); await page.click("#noteMark");
  await stubFetch(page);
  await say(page, "Hello, what do you think of the news?");
  const calls = await page.evaluate(() => window.__calls);
  assert.ok(calls.length >= 1, "a request was sent");
  const body = calls[calls.length - 1].body;
  assert.ok(/portrays a real public person, as declared by the file's author \(not verified\), without their consent/.test(body), "the rule line in the request");
  assert.ok(/never present what you say as real statements of the person or as facts about them/.test(body));
  assert.ok(await page.isVisible("#convNotes [data-public]") && await page.isVisible("#noteMark"), "the line stays at the start of the conversation after a reply, the mark too");
  ok("accepted: plays; the status said at the start of the conversation and behind the mark (E30, was a permanent banner); the request to the (stubbed) provider carries the session rule (portrays, never real statements or facts)");
  const illu = await page.evaluate(() => ({ dis: document.querySelector("#btnIllustrate").disabled, title: document.querySelector("#btnIllustrate").title }));
  assert.ok(illu.dis && /real public person/.test(illu.title) && /likeness-image/.test(illu.title), JSON.stringify(illu));
  ok("Illustrate off without likeness-image, and it says why (a caricature in words is not one in pictures)");
  const gate = await page.evaluate(() => { const g = window.__player.P.gate; return { allowSexual: g.allowSexual, status: g.status, likeness: g.likeness }; });
  assert.deepStrictEqual(gate, { allowSexual: false, status: "public", likeness: true }, JSON.stringify(gate));
  ok("explicit locked (allowSexualUsage set by the author, but no `intimate` scope); the person's own images still shown (with the banner)");
  const tr = await page.evaluate(() => window.__player.transcriptMd("en"));
  assert.ok(/^person_status: .*Real public person \(declared by the author, not verified\)/m.test(tr), tr.slice(0, 600));
  const jl = await page.evaluate(() => window.__player.chatJsonl("en"));
  assert.ok(/"cof_person_status":".*Real public person/.test(jl.split("\n")[0]), jl.split("\n")[0]);
  ok("the transcript (front matter person_status) and the SillyTavern JSONL (chat_metadata) carry the status line");

  // ---- the same file again in this page session: asked once ---------------------------------------------------------
  await page.evaluate(() => { window.__player.P.cof = null; });
  await open(page, F.public);
  assert.ok(!(await page.isVisible("#dlgConfirm.on")), "not asked twice for the same file and character in one session");
  ok("asked once per file and character in a page session");

  // ---- a public figure of 12: non-public again --------------------------------------------------------------------------
  await page.close(); page = await newPage();
  await open(page, F.publicMinor);
  refusal = await page.textContent("#refusal");
  assert.ok(/real person under 18: a valid consent is always required/.test(refusal), refusal);
  ok("a public figure in a preset of 12: refused (a real person under 18 always needs consent), no confirmation");

  // ---- a public figure with likeness-image: Illustrate on -------------------------------------------------------------
  await openNoWait(page, F.publicLikeness); await confirmShown(page); await page.click("#cfYes"); await loaded(page); await page.waitForTimeout(200);
  assert.strictEqual(await page.evaluate(() => window.__player.P.gate.illustrate), true);
  assert.ok(!/likeness/.test(await page.evaluate(() => document.querySelector("#btnIllustrate").title)));
  ok("a public figure whose consent has likeness-image: Illustrate allowed (still the persona confirmation and banner)");

  // ---- group: strictest wins ----------------------------------------------------------------------------------------------
  await page.close(); page = await newPage();
  await open(page, F.duo);                                          // opens on Clara (fictional): nothing asked
  assert.ok(!(await page.isVisible("#dlgConfirm.on")));
  const started = page.evaluate(() => window.__player.startGroup(["default", "m1-default"]));
  await confirmShown(page);
  assert.ok(/Martien/.test(await page.textContent("#cfText")));
  await page.click("#cfYes"); assert.strictEqual(await started, true);
  await page.evaluate(() => { window.__player.renderAll && window.__player.renderAll(); });
  const gg = await page.evaluate(() => { const g = window.__player.P.gate; return { pub: g.publicWarn, illu: g.illustrate, notes: g.notes.filter(x => x.pub).map(x => x.text) }; });
  assert.ok(gg.pub && !gg.illu && gg.notes.length === 1 && /^Martien/.test(gg.notes[0]), JSON.stringify(gg));
  const sysM = await page.evaluate(async () => window.__player.buildSystem(window.__player.selectionFor("", "m1-default"), { pid: "m1-default" }));
  const sysC = await page.evaluate(async () => window.__player.buildSystem(window.__player.selectionFor("", "default"), { pid: "default" }));
  assert.ok(/portrays a real public person/.test(sysM) && !/portrays a real public person/.test(sysC), "the rule goes to the participant who portrays the person");
  ok("group with a public figure: confirmation naming them, Illustrate off for the scene, the banner per participant, the rule in that participant's prompt only");
  // declined: no group
  await page.close(); page = await newPage();
  await open(page, F.duo);
  const st2 = page.evaluate(() => window.__player.startGroup(["default", "m1-default"]));
  await confirmShown(page); await page.click("#cfNo");
  assert.strictEqual(await st2, false); assert.ok(!(await page.evaluate(() => !!window.__player.P.group)));
  ok("group declined: no group started");

  // ---- six languages --------------------------------------------------------------------------------------------------
  const langs = await page.evaluate(() => {
    const keys = ["realNoConsent", "realMinor", "realPublicNote", "realPublicOk", "publicConfirm", "publicYes", "publicDeclined", "illuOffPublic"];
    const I = window.__player.I18N || {};
    return ["en", "fr", "de", "es", "zh", "ja"].map(l => [l, keys.filter(k => !(I[l] && I[l][k]) || (l !== "en" && I[l][k] === I.en[k]))]);
  });
  for (const [l, miss] of langs) assert.deepStrictEqual(miss, [], `${l}: missing or untranslated ${miss}`);
  ok("the new strings exist in en, fr, de, es, zh and ja");

  assert.deepStrictEqual(errors, [], errors.join("\n"));
  ok("no page error, no request outside the page");
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true }); else for (const f of Object.values(F)) fs.rmSync(f, { force: true });
  console.log(`\nplayer real persons: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
