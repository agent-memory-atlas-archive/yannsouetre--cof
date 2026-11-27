#!/usr/bin/env node
/* Builder — nothing nude, intimate, explicit, flagged or risk-marked in a minor preset's lists (fourth independent review of lot 1, B-2;
   hard rule 1). A preset typed under 18 passed the Checks while its memory list held a nude memory, and « Construire » kept it by default:
   cof validate refused the file (« shows nudity in a preset under 18 »).
   (a) In a minor preset (typed under 18, or « Mineur »), nude, intimate, explicit and flagged memories and nude or risk-marked psyche nodes
       are left out of its lists, as the flagged conversations were; the window says how many were left out of which preset; the « keep »
       boxes never bring them back into it (they keep them in the file for the adult presets only).
   (b) The Checks say it « à relire »; the author's own list naming one is an error naming it, and nothing is written.
   (c) The last gate carries cof validate's minor rules on the final manifest: a minor preset that would list one is refused.
   The walker: minor presets (typed 12, 15, 17, « Mineur ») × each forbidden kind × each writer (Construire, « Exporter le .cof » of the
   minor preset alone and with the adult one) × the window's « keep » boxes; every file written is validated with this CLI and the released
   1.2.2 CLI (COF_REL_CLI) with no error, and the screen said what was left out.
   Usage: node tests/builder/minor_list_test.js [repo-root] [work-dir] [sections: W,N,G,B]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-minorlist-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const ONLY = process.argv[4] ? process.argv[4].split(",") : null; const want = k => !ONLY || ONLY.includes(k);
const REL_CLI = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
let ok = true, nOk = 0, nFail = 0;
const check = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (c) nOk++; else nFail++; ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const READ = `import sys, json, zipfile
z = zipfile.ZipFile(sys.argv[1]); print(z.read("manifest.json").decode("utf-8"))`;
const readM = f => JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", READ, f], { encoding: "utf8" }).stdout);
const VAL = (f, dir) => { const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: dir }); return (r.stdout || "") + (r.stderr || ""); };
/* review 6 m-4: the exact singular and plural forms (item 5), and the risk-only form (m-3); the count is in the first group that matched */
const LEFT = /Preset « ⁨?Jeune⁩? » \(« Mineur »\) : (?:(1) souvenir ou nœud de psyché nu, intime, signalé ou à risque laissé|([2-9]|\d\d+) souvenirs ou nœuds de psyché nus, intimes, signalés ou à risque laissés|(1) nœud de psyché à risque laissé|([2-9]|\d\d+) nœuds de psyché à risque laissés) hors de sa liste/;
const leftN = mm => mm && (mm[1] || mm[2] || mm[3] || mm[4]);

/* the forbidden kinds: a memory or a psyche node of the character, lived at 27 or 30 (an adult's) */
const KINDS = {
  "nude memory": "mem:nudity", "intimate memory": "mem:intimate", "flagged conversation": "mem:flag",
  "nude psyche node (picture)": "psy:nude", "dangerous psyche node": "psy:dangerous", "inappropriate psyche node": "psy:inappropriate" };
