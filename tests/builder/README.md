# Builder round-trip test

Checks that the builder writes back, unchanged, what it does not know: a category added by a later 1.x minor
(its variants with every field, its sub-files, its media assets, its preset slots) and the file's minor version.

```
pip install playwright pillow cof-cli && python -m playwright install chromium
python tests/builder/make_fixture.py /tmp/later.cof
python tests/builder/roundtrip.py builder/index.html /tmp/later.cof /tmp/out.cof
```

The script opens the builder in headless Chromium, loads the file, clicks Build and inspects the download.

## Psyché step (builder 0.14, RFC 0004)

```
npm i playwright && npx playwright install chromium
node tests/builder/psyche_test.js [repo-root] [work-dir]
```

Packs copies of examples 10 (Clara 1.2) and 01 (Clara text-only, 1.0 lists) into the work dir, serves the repository over
HTTP and drives the builder: the 23 nodes of Clara in step 4 (kind chips, filter), a gist and a strength edited, a rule, a
stance about the user and a contradiction added, a node derived and one deleted, a preset's Psyché subsection ticked, the
checks on a deliberately broken node, every purge choice built and re-validated with `cof validate`, the conversion of
the 1.0 lists. Needs `python` with cof-cli importable from `cli/`. Then, on a copy of example 10 with the people, places and objects of
RFC 0005 written in (and an older draft's link to `identities/id1`): the « Personnes, lieux, objets » fold of a psyche card (one line while
empty, pickers filled on first use: self, the environments, the accessories), the identity link converted to `who` with its information
line in the checks, a link picker without identities, the three lists written and valid against `spec/schemas`, their checks, the six languages. Last, on example 10 and its values of RFC 0004 § 3 nonies (bel3 `aware: no` and `until` 45,
need1 `partly`, valences on the two stances and the two tastes, contra1 `until` 45, bel4 derived from bel3): « Jusqu'à » next to « Depuis », « Conscience de soi » on
every card, the valence slider on stances and tastes only; the untouched file written back unchanged; until, awareness (the default « yes »
not added, kept when read), a valence moved, cleared and dropped by a change of kind; the checks (valence off a stance or taste, until
before since, an unconscious secret, the 65-year-old presets made to hold the nodes ended at 45); the six languages.

## Objects of a memory and the RFC 0005 round trip (builder 0.14, RFC 0005)

```
node tests/builder/objects_test.js [repo-root] [work-dir]
```

