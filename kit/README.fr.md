# Kit de médias types COF (1.2.3)

Des médias génériques, originaux, sous **CC0 1.0**, pour qu'un personnage COF soit *complet sans aucune API image* : portraits par morphologie et par style, décors, descriptions de voix. C'est ce que les modes assisté et automatique du builder utilisent (`kitPick` de `tools/shared/cofdraft.js` : morphologie, présentation, âge, style, palette ; le builder embarque un index compact et lit les fichiers dans `../kit/`), et ce que le player affiche quand un personnage n'a pas d'image à lui.

Tout est de l'**art vectoriel procédural généré par du code** (`gen_kit.py`, bibliothèque standard de Python) : ni modèle d'image, ni photographie, ni personne réelle, ni univers sous licence. Toutes les figures de forme humaine sont adultes, entièrement habillées, neutres ; les autres sont non humaines. Ce sont volontairement des substituts stylisés, que l'utilisateur remplacera par ses propres images.

## Contenu

| Dossier / fichier | Contenu |
|---|---|
| `portraits/<entrée>/head.<style>.<palette>.svg` | vue de face, tête et épaules (cadrage `bust`), 1024×1024, avec un fond (la vue des vignettes) |
| `portraits/<entrée>/body.<style>.<palette>.svg` | corps entier (cadrage `full`), fond transparent pour se poser sur un décor ; 1024×2048 pour les formes humaines, autres proportions pour animaux, créatures et agents abstraits (taille dans `index.json`) |
| `portraits/…/*.webp` | rendus WebP (512 px sur le grand côté) de la palette `slate`, tous styles |
| `environments/<id>.svg` / `.webp` | 10 décors 16:9 : studio, bureau, forêt, ville la nuit, salon chaleureux, couloir de vaisseau, plage au coucher du soleil, aurore abstraite, lac de montagne, café |
| `voices.json` | 8 **profils** de voix génériques au format du profil de voix COF — descriptions seulement |
| `index.json` | index lisible par machine : id, catégorie, vue, morphologie, style, palette, étiquettes, fichiers (chemin, type, octets, sha256, taille), licence, provenance |
| `preview.html` | galerie avec filtres, libellés français/anglais, clair/sombre |
| `example/ilan-merrow/` | un personnage fictif adulte construit uniquement avec le kit |

**Morphologie.** Une entrée par cas de `morphology.class` (SPEC § 0.3) : `human` (six : féminine mince / ronde, masculin fin / large, androgyne mince, aînée), `humanoid` (elfe, extraterrestre, androïde), `anthropomorphic-animal` (félin, canin), `quadruped` (chien, cheval), `avian` (chouette), `aquatic` (poisson), `mechanical` (robot, drone), `amorphous` (gelée), `other` (trois agents logiciels). **Styles** : `flat` (`cartoon`), `line` (`lineart`), `duotone` (`other:duotone`). **Palettes** : `slate` (mannequin gris neutre), `amber`, `ocean`, `plum` ; pour les formes humaines la palette fixe aussi le teint (neutre / clair / moyen / foncé), noté dans les étiquettes.

## Utilisation par un outil

1. Lire `index.json` ; filtrer `items` par `kind` (`face`, `body`, `environment`), `morphology.class`, `style.kit`, `palette`, `tags`.
2. Copier le fichier choisi dans le `.cof` et le déclarer comme asset avec les valeurs de l'item : `license: "CC0-1.0"`, `digitalSourceType` (`algorithmicMedia`, fait par du code), `sha256` et `bytes`, `role` `view` (avec `subject`, `angle`, `framing`) ou `environment`. La variante prend `kind` `face` / `body` / `environment` (`use: background`), le `style` de l'item et un `age` (l'`age_apparent` de l'entrée, adultes seulement). Provenance : `generated`, `ip.original: true`, aucune personne réelle. WebP pour embarquer, SVG pour du vectoriel : une carte de personnage (PNG, CHARX) demande une image matricielle. Seule la palette `slate` a des rendus WebP dans le kit (taille) ; le builder rastérise dans la page un portrait d'une autre palette, comme `gen_kit.py --render` (512 px sur le grand côté, qualité 0,82) : chaque fichier qu'il écrit porte des portraits WebP.
3. Voix : une entrée de `voices.json` devient une variante de voix de type `described`, dont le `profile.json` reprend `canonical`, `speech_style`, `emotion_range` (et `samples` vide).

`example/ilan-merrow/` montre le résultat (`python3 kit/example/make_example.py` le reconstruit). Pour le vérifier, **empaqueter une copie** (`cof pack` réécrit le dossier qu'il empaquette) : `cp -r kit/example/ilan-merrow /tmp/ilan && python3 -m cof_cli.cli pack /tmp/ilan && python3 -m cof_cli.cli validate /tmp/ilan.cof`. Il n'est pas sous `spec/examples/`, dont aucun README ne fixe de convention pour de nouveaux exemples.

## Voix : des descriptions, pas de l'audio

Aucune synthèse vocale n'est disponible hors ligne, et un faux fichier audio serait malhonnête. `voices.json` ne contient donc que des **profils** (`rendered: false`, aucun échantillon, aucun fichier audio dans le kit), chacun avec un `sample_text` en anglais et en français. Faites-les rendre par votre propre synthèse vocale, puis ajoutez le résultat comme échantillon de voix de votre personnage.

## Licence

**CC0 1.0 Universelle** — dédicace au domaine public, <https://creativecommons.org/publicdomain/zero/1.0/>. Utiliser, modifier, redistribuer sans demander ni citer. La licence figure dans chaque SVG (`<metadata>`) et dans chaque item de `index.json`. Les textes du personnage d'exemple sont sous CC BY 4.0 (Yann Souetre), ses images sous CC0.

## Régénérer

```bash
python3 kit/gen_kit.py            # SVG, voices.json, index.json, preview.html — reproductible à l'octet
python3 kit/gen_kit.py --render   # refait aussi les WebP (Playwright Python + Chromium)
python3 -m pytest -q tests/kit/kit_test.py
```

Les SVG sont reproductibles ; les WebP dépendent de l'encodeur du navigateur, d'où le hash des fichiers réellement livrés dans `index.json`.