const AGES = [12, 15, 17, "Mineur"];
const COMBOS = [{}, { intimate: true, dangerous: true, personal: true }, { intimate: true }, { dangerous: true }];
const WRITERS = ["cof", "part:young", "part:both"];

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const page = await ctx.newPage(); page.dialogs = []; page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(BASE + "/builder/?nowelcome"); await page.waitForTimeout(600); return page; };
  const dlgOpen = p => p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", b: (d.querySelector(".dbody") || {}).textContent || "", boxes: [...d.querySelectorAll("[data-wkeep]")].map(c => c.dataset.wkeep), okDis: !!(d.querySelector('.dbtns button.primary[data-v="true"]') || {}).disabled } : null; });
  const waitDlg = async p => { for (let i = 0; i < 80; i++) { const d = await dlgOpen(p); if (d && d.h) return d; await p.waitForTimeout(150); } return null; };
  const setBoxes = (p, combo) => p.evaluate(c => { for (const b of document.querySelectorAll("#dlg.on [data-wkeep]")) { const v = !!c[b.dataset.wkeep]; if (b.checked !== v) b.click(); } }, combo);
  const press = (p, which) => p.evaluate(w => { const b = w === "ok" ? document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]') : [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Annuler|Fermer/.test(x.textContent)); if (!b || b.disabled) return false; b.click(); return true; }, which);
  const settle = async p => { for (let i = 0; i < 60; i++) { await p.waitForTimeout(200); if (await p.evaluate(() => !document.getElementById("busy")?.classList.contains("on") && !_building && !document.querySelector("#dlg.on"))) break; } await p.waitForTimeout(250); };
  const blob = p => p.evaluate(async () => { for (const b of window.__dl) { if (!/zip/.test(b.type)) continue; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); } return null; });
  const start = (p, w) => p.evaluate(w => { window.__dl.length = 0; if (w === "cof") { go("build"); document.getElementById("btnBuild").click(); } else exportPresets(w === "part:young" ? ["young"] : ["default", "young"], "X"); }, w);

  /* « Iris Vale »: « default » typed 34 lists everything (no list of its own); « Jeune », same character, no list of its own, typed or « Mineur » */
  const setup = (p, age, kind) => p.evaluate(([age, kind, b64]) => {
    setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities();
    go("presets"); const P = S.presets; ageTouched("default"); P.default.age_override = 34; delete P.default._ageless; P.default._ageBasis = "declared";
    memNew("moment"); const m0 = S.memories[Object.keys(S.memories).pop()]; m0.label = "Atelier"; m0.node.gist.fr = "Le premier atelier."; 
    let vid;
    if (kind.startsWith("mem:")) { memNew("moment"); vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = "Nuit"; m.node.gist.fr = "Une nuit."; m.node.when = { age: { value: 27 } }; m.node.who = [{ identity: "self", shown: true }]; m.age = 27;
      if (kind === "mem:nudity") { m.node.explicit = "nudity"; m.nudity = true; } else if (kind === "mem:intimate") { m.node.explicit = "intimate"; m.nudity = true; } else { m.node.tags = ["mentions:sexual", "imported"]; m.node.gist.fr = "Une conversation."; } }
    else { vid = psyNew("value"); const n = S.psyche[vid]; n.label = "Nœud"; n.node.gist = { fr: "Une valeur." };
      if (kind === "psy:nude") { n.node.who = [{ identity: "self", shown: true }]; const pth = `elements/psyche/${vid}/a.png`; S.memFiles.set(pth, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); n.media = [{ id: "pm-" + vid, path: pth, mediaType: "image/png", name: "a.png" }]; n.age = 27; n.nudity = true; }
      else n.node.risk = kind.slice(4); }
    P.young = { label: "Jeune", slots: {}, rules: {} };
    if (age === "Mineur") presetAgeChoose("young", "minor"); else { ageTouched("young"); P.young.age_override = age; P.young._ageBasis = "declared"; delete P.young._ageless; }
    renderPresets(); return { vid, cat: kind.startsWith("mem:") ? "memories" : "psyche" };
  }, [age, kind, PNG64]);

  /* ======================= W: the walker ======================= */
  if (want("W")) {
    let nWritten = 0, nWin = 0;
    for (const age of (process.env.ML_AGES ? process.env.ML_AGES.split(",").map(x => x === "Mineur" ? x : +x) : AGES)) for (const [kname, kind] of Object.entries(KINDS)) { if (process.env.ML_KIND && process.env.ML_KIND !== kind) continue;
      const combos = age === 15 ? COMBOS.slice(0, 2) : COMBOS;
      const p = await newPage(); const { vid, cat } = await setup(p, age, kind); const tag = `« Jeune » ${age === "Mineur" ? "« Mineur »" : "typed " + age}, ${kname}`;
      const st = await p.evaluate(([vid, cat]) => { const C = runChecks(); const L = cat === "memories" ? memHeld("young") : psyPresetList("young").list; const A = cat === "memories" ? memHeld("default") : psyPresetList("default").list;
        return { errs: C.filter(i => i.sev === "error").map(i => i.msg), review: C.filter(i => i.code === "young-left-out").map(i => i.sev + " " + i.msg), inYoung: L.includes(vid), inAdult: A.includes(vid), cls: presetAgeState("young").cls }; }, [vid, cat]);
      check(st.cls === "minor" && !st.inYoung && st.inAdult, `${tag}: on screen « Jeune » is « Mineur » and does not list it; « default » (34) does`);
      check(!st.errs.length && st.review.length === 1 && /^major Preset « ⁨?Jeune⁩? » \(« Mineur »\) : 1 souvenir ou nœud de psyché/.test(st.review[0]), `${tag}: the Checks have no error and say it « à relire » — ` + (st.review[0] || JSON.stringify(st.errs.slice(0, 2))));
      for (const w of WRITERS) for (const combo of combos) {
        const lbl = `${tag}, ${w}, keep ${JSON.stringify(combo)}`;
        p.dialogs.length = 0; await start(p, w); const d = await waitDlg(p); if (!d) { check(false, `${lbl}: no window ` + JSON.stringify(p.dialogs)); continue; }
        await setBoxes(p, combo); const d2 = await dlgOpen(p); const txt = d2.b.replace(/\s+/g, " "); const mm = LEFT.exec(txt); nWin++;
        /* corrections after the merge: item 6 — what a box removes from the file is not « left out of a list »; item 7 — with « Jeune »
           written alone (no « Adulte » preset written), nude, intimate or explicit content is not written at all: one locked row says it */
        const has = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#dlg.on [data-wkeep]")].map(c => [c.dataset.wkeep, true])));
        const allMinor = w === "part:young", removed = (kind === "mem:nudity" || kind === "mem:intimate" || kind === "psy:nude") ? !!has.intimate && !combo.intimate : kind.startsWith("psy:") && kind !== "psy:nude" ? !!has.dangerous && !combo.dangerous : false;
        const by7 = allMinor && (kind.startsWith("mem:") || kind === "psy:nude");   /* review 6 F-4: the locked row replaces the « intimate » box, which then has no effect */
        const row7 = await p.evaluate(() => { const r = document.querySelector('#dlg.on [data-witem="minoronly"]:not([hidden])'); return !!r && /Aucun preset écrit n'est « Adulte » : 1 souvenir, image ou conversation nu, intime ou explicite n'est pas écrit\./.test(r.textContent); });
        const expect = by7 ? "row" : removed ? "none" : "line";
        check((expect === "row" ? row7 && !mm : expect === "line" ? leftN(mm) === "1" && (kind === "psy:dangerous" || kind === "psy:inappropriate" ? !!mm[3] : !!mm[1]) && !row7 : !mm && !row7) && !d2.okDis, `${lbl}: the window says ${expect === "row" ? "that it is not written (no « Adulte » preset written)" : expect === "line" ? "one element is left out of « Jeune »" : "nothing about it (a box removes it from the file)"}, « Confirmer » enabled` + (process.env.ML_DEBUG ? " " + JSON.stringify({ txt: txt.slice(0, 900), okDis: d2.okDis }) : ""));
        await press(p, "ok"); await settle(p); const b64 = await blob(p);
        if (!b64) { check(false, `${lbl}: nothing written ` + JSON.stringify(p.dialogs.slice(-1))); continue; }
        nWritten++; const f = path.join(WORK, "m.cof"); fs.writeFileSync(f, Buffer.from(b64, "base64")); const m = readM(f);
        const listOf = (pid, slot) => { let q = pid; const seen = new Set(); while (q && m.presets[q] && !seen.has(q)) { seen.add(q); const s = m.presets[q].slots || {}; if (Array.isArray(s[slot])) return s[slot]; q = m.presets[q].extends; } return []; };
        const inFile = !!(m.elements?.[cat]?.variants || {})[vid];
        /* review 6 (R-B, F-6): the written « Mineur » preset never lists it; with « Jeune » written alone, the whole element is not written */
        check(!listOf("young", cat).includes(vid) && !(allMinor && (kind.startsWith("mem:") || kind === "psy:nude") && inFile), `${lbl}: the written « Jeune » does not list ${cat}.${vid}` + (inFile ? " (it stays in the file)" : " (not in the file)"));
        if (m.presets.default && inFile) check(listOf("default", cat).includes(vid), `${lbl}: the adult preset still lists it`);
        for (const [nm, dir] of [["this CLI", path.join(ROOT, "cli")]].concat(REL_CLI ? [["1.2.2", REL_CLI]] : [])) { const v = VAL(f, dir); const E = v.split("\n").filter(x => /ERROR/.test(x)); check(!E.length && /^OK/m.test(v), `${lbl}: cof validate (${nm}) — no error ` + E.slice(0, 2).join(" | ")); }
        fs.unlinkSync(f);
      }
      check(await p.evaluate(([vid, cat]) => !(S[cat === "memories" ? "memPresets" : "psyPresets"].young), [vid, cat]), `${tag}: the writes gave « Jeune » no list of its own`);
      await p.context().close();
    }
    console.log(`info walker: ${nWin} windows, ${nWritten} files written and validated`);
  }

  /* ======================= N: the author's own list names it — review 7 F-A: one grouped warning with its count, never an error;
     « Construire » writes; the written « Jeune » does not list it; both command lines say OK ======================= */
  if (want("N")) {
    for (const [kname, kind] of Object.entries(KINDS)) { if (kind === "mem:flag") continue;   /* a flag is the import's, not the author's choice: left out, as before (FLAG_YOUNG_LINE) */
      const p = await newPage(); const { vid, cat } = await setup(p, 15, kind);
      await p.evaluate(([vid, cat]) => { (cat === "memories" ? S.memPresets : S.psyPresets).young = [vid]; renderPresets(); }, [vid, cat]);
      const C = await p.evaluate(() => runChecks().map(i => [i.sev, i.code, i.msg]));
      const W = C.filter(c => c[1] === "young-left-out");
      check(!C.some(c => c[0] === "error") && W.length === 1 && W[0][0] === "major" && /^Preset « ⁨?Jeune⁩? » \(« Mineur »\) : 1 souvenir ou nœud de psyché coché n'est pas écrit dans ce preset \(nu, intime, explicite, signalé ou à risque\)\. Décochez-le à l'étape Presets \(« Les décocher »\) pour ne plus voir cet avertissement\.$/.test(W[0][2]), `N ${kname} named by « Jeune »'s own list: no error, one grouped warning — ` + JSON.stringify(W.length ? W[0] : C.filter(c => c[0] === "error").slice(0, 2)));
      await start(p, "cof"); await p.waitForTimeout(800); for (let k = 0; k < 4; k++) { const d = await dlgOpen(p); if (!d || !d.h) break; await press(p, "ok"); await p.waitForTimeout(400); } await settle(p);
      const b64 = await blob(p); let okF = false, why = "nothing written " + JSON.stringify(p.dialogs.slice(-1));
      if (b64) { const f = path.join(WORK, "n.cof"); fs.writeFileSync(f, Buffer.from(b64, "base64")); const m = readM(f); const yl = ((m.presets.young || {}).slots || {})[cat] || [];
        const vs = [["this CLI", path.join(ROOT, "cli")]].concat(REL_CLI ? [["1.2.2", REL_CLI]] : []).map(([nm, dir]) => [nm, VAL(f, dir)]);
        okF = !yl.includes(vid) && vs.every(([, v]) => /^OK/m.test(v) && !/ERROR/.test(v)); why = JSON.stringify({ young: yl, val: vs.map(([nm, v]) => nm + ":" + v.split("\n")[0]) }); fs.unlinkSync(f); }
      check(okF, `N ${kname}: « Construire » writes; « Jeune » does not list it; both command lines OK ` + why);
      await p.context().close();
    }
  }

  /* ======================= G: the last gate carries cof validate's minor rules ======================= */
  if (want("G")) {
    for (const [kname, kind] of Object.entries(KINDS)) { if (kind.startsWith("psy:") && kind !== "psy:nude") continue;   /* cof validate has no rule for a risk-marked node */
      const p = await newPage(); const { vid, cat } = await setup(p, 15, kind);
      /* a writer that would forget the rule: the left-out switched off, then buildBlob on the final manifest */
      const r = await p.evaluate(async () => { memHidden = () => false; psyHidden = () => false; window.__dl.length = 0; setPurge(false, false); const c = document.getElementById("b_mem_droppers"); if (c) c.checked = false;
        try { await buildBlob({ maxside: "0", fmt: "keep" }); return { thrown: false }; } catch (e) { return { thrown: true, gate: !!e.ageGate, msg: e.message }; } });
      const want_ = kind === "mem:flag" ? /liste memories\.\w+ \(« ⁨?Nuit⁩? »\), une conversation signalée comme évoquant un contenu sexuel, dans un preset « Mineur »/ : new RegExp(`Preset young : ${cat}\\.${vid} \\(« (?:Nuit|Nœud) »\\) montre de la nudité dans un preset de moins de 18 ans \\(âge 15\\)`);
      check(r.thrown && r.gate && /^Rien n'a été écrit\./.test(r.msg) && want_.test(r.msg) && await p.evaluate(() => !window.__dl.length), `G ${kname}: the last gate refuses the manifest, nothing written — ` + String(r.msg).slice(0, 220));
      await p.context().close();
    }
    /* each rule of the port, on a manifest (the validator's wording in the builder's words) */
    const p = await newPage();
    const R = await p.evaluate(() => { _cofWrite = true;   /* review 6 F-1: the safety net judges a .cof being written */ const base = () => ({ cof_version: "1.2", default_identity: "id1", identities: { id1: { name: "X" } }, rights: { permissions: {} }, elements: { appearance: { variants: { b: { kind: "body", age: { value: 15, unit: "years", basis: "declared" }, estimated: true }, i: { kind: "intimate", age: { value: 30, unit: "years" }, nudity: true } } } }, presets: { y: { slots: { appearance: ["b"] } } } });
      const out = {}; let m = base(); out.estimated = ageMinorRuleMsgs(m);
      m = base(); m.presets.y.slots.appearance.push("i"); out.intimate = ageMinorRuleMsgs(m);
      m = base(); m.elements.appearance.variants.b.estimated = false; m.rights.permissions.allowSexualUsage = true; out.sexual = ageMinorRuleMsgs(m);
      m = base(); delete m.elements.appearance.variants.b.age; m.elements.appearance.variants.b.estimated = false; m.elements.appearance.variants.b.nudity = true; out.noage = ageMinorRuleMsgs(m);
      m = base(); m.elements.appearance.variants.b.age.value = 30; m.elements.appearance.variants.b.estimated = false; m.presets.y.slots.appearance.push("i"); out.adult = ageMinorRuleMsgs(m);
      /* corrections after the merge (item 7): with no « Adulte » preset in the manifest, the safety net adds its own lines for the
         intimate variant « i » (left in no preset by these manifests): the port's lines are read apart from them, and the net is checked */
      _cofWrite = false;
      for (const k of Object.keys(out)) { out[k + "7"] = out[k].filter(x => /^Aucun preset écrit n'est « Adulte »/.test(x)); out[k] = out[k].filter(x => !/^Aucun preset écrit n'est « Adulte »/.test(x)); }
      return out; });
    check(R.estimated7.some(x => /appearance\.i est nu, intime ou explicite — jamais écrit pour un personnage mineur/.test(x)) && R.adult7.length === 0, "G item 7: no « Adulte » preset and an intimate variant in the manifest — the safety net refuses it; with an adult preset, nothing " + JSON.stringify([R.estimated7, R.adult7]));
    check(R.estimated.length === 1 && /morphologie estimée appearance\.b interdite sous 18 ans \(âge 15\)/.test(R.estimated[0]), "G port: estimated morphology under 18 " + JSON.stringify(R.estimated));
    check(R.intimate.some(x => /appearance\.i montre de la nudité dans un preset de moins de 18 ans/.test(x)) && R.intimate.some(x => /déclinaison intime appearance\.i dans un preset de moins de 18 ans/.test(x)), "G port: intimate and nudity under 18 " + JSON.stringify(R.intimate));
    check(R.sexual.length === 1 && /usage sexuel autorisé dans un preset de moins de 18 ans \(âge 15\)/.test(R.sexual[0]), "G port: effective allowSexualUsage under 18 " + JSON.stringify(R.sexual));
    check(R.noage.length === 1 && /appearance\.b est nu ou intime, mais le preset n'a aucun âge connu/.test(R.noage[0]), "G port: a nude element offered with no known age " + JSON.stringify(R.noage));
    check(R.adult.length === 0, "G port: an adult preset with an intimate variant — nothing " + JSON.stringify(R.adult));
    const en = await p.evaluate(() => { setLang("en"); return [t("{e} montre de la nudité dans un preset de moins de 18 ans (âge {a}) — aucune nudité sous 18 ans."), tp("Preset « {p} » (« Mineur ») : {c} souvenir(s) ou nœud(s) de psyché nu(s), intime(s), signalé(s) ou à risque laissé(s) hors de sa liste — rien de tel n'est écrit dans un preset « Mineur ».", { p: "Kid", c: 2 })]; });
    check(/shows nudity in a preset under 18/.test(en[0]) && /2 nude, intimate, flagged or risk-marked memories or psyche nodes left out/.test(en[1]), "G the English strings " + JSON.stringify(en));
    await p.context().close();
  }

  /* ======================= B: what no written preset lists (merge of the rights audit, 2.a) ======================= */
  /* « Case cochée = gardé dans le fichier » stays true for an element left out of a minor preset's list; when NO written preset lists it
     (every preset « Mineur », or the minor preset exported alone) the window says where it is — backstage, in no preset — and the line
     follows the boxes (unticked « intimate »: the explicit memory without media leaves the file, the line goes). */
  if (want("B")) {
    const BS = /(\d+) souvenirs? ou nœuds? de psyché gardés? dans le fichier : en coulisses — dans aucun preset écrit \(conservés?, jamais appliqués? ni proposés?\)\./;
    const bsLine = p => p.evaluate(() => { const e = document.querySelector("#dlg.on [data-wbackstage]"); return e && !e.hidden ? e.textContent : ""; });
    const run = async (lbl, allMinor, w, combo, wantN) => {
      const p = await newPage(); await setup(p, "Mineur", "mem:intimate");
      if (allMinor) { const cls = await p.evaluate(async () => { const P = S.presets.default; delete P.age_override; delete P._ageBasis; await presetAgeChoose("default", "minor"); renderPresets(); return presetAgeState("default").cls; }); check(cls === "minor", `B ${lbl}: « default » is « Mineur » too (${cls})`); }
      await start(p, w); const d = await waitDlg(p); if (!d) { check(false, `B ${lbl}: no window`); await p.context().close(); return null; }
      if (combo) await setBoxes(p, combo);
      const l = await bsLine(p); const mm = BS.exec(l);
      check(wantN ? (mm && mm[1] === String(wantN)) : !l, `B ${lbl}: ${wantN ? "the window says " + wantN + " element backstage" : "no backstage line"} — « ${l} »`);
      const d2 = await dlgOpen(p); check(/Case cochée = gardé dans le fichier\./.test(d2.b.replace(/\s+/g, " ")), `B ${lbl}: the sentence about the boxes is still there`);
      return p;
    };
    /* corrections after the merge (item 7, hard rule 1): when no written preset is « Adulte », the intimate memory is not written at
       all — one locked row says it, instead of the backstage line (never two lines for one fact) */
    const row7 = p => p.evaluate(() => { const r = document.querySelector('#dlg.on [data-witem="minoronly"]:not([hidden])'); return r ? r.textContent : ""; });
    let p = await run("every preset « Mineur », box ticked (default)", true, "cof", null, 0);
    if (p) { const r7 = await row7(p); check(/Aucun preset écrit n'est « Adulte » : 1 souvenir, image ou conversation nu, intime ou explicite n'est pas écrit\./.test(r7), "B every preset « Mineur »: item 7 — the locked row says it is not written « " + r7.slice(0, 160) + " »");
      await press(p, "ok"); await settle(p); const b64 = await blob(p);
      if (b64) { const f = path.join(WORK, "b.cof"); fs.writeFileSync(f, Buffer.from(b64, "base64")); const m = readM(f); const mems = Object.keys(m.elements?.memories?.variants || {});
        const listed = new Set(); for (const q of Object.values(m.presets)) for (const v of ((q.slots || {}).memories || [])) listed.add(v);
        const back = mems.filter(v => !listed.has(v));
        check(back.length === 0 && !((m.tags || {}).content || []).some(x => x === "nudity" || x === "sexual"), `B every preset « Mineur »: the written file does not hold the intimate memory, nor nudity / sexual in tags.content (${back.join(",")})`);
        const v = VAL(f, path.join(ROOT, "cli")); check(/^OK/m.test(v) && !/ERROR/.test(v) && !/memories\.\w+ is backstage/.test(v), "B every preset « Mineur »: cof validate OK, no backstage memory"); fs.unlinkSync(f); }
      else check(false, "B every preset « Mineur »: written");
      await p.context().close(); }
    p = await run("every preset « Mineur », « intimate » unticked", true, "cof", { intimate: false }, 0); if (p) await p.context().close();
    p = await run("« Mineur » preset exported alone", false, "part:young", null, 0); if (p) { const r7 = await row7(p); check(/Aucun preset écrit n'est « Adulte » : 1 souvenir/.test(r7), "B « Mineur » preset exported alone: item 7 — the locked row « " + r7.slice(0, 120) + " »"); await p.context().close(); }
    p = await run("adult and « Mineur » presets, Construire", false, "cof", null, 0); if (p) await p.context().close();
    p = await run("adult preset exported with the « Mineur » one", false, "part:both", null, 0); if (p) await p.context().close();
    const p2 = await newPage(); const en = await p2.evaluate(() => { const k = YOUNG_BACKSTAGE_LINE; const out = {}; for (const l of ["en", "de", "es", "zh", "ja"]) { setLang(l); out[l] = tp(k, { c: 2 }); } setLang("fr"); return out; });
    check(/^2 memories or psyche nodes kept in the file: backstage — in no written preset/.test(en.en) && ["de", "es", "zh", "ja"].every(l => en[l] && !/souvenir/.test(en[l]) && en[l].includes("2")), "B the line in five other languages " + JSON.stringify(en));
    await p2.context().close();
  }

  check(!errors.length, "no page error " + JSON.stringify(errors.slice(0, 3)));
  await browser.close(); server.close();
  console.log(`${nOk} ok, ${nFail} fail`); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
