# Le brouillon de personnage — contrat v0.1 (COF 1.2.3, outillage)

Un **brouillon** est ce qu'écrit un modèle de langage quand il invente un personnage pour COF : un seul objet JSON, plat et tolérant, qu'un outil transforme ensuite en vrai `.cof`. Les modes *Assisté* et *Automatique* du builder demandent un brouillon à un modèle, partie par partie ; `tools/shared/cofdraft.js` le vérifie, le normalise, applique les règles dures et le convertit. Le brouillon **ne fait pas partie** du format COF : seuls les outils qui le convertissent le lisent, et le `.cof` obtenu est un fichier ordinaire, écrit comme le builder écrit n'importe quel fichier.

- Schéma : [`tools/shared/cof-draft.schema.json`](../tools/shared/cof-draft.schema.json) (JSON Schema 2020-12). Il vit avec les outils, pas sous `schemas/`, qui ne contient que les versions du format (`schemas/1.0`, `1.1`, `1.2`).
- Code : [`tools/shared/cofdraft.js`](../tools/shared/cofdraft.js) — `validate`, `normalize`, `kitPick`, `toCof` et les demandes par étape (`STEPS`, `prompt`, `merge`) ; recopié dans le builder par `tools/shared/inline_builder.py`, chargeable dans Node.
- Ligne de commande : `cof draft build brouillon.json -o dossier/` (cof-cli, `cli/cof_cli/draft.py`, bibliothèque standard) écrit le même manifeste et les mêmes membres que `toCof` — sans images — dans un dossier que `cof validate` accepte ; `cli/tests/test_draft.py` vérifie, via Node, que Python et JavaScript donnent le même résultat.
- Exemples : [`tools/shared/drafts/`](../tools/shared/drafts/) — trois personnages fictifs originaux (Inès Marchand, humaine ; Pell, une chouette ; Quill, un agent logiciel), construits par le builder dans `tests/fixtures/drafts/*.cof`.

## 1. Forme

Tous les textes sont des chaînes simples dans la `language` du brouillon (le convertisseur les écrit `{"<langue>": "…"}`). Seuls `cof_draft`, `language` et `identity` (avec `name`, `fictional`, `morphology.class`) sont obligatoires.

| Partie | Champs | Devient |
|---|---|---|
| `identity` | `name`, `given_name`, `family_name`, `nickname`, `fictional`, `morphology {class, species}`, `gender`, `age {value, basis: canonical\|apparent}` ou `"adult"` (« adulte, sans âge précis », 1.2.3 : écrit comme le plancher adulte de 18 ans avec le marqueur `ageless_adult` — docs/IMPLEMENTING.md — et refusé, l'âge restant inconnu, quand le brouillon montre un indice de minorité : un `apparent_age` sous 18 ans, le public « mineur », ou le détecteur de texte, au mieux ; l'auteur reste responsable), `apparent_age`, `ip {original, franchise, based_on}`, `summary`, `tags`, `real_person_named` | `identities.id1`, copie racine, `tags.manual`, `tags.ip` ; l'âge va au preset par défaut (`age_override`) ; les images ne reçoivent qu'un âge apparent donné par le brouillon (`apparent_age`, ou un âge de base `apparent`) — jamais l'âge canonique (un personnage de 900 ans qui en paraît quatorze) ; sinon leur âge reste vide et les Contrôles du builder le demandent |
| `card` | `description`, `personality`, `scenario`, `first_mes`, `alternate_greetings[]`, `mes_example`, `tags[]` | une déclinaison de personnalité structurée (Character Card V3) ; `first_mes` est aussi la salutation du preset |
| `psyche[]` | `id`, `kind` (les onze sortes de la RFC 0004), `label`, `gist`, `strength` 0–100, `core`, `stability`, `risk`, `disclosure`, `visibility`, `since_age`, `valence` (position, goût), `about` (position : `"user"`, un nœud ou un libellé), `links[]`, `tags` | un `psyche-node.json` par nœud |
| `memories[]` | `id`, `kind` (`moment` \| `period`), `label`, `gist` (à la première personne), `when {age, date, from_age, to_age, label}`, `who[]`, `where`, `felt_then {value, pleasure, arousal}`, `salience`, `visibility`, `disclosure`, `links[]`, `tags` | un `memory.json` par nœud (RFC 0002) |
| `preset` | `label`, `style`, `language`, `content[]`, `scene`, `environment` | le preset par défaut, `tags.content` ; `environment` oriente le choix du décor du kit |
| `appearance` | `description`, `presentation`, `build`, `skin_tone`, `hair` | une déclinaison d'apparence de sorte `description` ; le prompt d'image, ou le choix du portrait du kit |
| `voice` | `description`, `gender_presentation`, `age_perceived`, `pitch`, `rate`, `timbre[]`, `accent`, `register` | une voix `described` sur la voix du kit la plus proche — **description seule, sans audio** |
| `rights` | les permissions de l'étape Droits du builder, `creator` | **les permissions sont ignorées** (builder comme `cof draft build`, et c'est dit) : `rights.permissions` part toujours des valeurs les plus restrictives, l'auteur les règle (étape Droits du builder, ou `manifest.json`). Seul `creator` est gardé (dans les modes assisté et automatique du builder, où aucun modèle ne l'écrit : l'auteur de l'étape Droits, sinon le nom que ce navigateur en a retenu) |
| `generated` | `provider`, `model`, `mode`, `date` | rempli par l'outil : `provenance.source`, `creator_notes` de la fiche |

