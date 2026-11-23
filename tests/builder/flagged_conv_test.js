#!/usr/bin/env node
/* COF builder — hard rule 1 (1.2.3.1): imported conversations that the keyword pass flags « sexual » are never filed in a preset of a
   minor or of unknown age.
   A character with an adult preset (30) and a minor's one (12), one flagged conversation (an innocent sentence: « the kitten's sex »)
   and one plain conversation imported with « Importer des conversations »:
   - the flagged moment carries the tag mentions:sexual (never `explicit`); the window before importing says, in one line, what is done;
   - memHeld: the adult preset holds both conversations, the minor's only the plain one — with its computed list, and with a list of
     its own that names the flagged one (a list written by hand is filtered too); the Presets step shows the flagged line disabled in
     the minor's card, with its reason, and tickable in the adult card;
   - the Checks say what is done (one line, severity « à relire »), in French;
   - the built .cof: the minor preset's slots.memories lacks the flagged conversation, the adult's has it; `cof validate` OK;
   - the checkbox on the memory card (« Conversation évoquant un contenu sexuel… ») unticked: the tag goes, the minor's preset holds it
     again, the Checks line goes, the built file lists it there; ticked again: kept out again;
   - an unknown-age preset (no age at all) is treated as a minor's; « adulte, sans âge précis » is adult.
   Usage: node tests/builder/flagged_conv_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-flagged-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const readMan = file => JSON.parse(py(["-c", "import json,sys,zipfile;print(json.dumps(json.loads(zipfile.ZipFile(sys.argv[1]).read('manifest.json'))))", file]).stdout);
const readNode = (file, p) => JSON.parse(py(["-c", "import json,sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]).decode())", file, p]).stdout);
const validate = file => py(["-m", "cof_cli.cli", "validate", file]);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const FSI = "⁨", PDI = "⁩", iso = x => FSI + x + PDI;
const stChat = (who, lines, day) => [JSON.stringify({ chat_metadata: { integrity: "00000000-0000-4000-8000-000000000000" }, user_name: "unused", character_name: "unused" })]
  .concat(lines.map((x, i) => JSON.stringify({ name: i % 2 ? "Sam" : who, is_user: !!(i % 2), is_system: false, send_date: `2026-11-${day}T18:0${i}:00.000Z`, mes: x, extra: {} }))).join("\n") + "\n";
const FLAGGED = stChat("Wren Calloway", ["The vet says we cannot tell the kitten's sex yet.", "Then we wait.", "We wait, and we name it later."], "06");
const PLAIN = stChat("Wren Calloway", ["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."], "07");
/* lot 1 of 1.2.3.1: a preset without an age is « Mineur » — the line names « Mineur » presets (« mineurs ou d'âge inconnu » before) */
const FR_LINE = n => `${n} conversation(s) évoquant un contenu sexuel ne sont pas rangées dans les presets « Mineur » de « ${iso("Wren Calloway")} ». Si le signalement est faux, retirez-le sur la conversation concernée.`;

