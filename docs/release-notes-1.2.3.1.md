# COF 1.2.3.1 — release notes (28 November 2026)

**An update of 1.2.3: fixes and a calmer player.** Tools only, no change to the format — a 1.2.3.1 tool reads and writes the files a 1.2.3 tool does (one exception: `cof validate` now refuses a real person's consent whose proof file is missing — see « The command line and the validator »), and `cof: "1.2"` stays what a file declares.

▶ [Open the player](https://yannsouetre.github.io/cof/player/) · [Create a character](https://yannsouetre.github.io/cof/builder/) · [Changelog](https://github.com/yannsouetre/cof/blob/main/CHANGELOG.md)

## Fixed, after your reports

Thank you to the people who tried 1.2.3 in its first days and told us what went wrong.

- **The builder opens in your language.** It opened in French for everyone. It now follows your browser's language (French, English, German, Spanish, Japanese or Chinese; English otherwise), and remembers a language you pick. The home pages open the builder and the player in the language of the page. The builder and the player share this choice: a language picked in one is the language of the other.
- **Imported conversations go to the right character.** With several characters in a file, « Import conversations » attached every conversation to the current character. Each conversation now goes to the character of the same name; one that matches no character goes to the current one, and the page says so.
- **« Export the .cof » of one preset writes a valid file.** The elements a kept memory cites (a place, an object) stay in the file, and the window says how many; never an intimate or nude one for a « Minor » preset.
- **Deleting a preset is easy to find**: a labelled « 🗑 Delete this preset » button, and a line explaining why a character's only preset cannot be deleted.
- **`cof pack` no longer packs a `.git` folder.** A character kept in git was packed with its whole history. Version-control and system files (`.git`, `.hg`, `.svn`, `.DS_Store`, `Thumbs.db`, macOS `._` files…) are now left out, and the command says what it left out. `cof validate` warns about a file that still carries them, and refuses a folder whose manifest points to a file hidden under such a name (the packed file would miss it).
- **The command line accepts any age.** `cof memory add --age`, `cof psyche add --since-age` / `--until-age` / `--age` and `cof import --age` refused ages above 200 (10 000 for the import), while the format has no upper limit. Any number of years, 0 or more, is accepted now — and on the import page too.
- **Card import, for host developers.** `cof import` of a card writes the real automatic tags at once (no provisional `imported-ccv3` label), and `cof import card.png --keep-png` without an age stops without writing anything and says how to give one, like the other import path.
- **PersonaText's own characters are imported too.** An export of one of PersonaText's own characters now brings its conversation and its portrait, like their Character.AI exports, in `cof import` and on the import page, which also show the exporter's version.
- A few sentences that stayed in French on a page in another language are translated, with a check that keeps it so.
- **No consent is lost.** In a file with several characters, a real person's consent recorded on a character other than the one shown at the Rights step was dropped when you built or exported; every character now keeps its own, with its proof.
- **`cof extract` keeps each consent with its person.** Extracting another character's preset no longer carries the default character's consent (and its proof) into a file where it would land on someone else.
- **Rights in the builder.** A character marked « original » but linked to a work is now written « not original », as the other tools already read it; the Checks and the window before writing say so, and how to keep it original; `cof validate` warns about it too. Nothing is blocked.
- **A protection that 1.2.3 lacked (minors).** An imported conversation that the import flags as mentioning sexual content (`cof import`, the builder's « Import conversations » and the import page alike) is no longer filed in a « Minor » preset (or one with no age in the file, treated as a minor's) — when no preset is « Adult », `cof import` and the import page do not write it at all — nor resumed there in the player — nor is a conversation marked explicit, nor a conversation loaded from a file whose words look intimate; adult presets are unchanged. A line says it, and the author can remove a wrong flag on the conversation. `cof validate` reports such a conversation listed in those presets as an error.

- **A character with no « Adult » preset never carries intimate content.** When no preset you write is « Adult », the builder leaves out of the file every nude, intimate or explicit memory, picture or flagged conversation, and says so in the window; declare an « Adult » preset to keep them.
- **Every preset is « Adult » or « Minor ».** In the builder a preset no longer has a silent third state: a two-position control « Adult | Minor » next to its age (and in the guided mode and Mode simple). A new preset is « Adult » by default, and that default is always put in front of you before anything is written (« declared “Adult” by default. By building, you confirm this declaration. »), with a stronger sentence when the preset holds intimate content; never for a real person, never on a file you open. What the control shows is what every tool reads from the file: a memory picture of the character under 18 makes the preset « Minor »; a « Minor » preset that an element would make read as adult is refused until you give its age or correct the element. A decimal comma is accepted in ages, a negative or unreadable age is refused.

## The player

- **One conversation, one memory.** « Integrate as a memory » now keeps the conversation as one memory by default; the memories the model proposes are optional extras you can tick.
- **A quieter screen.** The column « What she has in mind » is folded by default on a computer, leaving only a small handle on the edge; one click opens it. Your choice is remembered.
- **The mode under the input**: « Transparent | Immersive » sits next to the buttons (memories in pictures shown to you, or kept for the character); a « ? » explains it.
- **Clear icons on the buttons under the input and on Send**, drawn in one style (they no longer depend on your system's emoji; the header keeps its emoji), a single, slightly wider « Illustrate » button under the input, and a « 🏠 Home » button that empties the page (it asks first if the conversation was neither exported nor integrated, a group or resumed conversation included).
- **Notes about a character are discreet**: a small line at the start of the conversation and a mark next to the character's name, instead of an orange frame above the input. Rule messages are still shown without any action — a conversation opens at its top, so even a very long greeting does not push them out of sight — and the confirmation before talking to a real public person is unchanged.
- The box « To talk, you need a model » no longer covers « Example: Clara Mercier » at a first visit; the demonstration is still one click away. In a greeting, « you » no longer takes a capital in the middle of a sentence. The header holds on one line on a computer, in the six languages.

## The command line and the validator

- `cof validate` now refuses a face, body, character sheet or reference set without an age when the character is human-shaped, even when no preset uses it (it was a warning); the builder says the same in its Checks. A picture stored in a `description` variant gets a warning. The published examples and the files of 1.2.3 are unaffected.
- `cof validate` applies a real person's rules to a file that says both « fictional » and a real person's consent, as every other tool reads it (the contradiction itself stays a warning).
- **`cof validate` is stricter about consent proofs, and may refuse a folder an older `cof merge` wrote.** A real person's consent whose proof names a file the folder does not hold is now an error (the format counts proofs as files of the character). The `cof merge` of 1.2.2 and 1.2.3 kept the consent record but not its proof file, so a folder it wrote for a real person with a proof file is now refused, with « … missing file rights/… — the proof of a real person's consent is not in the file — put the file back at that path, or merge again with cof-cli 1.2.3.1 or later ». To repair: copy the proof file back to the path the message names, or run the merge again with this version, which copies the proofs.
- **`cof import --adult` works without a portrait.** It wrote no age when the export had no avatar, so a conversation flagged as mentioning sexual content was dropped; it now writes « adult, no specific age » as the import page does, and keeps the conversation (flagged). A conversation that is not written leaves nothing behind, and the report says what was written and what was not.
- **`cof merge` gives back the characters you extracted.** Merging two `cof extract --preset` files of one character file now gives back one character per person, each consent once, on its person, with its proof file. The merge says when it takes a character found in two files as one person, and when its consent comes from the other file. Two memories of two characters that hold identical files no longer stop the merge: one borrows them from the other, and a line says so.
- `cof extract` says which psyche nodes it leaves out (`--verbose` lists them).
- When a character is given an adult age but its description suggests a minor (for example « a 16-year-old »), `cof draft build` and the builder's Checks now say so, as `cof import --age` already did. It is a warning, never a refusal; the memories are not read for it. The builder says it once per character (not once per preset) and has a box to narrow it to the description and the personality in case of false alerts.
- `cli/README.md`, the PyPI page, is now in English; the French text is `cli/README.fr.md`.

## Known issues

- With two characters in one file, the player's header still takes two lines on a computer (each character's selector needs the room).
- `cof merge`, as in 1.2.3: when two sources each hold a full real person of the same name with two different consent records, the merge keeps the first source's consent and says only « merged as one character ». Check the consent of the merged character before you use the result. A correction is planned for 1.2.3.2.
- Everything listed under « Known limits » in the [1.2.3 notes](release-notes-1.2.3.md) still applies.

## How to get it

- **The pages**, nothing to install: the [player](https://yannsouetre.github.io/cof/player/), the [builder](https://yannsouetre.github.io/cof/builder/), the [explorer](https://yannsouetre.github.io/cof/viewer/) and the [import page](https://yannsouetre.github.io/cof/import/). Reload them once if your browser kept the old version.
- **The command line**: `pip install --upgrade cof-cli` (version 1.2.3.1).
- Files written with 1.2.3 open unchanged; nothing to convert — except a folder the 1.2.2 or 1.2.3 `cof merge` wrote for a real person with a proof file (see « The command line and the validator »).

Full history: `CHANGELOG.md`. Feedback: GitHub issues.
