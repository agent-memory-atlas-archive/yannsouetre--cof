# Player extension points (audit, COF 1.2.3)

Status: audit only, 15 Nov. 2026. Nothing here changes the player's behaviour or the file format. Source: `tools/player/player.js`
(inlined into `player/index.html` by `tools/player/gen.py`). Purpose: know where a future participant that is not a character
(an agent of the 1.3 « Pro » line, a narrator, a tool) would have to plug in.

## Where the player assumes « every participant is a character with memories and a psyche »

| Place (function) | Assumption |
|---|---|
| `openCof` | Loads `memories` and `psyche` nodes into `P.cof`; a file without them gets empty maps (fine). |
| `identityView`, `speakerName`, `gateFor` | A participant is a preset whose owner is an identity; age, rights, consent and the hard rules are read per identity. |
| `selectionFor` → `COFSELECT.select` | The per-turn context is chosen from memories and psyche nodes only (budget, temperature, secrets, personal, explicit). |
| `attachWords`, `renderPanel` | The side panel shows « Psyche » and « Memories » for the selection. |
| `buildSystem` | The system prompt says « You are playing a character from a COF character file »; the block holds name, summary, descriptions, the compact selection, memory pictures, the group scene and the opening line. |
| `turnMedia`, `evokedMedia` | Pictures come from memories (« memories in pictures »). |
| `startGroup`, `groupSpeak` | Group members are presets; the next speaker is chosen among characters. |
| `openLived`, `proposeLived`, `writeLived` | « Intégrer en souvenir » writes new memory and psyche nodes into the participant's file. |
| `exportConv` (`transcriptMd`, `chatJsonl`) | Speakers are character names (SillyTavern `name` / `is_user`). |

## The per-turn context

Assembled in `replyTurn` (one character) and `groupSpeak` (a group): `selectionFor(text, pid)` → `turnMedia(sel, pid)` →
`buildSystem(sel, {pid, markers, inner})` → `chatHistory()` → `COFAI.complete`. Since 1.2.3 `buildSystem` builds the character block
from an **ordered list of named blocks** (`CONTEXT_BLOCKS`: `identity`, `description`, `selection`, `pictures`, `scene`, `opening`):
a new kind of participant adds or replaces a block instead of editing one long expression. The session rules (hard rules, consent,
secrets) stay outside the block and come first, whatever the blocks are.

## The participant kind

`participantKind(pid)` returns `"character"` for every participant today. An identity whose `type` the player does not know is
**read as a character**, with a neutral notice above the conversation (« type <x> not known to this player: read as a character »).
This is the one place to branch when another kind exists; nothing else reads `type`.

## Files without memories or psyche

A file with no memories and no psyche nodes plays normally: the selection is empty, the panel says so, the block has the name,
description and opening line only, and « Intégrer en souvenir » still works (it creates the first nodes). Tested by
`tests/player/extension_test.js`.