(async () => {
  await new Promise(r => server.listen(0, r)); const URL0 = `http://localhost:${server.address().port}/builder/?nowelcome`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });
  await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  await page.goto(URL0); await page.waitForTimeout(800);
  await page.evaluate(() => { if (typeof welcomeClose === "function") try { welcomeClose(true); } catch (e) {} if (MODE !== "advanced") setMode("advanced"); setLang("fr"); });
  const primary = async () => { await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); const r = await page.evaluate(() => ({ text: document.querySelector("#dlg .dbody").innerText, young: [...document.querySelectorAll("#dlg .dbody [data-caiyoung]")].map(x => x.textContent) })); await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(150); return r; };
  const build = async out => { await page.evaluate(() => { window.__dl.length = 0; go("build"); }); await page.click("#btnBuild"); for (let i = 0; i < 300; i++) { if (await page.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; if (await page.evaluate(() => document.querySelector("#dlg").classList.contains("on"))) await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(300); } const b = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }); fs.writeFileSync(out, Buffer.from(b, "base64")); };
  const flagLines = () => page.evaluate(() => runChecks().filter(i => /contenu sexuel ne sont pas rangées/.test(i.msg)).map(i => [i.sev, i.msg]));

  /* the character: adult default (30), a minor's preset (12) */
  const P = await page.evaluate(() => { const a = S.defaultIdentity; S.identities[a].name = "Wren Calloway"; hdr && hdr();
    S.presets[S.defaultPreset].age_override = 30; const young = freshPreset(a); S.presets[young].label = "Jeune"; S.presets[young].age_override = 12; return { adult: S.defaultPreset, young }; });
  await page.evaluate(() => go("memories"));
  const pr = page.evaluate(f => caiImportChats(f.map(([n, x]) => new File([x], n, { type: "application/jsonl" }))), [["a.jsonl", FLAGGED], ["b.jsonl", PLAIN]]);
  const w1 = await primary(); await primary(); await pr;
  check(w1.young.length === 1 && w1.young[0] === "⚠ " + FR_LINE(1), "import window: one line says what is done " + JSON.stringify(w1.young));
  const M = await page.evaluate(() => { const mom = Object.entries(S.memories).filter(([, m]) => m.kind === "moment");
    return mom.map(([k, m]) => ({ k, tags: m.node.tags || [], explicit: m.node.explicit })); });
  const fv = (M.find(x => x.tags.includes("mentions:sexual")) || {}).k, pv = (M.find(x => !x.tags.includes("mentions:sexual")) || {}).k;
  check(M.length === 2 && fv && pv && M.every(x => x.explicit === undefined), "the flagged moment carries mentions:sexual, the plain one not; neither is explicit " + JSON.stringify(M));
  const held = () => page.evaluate(P => ({ adult: memHeld(P.adult), young: memHeld(P.young) }), P);
  let h = await held();
  check(h.adult.includes(fv) && h.adult.includes(pv), "adult preset holds both conversations " + JSON.stringify(h.adult));
  check(!h.young.includes(fv) && h.young.includes(pv), "minor's preset (12) holds the plain conversation only " + JSON.stringify(h.young));
  /* a list of its own that names the flagged one (written by hand): filtered too */
  await page.evaluate(({ P, fv, pv }) => { S.memPresets[P.young] = [fv, pv]; }, { P, fv, pv });
  h = await held();
  check(!h.young.includes(fv) && h.young.includes(pv), "minor's own list naming the flagged one: still kept out " + JSON.stringify(h.young));
  await page.evaluate(P => { delete S.memPresets[P.young]; }, P);
  /* the Presets step: the flagged line disabled in the minor's card, with its reason; tickable in the adult card */
  await page.evaluate(() => { S._memPerOnly = false; go("presets"); renderPresets(); });
  const rows = await page.evaluate(({ P, fv }) => { const card = pid => document.querySelector(`#presetList [data-memfs][data-pid="${pid}"]`)?.closest(".variant");
    const row = pid => card(pid)?.querySelector(`[data-mslot="${fv}"]`); const r = p => { const b = row(p); return b ? { disabled: b.disabled, flagged: b.hasAttribute("data-mflagged"), title: b.title, state: b.dataset.state } : null; };
    return { adult: r(P.adult), young: r(P.young) }; }, { P, fv });
  /* owner's test of 23 Nov. (B6): its list holds it (here the preset's default list: every memory), so it is shown red — ticked, never
     written — and clickable to untick it, not as an unticked line (an unticked one is disabled, with its reason: tests/builder/presets_colors_test.js) */
  check(rows.young && !rows.young.disabled && rows.young.flagged && rows.young.state === "red" && rows.young.title === "Coché, mais jamais écrit dans un preset « Mineur ».", "Presets: the flagged line is red in the minor's card (ticked by its list, never written), with its reason " + JSON.stringify(rows.young));
  check(rows.adult && !rows.adult.disabled && !rows.adult.flagged, "Presets: the flagged line is tickable in the adult card " + JSON.stringify(rows.adult));
  /* the Checks */
  let L = await flagLines();
  check(L.length === 1 && L[0][0] === "minor" && L[0][1] === FR_LINE(1), "Checks: one line says what is done (à relire) " + JSON.stringify(L));
  /* the build */
  const o1 = path.join(WORK, "flagged.cof"); await build(o1);
  let m = readMan(o1);
  check(!(m.presets[P.young].slots.memories || []).includes(fv) && (m.presets[P.young].slots.memories || []).includes(pv), "built file: the minor preset's slots.memories lacks the flagged conversation " + JSON.stringify(m.presets[P.young].slots.memories));
  check((m.presets[P.adult].slots.memories || []).includes(fv), "built file: the adult preset's slots.memories has it " + JSON.stringify(m.presets[P.adult].slots.memories));
  check((readNode(o1, m.elements.memories.variants[fv].memory).tags || []).includes("mentions:sexual"), "built file: the flag travels on the node");
  let v = validate(o1); check(v.status === 0, "built file: cof validate OK " + (v.status ? v.stdout.split("\n").filter(l => /ERROR/.test(l)).join(" | ") : ""));
  /* the author removes a wrong flag on the memory card */
  await page.evaluate(fv => { go("memories"); (S._fold = S._fold || {})["m:memories:" + fv] = false; memReveal(fv); renderMemories(); }, fv);
  const box = `#memList .variant[data-vid="${fv}"] [data-mflag]`;
  check(await page.isVisible(box) && await page.isChecked(box) && /Conversation évoquant un contenu sexuel \(signalement de l'import/.test(await page.evaluate(s => document.querySelector(s).parentElement.textContent, box)), "memory card: the flag is shown, ticked, with its wording");
  await page.uncheck(box);
  h = await held();
  check(await page.evaluate(fv => !(S.memories[fv].node.tags || []).includes("mentions:sexual"), fv) && h.young.includes(fv), "unticked: the tag goes, the minor's preset holds the conversation again " + JSON.stringify(h.young));
  L = await flagLines(); check(L.length === 0, "unticked: no Checks line " + JSON.stringify(L));
  const o2 = path.join(WORK, "unflagged.cof"); await build(o2); m = readMan(o2);
  check((m.presets[P.young].slots.memories || []).includes(fv), "unticked: the built file lists it in the minor preset " + JSON.stringify(m.presets[P.young].slots.memories));
  v = validate(o2); check(v.status === 0, "unticked: cof validate OK");
  await page.evaluate(fv => { go("memories"); (S._fold = S._fold || {})["m:memories:" + fv] = false; memReveal(fv); renderMemories(); }, fv); await page.check(box);
  h = await held(); check(!h.young.includes(fv), "ticked again: kept out again");
  /* unknown age (no age at all) is a minor's; « adulte, sans âge précis » is adult */
  await page.evaluate(P => { delete S.presets[P.young].age_override; }, P);
  h = await held(); check(!h.young.includes(fv) && await page.evaluate(P => presetAge(P.young) === null || presetAge(P.young) === undefined, P), "unknown-age preset: kept out " + JSON.stringify(h.young));
  L = await flagLines(); check(L.length === 1, "unknown-age preset: the Checks line " + JSON.stringify(L));
  await page.evaluate(P => { S.presets[P.young].age_override = 18; S.presets[P.young]._ageless = true; }, P);
  h = await held(); check(h.young.includes(fv), "« adulte, sans âge précis »: adult, holds it " + JSON.stringify(h.young));

  check(errors.length === 0, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
