#!/usr/bin/env node
/* COF 1.2.3 builder — a sentence that quotes a checkbox quotes its REAL label, in the six languages (r32 C, readers' review).
 * The import warning « Elles restent dans le fichier… » (cai-core block, also copied into import/index.html) sends to the Build
 * step's checkbox of psyOptsHtml: the quoted words must be that checkbox's label (before « — », without its parenthesis) in the
 * same language. No browser: the dictionaries are read from builder/index.html.
 *   node tests/builder/quoted_labels_test.js [repo-root] [work-dir] */
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let good = true; const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); good = good && !!c; };
const html = fs.readFileSync(path.join(ROOT, "builder/index.html"), "utf8");
const L5 = ["en", "de", "es", "zh", "ja"];
const LBL = "Retirer les souvenirs et les nœuds de psyché personnels (données d'un utilisateur) — décoché quand le fichier ouvert en contient";
const lab = { fr: LBL }; const reL = new RegExp(JSON.stringify(LBL).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")', "g"); let m;
while ((m = reL.exec(html))) { const b = html.lastIndexOf("Object.assign(I18N.", m.index); lab[html.slice(b + 19, b + 21)] = JSON.parse(m[1]); }
const core = v => String(v).split(/ — |——/)[0].replace(/\s*[（(][^)）]*[)）]\s*/g, "").trim();
const quoted = s => { const x = String(s).match(/«\s?([^»]*?)\s?»|“([^”]*)”|„([^“]*)“|「([^」]*)」/); return x ? (x[1] || x[2] || x[3] || x[4]) : null; };
const keys = [...html.matchAll(/"(Elles restent dans le fichier : avant de le partager, cochez [^"]*)":(\[[^\]]*\])/g)];
check(keys.length === 1, "the warning is found once in the cai-core dictionary");
if (keys.length === 1) {
  const tr = { fr: keys[0][1] }; JSON.parse(keys[0][2]).forEach((v, i) => tr[L5[i]] = v);
  check(html.includes('t(' + JSON.stringify(keys[0][1]) + ')'), "the page shows it with that French key");
  for (const l of ["fr", ...L5]) { const want = core(lab[l]), q = quoted(tr[l]); check(!!lab[l] && q === want, `${l}: quotes the checkbox « ${want} » (quoted: « ${q} »)`); }
}
console.log(good ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(good ? 0 : 1);
