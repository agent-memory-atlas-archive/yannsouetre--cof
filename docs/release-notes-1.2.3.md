# COF 1.2.3 — release notes (22 November 2026)

**Talk to a character, and keep what was lived.** A tooling release: no change to the format — a 1.2.3 tool reads and writes exactly the files a 1.2.0 tool does, and `cof: "1.2"` stays what a file declares.

▶ [Open the player](https://yannsouetre.github.io/cof/player/) · [Create a character](https://yannsouetre.github.io/cof/builder/) · [Changelog](https://github.com/yannsouetre/cof/blob/main/CHANGELOG.md)

## In three lines

- A new page, the **player**, opens a `.cof` and lets you talk with its character through your own AI provider and key, then writes what was lived back into the file.
- The **builder** creates a character in five ways — Guided, Simple, Advanced, Random, From a text or a file — with or without AI, and merges characters into one file again.
- The **hard rules** are now applied the same way by every tool: the builder, the player, the explorer, the import page and `cof-cli`.

## For someone who uses the pages

### The player

[`player/`](https://yannsouetre.github.io/cof/player/) is one self-contained page that opens a `.cof` and lets you talk with its character through **your own provider and key** — OpenAI ChatGPT, Google Gemini, Anthropic Claude, OpenRouter (one key for Mistral, DeepSeek, Qwen, Llama…), another online service that speaks OpenAI's protocol (you type its address; its key is bound to that address), or a local model such as Ollama or LM Studio — or through an offline demonstration that needs nothing and says it is not a real model.

- **What she has in mind.** Every turn, the player picks the memories and psyche nodes that matter for what you just said and gives only those to the model. A panel shows the picks, their score and the reason for each; core nodes are pinned; secrets appear only as a count. « Transparent » keeps the panel open, « Immersive » folds it.
- **Memories in pictures.** When a reply evokes a memory that has images, sounds or a short video, they can appear in the reply (« Shown »), or be given to the model as images (« Inner »).
- **Illustrate.** A scene drawn from the last turns and the preset's reference images, when your provider makes images.
- **Group conversation.** In a file with several characters, two to six of them talk with you and with each other, each with its own selection.
- **Integrate as a memory.** Before writing, the player says what it will add. It writes the conversation itself as a memory (with its transcript, kept personal) and, if you tick them, one to six memories the character keeps from it — then downloads `<name>-lived-<date>.cof`, every untouched member copied byte for byte, valid for `cof validate`.
- **Export or resume a conversation**: a COF transcript (Markdown) or a SillyTavern-style JSONL; either can be loaded back to go on.
- **Your key stays in your browser**: in the tab, or on this device if you tick « remember »; never in a URL, a file, a log or a `.cof`.
- From the builder or the explorer, « Open in the player » hands the file over in one click.

Personal memories, secrets as context, `dangerous` nodes and explicit memories are **off by default**; turning one on asks for a confirmation.

### Creating a character

- **A new welcome screen**, « New character », with six tiles in two rows. *You fill it in yourself*: **Simple** (a name, a few files, one preset), **Guided** (preselected on a first visit) and **Advanced** (every step). *Or start from a ready-made draft*: **Random** and **From a text or a file**; **From an online source** is greyed (« soon · 1.2.4 »). You can always move up from Simple to Advanced; afterwards the builder remembers the last way you started.
- **Guided**: a manual, step-by-step mode with no AI — one question at a time, one screen per section (Identity, Personality, Appearance, Voice, Memories, Inner life, Rights, File), each answer folded to one line you can reopen, « Go further » for the optional questions. A memory can take an image, a sound or a short video; a trait can point to the memory it comes from; a period has a start and an end. A real person or a licensed character is sent to the advanced mode. `builder/?guide` opens it directly.
- **The four creation types**: **Manual** (Simple, Guided, Advanced); **From a source** — your description, or a character card (PNG, JSON, CHARX) whose text is kept and whose additions are marked as generated, generated in one go or step by step (you accept, regenerate, edit or skip each part); **Random** — from a gender, an age, an archetype and a seed, without AI (a short starter sheet, no key needed) or with AI (a full character). Three levels of detail: *Sketch* (6–8 traits, 5–8 memories), *Standard* (12–16, 15–20) and *Rich* (25–30, 40–50, generated in stages). The model never writes a `.cof`: it fills a documented [draft](https://github.com/yannsouetre/cof/blob/main/docs/draft-contract.md) that the builder checks and converts; `cof draft build` does the same from the command line. Without an image API, a character gets a labelled placeholder portrait from the CC0 [kit](https://github.com/yannsouetre/cof/tree/main/kit).
- **Merging characters works again.** « Import a character (.cof)… » in the builder and `cof merge` put several characters into one file. Both were broken since 1.2.2 as soon as a file was rich (several presets, memories, psyche, two languages); each character now keeps its presets, memories, psyche nodes, images and relations, and an untouched rebuild keeps each character's card under its own name.
- **Nothing is lost by accident**: leaving the page with unbuilt work asks first; 🏠 asks before going back to the welcome screen, and a leftover of an abandoned session (an extra preset, a tag, a rights answer) is no longer carried into the next character; a removed file or character is really gone from the file; one build at a time.
- **The file you download is the file you see**: the builder checks the archive before the download and refuses to write an inconsistent one; names the format would refuse are cleaned when a file is added.
- **A build that fails says so**: whatever the mode and whatever the export (the `.cof`, « Open in the player », a character or a preset, the PNG card, SOUL.md), a failed build is said in a window with its reason, not only in a log line. An image the browser cannot decode is reported at step 7 « Checks » (and in the guided and simple modes) before you build.
- **The builder reads `.charx`** (Character Card V3 containers) and gives back the memories and psyche of one that came from COF.
- **⚙ Settings**, shared by the builder and the player: one key per provider, « Test the connection » with a clear ✓ or ✗, the provider's own list of models once the key is accepted, and « Copy the technical log » (calls, statuses, sizes, timings — never the key, the prompts or the answers) for a bug report.

### Six languages

Every page speaks French, English, German, Spanish, Chinese and Japanese. Before this release, 437 text corrections were applied — 392 in German, Spanish, Japanese and Chinese, each read by two readers, and 45 in French and English — and every sentence that quotes a checkbox or a button now quotes its exact label in each of the six languages.

## What protects

The format has two hard rules, and since 1.2.3 every tool applies them the same way, whatever the options:

1. **No intimate content or nudity for a minor character**, whether the age is declared or detected; **an undeclared age is treated as a minor's**. An image used by an intimate or nude variant is never a portrait, a thumbnail or an illustration reference; the builder refuses to build a nude element in a preset of unknown age; an age it cannot read is said, never read as 0; a draft's « adult » audience never replaces an age; when the random draw declares a character an adult with no specific age, every window of the builder that builds or exports the file says so, and going on confirms it. The text detector of minor signals asks the author, it never decides, and it is best-effort.
2. **The consent of real persons.** A real person's explicit memories need the matching consent scope; a real person's memory images need « likeness-image » consent; a file that does not say readably whether a character is fictional is treated as a real person without consent; a consent stored on a character is no longer lost when the file is rebuilt. A real public person, declared by the author, can be played with a warning and a banner; a non-public one needs consent.

The tools add a **convention for licensed characters**: a character whose file names a franchise or a source work is treated as licensed whatever else it says, and the player embodies it only if its rights allow anyone to. Merging keeps that protection: a file holding several characters takes the most protective reading of all of them, and the tools say that it applies to the whole file — at step 7 and in the builder's windows that build or export the file.

Around these rules, COF stays **permissive, but it warns**: what is a choice (personal memories, secrets, `dangerous` nodes, intimate images, explicit memories) is left out by default, said in one line, and included on request with a second line saying so.

**Security.** Following a review on 18 November: the builder's AI coherence check sends the key and the images only to the provider set in ⚙ Settings; a hostile `.cof` can no longer run script in the builder; no page loads a third-party script any more (the visit counter now uses an image); the builder's ZIP reader is bounded, and the player refuses an archive that lies about a member's size.

## For hosts and implementers

- **[`docs/IMPLEMENTING.md`](https://github.com/yannsouetre/cof/blob/main/docs/IMPLEMENTING.md)** is rewritten for format 1.2: the archive rules quoted from the specification, a sample reader run on the examples, where each thing lives, permissions and consent, the psyche graph, the negative corpus (92 files) and the packed Clara. Normative words appear only where the specification or an RFC states the rule.
- **Weighted selection** (§ 7 quater): what a host gives the model when it cannot give the whole file — eligibility filters never weighted away (personal, secret, `dangerous`, explicit, time, real-person consent), a 0–100 score from documented features and default weights, core nodes always in, a budget, an optional seeded draw, diversity rules. `cof select` (Python) and `tools/shared/cofselect.js` (the player) give the same results on every case of the parity test.
- **CHARX**: `cof export --format card | png | charx` carry the psyche as a « Who she is » text after the author's own; `cof import` reads a `.charx`, and our own export comes back with its memories and psyche. The PNG card and the player's JSONL were checked with SillyTavern 1.19.0 on 15 November 2026 (a group conversation's JSONL was not).
- **`cof merge` fixed**: presets and their `extends`, the declared version (the highest of the sources), memories, psyche, media, relations, `derives_from`, unique ids, several files at once, multilingual files; the licence mark is the most protective reading, and the command prints a note when it spreads to the whole file or when two characters of the same name became one.
- **Changed behaviour of `cof import`**: an imported card (PNG, JSON, CHARX, a platform export) is now of unknown origin — `tags.ip.original: false` — unless the user passes `--original`; 1.2.2 wrote `original: true`. The report prints « origin: UNKNOWN » and warns that the player will refuse to play such a character while `avatarPermission` is `onlyAuthor`. A converter that writes `.cof` files from cards should do the same and say so (`IMPLEMENTING.md` § 7).
- **`cof-cli`**: a refused `merge` or `extract` never deletes nor overwrites anything it did not create, and an output that is the input is refused; a schema error no longer hides the hard rules in `validate`, `pack --force` and `merge`; `cof import --age` warns when the card's text suggests a minor.

## Tried with real providers

The owner tried the pages with his own keys from 15 to 17 November 2026:

- **Google Gemini** (15 Nov.): « Test the connection » with `gemini-3.8-flash`, also from the builder opened by double-click; the first generations were cut by the model's thinking, which was fixed the same day; then five creation scenarios of the builder's test bench passed, a *Rich* generation (24 traits, 44 memories), a generated portrait with `gemini-3.1-flash-lite-image`, and a first conversation in the player. On 17 November: a step-by-step creation and the AI coherence check of the builder.
- **OpenAI** (16 Nov.): the connection test with `gpt-6-luna` first failed in the builder (a refused temperature, then an output limit too small for a model that thinks), which was fixed the same day; the builder's bench then created a character with `gpt-5.6-luna` and another with `gpt-6-luna` and a portrait generated by `gpt-image-2.6-flare`; in the player, a conversation with `gpt-5.6-luna` recalled a memory with its images and sound, illustrations came from `gpt-image-2.6-flare`, and « Integrate as a memory » wrote a file valid for the released 1.2.2 CLI.
- **Anthropic** (16–17 Nov.): with `claude-sonnet-5-5`, the builder's bench created a character, and the player's bench talked four turns, integrated the conversation as a memory and exported it in both formats; on 17 November, a longer conversation in the player.

Not tried with a real key: OpenRouter, another OpenAI-compatible online service, and a local model. The group conversation and « Memories in pictures » in « Inner » mode were exercised with the demonstration provider and stubbed requests only. The default model names were checked on 15 and 16 November 2026; OpenRouter's default (`openai/gpt-4.1-mini`) is kept unchanged and not re-checked. Model names change often: you can always type another one in ⚙ Settings, and a refusal that names a replacement offers to use it. The builder (`builder/?bench`) and the player (`player/?bench`) have test benches that run the real paths with your key and give a report without it.

## Known limits

- **Merging in the builder**: two characters of the same name become one without a word (`cof merge` says it); the builder keeps one consent per file, so a second real person's consent is not written back (step 7 says so); two characters holding a byte-identical image give a file the validator refuses; « Open in the player » of a merged file refuses it entirely when one character is licensed.
- **One licence mark per file**: the format has no mark per character, so a file mixing an original and a licensed character treats both as licensed. `cof merge -o x.cof` writes a folder: pack it with `cof pack`.
- An image file that changes on disk, or is moved or deleted, after it was chosen in the builder fails the build: the page keeps a reference to the file, not its bytes (the failure is now said in a window).
- Generated characters are drafts to review, and the minor-signal detector is best-effort: the author remains responsible.
- A key kept with « remember on this device » can be read by every page of `yannsouetre.github.io` (and, opened from a file in Chrome, by any page opened from the disk).
- The automated tests run in Chromium; Firefox, Safari and iOS were not tried. On iPhone and iPad nothing warns before leaving the builder; building fails on a page served over `http://` on a local network; the advanced mode's drop zones cannot be used from the keyboard.
- The Spanish interface mixes « tú » and « usted »; the CLI's messages are in English only.
- Not yet read by a second reader: the export sentence saying that the random draw declared the character an adult, in English, German, Spanish, Japanese and Chinese, and the 1.2.3 status lines of the German, Spanish, Japanese and Chinese READMEs.
- Voices are descriptions only (no audio in the kit). ChatGPT, Claude and Gemini conversation imports, the online source, the professional profile and the « agent » type are not in this version.

## How to get it

- **The pages**, nothing to install: the [player](https://yannsouetre.github.io/cof/player/), the [builder](https://yannsouetre.github.io/cof/builder/), the [explorer](https://yannsouetre.github.io/cof/viewer/) and the [import page](https://yannsouetre.github.io/cof/import/).
- **The command line**: `pip install cof-cli==1.2.3`.
- **The flagship example**, Clara Mercier, is attached to this release as `clara-mercier.cof` (15.5 MB) and as a `.zip` holding it.
- **A small file for hosts and tests**, `clara-mercier-en-agent.cof` (5 237 208 bytes, md5 `d20d36a06c7d6d06ad29b1cf7ec182a2`), is attached too: the one-preset slice of Clara, made from the file above with `cof extract --preset en-agent` then `cof pack`. Its only preset, « Clara — AI agent (EN) », is the default one and carries a character card; it has 5 memories and 22 psyche nodes, and no child preset. It validates with cof-cli 1.2.2 and 1.2.3, with one expected warning (a backstage accessory that a memory names). Its licence and permissions are Clara's.

## Next

- **1.2.4 — « La galerie » — 20 December 2026 (27 at the latest)**: about thirty starter characters (CC BY 4.0; adults and non-humans only, no real person, no franchise, no intimate content), Clara at 5 000 memories, the follow-ups of the comments on RFC 0004 and 0005, the RFC « professional profile » published for comments, and what this release postponed (the online source, a consent per character when merging in the builder, the Spanish register).
- **1.3 — January 2027**: COF Pro.

## Credits

Design, specification and tools: Yann Souetre, with Claude.

## Cite

See `CITATION.cff`; this release is archived with a DOI on Zenodo.

## Licences

Code MIT; specification, documentation and examples CC BY 4.0; schemas and vocabularies CC0; the placeholder kit CC0 1.0.

Full history: `CHANGELOG.md`. Feedback: GitHub issues.