Les identifiants sont ceux du modèle ; les liens disent `memories/<id>` ou `psyche/<id>`. Le convertisseur renumérote comme le builder (`ev`/`ep`, un préfixe par sorte de nœud) et refait chaque lien ; un lien vers rien est retiré, et c'est dit.

## 2. Validation en clair

`COFDRAFT.validate(brouillon, {lang})` renvoie `{ok, errors, warnings}` ; chaque entrée a un `path`, un `code` et un `msg` dans la langue de l'interface (six langues). Les erreurs rendent le brouillon inutilisable (pas un objet, pas de nom, `fictional` non booléen, morphologie inconnue, âge ou âge apparent non numérique — chiffres ASCII seulement : « 15 ans », « quinze », `[15]` ne sont pas des âges) ; les avertissements signalent ce que le convertisseur corrige ou laisse de côté.

## 3. Normalisation et règles dures (dans le code, quoi qu'ait écrit le modèle)

Au plus 60 souvenirs, 60 nœuds de psyché et 200 notes. Une note marquée `block` doit être corrigée par l'auteur : les Contrôles du builder refusent la construction, `cof draft build` n'écrit rien ; elle ne se lève jamais.

1. **Mineur** (le plus bas de `age` et `apparent_age` sous 18 ans, ou « mineur » choisi) : pas de drapeaux `nudity` / `sexual`, `allowSexualUsage: false`, et chaque chaîne du brouillon est lue — fiche, étiquettes, noms, surnom, résumé, espèce, lieux, personnes et moments des souvenirs, libellés et étiquettes de psyché, apparence, voix, nom et scène du preset, créateur : ce qui paraît sexuel est retiré (chaque retrait est dit), ce qui ne peut pas l'être (le nom…) est une note bloquante. La lecture (`COFDRAFT.sexualHits`) normalise d'abord le texte (NFKC, caractères invisibles et de format retirés, accents ôtés), puis le lit lettres espacées recollées, chiffres lus comme des lettres, lettres doublées simplifiées ; elle reconnaît racines et mots entiers en six langues, expressions et termes chinois / japonais. **C'est une aide, pas une garantie : l'auteur reste responsable**, et le builder le dit. Le kit n'a que des figures adultes : pas de portrait d'attente pour un mineur (ni pour le public « mineur »). Dans le builder, le personnage généré est relu en direct à l'étape Contrôles : tout passage possiblement sexuel d'un mineur est une erreur jusqu'à sa correction.
   Un **âge inconnu** (absent ou illisible) pour une forme humaine, avec un drapeau `nudity` / `sexual` ou un texte possiblement sexuel, est bloqué tant qu'un âge n'est pas donné. Un `age` écrit mais illisible compte comme inconnu, même si `apparent_age` est donné. Un âge apparent qu'aucune image ne porte devient l'`age_override` du preset (base `apparent`) quand il n'y a pas d'âge canonique ou qu'il est plus bas.