Packs a copy of example 10 with the entries of RFC 0005 § 3 (the notebook and the pendant by name, the folk guitar as `appearance/x1`; a
person, a place and two objects on psyche nodes) and example 11 (the duo, 1.1). The « 🧸 Objets » field of a memory card, its picker (one
option until used, then a free name and the character's accessories only — in a cast file, that character's); **the file built without any
edit carries every memory and psyche node unchanged**; objects added (a free name with « montré », an accessory), renamed (the other
languages kept), removed (`what` absent when empty); the checks (no reference nor name, unresolved item, not an accessory, another
character's element, a real person who is not a character); a 1.1 file is written as 1.2 once a memory has an object; the six languages.
Node files are checked against `spec/schemas` (needs `jsonschema`), and with `cof validate` when the repository's cli knows RFC 0005.

## Psyche converter (docs/psyche-propose.md)

```
node tests/builder/psyche_propose_test.js [repo-root] [work-dir]
```

No network: the fetch to the configured gateway (`<base>/chat/completions`) is intercepted with Playwright's `page.route` and
answered with `tests/fixtures/psyche-propose/clara-proposal.json`. On Clara 1.2: « Proposer une psyché depuis la personnalité »
without a gateway says so and offers the paste; with one, the request carries the bundle of the contract; the review panel shows
six rows, all unticked, the duplicate of `val1` flagged; nothing is added until rows are ticked; a contradiction without its side
is refused; the four ticked rows become `taste3`, `bel4`, `contra2`, `stance3` (links mapped, risk tag, the presets holding the
personality read list them, the others keep their list) and the built file validates; a pasted proposal that breaks the contract
is refused; a pasted candidate carrying `until`, `aware` and `valence` is checked (a valence on a belief, an unknown `aware`, an `until`
before its `since` refused) and kept on the node written. The inverse: « Texte depuis la psyché » renders exactly the « Who she is » section of `cof export --format agent`
for `fr-agent`, `default` and `en-12`, and « append » appends it to the card's personality. Also: the date inputs of a psyche
and a memory card sit on one line; the buttons and dialogs in the six languages.

## A preset's age stops its memories and its psyche (Yann, 3 November)

```
node tests/builder/age_test.js [repo-root] [work-dir]
```

On example 10 (Clara: presets at 12, 29 and 65; `bel4` since ~45, `bel3` and `contra1` until ~45): what the Memories and Psyché
subsections of a preset card offer at 12, 29 and 65, moment by moment and « Périodes seulement » (read from the subsection's lines, all
pages), the count lines and « afficher quand même » (greyed, disabled chips); the pop-up when the age field changes — its sentence, eight
lines then « et n autres », « Garder — je corrige l'âge » (lists unchanged, the checks report them) and « Désélectionner ces éléments »;
an inherited list struck through (« hérité, après l'âge », « hérité, non tenu à cet âge ») and « retirer pour ce preset » (own list
written, the parent's kept); the file built without edits keeps every preset's effective lists. Then on a copy with `ev5` (31) made
`part-of` `ep2` (listed alone by `en-future`, not by `fr-futur`) and two date-only moments: the lists written back unchanged, `ep2`
ticked at 29 bringing `ev9`, `ev10` and not `ev5`, the date-only moments placed through the implied birth year (pop-up and check
« ≈ 39 »). The new strings in the six languages.

## Clara with thousands of memories opens in seconds (performance)

```
node tests/builder/perf_test.js [repo-root] [work-dir] [N]      # N extra memories, default 1 000 (about 15 s); 5 000 is the demonstration size
```

Builds example 10 plus N memories from `tools/stress/gen_memories.py --base` (60 periods, objects on 30 %), each preset with its own
list getting the memories up to its age (12, 29 or 65), packs it and opens it in the builder. Call counts during the open, which do
not depend on the machine: each preset is expanded (`memHeld`) and its age computed (`presetAge`) a few times per preset, not once per
element card × memory photo × preset or once per memory. Times with generous ceilings (`COF_PERF_SLACK=2` doubles them on a slow
machine): open under 5 s (it includes the one second « Fichier chargé » stays on screen), Presets under 500 ms, Memories and Psyché under
1 s, checks under 2 s, Build under 1 s. Before the fix, Clara + 5 000 took 30 s to open (59 s with every memory in every preset) and its
Build step 4 s.

## Images on psyche nodes (RFC 0004 § 3 decies)

```
node tests/builder/images_test.js [repo-root] [work-dir]
```

Opens Clara (example 10): `contra1` and `hab1` load with their illustration (the guitar, a memory image) and an untouched build keeps them and validates. Then two images are added through the node card's picker (the first is the icon), a non-image is refused, the « more than 3 » warning and the ✕ removal work, a character shown without an age (or nudity without an adult) is an error, and build → `cof validate` → reopen keeps everything. The all-audiences build drops the images of a nudity node and keeps ordinary illustrations. The six languages carry the picker's words; no page error.

## Card payloads (builder 0.14, fix of 4 Nov. 2026)

```
node tests/builder/card_payloads_test.js [repo-root] [work-dir]
```

Imports a PersonaText-style card (a user's conversation in `data.extensions.chat_history`, a base64 avatar in
`avatar_data_url`) into Clara's card variant: neither is kept in the variant nor written by `buildCard`, the reader is told
(translated message), `character_book`, `extensions.character_ai` and `creator` stay; a card that still holds a chat draws one
« minor » check; both strings exist in en, de, es, zh, ja. Same keys as cof-cli `convert.CARD_PAYLOADS`.

## Personal memory images (builder 0.14, fix of 5 Nov. 2026)

```
node tests/builder/personal_media_test.js [repo-root] [work-dir]
```

On a copy of example 10 where ev1 (hab1's illustration) is personal: the default build leaves ev1 out and its image with it
(not hab1's illustration, no asset, no file); `cof validate` OK. Same rule as cof-cli `drop_personal_memories`.

## The Character.AI import page (`import/`, RFC 0006)

```
python tools/import-page/gen.py        # after any change to builder/index.html's shared blocks or to the template
node tests/builder/import_page_test.js [repo-root] [work-dir]
```

`import/index.html` is generated: `tools/import-page/template.html` holds the page (three steps, six languages), and the
blocks marked `<shared:zip>`, `<shared:png>`, `<shared:payloads>`, `<shared:selfdesc>` and `<shared:cai-core>` in
`builder/index.html` are copied into it, so the page and the builder read and write the same way. The test checks that
the page is up to date (`gen.py --check`), opens offline from `file://`, every text in en, de, es, zh, ja; drops a CAI
Tools card, a history zip and a SillyTavern chat at once; refuses the avatar without an age; builds the private `.cof`
and the shareable copy, both valid with `cof validate`; compares the memories and transcripts byte for byte with what
`cof import` writes for the same files; then PersonaText (WebP avatar, « without the avatar »), a chat without a card,
the edited name, the content tick (a face under 18 cannot be tagged sexual or nudity), a file with nothing to import and an account file never read.

The import page's suite also checks **the explorer for people coming from Character.AI**, `viewer/character-ai/index.html`,
generated from `viewer/index.html` by `tools/viewer-cai/gen.py` (run it after every change to the explorer; `--check` fails
when it is out of date or when one of its patches no longer applies): the page links to it, a welcome window in the
explorer's language at every visit, an imported file opens on its memories graph with the age and the source in the
left column, and « Example: Wren » (`viewer/samples/wren-calloway.cof`) opens the sample of an imported character with four looks.

## Conservation round trip and safety (builder 0.14.2, hunts of 5 and 9 November)

```
cd cli && PYTHONPATH=. python ../tests/builder/make_fixture_keep.py keep.cof
PYTHONPATH=. python ../tests/builder/roundtrip_keep.py ../builder/index.html keep.cof out.cof
PYTHONPATH=. python ../tests/builder/roundtrip_safety.py ../builder/index.html work/
```

`make_fixture_keep.py` builds, from example 07, a `cof` 1.3 file carrying everything the builder does not model (unknown keys at every level, an `x-dream`
psyche node, `story.md`, `lorebook.json`, a legacy `psyche.json`, a linked LoRA, a derived map, a clips variant without `visemes.json`, a declared preset list
equal to the inherited one, an explicit memory identity, an empty card creator). `roundtrip_keep.py` opens it, builds it untouched and checks 48 points
(`docs/hunt-1.2.md` H3-08 to H3-14, `docs/hunt-1.2.2.md` BUILDER-01 to 08), then deletes a personality and an appearance variant, rebuilds and checks that
nothing dangles; `cof validate` accepts both results. `roundtrip_safety.py` (8 checks): a crafted file with traversal, absolute, drive-letter, backslash and
control-character entries and a variant path field pointing outside the container — all listed in the Checks, none in the output, `cof validate` OK; and a
nudity variant of a 10-year-old in a category the builder keeps as read — a Checks error, the build refused (SAFETY-01, SAFETY-02).

## « Guidé », the manual step-by-step mode (COF 1.2.3, owner's request of 15 November)

```
node tests/builder/guided_test.js [repo-root] [work-dir]
```

The whole guided creation of Clara (the « Guidé » tile and its line; section 1 focused on the name, its label tied to the field;
Enter validates and folds the answer to « … Clara Mercier ✎ »; adult without an age = « adulte, sans âge précis », stored as the
advanced mode stores it; « Aller plus loin » closed by default; a summary reopens on a click; the left column à faire / en cours /
faite; two images in a loop with the declared age; voice; two memories and one inner-life trait in their editable lists; rights;
Fichier: the Checks, the note « Une fois le .cof construit… », the build) — the file validates with this CLI and with the released
1.2.2 CLI (`../cof-psyche/cli`, or `COF_REL_CLI`; skipped with a line when absent) and holds every answer; « Ouvrir dans le mode
avancé » shows every field; `builder/?guide`; a real person → the message and the advanced mode on « Personnage(s) »; a minor's age
required (19 refused); the minor-signal question when a description carries a signal (« mineur » → back to the age); a Checks error
with « corriger »; the leave-page confirmation (armed with unbuilt work, the browser's `beforeunload` dialog when
`window.COF_LEAVE_GUARD = true`, nothing on an untouched builder, armed in the other modes too); 390 px without horizontal scroll;
the six languages. Screenshots (dark, one light, phone) in `<work-dir>/shots` or `$SHOTS`.

The creation matrix (`tests/matrix/creation_matrix_test.js`) has a « Guidé » column: the declaration required; a declared minor
— images face / full body / outfit only, no sexual-use question, a sexual word in any guided text refuses the build (« corriger »),
corrected → built, valid, nothing intimate; the minor-signal question; non-human (age optional).

## The welcome screen, the header and the single AI panel (COF 1.2.3, review of 13 November)

```
node tests/builder/welcome_test.js [repo-root] [work-dir]
```

Every builder test opens `builder/index.html?nowelcome`: the welcome screen, shown at every opening otherwise, covers the page.
`welcome_test.js` checks the screen itself: a full screen (opaque, the builder's header, form and footer inert), its own top bar
(language, light / dark, ⚙ Paramétrage; no mode toggle), focus on « Un personnage », « Un personnage » and « Un agent » of equal size
and the drop zone as tall as both, « Un agent » greyed (« bientôt », version 1.3), step 2 (« ← Retour », « Personnel » preselected,
« Pro » greyed; since lot 13 six tiles Simple · Guidé · Avancé / Aléatoire · D'après un texte ou un fichier · D'après une source en ligne (greyed), Guidé preselected then the last one started, each live tile opened, no way down from the advanced mode, « Ouvrir un .cof » in an untouched advanced header), D'après un texte ou un fichier without an AI setting (the line that says to configure
the API with ⚙ Paramétrage, its button opening the single panel, « Continuer » disabled until a setting is usable), Escape (back, then
the form), « Ne plus afficher au démarrage », `?nowelcome` / `#nowelcome`, the doors (the open input, a `.cof` dropped on the screen,
a Character.AI card and history zip, a PNG card in simple mode); inside the builder: no « Ouvrir un .cof », 🏠 (at once when empty;
with work in progress the confirmation — Annuler, Revenir à l'accueil, Construire d'abord), the same confirmation for a `.cof` dropped
on a builder that holds work, the header order (Guide, mode, 🏠, language, theme, ⚙) and its positions unchanged when the mode
changes, no key field anywhere in the page but the panel's; the six languages, 390 px (steps 1 and 2), and 24 screenshots (step 1,
step 2 Manuel, step 2 D'après une source without API; 1440×900 and 390×844, light and dark, fr and en) in `<work-dir>/shots`.

## Adding a character to the open file (COF 1.2.3)

```
node tests/builder/add_character_test.js [repo-root] [work-dir]
```

On a copy of example 10 with the offline demo answering the Inès draft: welcome step 2 says its choices set the first character;
« + Ajouter un personnage » opens Manuel · Aléatoire · D'après une source (the step-2 cards, « Guidé » left out); Manuel adds an empty identity; D'après une source then « Retour »
leaves the file unchanged; Automatique adds Inès as a new identity beside Clara (her presets, memories, psyche; Clara, the default
identity and preset unchanged), no loss confirmation; the two-character file passes `cof validate`; the chooser in six languages.

## The « Fichier final » step and the confirmation before every write (COF 1.2.3, decision C of 13 November)

```
node tests/builder/exports_test.js [repo-root] [work-dir]
```

On a copy of example 10: the main line and the « Exporter : » / « Importer : » lines (the word in every label); the popup before
Construire (personal memories left out by default, dangerous nodes kept in the author's own `.cof` as the build option says, secrets
locked with the reason, « Le fichier contiendra : » following the boxes; the built file has what was ticked), before the character and
preset exports, SOUL.md, the PNG card (a portrait flagged nudity left out by default — a neutral background —, kept when ticked, blocked
on a minor preset) and « ▶ Ouvrir dans le player »; the hard rules refusing SOUL.md and the card (a real person without consent,
`likeness-image` missing for the card, a licensed character whose licence forbids modification); six languages; 390 px.

## `.charx` import (COF 1.2.3)

```
node tests/builder/charx_test.js [repo-root] [work-dir]
```

Exports a COPY of example 10 with `cof export --format charx` and writes hand-made third-party cards with `make_charx.py`. The COF
one: the card and its 5 lorebook entries, the icon as a face whose age is asked (a check until it is given), the background as an
environment, the « written by COF, the original `.cof` keeps more » notice from `x_cof.json`; built and valid with `cof validate`.
The third-party one: two emotions as expressions of the icon's face (`role: expression`, `emotion`), the background as an
environment, a remote icon never fetched (its link and `ccdefault:` stay in the card), a `user_icon` and a missing emotion not
read, two `../` paths ignored, no COF notice; built and valid. Then the simple mode (an icon-only card stays simple; a card with
expressions switches to advanced and says so) and three refusals (no `card.json`, 5 000 members, `card.json` not JSON). Review of
13 November (BC-08): one 1 MB member named by the icon and 120 emotions is read once and imported once per role (duplicates said);
over the total image-bytes cap (lowered by the test) the card is refused, said plainly.

## Assisted and automatic creation, the kit, builder → player (COF 1.2.3)

```
node tests/builder/assist_test.js [repo-root] [work-dir] [--write-fixtures]
```

No network, no key: the offline `mock` provider answers with the drafts of `tools/shared/drafts/` (or crafted ones) through
`COFAI.mock.respond`, so every request goes through the real code path (prompts, JSON reading, merge, `COFDRAFT.normalize`,
`COFDRAFT.toCof`, the builder's own loader, the checks, the build). Checks `inline_builder.py --check`; the welcome window's Mode simple
preselection; the AI settings (per-provider keys, sessionStorage vs « remember », base URL for local only, nothing sent before a click);
the stepwise run — since 15 Nov. « D'après une source » · « Ma description » · Déroulement « étape par étape », the former « Assisté » tile (accept, regenerate with a remark, edit, remove a node, skip, leave) with the forms filled at each step; the « Déroulement » choice itself (default « d'une traite », the description kept when switching, refused with « Personne réelle publique », absent for the card source); Automatique for the three
drafts, built and accepted by `cof validate` with no warning (`--write-fixtures` refreshes `tests/fixtures/drafts/`); the kit choice;
generated images; the hard rules (a minor with an intimate request — and the builder's own checks on the generated state —, a real person
named, a namesake, a franchise named); the errors (no key, HTTP 429, network refusal, invalid JSON); Stop; « Ouvrir dans le player » (the
built file in the player tab, the unremembered key carried over); `file://` (the handoff refused with the download offered, the kit not
reachable); six languages; screenshots desktop / mobile, light / dark, fr / en in `<work-dir>/shots`; no horizontal scroll at 390 px.
Review of 13 November (BC-01…BC-14, BC-10 being the player's): a minor's name and labels block in the Checks until edited, a sexual
text typed later blocks too; validate errors said, unknown age + nudity blocked until an age is given, an unclear `fictional` asked; no
image age from a canonical 900; no kit portrait for « mineur »; prototype-key links; a failed apply back to its step and « Réessayer »
asking again (assisted and automatic); the confirmation before Assisté / Automatique; a key kept with its provider on a switch and only
the selected provider's key reaching the player; no « Passer » on the identity step; the focus on the next card's heading.

## The four creation types and the levels (COF 1.2.3)

```
node tests/builder/create4_test.js [repo-root] [work-dir]        # SHOTS=<dir> to keep the screenshots
node tests/matrix/creation_matrix_test.js [repo-root] [work-dir]  # also run at the end of browser_matrix_test.js
```

Welcome step 2 with Manuel · Assisté · Aléatoire · D'après une source; the source screen (two active sources, three « bientôt », the
two-value declaration, the level picker); « Ma description » end to end; both level bounds (trim and notice, under and notice); « Riche »
in stages with a stage cut by the model; « Une carte de personnage » (text kept, additions tagged, ceiling); « Aléatoire » sans IA
(seed determinism, the sheet) and avec IA; six languages. The matrix: the creation paths × the three hard rules. Demo provider only.

## A face without an age, in a preset or not (lot 1 of 1.2.3.1, the twin of cof-cli's P16 / P17)

```
node tests/builder/face_age_test.js [repo-root] [work-dir]
```

`make_face_age.py` writes the cases of `cli/tests/test_p16_p17_face_age.py` as `.cof` files (a copy of example 01 with one appearance
variant, packed without validation) with the lines `cof validate` gives about it; the builder's Checks must give an error exactly when the
CLI refuses (a backstage face, body, sheet or reference set of a human-shaped character without an age; said once for a face in a preset)
and a « minor » line exactly when it warns (a picture in a `description`). Then « Construire » refused, an age given, the six languages.

## « Original » with a work named (decision 13 = B, 22 Nov. 2026; hard rule on licensed characters)

```
node tests/builder/d13_rights_test.js [repo-root] [work-dir]
```

Example 01 (one character) and example 11 (two): a card that says « original » and names a work is written `original: false` with the work
kept, the form unchanged, the built file reopened as licensed; the Checks line `ip-conflict` is « major », names the character and catches a
non-default one; the window before writing has its rights paragraph (apart from the « reduced or removed » list) for the contradiction and
for a licensed character written with an original one, in the .cof, player, part, PNG and SOUL windows, and none when every character is
plainly licensed or all are original; several licensed characters are all named; « Annuler » writes nothing; English strings.

## A numeric adult age next to a text that suggests a minor (decision 15 = B, 22 Nov. 2026; hard rule on minors)

```
node tests/builder/d15_age_signal_test.js [repo-root] [work-dir]
```

Copies of example 01 (Clara, 34): « a 16-year-old » in the description, in the scenario, in a memory only; « mother of a 10 year old »; a
schoolgirl in the summary at 40; the same text at 17 and with no age. The builder's Checks line (`age-declared-signal`, « major », per
preset, quoting the passage) against the Python verdict of `agesignals.describing_texts` for the same card and summary; the six
languages; Construire not refused; the « Limiter la détection d'âge… » box (bottom of the Checks, unticked by default, remembered,
applied at once; it does not touch the « adulte, sans âge précis » path); the creation by AI's note `ageDeclaredSignal`.
The Python side: `cli/tests/test_d15_declared_age_signal.py`.

## Every preset is « Adulte » or « Mineur » (lot 1 of 1.2.3.1, owner's decisions of 22 November)

```
COF_REL_CLI=<a 1.2.2 cli folder> node tests/builder/adult_minor_test.js [repo-root] [work-dir]
```

No change of the format: « Adulte » without an age is « Adulte, sans âge précis » (18, declared, `ageless_adult`), « Mineur » without
an age writes nothing. The Presets step's control « Adulte | Mineur » (radio group, equal widths, arrow keys) on the row under « Hérite de
| Style attendu »: « Adulte » by default on a new preset (untouched mark), « Mineur » and its line, a typed age decides and locks, emptied
the author chooses, « + Ajouter un preset » shows its parent's state, « Mineur » on a child of an adult preset asks for an age, an image
under 18 locks « Mineur » (no number shown), a text that suggests a minor keeps the default away and « Adulte » asks « Personnage mineur
? ». The recall in « Construire le .cof ? », « Ouvrir dans le player ? », PNG and SOUL.md (sexual usage), the short sentence without intimate content,
cleared once confirmed; an intimate variant in a « Mineur » preset refused (new words, no « âge inconnu »), a typed age under 18 wins.
Three states built, valid with this CLI and the released 1.2.2 CLI, reopened alike (a loaded file never gets the default); a card
import and a merge keep what they declare; the random draw keeps its D4 sentence. Mode guidé: the shape (« humain » / « non humain »,
« Quelle forme a-t-il ? »), then the one card « Adulte ou mineur ? » (locks, the second line only for a shape that is not human, the
default kept by « Valider » and recalled, the shape and the age independent, the minor-signal question → « Mineur », human and
non-human write the same data). Mode simple: the control instead of the box. The player opens a « Mineur, sans âge » file and an
« Adulte, sans âge » file as in 1.2.3 (gate, notes, « Illustrer »). The new strings in five other languages.

## The fixes after the review of « Adulte | Mineur » (lot 1 of 1.2.3.1, hard rule 1)

```
COF_REL_CLI=<a 1.2.2 cli folder> node tests/builder/age_review_test.js [repo-root] [work-dir] [P1,P2,P3,P4,P5,M1,M2,M3]
```

P1: some twenty states (the review's eight, memory and psyche pictures under and over 18, inheritance, the B2 way out, Mode simple,
card import, random draw, guided mode) are built and each preset's screen state is compared with `model.preset_age` of this CLI, of the
released 1.2.2 CLI and with the player's gate on the built file. P2: « Mineur » without an age and an adult memory / node / image is
refused (Checks and « Construire »), the nude check ignores memories' ages. P3: the recall in every window before writing and in Mode
simple (cancel writes nothing, confirm clears the marks, the mark survives a change of mode). P4: photos' default age follows the
default. P5: a real person never gets the default. M1: a child detached from a « Mineur » parent. M2: « 17,9 », « -3 », unreadable, by
key events and by paste, in each age field. M3: the words, the new strings in five languages, the player's strings, Spanish « usted ».

## The last gate before writing (second review of lot 1)

```
COF_REL_CLI=<a 1.2.2 cli folder> node tests/builder/age_gate_test.js [repo-root] [work-dir] [R,T2,T3,MIN,TA,TB,M,R4,REV,F,DR,E,W]
```

R: the reviewer's reproductions (a personal memory / a dangerous psyche node at 30 kept in « Construire le .cof ? » for a « Mineur »
preset: refused in the window, « Confirmer » disabled; buildBlob's gate refuses without the window; an unconfirmed default refused).
T2: a file with no age and a memory at 29 — both ways out, one click on « Adulte » rebuilds. T3: the remaining age fields (memory, period,
psyche, random draw, source) through the one parser, « 1 7 », above 150, a refused entry kept. MIN: m-1, m-3, m-4, m-6. W: the walker —
« Mineur » and untouched-default presets × every combination of every box of every window (Construire, part export, PNG, SOUL) ×
confirm / cancel, in the advanced mode, Mode simple and the guided mode; every .cof written read back with both command lines.
Merge of the rights audit into lot 1: DR — every writer (Construire, « Ouvrir dans le player », Mode simple, « Exporter le .cof », PNG,
SOUL.md) under the rights audit's errors (« fictif » + a real person, a partial consent, a consent date, a Big Five value, a psyche date, a
relation's age) and the last gate's minor rules (a preset typed 15 listing an intimate variant): refused, said once, nothing written or
sent; the same characters answered: written, every .cof valid with both command lines (the reference errors of « Exporter le .cof » on
example 10 — older than this lot, not a hard rule — are logged, not failed). E — the card exports: a card's picture under
LicenseRef-Unknown said once in the PNG window (not in SOUL.md's), a minor preset with intimate content refused once before any window.
F — a card export of an adult with an intimate variant and a face works (no « échec »).


## Exporting some presets of a file with several characters (fourth review of lot 1, B-1)

```
COF_REL_CLI=<a 1.2.2 cli folder> node tests/builder/export_owner_test.js [repo-root] [work-dir]
```

Files with two and three characters: every single preset, a tag across characters, and each whole character exported through
« Exporter le .cof ? ». Each exported preset lists exactly the memories and psyche nodes its screen listed (those of exported characters
only); no memory, node or memory picture of a character not exported is in the file; the builder's state is unchanged; both command
lines validate the file.

## Nothing nude, intimate, flagged or risk-marked in a minor preset (fourth review of lot 1, B-2)

```
COF_REL_CLI=<a 1.2.2 cli folder> node tests/builder/minor_list_test.js [repo-root] [work-dir] [W,N,G,B]
```

W: minor presets (typed 12, 15, 17, « Mineur ») × six forbidden kinds (nude, intimate and flagged memories; nude, dangerous and
inappropriate psyche nodes) × Construire and « Exporter le .cof » (the minor preset alone, with the adult one) × the window's « keep »
boxes: the screen and the Checks (« à relire ») leave it out of the minor preset, the window says so, every file is validated by both
command lines with no error and the adult preset keeps it. N: the author's own list naming one is an error, nothing written. G: the last
gate refuses a manifest whose minor preset lists one (the left-out switched off), and each ported rule of cof validate. B (merge of the
rights audit, then corrections after the merge, item 7): when every written preset is « Mineur » (or the minor preset is exported alone)
the intimate memory is not written at all and one locked row says it; the file validates with no backstage memory. W follows items 6 and
7: what a box removes is not « left out of a list », and with « Jeune » written alone the locked row replaces the per-preset line.

age_gate_test.js section R4 (fourth review of lot 1): F-1, an export's « keep » choices apply to its file and never change the Build
step's boxes; m-4, nothing left to undo after a successful write; m-5, the export recall names the exported presets only and says where
an inherited « Adulte » by default comes from.

## Usability pass of lot 1 (the owner's test notebook)

```
node tests/builder/usability_lot1_test.js [repo-root] [work-dir] [G5,G6,S,H]
```

G5: guided mode, a double click on the shape leaves the age card open (its « Valider » waits 500 ms, the focus on its title).
G6: « -3 » then « Valider »: the refusal once, under the field, gone when the field is emptied.
S: the build refusal in six languages.
H: the advanced header on one line at 1400, 1440 and 1600 px in six languages.

## Corrections after the merge of the rights audit (lot 1, « a screen says what the file contains »)

```
COF_REL_CLI=<a 1.2.2 cli folder> node tests/builder/fusion_fixes_test.js [repo-root] [work-dir] [W2,X3,X3H,D4,P5,M7,F6,F4,RB,L6,RA,RC,C1,MX,NW,EX]
```

W2: « Le fichier contiendra : » names memories and a psyche only when the file holds them (a new character with nothing, memories only,
psyche only, both) in Mode simple, Construire and « Exporter le .cof » of a preset; the file written holds what the sentence names.
X3: every preset of the 9 examples and 3 samples exported alone (« Exporter le .cof »): validated by both command lines; the window's
count « {n} élément(s) gardé(s) parce qu'un souvenir gardé les cite. » equals the cited elements the file holds outside the preset's
lists; every kept memory and node file says what it said in the original (a link to a node of a character not exported aside). The
two-character file's memories whose `who` names the character not exported are logged (LOG), not failed: an open decision of the owner.
X3H: the element a memory cites marked nude — left out with its reference for a preset typed 12, kept for the adult preset.
D4: the empty date fields (Rights « Accordé le » / « Expire le », a memory's « Date », a node's « Depuis » / « Jusqu'à (date) ») show the
expected form in six languages, never an example date.
P5: the « Mineur » presets' line agrees in number (one memory, three) and presets with the same line are named once; the window's
lines keep their order (boxes' sentence, presets' line, en coulisses, « Le fichier contiendra »); five other languages.
M7 (hard rule 1): no written preset « Adulte » — the fifth review's setups (one « Mineur » preset, typed 10 or without any age) in
Construire, « Ouvrir dans le player », « Exporter le .cof » and Mode simple: nothing nude, intimate or explicit written, the locked row
and its line, both command lines validate without the « every preset is a minor » warning; an « Adulte » preset added: everything kept;
the « Mineur » preset exported alone; a reopened file without any age (then « Adulte »: written). Fixture: `fixtures-fusion/setup1.js`.
F6: the window's lines follow its boxes — the fifth review's scenarios (reverse, reverse with own lists, period, an « Adulte » preset with
own lists) × Construire, « Exporter le .cof », « Ouvrir dans le player » × every combination of the boxes; after each toggle the per-preset
line, the backstage line, the « Aucun preset écrit n'est « Adulte » » row and « Avec : » are compared with the file written
(`fixtures-fusion/window_facts.py`: lists, ages, the validator's backstage warnings).
RB, L6 (review 6, R-B): whole elements — a derived variant follows its nude parent (also in « tout public »), a nude node of a character
with no adult preset is not written at all, a node carrying a nude variant's picture is such content; every written preset lists what the
Presets step shows. Scenarios: `fixtures-fusion/review6_scenarios.js` (+ `png.js`); files read by `fixtures-fusion/file_facts.py`.
RA (review 6, R-A): two characters — the adult's content written, none of the « Mineur » character's; the row names it.
RC (review 6, R-C, m-5): a node with a nude variant's picture, unmarked — an error in the Checks (images kept and re-encoded), nothing
written; marked, written and valid; an intimate variant in a second character's « Mineur » preset — said by the Checks.
C1 (review 6 F-1): the PNG card and SOUL.md of review 5's « Mineur » character are written, nothing intimate inside.
F4 (review 6 F-4): box sequences where the locked row appears or goes after a box changed — the window at confirmation is the file.
MX (review 6 m-1 to m-3): no boxes' sentence without a box; one fact once and « … le cite » for one; the risk-only line.
NW (addendum b): the nudity window names a memory and a psyche node's picture. EX: the 12 examples and samples rebuilt lose no element.

## Presets step: why a ticked memory is not written (owner's test of 23 Nov., cards B5 and B6)

```
node tests/builder/presets_colors_test.js [repo-root]
```

A: in a « Mineur » preset a nude memory the author ticked is red (🚫, tooltip « Coché, mais jamais écrit dans un preset « Mineur ». »),
one red line with its count and « Les décocher » under the « Adulte | Mineur » control; the window before writing counts the same; a
click elsewhere keeps it; « Adulte » again: an ordinary ticked memory; a click on it unticks it. Never written in that preset.
B: 40 memories, 12 red (2 inside a period, which shows « 🚫 2 ») and 5 orange (« Mineur » without an age, adult ages): two lines with
counts, never names; the Checks name three then « et 2 autres »; each « Les décocher » in one step; the list written equals the items
shown ticked. FA (review 7): its own list names red ones — one grouped warning, no error; « Construire » writes, the « Mineur »
preset lists none, both command lines OK; a file from disk whose « Mineur » preset names one: the same. FB (review 7): typed 15 or 12, the red ones lived after that age are in the
library, red, clickable; the count follows. RC (review 7): the R-C line's « Marquer « nudité » » marks the node in one click
(the window confirmed); the error goes. FC: the age typed and the step drawn in one task — the red state shows. M4 (review 7): tags.content with two characters; the purge
counts a derived variant; the images line counts written elements only; the Checks refuse before « Éléments en coulisses ». C: card B5, one memory — its named line, in the warning colour. D: a red psyche node. SEG (owner, 23 Nov.): the
« Adulte | Mineur » control's two segments are symmetric, the selected one in the player's calmer green (dark and light; Presets step
and Mode simple), readable.
L: the new strings in five languages.
