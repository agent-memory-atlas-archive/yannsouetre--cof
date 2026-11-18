#!/usr/bin/env node
/* COF 1.2.3 player — its plural helper (tools/player/player.js), the same rule as COFDRAFT.plural (tools/shared/cofdraft.js).
 * No browser: the helper's source is read from player.js and run as is, then compared with COFDRAFT.plural.
 *   node tests/player/plural_test.js [repo-root] [work-dir]
 * r32 C (readers' review): « 3 imagenes » lost its accent; the German marker « (r) » was never resolved. */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let good = true; const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); good = good && !!c; };
const src = fs.readFileSync(path.join(ROOT, "tools/player/player.js"), "utf8");
const a = src.indexOf("const PL_SETS = "), b = src.indexOf("\nfunction t(k, vars)", a);
check(a > 0 && b > a, "player.js: the plural helper is found (PL_SETS … plural)");
const ctx = {}; vm.createContext(ctx); vm.runInContext(src.slice(a, b) + "\nthis.plural = plural;", ctx);
const P = ctx.plural, D = require(path.join(ROOT, "tools/shared/cofdraft.js"));
const cases = [
  [["{n} imagen(es)", { n: 3 }, "es"], "{n} imágenes"], [["{n} imagen(es)", { n: 1 }, "es"], "{n} imagen"],
  [["{n} revisión(es) y {k} conversación(es)", { n: 2, k: 2 }, "es"], "{n} revisiones y {k} conversaciones"],
  [["{m} persönliche(r) Psyche-Knoten", { m: 3 }, "de"], "{m} persönliche Psyche-Knoten"],
  [["{m} persönliche(r) Psyche-Knoten", { m: 1 }, "de"], "{m} persönlicher Psyche-Knoten"],
  [["Verbündete(r)", null, "de"], "Verbündete(r)"], [["{n} Bild(er)", { n: 2 }, "de"], "{n} Bilder"],
  [["{w} point(s) à relire.", { w: 0 }, "fr"], "{w} point à relire."], [["{n} memory(ies)", { n: 2 }, "en"], "{n} memories"]];
const bad = cases.filter(([args, want]) => P(...args) !== want);
check(!bad.length, "r32 C: the player's plural — es « imágenes », de « (r) », fr / en unchanged" + (bad.length ? " — " + JSON.stringify(bad.map(([x, w]) => [P(...x), w])) : ""));
const diff = cases.filter(([args]) => P(...args) !== D.plural(...args));
check(!diff.length, "the player's plural gives what COFDRAFT.plural gives" + (diff.length ? " — " + JSON.stringify(diff) : ""));
console.log(good ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(good ? 0 : 1);
