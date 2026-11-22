// The version of a tool as its page states it (« explorer 1.2.3 », or four parts since 1.2.3.1: « explorer 1.2.3.1 »), and its
// major.minor, which the share cards print (a card outlives the patches and the updates of a patch). Used by make.js;
// tested by tests/shared/version_test.js.
const toolVersion = (html, tool) => { const m = new RegExp(tool + " (\\d+(?:\\.\\d+)+)(?![\\d.])").exec(String(html)); return m ? m[1] : null; };
const majorMinor = v => String(v).split(".").slice(0, 2).join(".");
module.exports = { toolVersion, majorMinor };
