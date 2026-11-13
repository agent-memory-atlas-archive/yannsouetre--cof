#!/usr/bin/env node
/* Parity of tools/shared/cofsoul.js with cof-cli: SOUL.md + IDENTITY.md (convert.export_soul) and the psyche part of the card / PNG
 * (convert.preset_card: « Who she is » after data.personality, extensions.cof psyche_rendered / psyche_nodes / psyche_left_out /
 * preset / rights) — on example 10 (every preset), example 11 (a duo) and a copy of example 10 edited with a personal, a secret, a
 * dangerous and an inappropriate node, each with the keep flags off and on. The builder's « carte PNG » and « SOUL.md + IDENTITY.md »
 * exports go through cofsoul.js (tests/builder/exports_parity_test.js checks the downloads).
 *   node tests/shared/cofsoul_parity.js [repo-root] */
"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const S = require(path.join(ROOT, "tools", "shared", "cofsoul.js"));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cofsoul-parity-"));
const reader = dir => rel => { try { return JSON.parse(fs.readFileSync(path.join(dir, rel), "utf-8")); } catch (e) { return null; } };
const CLARA = path.join(ROOT, "spec", "examples", "10-clara-mercier"), DUO = path.join(ROOT, "spec", "examples", "11-duo-clara-martien");
function edited() {
  const d = path.join(WORK, "edited"); fs.cpSync(CLARA, d, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf-8"));
  const set = (vid, f) => { const p = path.join(d, m.elements.psyche.variants[vid].node); const n = JSON.parse(fs.readFileSync(p, "utf-8")); Object.assign(n, f); fs.writeFileSync(p, JSON.stringify(n)); };
  const V = Object.keys(m.elements.psyche.variants);
  set(V[1], { visibility: "personal" }); set(V[2], { disclosure: "secret" }); set(V[3], { risk: "dangerous" }); set(V[4], { risk: "inappropriate" });
  return d;
}
const files = { clara: CLARA, duo: DUO, edited: edited() };
const cases = [];
for (const [f, dir] of Object.entries(files)) {
  const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf-8"));
  for (const pid of Object.keys(m.presets)) for (const flags of [[0, 0, 0], [1, 1, 1], [1, 0, 0], [0, 0, 1]]) cases.push({ f, pid, kp: !!flags[0], kd: !!flags[1], ks: !!flags[2] });
}
const PY = `
import json, sys
from pathlib import Path
from cof_cli.convert import export_soul, preset_card
spec = json.load(open(sys.argv[1])); out = []
for c in spec["cases"]:
    src = Path(spec["files"][c["f"]]); m = json.loads((src / "manifest.json").read_text("utf-8"))
    st = {}
    soul, ident = export_soul(src, c["pid"], c["kp"], c["kd"], c["ks"], stats=st)
    try:
        card, info = preset_card(src, m, c["pid"], c["kp"], c["kd"], keep_secrets=c["ks"])
        cc = {"personality": card["data"].get("personality"), "cof": {k: card["data"]["extensions"]["cof"].get(k) for k in ("psyche_rendered", "psyche_nodes", "psyche_left_out", "preset", "rights")}, "card": card}
    except ValueError as e:
        cc = {"error": str(e)}
    out.append({"soul": soul, "identity": ident, "card": cc})
print(json.dumps(out, ensure_ascii=False))`;
const spec = path.join(WORK, "cases.json"); fs.writeFileSync(spec, JSON.stringify({ files, cases }));
const py = JSON.parse(execFileSync("python3", ["-c", PY, spec], { cwd: path.join(ROOT, "cli"), encoding: "utf-8", maxBuffer: 1 << 26 }));
let n = 0, withWho = 0, nCards = 0;
cases.forEach((c, i) => {
  const dir = files[c.f], read = reader(dir), m = read("manifest.json");
  const js = S.exportSoul(m, read, c.pid, { keepPersonal: c.kp, keepDangerous: c.kd, keepSecrets: c.ks });
  const tag = `${c.f}/${c.pid} kp=${c.kp} kd=${c.kd} ks=${c.ks}`;
  assert.strictEqual(js.soul, py[i].soul, tag + ": SOUL.md differs");
  assert.strictEqual(js.identity, py[i].identity, tag + ": IDENTITY.md differs");
  if (!py[i].card.error) {                                     // the whole card, skeletons included (convert.preset_card)
    const { card } = S.presetCard(m, read, c.pid, { keepPersonal: c.kp, keepDangerous: c.kd, keepSecrets: c.ks });
    assert.deepStrictEqual(card, py[i].card.card, tag + ": the whole card differs");
    nCards++;
  }
  if (!py[i].card.error) {
    const p = S.resolved(m, c.pid).personality?.[0] || {};
    const card = p.card ? JSON.parse(JSON.stringify(read(p.card))) : { data: { personality: "" } };
    if (!p.card) return;                                       // a description or skeleton card: the builder exports a card only from a card (kind card)
    S.cardPsyche(m, read, c.pid, card, { keepPersonal: c.kp, keepDangerous: c.kd, keepSecrets: c.ks });
    const cof = card.data.extensions.cof;
    assert.strictEqual(card.data.personality, py[i].card.personality, tag + ": card personality differs");
    for (const k of ["psyche_rendered", "psyche_nodes", "psyche_left_out", "preset", "rights"]) assert.deepStrictEqual(cof[k] === undefined ? null : cof[k], py[i].card.cof[k] === undefined ? null : py[i].card.cof[k], tag + ": extensions.cof." + k);
    if (cof.psyche_rendered) withWho++;
  }
  n++;
});
fs.rmSync(WORK, { recursive: true, force: true });
console.log(`ok   ${cases.length} cases: SOUL.md, IDENTITY.md identical; ${nCards} whole cards and ${n} card psyches compared, ${withWho} with « Who she is » identical to cof-cli`);
console.log("cofsoul parity: all passed");
