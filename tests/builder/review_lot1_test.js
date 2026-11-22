#!/usr/bin/env node
/* Fixes after the independent review of lot 1 (22 November 2026), builder side.
   M3  the rights sentences (D13): every placeholder filled in one pass, the names and the work typed by the user wrapped in first-strong
       isolates (U+2068 … U+2069) — with the reviewer's hostile name and work, the sentence reads in order, the template's own placeholders
       are all filled, nothing is injected (no element, no script), in the Checks and in the window before writing.
   N5  « Importer des conversations » (D63 routing): conversations the keyword pass flags « sexual » filed with a character that has a preset
       of unknown age (or a minor's) — 1.2.3.1 (hard rule 1): the moment carries the flag (tag mentions:sexual, never explicit) and the
       young preset does not hold it, even with a memory list of its own; one line in the window before importing says so; none for an
       adult character, none for an unflagged conversation. Its transcript is a text medium (never a memory medium sent with a memory).
   Usage: node tests/builder/review_lot1_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-review-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd });
const CLI = path.join(ROOT, "cli");
function pack(ex, out, patch) {
  const src = path.join(WORK, "src-" + path.basename(out, ".cof"));
  fs.rmSync(src, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", ex), src, { recursive: true });   /* cof pack rewrites the manifest: never the repo's copy */
  if (patch) patch(src);
  const r = py(["-m", "cof_cli.cli", "pack", src, "-o", out], CLI);
  if (r.status !== 0) throw new Error("pack failed: " + r.stdout + r.stderr);
}
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".cof": "application/octet-stream" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); } catch (e) {} fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(d); }); });
const FSI = "⁨", PDI = "⁩", iso = x => FSI + x + PDI;
/* every U+202E (right-to-left override) of a line sits inside an isolate */
const contained = s => { let d = 0; for (const ch of s) { if (ch === FSI) d++; else if (ch === PDI) d--; else if (ch === "‮" && d < 1) return false; } return d === 0; };