2. **Personne réelle** : `fictional` n'est jamais deviné — `true`, ou `false` / `"false"` / `0` ; toute autre valeur est floue (note bloquante ; le builder demande). Si le modèle signale `real_person_named` ou `fictional: false`, le builder **demande** si le personnage est cette personne. Si oui : `fictional: false`, `allowImpersonationOfRealPerson: false`, aucune image générée à sa ressemblance, et la fenêtre de consentement et les champs de l'étape Droits s'appliquent (sans consentement, pas de persona conversationnel — le player refuse).
3. **Personnage sous licence** : `ip.franchise` ou `ip.based_on` (ou « dérivé d'une œuvre », ou un `ip.original` flou) → le builder demande, puis `tags.ip.original: false` et `avatarPermission: onlyAuthor` tant que l'auteur n'a pas précisé les droits.

Tout le reste est permis, avec un avertissement (contenu adulte d'un personnage adulte, nœuds `dangerous` ou `inappropriate`, secrets). Une contradiction relie exactement deux nœuds par `conflicts` (sinon elle est laissée de côté) ; une `rule` est `core` par défaut.

## 4. Médias : le kit d'attente ou des images générées

`COFDRAFT.kitPick(brouillon, KIT, public)` choisit le portrait le plus proche du [kit de médias types](../kit/README.fr.md) (classe de morphologie, présentation, âge, mots de la description, style, palette selon le teint), un décor et une voix. Le builder lit les fichiers dans `../kit/` (GitHub Pages ou serveur local ; une page ouverte en `file://` ne peut pas les lire : elle le dit et n'ajoute pas d'image). Les images du kit sont déclarées `CC0-1.0`, *algorithmicMedia*, `labels: ["placeholder", "cof-kit:<id>"]` ; l'étape Contrôles dit « image d'attente du kit » pour chacune.

Avec « générer les images » coché et un fournisseur qui fait des images, la tête et le corps entier viennent de `COFAI.image` (habillé, non sexuel ; pour un mineur, adapté à l'âge), déclarés *trainedAlgorithmicMedia* ; le décor vient toujours du kit.

## 5. Conversion

`await COFDRAFT.toCof(brouillon, {media, voice, …})` renvoie `{manifest, files}` : le manifeste et les membres JSON qu'écrit le builder. Le builder les charge avec son propre chargeur (`loadManifest`) comme un **nouveau** personnage — tout reste modifiable en Mode avancé, et le build l'écrit comme n'importe quel fichier.

## 6. Les demandes (Assisté et Automatique)

Six étapes, une demande chacune : `identity` → `card` → `psyche` → `memories` → `preset` → `looks` (apparence et voix). Chaque demande commence par les règles dures, puis la langue et les choix de l'utilisateur, `STEP: <id>`, la forme JSON attendue (l'étape identité demande l'âge apparent), la description (délimitée comme une donnée : frontière aléatoire, chaque ligne préfixée), ce qui est déjà décidé et, pour « Régénérer », la proposition précédente (toutes deux en une ligne JSON, séparateurs de ligne et caractères bidi échappés) et la remarque de l'utilisateur (délimitée). *Assisté* montre chaque partie comme une carte modifiable (Accepter / Régénérer / Modifier / Passer — pas de « Passer » pour l'identité) et remplit les formulaires du builder à chaque acceptation ; *Automatique* enchaîne les six demandes avec une liste d'avancement, en essayant chaque réponse dans le convertisseur aussitôt, puis ouvre le builder sur l'étape Contrôles. Une réponse qui ne peut pas être appliquée ramène à son étape avec une erreur en clair, et « Réessayer » redemande au modèle. Les deux modes demandent confirmation avant de remplacer un personnage en cours.

## 7. Exemple complet

Voir [`tools/shared/drafts/ines-marchand.json`](../tools/shared/drafts/ines-marchand.json) et sa version commentée dans [la page anglaise](draft-contract.md#7-a-full-example) : Inès Marchand, restauratrice de meubles à Nantes, 34 ans, fictive et originale — neuf nœuds de psyché, quatre souvenirs, la fiche, l'apparence, la voix et les droits. Dans le builder, elle reçoit le portrait « féminine, mince » du kit (palette *ambre*), le décor studio et la voix « claire, médium, féminine » du kit avec sa propre description ; environ 22 Ko une fois construite.