(async () => {
  const one = path.join(WORK, "one.cof"), duo = path.join(WORK, "duo.cof");
  pack("01-clara-text-only", one); pack("11-duo-clara-martien", duo);
  await new Promise(r => server.listen(0, r)); const URL0 = `http://localhost:${server.address().port}/builder/?nowelcome`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, locale: "fr-FR" });
  await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  await page.goto(URL0); await page.waitForTimeout(800);
  await page.evaluate(() => { if (typeof welcomeClose === "function") try { welcomeClose(true); } catch (e) {} if (MODE !== "advanced") setMode("advanced"); });
  const open = async file => { await page.evaluate(() => { window.__prev = S.loadedManifest; }); await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await page.waitForTimeout(400); };
  const dlg = kind => page.evaluate(async kind => { const pr = confirmWrite(kind); let r = null;
    for (let i = 0; i < 200 && !r; i++) { await new Promise(z => setTimeout(z, 50)); const d = document.querySelector("#dlg.on"); if (d) { r = { rights: [...d.querySelectorAll("[data-wrights]")].map(x => x.textContent), html: d.innerHTML }; const no = d.querySelector('.dbtns button[data-v="false"]'); if (no) no.click(); } }
    await pr; return r || {}; }, kind);

  /* ---------- M3: the reviewer's hostile name and work ---------- */
  const NAME = '<img src=x onerror="window.__xss=1">{f}$&"‮evil', WORKN = "Star <b id=inj>Trek</b> $1 {n}";
  await open(one);
  await page.evaluate(({ NAME, WORKN }) => { const I = S.identities[S.defaultIdentity]; I.name = NAME; I.ip = "original"; I.franchise = WORKN; }, { NAME, WORKN });
  const L = await page.evaluate(() => { const is = runChecks(); renderIssues(is); return is.filter(i => i.code === "ip-conflict").map(i => i.msg); });
  const FR_A = `« ${iso(NAME)} » est déclaré original, mais une œuvre est indiquée (« ${iso(WORKN)} ») : le fichier sera donc déclaré « non original ». Pour le garder original, retirez l'œuvre dans Identité.`;
  check(L.length === 1 && L[0] === FR_A, "M3 Checks: the name and the work in their places, each isolated, the template's {n} and {f} both filled " + JSON.stringify(L));
  check(contained(L[0] || ""), "M3 Checks: the right-to-left override stays inside the name's isolate");
  let w = await dlg("cof");
  check(w.rights && w.rights[0] === FR_A, "M3 window: the same sentence " + JSON.stringify(w.rights));
  check(await page.evaluate(() => !window.__xss && !document.getElementById("inj")), "M3: nothing injected (no element, no script), in the Checks and in the window");
  /* (b) a licensed character beside an original one whose name holds « {n2} » */
  await open(duo);
  const nondef = await page.evaluate(() => Object.keys(S.identities).find(k => k !== S.defaultIdentity));
  await page.evaluate(({ k, NAME }) => { const D = S.identities[S.defaultIdentity]; D.name = "Ana {n2} ‮X"; D.ip = "original"; D.franchise = ""; const J = S.identities[k]; J.name = NAME.replace("{f}", "{n1}"); J.ip = "franchise"; J.franchise = "Star Trek"; }, { k: nondef, NAME });
  w = await dlg("cof");
  const n2 = NAME.replace("{f}", "{n1}");
  const FR_B = `« ${iso("Ana {n2} ‮X")} » est déclaré original, mais « ${iso(n2)} » est déclaré personnage d'une franchise / sous droits tiers. Le fichier sera donc déclaré « non original ». Pour le garder original, retirez « ${iso(n2)} » (bouton « supprimer » de sa fiche, étape 1 · Personnage(s)).`;
  check(w.rights && w.rights.length === 1 && w.rights[0] === FR_B, "M3 window (b): « {n1} » and « {n2} » in the names stay text, the template's three placeholders filled " + JSON.stringify(w.rights));
  check(contained((w.rights || [""])[0]), "M3 window (b): every override inside an isolate");
  await page.evaluate(() => setLang("en"));
  w = await dlg("cof");
  check(w.rights && w.rights[0] === `“${iso("Ana {n2} ‮X")}” is declared original, but “${iso(n2)}” is declared a character from a franchise / third-party rights. The file will therefore be declared “not original”. To keep it original, remove “${iso(n2)}” (the “delete” button of its card, step 1 · Character(s)).`, "M3 en: the same, in English " + JSON.stringify(w.rights));
  await page.evaluate(() => setLang("fr"));
  check(await page.evaluate(() => !window.__xss && !document.getElementById("inj")), "M3 (b): nothing injected");

  /* ---------- N5: flagged conversations filed with a character that has a minor or unknown-age preset ---------- */
  {
    const stChat = (who, lines, day) => [JSON.stringify({ chat_metadata: { integrity: "00000000-0000-4000-8000-000000000000" }, user_name: "unused", character_name: "unused" })]
      .concat(lines.map((x, i) => JSON.stringify({ name: i % 2 ? "Sam" : who, is_user: !!(i % 2), is_system: false, send_date: `2026-11-${day}T18:0${i}:00.000Z`, mes: x, extra: {} }))).join("\n") + "\n";
    /* « sex » as the keyword pass reads it, in an innocent sentence (a kitten at the vet) */
    const flagged = who => stChat(who, ["The vet says we cannot tell the kitten's sex yet.", "Then we wait.", "We wait, and we name it later."], "06");
    const plain = who => stChat(who, ["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."], "07");
    await page.goto(URL0.replace("?nowelcome", "?lang=en&nowelcome")); await page.waitForTimeout(800);
    await page.evaluate(() => { if (typeof welcomeClose === "function") try { welcomeClose(true); } catch (e) {} if (MODE !== "advanced") setMode("advanced"); });
    const ids = await page.evaluate(() => { const a = S.defaultIdentity; S.identities[a].name = "Wren Calloway"; const b = newIdentity({ name: "Lina Brook" }); freshPreset(b); renderIdentities();
      for (const [p, pr] of Object.entries(S.presets)) if (ownerP(p) === a) pr.age_override = 30;   /* Wren: 30; Lina: no age (unknown) */
      go("memories"); return { a, b, pa: Object.keys(S.presets).filter(p => ownerP(p) === a), pb: Object.keys(S.presets).filter(p => ownerP(p) === b) }; });
    const primary = async () => { await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); const r = await page.evaluate(() => ({ text: document.querySelector("#dlg .dbody").innerText, young: [...document.querySelectorAll("#dlg .dbody [data-caiyoung]")].map(x => x.textContent) })); await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(200); return r; };
    const importChats = async files => { const pr = page.evaluate(f => caiImportChats(f.map(([n, x]) => new File([x], n, { type: "application/jsonl" }))), files); const a = await primary(); await primary(); await pr; return a; };
    check(ids.pb.length >= 1 && await page.evaluate(p => presetAge(p) === null || presetAge(p) === undefined, ids.pb[0]), "N5 setup: Lina Brook's preset has no age (unknown), Wren Calloway's is 30");
    let r = await importChats([["lina.jsonl", flagged("Lina Brook")]]);
    check(r.young.length === 1 && r.young[0] === `⚠ 1 conversation(s) mentioning sexual content are not filed in the minor or unknown-age presets of “${iso("Lina Brook")}”. If the flag is wrong, remove it on the conversation concerned.`, "N5 (1.2.3.1): the line, in the window before importing, says what is done and names the character " + JSON.stringify(r.young));
    const facts = await page.evaluate(({ b, pb }) => { const mom = Object.entries(S.memories).filter(([, m]) => m.kind === "moment" && m.identity === b);
      return mom.map(([k, m]) => ({ k, personal: m.node.visibility === "personal", explicit: m.node.explicit, flagged: (m.node.tags || []).includes("mentions:sexual"), held: memHeld(pb[0]).includes(k), media: m.media.map(x => x.mediaType) })); }, ids);
    check(facts.length === 1 && facts[0].personal && facts[0].explicit === undefined && facts[0].flagged && !facts[0].held && facts[0].media.every(x => x === "text/markdown"), "N5 facts (1.2.3.1): Lina's moment is personal, never marked explicit, flagged, not held by her unknown-age preset, its transcript a text medium " + JSON.stringify(facts));
    r = await importChats([["wren.jsonl", flagged("Wren Calloway")]]);
    check(r.young.length === 0, "N5: a flagged conversation for an adult character — no line");
    r = await importChats([["lina2.jsonl", plain("Lina Brook")]]);
    check(r.young.length === 0, "N5: an unflagged conversation for Lina — no line");
    await page.evaluate(p => { S.memPresets[p] = []; }, ids.pb[0]);
    r = await importChats([["lina3.jsonl", flagged("Lina Brook")]]);
    check(r.young.length === 1, "N5 (1.2.3.1): Lina's preset keeps its own memory list — the flagged one is kept out of it too: the line");
    await page.evaluate(p => { delete S.memPresets[p]; S.presets[p].age_override = 12; }, ids.pb[0]);
    r = await importChats([["lina4.jsonl", flagged("Lina Brook")]]);
    check(r.young.length === 1, "N5: a minor's preset (12) — the line too");
  }

  check(errors.length === 0, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
