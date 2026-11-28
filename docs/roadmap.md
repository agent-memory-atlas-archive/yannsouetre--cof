# Révision du 12 novembre 2026 — la 1.2.2 s'étoffe ; deux idées pour 2027 : le type « agent » et l'usage « backup »

*Ajouts à la révision du 11 novembre (le calendrier ne change pas).*

- **Dans la 1.2.2 (15 novembre)** : la page **`compare/`** (« What fits in the file? » : COF face à Character Card V2 et V3 / `.charx`, au Markdown des agents, à Letta Agent File, à MacPaw Portable Memory et à VRM, ce que COF ne fait pas compris), la **page d'accueil refaite** (même gabarit que les pages article, six langues, les deux films de la 1.2.2), deux boutons de plus dans les README. Les deux pages sont générées (`tools/announce/build_compare_pages.py`, `build_home_pages.py`) depuis des textes par langue.
- **Type « agent »** (idée de Yann, 12 nov.) — à traiter dans la **RFC « profil pro »** (publiée avec la 1.2.4) et outillé en **1.3** : un champ optionnel qui déclare qu'une identité est un agent (`identities.<id>.type`, défaut « personnage ») ; la **complétude calculée par type** (pour un agent, la personnalité, la psyché, les skills, la mémoire, les presets et les droits comptent ; la 3D et le mouvement non) ; un **seul builder et un seul explorateur** avec un sélecteur de type qui réordonne les étapes ; une psyché proposée avec les types de nœuds utiles à un agent (valeurs, règles, positions) ; des presets par rôle, langue ou client ; un **en-tête de skill** déclaré (nom, version, signature, outils requis, permissions) dont les personnages profitent aussi. Le type (ce qu'est l'identité) et le profil « pro » (sous quelles règles elle circule) restent **deux axes distincts**. Pas d'extension `.aof`, pas de format général `.gof` : le type vit dans le manifeste, et COF garde un sujet précis.
- **Usage « backup »** (idée de Yann, 12 nov.) — sauvegarder et migrer ce qu'un utilisateur a vécu avec une plateforme IA (conversations, pièces jointes, mémoires, skills). Plutôt qu'un troisième type, une **origine déclarée** et un **profil « backup »** aux règles de confidentialité strictes, dans le cadre de la RFC 0006 (import de plateformes). Points durs : à qui appartiennent les souvenirs (ce que l'agent sait de son utilisateur, toujours personnel), le **chiffrement de tout le fichier depuis l'extérieur** (la règle « rien de chiffré à l'intérieur » reste), la taille (ligne de commande, puis builder de bureau). Convertisseurs déterministes par plateforme d'abord ; l'IA seulement pour **proposer** des souvenirs. Étape peu coûteuse possible avant : `cof import` des exports ChatGPT et Claude, sur le modèle de Character.AI. RFC « backup » au **T1 2027**, après Pro.
- **À surveiller** : une désignation de ChatGPT comme contrôleur d'accès au titre du DMA (jugée « possible » par la Commission le 30 juillet 2026 ; elle imposerait la portabilité des données de l'utilisateur) — elle accélérerait l'usage « backup » ; le Digital Fairness Act proposé le 11 novembre 2026 (abonnements, interfaces trompeuses ; rien sur la portabilité) ; le Digital Choice Act californien (portabilité des historiques de conversation IA) ; les travaux de la Data Transfer Initiative, premier interlocuteur pour cet usage.
- **past.dev** : après le courriel du 11 et l'issue #1, un second courriel le 16 novembre propose une complémentarité (leur service garde et rappelle la mémoire en direct ; un `.cof` la transporte) ; l'adaptateur reste conditionné à un endpoint de listage.

# Révision du 11 novembre 2026 — après la 1.2.2 : le player, la galerie, Pro

*Décidé avec Yann le 11 novembre, au soir du « go » de la 1.2.2 (publication le 15). Règle de numérotation rappelée : le numéro mineur est celui du **format** (`cof: "1.2"`) ; une sortie sans changement de format est un correctif (1.2.x). Les estimations sont en jours de développement ; les dates sont des dimanches, avec un gel du code le jeudi précédent pour la chasse aux bugs et le rejeu du carnet.*

| Version | Date | Contenu |
|---|---|---|
| **1.2.3 — « Le player »** (outils seulement) | ✅ publiée le dim. 22 nov. 2026 (gel ven. 20 ; avancée du 29 au 22 nov. le 14 nov.) | le **player COF** (conversation avec votre fournisseur et votre clé, ou la démonstration hors ligne ; « ce qu'elle a en tête », souvenirs en images, « Illustrer », conversation de groupe, « Intégrer en souvenir », export et reprise d'une conversation) · la **sélection pondérée** (`IMPLEMENTING.md` § 7 quater, `cof select` = `cofselect.js`) · la **couche d'API dans le navigateur** partagée par le player et le builder (⚙ Paramétrage, une clé par fournisseur, journal technique, bancs d'essai) · le builder : l'écran **« Nouveau personnage »** (Simple, Guidé, Avancé ; Aléatoire, D'après un texte ou un fichier), le **mode guidé**, les **quatre types de création** et leurs niveaux, le contrat « brouillon », le kit CC0, la lecture des `.charx` · H5-09 (les exports carte, PNG et `.charx` portent la psyché ; `cof export --format charx`), H5-10, H5-11 · les **règles dures appliquées de la même façon par tous les outils** (mineurs, consentement des personnes réelles, convention des personnages sous licence) et la revue de sécurité du 18 nov. · la **fusion de personnages** réparée (builder et `cof merge`) · 437 corrections de textes · `IMPLEMENTING.md` refait pour le format 1.2. Notes : `docs/release-notes-1.2.3.md`. |
| **1.2.4 — « La galerie »** | dim. 20 déc. 2026, au plus tard dim. 27 | une trentaine de personnages d'amorçage CC BY 4.0 (adultes ou non humains seulement ; pas de personne réelle, pas de franchise, pas de contenu intime ; lots de dix, revue humaine à chaque lot), produits par le pipeline sur le PC de Yann **dans une conversation dédiée** · la page `gallery/` et son index (vignette, licence, lien ; fichiers hébergés en release GitHub ou sur le Space HF) · Clara à 5 000 souvenirs avec bifurcations par preset (même conversation) · les suites des commentaires des RFC 0004 et 0005 (clos le 22 nov.) · reporté de la 1.2.3 : la case « D'après une source en ligne » du builder, la disposition du paramétrage du builder alignée sur celle du player, l'espagnol au tutoiement, et pour la fusion dans le builder un consentement par personnage et les réunions de personnages dites · la **RFC « profil pro » publiée pour commentaires** (quatre semaines, fêtes comprises) — son écriture commence « en douceur » en décembre, sans contrainte, en parallèle de la galerie. |
| **1.3 — « Pro »** | dim. 17 janv. 2027, au plus tard dim. 31 | COF Pro : le profil professionnel dans le format (interdits, exigés, ajoutés : fiche de poste, connaissances, skills signées, outils requis, politique de données, mention « IA ») **et le type « agent »** (champ déclaré, complétude par type, sélecteur de type dans le builder et l'explorateur, en-tête de skill — révision du 12 nov.), le builder en mode pro, un exemple « agent d'entreprise », un style graphique propre · `until` sur les relations · la date de référence du canon · les langues parlées. |
| **1.4** | dim. 14 févr. 2027, au plus tard dim. 28 | le reste de la chasse 1.2 (H4-06 entrées non listées, H4-13 performances à 10 000 souvenirs, constats reportés) · les **vues tuiles et table** dans l'explorateur et le builder (fenêtre surgissante, table des indicateurs triable) · le récap vidéo régénéré d'une seule source · la visionneuse 3D, l'historique du builder · la **frise par date** (sélecteur d'axe par âge / par date dans l'explorateur) et les contrôles de cohérence âge / date · les exports JSON et CHARX depuis le builder. |
| T1 2027 | à caler | le serveur MCP « cof » et la skill de création portable (contrat `cof-draft`, packer-validateur d'un seul fichier) · l'écosystème : extension SillyTavern, add-on Blender, nœud « .cof → références H3 / LTX », builder de bureau (Tauri) quand le navigateur ne suffit plus · thumbnailers par OS et plafonds de taille · le pilote Pro (AFCI) · la **RFC « backup »** et `cof import` des exports ChatGPT, Claude et Gemini (révision du 12 nov.) · un adaptateur past.dev si leur réponse à l'issue #1 est positive (export des souvenirs datés d'abord, retour ensuite). |
| 2027, plus tard | selon la traction | la **certification des fichiers** (attestation sur l'empreinte du manifeste canonique : intime, nudité, consentement ; après l'index d'empreintes) · **COF-Vector v1** et la normalisation (code vectoriel avec des spécialistes ; MSF, VRM Consortium). |

# Révision du 8 novembre 2026 — la 1.2 est publiée, avant la version professionnelle

- ✅ **1.2 publiée le 8 novembre 2026** (release [v1.2.0](https://github.com/yannsouetre/cof/releases/tag/v1.2.0), cof-cli 1.2.0 sur PyPI, ComfyUI-COF 0.7.0 au registre Comfy, DOI 10.5281/zenodo.24051451) : la psyché en graphe (RFC 0004, avec conscience de soi, valence et fin d'un nœud, illustrations des nœuds), les personnes, lieux et objets partagés par les souvenirs et la psyché (RFC 0005), le convertisseur personnalité ↔ psyché (carte, passerelle IA ou proposition collée, listes 1.0, signe astrologique, type Myers-Briggs, ennéagramme, Big Five — toujours une proposition à relire), l'âge déclaré qui borne la vie d'un preset ; explorateur 1.2.0 (onglet Psyché, curseur de temps, lecture, pas à pas), builder 0.14.0 (étape Psyché), cof-cli 1.2.0, ComfyUI-COF 0.7.0 (nœud COF Psyche). Notes de version : `docs/release-notes-1.2.0.md`. RFC 0004 et 0005 ouvertes aux commentaires avec la 1.2.
- **Ensuite** (inchangé) : personnages de démonstration profonds (Clara à 5 000 souvenirs, bifurcations par preset) ; sélection pondérée (softmax) ; frise par date et contrôles de cohérence (1.1.2).
- **Avant la version professionnelle** :
  - **la skill de création mise à jour et rendue portable** : un contrat « brouillon » en JSON pur que le builder et `cof-cli` transforment en `.cof`, plus un kit (schémas, exemples, un packer-validateur Python d'un seul fichier) utilisable par n'importe quel LLM ;
  - **le builder en modes automatique et assisté** : un kit de départ fictif sous licence libre, des API LLM et image, des exports JSON et CHARX ; ✅ fait sur la branche 1.2.3 (13 nov.) : création assistée et automatique dans la fenêtre d'accueil, le contrat « brouillon » 0.1 (`docs/draft-contract.md`, `tools/shared/cofdraft.js`), le kit CC0 comme images d'attente, « Ouvrir dans le player » ; et `cof draft build` dans `cof-cli` (même résultat que le builder, sans images) ;
  - **un player COF** : une page autonome qui fait vivre le personnage avec la clé de l'utilisateur et lui rend un `.cof` augmenté de ce qui a été vécu ✅ publié en 1.2.3 (22 nov.).
- ✅ **COF 1.2.1 — publiée le 8 novembre 2026** (release [v1.2.1](https://github.com/yannsouetre/cof/releases/tag/v1.2.1), cof-cli 1.2.1 sur PyPI, DOI 10.5281/zenodo.24055335) : l'import Character.AI (`cof import`, la page `import/`, l'explorateur version Character.AI `viewer/character-ai/`, le builder 0.14.1, l'explorateur 1.2.1 ; RFC 0006, commentaires jusqu'au 22 novembre).
- ✅ **COF 1.2.2 — publiée le 15 novembre 2026** (release [v1.2.2](https://github.com/yannsouetre/cof/releases/tag/v1.2.2), cof-cli 1.2.2 sur PyPI, ComfyUI-COF 0.7.1 au registre Comfy, DOI 10.5281/zenodo.24243775 ; outillage seulement, aucun changement de format) : **builder 0.14.2** — conservation générique de tout ce que le builder ne modélise pas à l'aller-retour (décision D-H4, constats H3-08 à H3-14 clos ; le « Known issue » des notes 1.2.0 est levé) et **vue en tuiles** sur toutes les listes (☰ / ▦, adaptative à la largeur, choix mémorisé, aucun changement fonctionnel — la fenêtre surgissante et la vue table restent en 1.3, ci-dessous) ; **explorateur 1.2.2** — le **point gris « sans date »** par période dans la frise, frise redimensionnable (décision du 8 novembre relayée par la conversation Import, dessin revu le 10 : un souvenir sans date rattaché à une période n'est plus dessiné au début de celle-ci ni dans « s.d. ») et les **cartes de partage** de builder/ et viewer/ (demande de la conversation Communication, builder en `lang="en"`) ; **cof-cli 1.2.2 — hôtes d'agents** : `AGENTS.md` dans l'export agent, `export --format hermes` (profil Hermes Agent), `memory add --from-agent` (les notes d'un espace OpenClaw ou d'un profil Hermes reviennent dans le `.cof` en souvenirs vécus, personnels) — la boucle « un personnage, deux maisons, une seule mémoire » tournée en film de démonstration (8–9 novembre) ; **ComfyUI-COF 0.7.1** (le nœud Mémoires compte les souvenirs personnels laissés de côté).
- ✅ **COF 1.2.3 « Le player » — publiée le 22 novembre 2026** (release [v1.2.3](https://github.com/yannsouetre/cof/releases/tag/v1.2.3), cof-cli 1.2.3 sur PyPI, DOI 10.5281/zenodo.24438238 ; outillage seulement, aucun changement de format) : le player, l'écran « Nouveau personnage » et le mode guidé du builder, les quatre types de création, les règles dures appliquées par tous les outils, la fusion de personnages réparée — le détail dans la ligne 1.2.3 du tableau de la révision du 11 novembre et dans `docs/release-notes-1.2.3.md`.
- ✅ **COF 1.2.3.1 — mise à jour de la 1.2.3, publiée le 28 novembre 2026** (release [v1.2.3.1](https://github.com/yannsouetre/cof/releases/tag/v1.2.3.1), cof-cli 1.2.3.1 sur PyPI, DOI 10.5281/zenodo.24624871) (outillage seulement, aucun changement de format ; une mise à jour, sans annonce publique) : les corrections signalées par le premier utilisateur engagé — le builder dans la langue du navigateur, les conversations importées rattachées au bon personnage, la suppression d'un preset visible, `cof pack` sans `.git`, aucun âge plafonné en ligne de commande, l'import de carte corrigé —, le validateur (un visage sans âge hors preset refusé, dans `cof validate` et dans le builder), et un player plus sobre (colonne repliée, un souvenir par conversation, icônes, bouton « 🏠 Accueil », remarques discrètes, en-tête sur une ligne) ; notes : `docs/release-notes-1.2.3.1.md`.
- **1.3 — suites de la chasse aux bugs du 5 novembre** (`docs/hunt-1.2.md`, 33 constats reportés) : ✅ H5-09 (et la ligne « works with »), H5-10 et H5-11 faits en 1.2.3 ; en tête, **H5-09** — l'export carte / PNG (SillyTavern) transporte la psyché (rendue en texte dans la description). **Quand H5-09 est réglé, mettre à jour la dernière ligne (« works with ») du tableau « A text personality, or a psyche? » de la page d'annonce `psyche/index.html`** (source : `TXT_ROWS` dans `tools/announce/build_psyche_pages.py`). Puis : nœud « règle » protégé contre l'injection (H5-10), secret traité pareil pour souvenirs et psyché (H5-11), entrées non listées refusées (H4-06), performances à 10 000 souvenirs (H4-13).
- **1.3 — le récap vidéo régénéré d'une seule source** (constat du 7 novembre) : le chapitre « souvenirs » du récap 60 s n'existe que dans le rendu 1.1 en ligne (`docs/media/cof-clip.mp4`), pas dans `clip/` ; la 1.2 a donc été montée par découpe de ce rendu (coupe à 55,0 s, fondu 0,45 s vers la couleur de scène). Rapatrier ce chapitre dans `clip/index.html` / `clip/vertical.html` (et sa recette dans `clip/README.md`) pour que `clip/render.py` produise le récap complet sans découpe d'un ancien fichier.
- **1.3 — vues tuiles et table** (demande de Yann, 7 novembre ; la vue tuiles du builder est livrée en 1.2.2, le reste suit), builder et explorateur, pour les sections déclinaisons, souvenirs, psyché et presets : (1) la **vue tuiles dans l'explorateur**, et dans le builder une tuile qui s'ouvre en fenêtre surgissante aux mêmes dimensions et au même agencement que la fiche de la vue liste, avec un ascenseur sur le côté et une croix de fermeture en haut à droite ; (2) une **vue table des paramètres**, ouverte par une toute petite icône, qui n'affiche que les noms et les indicateurs (âge, force, importance, nombre de médias, étiquettes…) pour comparer et trier vite — tri par colonne, filtre, et une loupe par ligne qui mène à la vraie fiche en vue liste. La vue liste reste la vue par défaut ; le choix de vue est mémorisé par section (réglage d'affichage, jamais un filtre du fichier).
- **Builder de bureau** (Tauri / Rust) quand le navigateur ne suffit plus.

# Révision du 25 octobre 2026 — COF 1.1 (souvenirs, cast), puis 1.2 (psyché)

> **COF 1.1.0 publiée le 30 octobre 2026** — release [v1.1.0](https://github.com/yannsouetre/cof/releases/tag/v1.1.0), cof-cli 1.1.0 sur PyPI, ComfyUI-COF 0.6.0 (registre Comfy), DOI 10.5281/zenodo.23805416. RFC 0002 et 0003 ouvertes aux commentaires jusqu'au 14 novembre 2026. **1.1.1 publiée le 2 novembre 2026** (outils seulement, aucun changement de format) : le graphe des souvenirs à l'échelle d'une vie, des pages dans toutes les listes, le builder ouvre 5 000 souvenirs en quelques secondes — release [v1.1.1](https://github.com/yannsouetre/cof/releases/tag/v1.1.1) (fichiers de stress en pièces jointes), cof-cli 1.1.1 sur PyPI, DOI 10.5281/zenodo.23879507, `docs/release-notes-1.1.1.md`.

*Rédigée sur la branche de travail de la 1.1 ; publiée avec elle.*

**Ce que la 1.1 ajoute** (règle 1.x : seulement de l'optionnel ; tout fichier 1.0 reste valide, tout lecteur 1.0 lit un fichier 1.1 — la catégorie nouvelle lui apparaît comme une bibliothèque, avec un avertissement, depuis cof-cli 1.0.1 et builder 0.11.8) :
- **RFC 0002 — souvenirs** (`rfcs/0002-memories.md`) : une catégorie `memories` de nœuds `moment` / `période` (gist par langue, quand / où / avec qui, ressentis, clarté, importance, liens typés, trois axes origine / visibilité / confidence), les médias partagés par `media_from`, les règles d'âge et de personne réelle héritées de la 1.0, deux purges (`--all-audiences`, souvenirs personnels), le chemin d'écriture pour les hôtes (`cof memory add`) et `COF.md`, la note par laquelle chaque fichier se décrit. Clara (exemple 10) porte 16 souvenirs et 31 médias.
- **RFC 0003 — genre, archétype, rôle, relations** (`rfcs/0003-identity-gender-archetype-relations.md`) : `gender` sur l'identité (jamais obligatoire), prénom / nom / surnoms, `identity_override` par preset, archétype (les douze de Mark & Pearson, ou libre) et rôle narratif dans `psyche.json`, relations entre personnages d'un même fichier (déclarées d'un côté, inverses calculées), prompts par défaut d'un preset (scène, première réplique — propres au preset, pas hérités).
- **Outils** : cof-cli 1.1 (validation, export agent, extraction, `memory add`, 61 tests), builder 0.13.0 (étape Souvenirs, fiches personnage et presets enrichies, tableau du build, purges, six langues), explorateur 1.1 (frise et graphe, onglets LoRA / 3D, fiche détaillée 🔍), ComfyUI-COF 0.6.0 (nœud COF Memories, genre et scène dans le prompt). `docs/IMPLEMENTING.md` § 7 bis résume la 1.1 pour qui implémente ; `docs/design-decisions.md` dit pourquoi le format est ainsi.

**Ensuite — 1.2** (✅ la psyché en graphe et la conversion des listes sont faites dans la 1.2, voir la révision du 4 novembre ; restent à faire : la visionneuse 3D, l'enregistrement automatique et l'historique du builder, `until` sur les relations, la date de référence du canon, les langues parlées) : **RFC 0004, la psyché en graphe** (`rfcs/0004-psyche-graph.md`) : valeurs, croyances, désirs, besoins, peurs, blessures, positions, goûts, habitudes et contradictions assumées, en nœuds reliés aux souvenirs (`because`) — ce qui donne aux souvenirs leur sens et à la fiche sa profondeur ; la catégorie `personality` garde son nom et la voix ; les listes « objectifs / peurs / valeurs » de la carte deviennent des nœuds à l'ouverture d'un fichier. Dans la foulée : la visionneuse 3D de l'explorateur (GLB / VRM, avec un plafond de taille), l'enregistrement automatique et l'historique du builder si l'adoption le justifie, `until` sur les relations, une date de référence du canon, les langues parlées. Le reste de la feuille de route (thumbnailers, plafonds de taille, scènes à plusieurs, certification) est inchangé.

---

# Points à trancher par Yann (gel du 14 oct.)

La structure 1.0 est **gelée le 14 octobre** (1.0.0rc3) après une relecture à l'aveugle par un autre modèle : 45 remarques, dont 5 bloquantes (toutes sur l'âge), toutes traitées — suivi dans `docs/reviews/2026-10-14-blind-review.md`. Après le gel, seules des corrections sont admises ; ce qui suit est réversible jusqu'à samedi, puis seulement en 2.0 pour ce qui durcit une règle (un validateur 1.x plus strict rendrait invalides des fichiers 1.0 valides).

| # | Question | Ce qui est fait | Recommandation |
|---|---|---|---|
| 1 | Personne réelle : les portées de consentement manquantes sont-elles des erreurs ou des avertissements ? | Erreur pour `intimate`, pour les mémoires et pour le clonage de voix ; avertissement pour l'image (`likeness-image`), la 3D, la voix, le mouvement et l'entraînement. | ✅ **Tranché (14 oct.) : avertissements conservés** — usage personnel, caricature de personnes publiques, etc. ne doivent pas être bloqués. À faire (1.0.x, builder) : une fenêtre qui **recommande** le consentement quand une personne réelle est déclarée, sans l'imposer. |
| 2 | Les clips de mouvement et les squelettes OpenPose restent-ils *toujours* neutres ? | ✅ **Tranché (14 oct.)** : OpenPose reste toujours neutre ; les clips passent au **choix de l'auteur, neutres par défaut** (fait : spec, CLI, builder, skill). | — |
| 1 bis | Une personne réelle **sans aucun** consentement est-elle possible ? | ✅ **Tranché (14 oct.)** : oui — avertissement, jamais un blocage. L'usage personnel ou la satire d'une personnalité publique restent possibles dans le respect des réglementations locales ; personne privée : consentement requis sur le principe ; partage public et surtout vente : consentement vivement recommandé. Le créateur est responsable (« nul n'est censé ignorer la loi ») ; le format ne remplace pas la loi. **Deux règles restent dures** : les mineurs, et le contenu intime d'une personne réelle sans son consentement explicite (portée `intimate`). Fait : spec § 9.2, CLI, builder 0.11.5 (fenêtre d'avertissement), nœuds ComfyUI, corpus de test. | Pour 1.1 : un champ optionnel `public_figure` permettrait d'adapter l'avertissement (personnalité publique / personne privée). |
| 1 ter | Nudité sans parties génitales et contenu intime : même règle ? | ✅ **Tranché (14 oct.)** : non. `intimate` = parties génitales visibles ou acte sexuel, seul endroit autorisé. La nudité sans parties génitales est possible ailleurs, déclarée par `nudity: true` et confirmée par l'auteur ; **jamais sous 18 ans** ; personne réelle (publique ou privée) : consentement explicite obligatoire (la satire n'en demande pas, la nudité si). Contrôle IA intransigeant sur les parties génitales et les mineurs, souple (confirmation) sur la nudité. | — |
| 3 | Un preset est désormais **obligatoire** (le « preset implicite » n'était pas déterministe). | Fait ; `cof migrate` ajoute `default`. Tous les outils en écrivaient déjà un. | Garder. |
| 4 | Étiquettes automatiques d'âge (`child`, `teen`…) pour un robot ou un être non humain. | ✅ **Tranché (14 oct.)** : seulement pour les formes humaines (`human`, `humanoid`, `anthropomorphic-animal`). Fait : CLI, builder, exemple 05 ; les règles de sécurité sur l'âge, elles, restent valables pour toutes les classes. | — |
| 5 | Empreintes des sous-fichiers JSON (aujourd'hui seulement le CRC du ZIP). | Documenté. | Ajouter en 1.1 un index optionnel `subfiles` (chemin → sha256) — additif. |
| 6 | Nom du champ `age_override`. | Gardé, défini (« l'âge que le preset déclare pour lui-même »). | Garder : renommer coûterait une migration pour un gain de lisibilité faible. |

# Révision du 13 octobre 2026 — stratégie d'adoption et objectifs de réussite

**Principe** : le but est l'**adoption**, pas la monétisation. Un format gagne s'il est **neutre** (aucun acteur, pas même son auteur, n'en tire un avantage exclusif), **utile dès le premier jour** (il s'ouvre dans des outils réels) et s'il y a **des personnages à ouvrir**. Tout ce qui suit sert ces trois conditions.

## Les leviers, par ordre d'impact

1. **Des personnages prêts à l'emploi (phase 1, novembre)** — 30 personnages d'amorçage sous CC BY 4.0, produits par un **pipeline de génération** qui tourne sur le PC de Yann : fiche → prompts → images de référence et vues cohérentes (API Gemini, clé de Yann en variable d'environnement, jamais dans une conversation ni une skill) → voix éventuelles → `cof pack` → `cof validate` → **revue humaine** (cohérence, droits). Variété : styles (photo, manga, 3D…), morphologies (humains adultes, non-humains, robots), usages (compagnon, agent, personnage de jeu), FR + EN. **Uniquement des adultes et des non-humains** dans la galerie d'amorçage : pas de version enfant, pas de personne réelle, pas de franchise, pas de contenu intime — c'est la vitrine, elle doit passer tous les filtres (cf. le refus de Gemini du 12 octobre). Conditions d'utilisation de l'API d'images à vérifier avant publication.
2. **Des endroits où le format se consomme (phase 1)** — explorateur web en lecture seule (`/viewer/` sur GitHub Pages, démonstration du lecteur avancé : preset, photo principale, tenues proposées, voix, droits) ; extension **SillyTavern** ; nœud **ComfyUI** ; export agents (`cof export --agent`) ; puis add-on Blender. Chaque intégration est un PR chez l'autre, pas un service chez nous.
3. **Une galerie ouverte (phase 1 → 2)** — un **catalogue**, pas un magasin : un index public (JSON + page web) où chacun liste ses `.cof` par PR, **hébergés chez lui** (release GitHub, Hugging Face, site perso). Chaque entrée passe `cof validate` en CI (âge, droits, consentement, contenu signalé) ; déclaration de droits obligatoire ; modèle d'issue « signalement / retrait » traité sous 72 h. Le dépôt n'héberge que les personnages du projet, ce qui limite les obligations d'hébergeur. Exclus : personnes réelles sans consentement, franchises sans licence, contenu intime.
4. **Un magasin, plus tard (phase 3, seulement si la demande existe)** — d'abord via des plateformes qui gèrent déjà paiement, TVA et vérification des vendeurs (itch.io, Gumroad) ; un magasin propre seulement s'il sert l'adoption. Dans tous les cas, la spec reste neutre : l'API du catalogue est ouverte, d'autres galeries et magasins sont bienvenus, le badge « COF-compatible » est gratuit.

## Autonomie : ce que Claude tient seul, ce qui reste à Yann

| Claude (tâches planifiées, dès la phase 2) | Validé par Yann |
|---|---|
| tri des issues et réponses proposées ; tests, correctifs, mises à jour de la doc et du CHANGELOG ; préparation des versions ; CI de la galerie ; **rapport hebdomadaire** (lundi) : étoiles, forks, téléchargements, trafic, intégrations repérées, écart aux objectifs ; veille (nouveaux formats, plateformes, régulation) ; brouillons des posts | toute prise de parole publique en son nom (HN, Reddit, réseaux) ; décisions de modération et de droits (personnes réelles, âge, franchises) ; tout ce qui touche à l'argent |

## Objectifs de réussite (à recalibrer après Show HN)

| Indicateur | 31 oct. 2026 | fin nov. 2026 | fin mars 2027 | fin 2027 |
|---|---|---|---|---|
| Étoiles GitHub | 300 | 800 | 2 000 | 5 000 |
| Personnages dans la galerie (dont tiers) | 10 | 30 (5) | 150 (100) | 1 000 (900) |
| Outils tiers qui lisent ou écrivent `.cof` | 1 | 3 | 6 | 12 |
| Plateformes qui **exportent** en `.cof` | 0 | 0 | 1 | 3 |
| Contributeurs externes | 1 | 10 | 25 | 50 |
| Visiteurs uniques / mois (site, builder, explorateur) | 2 000 | 5 000 | 15 000 | 50 000 |

**Questions ouvertes pour une version ultérieure** (sans casser les fichiers 1.0) :
- *Intime neutre* — permettre qu'une même image intime serve à plusieurs personnages **fictifs et originaux** (jamais une personne réelle ; une franchise seulement si ses droits l'autorisent explicitement ; jamais dans un preset de moins de 18 ans, règle déjà en place). En 1.0, l'intime reste « jamais neutre » : rien n'empêche un personnage fictif d'avoir son propre élément intime, quel qu'il soit ; seul le **partage du même fichier** entre deux personnages est fermé. À rouvrir collectivement, par RFC.
- *Auteurs sans environnement d'exécution* — un assistant de chat sans exécution de code (Gemini web, test du 13 oct.) ne peut pas produire un `.cof` ; la skill le renvoie au builder. Piste : un « patch » JSON qu'un assistant rédige et que le builder applique.
- *Latents de concept neutres* — une référence pré-encodée en mode `pooled` (une ambiance, un éclairage, un style) ne porte pas forcément de ressemblance ; en 1.0 tout `identity_weights` reste « jamais neutre ». À rouvrir si des auteurs le demandent.

**Veille concurrentielle — RefMods (13 octobre)** : `ComfyUI-MiniMaxH3Mod` (Luisacaotica) et `ComfyUI-H3RefModPicker` (FranckyB) encodent des images / vidéos de référence en latents `.safetensors` pour **MiniMax H3**, sans entraînement ; une bibliothèque Hugging Face en propose des centaines, dont des personnes publiques sans mécanisme de consentement. Même besoin (une identité réutilisable), autre couche : un cache lié à un modèle, sans personnalité, droits, âge ni presets. **Le terme « RefMod » est lié à MiniMax H3 ; la technique (références pré-encodées) est durable.** Décisions :
- **Format (fait, rc2)** : `identity_weights` `kind: reference-latent` générique + `encoding` (`method`, `mode`, `pool`, `frames`, `resolution`, `sources`) ; le `.cof` garde les **sources**, le latent n'est qu'un cache ré-encodable pour le modèle suivant. Contrôle d'en-tête de tout `.safetensors` (fichier tronqué, pickle renommé refusés).
- **Phase 1, en premier** : le nœud **ComfyUI « COF Loader »** — pour un preset : images de référence, LoRA, RefMods présents (avec intensité), une sortie par personnage pour les scènes à plusieurs ; puis curseur entre deux presets (idée « Axis », p. ex. âges) et sélecteur à vignettes.
- **Message de lancement** : « COF emballe vos LoRA et RefMods avec le personnage, ses droits et ses sources » — jamais une critique des bibliothèques tierces.
- **Après le 17 octobre** : prise de contact avec les auteurs (Luisacaotica, FranckyB, malcolmrey) — message rédigé par Claude, envoyé par Yann.

**Idées pour plus tard (Yann, 14 oct.)** — ajouts optionnels, par RFC, sans casser la 1.0 :
- *Presets inter-personnages* (danses, duos, trios) : une **scène** liste des rôles (place, rôle, personnage choisi ou « au choix ») et ne porte que des éléments **neutres** — poses, mouvements, lieux, accessoires —, jamais un visage, un corps ni une voix : chaque rôle reprend le preset de son personnage. Les règles d'âge s'appliquent à la scène entière (le plus jeune des presets choisis).
- *Prompt de preset* (en partie fait en 1.1 : `prompts.scene` et `prompts.greeting`, RFC 0003 § 4 bis ; le guide d'usage des éléments combinés reste à faire) : un texte qui guide l'IA d'inférence sur l'usage des éléments combinés (« la guitare se porte en bandoulière », « l'environnement sert d'arrière-plan, pas de décor à décrire ») et des variantes proposées. Distinct de la personnalité, qui dit *qui* est le personnage ; le prompt de preset dit *comment* utiliser ce preset.
- ✅ *Consentement recommandé* (builder 0.11.4, 14 oct.) : fenêtre d'incitation quand une personne réelle est déclarée — recommander, jamais imposer (cf. point 1 ci-dessus).

✅ **Prochaine catégorie d'éléments (idée du 16 oct.)** — c'était les souvenirs : RFC 0002, COF 1.1 (révision du 25 oct. ci-dessus).

**Nœud « .cof → références Ref2VA » (idée du 17 oct., lancement)** — le mode Ref2VA de MiniMax H3 (plusieurs images de référence + audio → vidéo) consomme exactement ce qu'un `.cof` transporte ; un nœud ComfyUI-COF qui sort la feuille de personnage, les vues et l'échantillon de voix dans le format attendu par les nœuds H3 est une après-midi de travail et une démo pour ce public (vu dans le Discord Comfy Org le jour de la release : des utilisateurs assemblent ces feuilles à la main). À faire la semaine du 20 oct.

**Certification des fichiers (idée de Yann, 14 oct. — phase 2 ou 3, 2027)** — attester qu'un `.cof` a été contrôlé, surtout sur le contenu intime, la nudité et le consentement, et qu'il n'a pas été modifié depuis.
- *Empreinte* : la certification porte sur l'empreinte du manifeste canonique (RFC 8785), qui contient déjà celle de chaque asset ; il faut d'abord l'index d'empreintes des sous-fichiers JSON prévu en 1.1 (relecture, F-15). Toute modification, même d'un octet, invalide le certificat.
- *Signature* : le certificateur signe cette empreinte (JWS, champ `provenance.signatures` déjà prévu en 1.0, § 9.3), avec la date, la version du validateur et la liste des contrôles passés. La signature voyage dans le fichier ; n'importe quel outil la vérifie hors ligne.
- *Deux niveaux* :
  1. contrôle automatique : validateur et contrôle par IA, signés par la CI de la galerie ;
  2. revue humaine par un **tiers indépendant** du projet : preuves de consentement, âges, contenu intime et nudité.
- *Révocation* : liste publique des certificats révoqués, par exemple quand une personne retire son consentement (le champ `revocation_uri` existe déjà dans l'enregistrement de consentement).
- *Ce que le certificat ne dit pas* : il atteste des contrôles faits à une date, pas la légalité du contenu dans tous les pays ; l'auteur reste responsable.
- *Gouvernance* : le certificateur ne peut pas être l'auteur du format ; à confier à une structure neutre, avec la gouvernance prévue dès deux adoptants indépendants (GOVERNANCE.md).

**Règle de pilotage** : si fin novembre aucune intégration tierce n'existe, le projet écrit lui-même l'extension SillyTavern et le nœud ComfyUI, puis les propose en PR. Si la galerie ne reçoit aucun personnage tiers fin mars, priorité à l'outillage de création (builder, pipeline) plutôt qu'à la communication.

---

# Révision du 11 octobre 2026 — v1.0 du **conteneur**, annonce le week-end du 17–18 octobre

**Décision** : COF est d'abord un conteneur. Il est publiable maintenant : spec v0.5 (structure stabilisée), 12 schémas, CLI de référence (20 tests), builder hors ligne (facile + avancé, 6 langues d'interface), 9 exemples conformes, fiche d'implémentation (`docs/IMPLEMENTING.md`, en anglais). Les **codes descriptifs** (vocabulaires visage / cheveux / FACS / LMA / squelettes, mesures vocales, extraction de pose) passent en **1.1 / 1.2**, par PR, sans casser les lecteurs 1.0 (§ 8 de la fiche d'implémentation).

**Condition non négociable** : *gel de structure le mercredi 14 octobre au soir*. Depuis le 9, la structure a changé trois fois (catégories, âge, fichiers) ; une 1.0 qui casse dans le mois tue la confiance. Après le gel, seulement des ajouts optionnels.

| Jour | Claude | Yann |
|---|---|---|
| lun. 12 | numérotation `cof: "1.0"` + `cof migrate` 0.5 → 1.0 ; README anglais ; corpus de tests **négatifs** (`tests/invalid/`, une règle violée par fichier) | tester le builder, enrichir le `.cof` de test, lister les irritants |
| mar. 13 | `cof export --agent` (SOUL.md + IDENTITY.md + skills/ + MEMORY.md) ; dette connue : `tags.auto` recalculé par la CLI, `cof extract --no-intimate`, règle `allowVoiceCloning ⇒ consent.scope ∋ voice-synthesis` | relire la fiche d'implémentation comme un développeur extérieur |
| mer. 14 | **gel de structure** ; relecture croisée (grille des notes de passation) par un autre modèle | arbitrer les points ouverts de la relecture |
| jeu. 15 | builder en ligne (GitHub Pages) ; `SECURITY.md`, `CONTRIBUTING.md`, modèles d'issues ; notes de version | choisir le visuel d'annonce (logo validé) |
| ven. 16 | textes d'annonce FR + EN (LinkedIn, X/Bluesky, Reddit, Discord, Show HN), captures, script de vidéo de 2 min | enregistrer la vidéo (builder → `.cof` → carte PNG dans SillyTavern → SOUL.md pour un agent) |
| **sam. 17** | release GitHub **v1.0.0** (tag, binaires d'exemple) | **annonce douce** : LinkedIn FR/EN, r/SillyTavern, r/LocalLLaMA, Discords SillyTavern / OpenClaw / ComfyUI / VRM |
| mar. 20 | réponses aux retours, correctifs 1.0.x | **Show HN** (mardi matin heure US : meilleure visibilité qu'un week-end) |

**Ce qui tient lieu de « consommateur réel » dès le jour 1** (principe « une spec sans consommateur meurt ») : (1) la carte PNG exportée (`ccv3`) s'ouvre telle quelle dans SillyTavern, Chub, Risu — compatibilité native, sans attendre d'extension ; (2) `cof export --agent` produit un espace de travail OpenClaw / Hermes / Agent Skills ; (3) le builder rouvre et édite n'importe quel `.cof`. L'extension SillyTavern dédiée et le nœud ComfyUI restent en novembre (1.1). **Explorateur** (proposition du 12 oct.) : une page en lecture seule, distincte du builder, servie par le même dépôt (`/viewer/` sur GitHub Pages, à côté de `/builder/`) — on dépose un `.cof`, on choisit un preset (filtre par tags), on voit la photo principale, les tenues et accessoires *proposés*, on lit la personnalité, on écoute les voix, on lit les droits. C'est la démonstration d'un **lecteur avancé** (§ 2.3) et un meilleur premier contact pour Show HN que le builder. Il ne touche pas au format : visé jeu. 15 – sam. 17 si le gel de mercredi tient, sinon 1.1.

**Ajouts au plan (11 oct., après le fichier Clara v3)** — à traiter avant le gel du 14 :
- *Exemple vitrine* : Clara Mercier (6 presets, 4 voix, poses OpenPose, persona agent) devient `spec/examples/10-clara-mercier` — sous réserve de l'accord de Yann sur la licence (CC-BY-4.0 proposé) et de la provenance déclarée des images et voix (outils de génération, `digitalSourceType: trainedAlgorithmicMedia`).
- *Identifiants des schémas* : les `$id` pointent vers `cof.dev`, domaine que le projet ne possède pas. Les remplacer par l'adresse GitHub Pages (`https://yannsouetre.github.io/cof/schemas/1.0/…`) au moment de la numérotation 1.0.
- *Langue normative* : spec en anglais pour l'annonce (le français devient la traduction) — décision de Yann.
- *Activation de GitHub Pages* sur le dépôt (réglage administrateur, côté Yann) pour publier le builder et les schémas.

**Ajouts au plan (11 oct. soir, retours de Yann)** — faits avant le gel :
- *Environnements* : type `appearance/environment` (cumulable, sans âge, `use: background | location`) pour les arrière-plans de discussion et les lieux liés au personnage ; type `volume3d/environment` (un lieu en GLB, USDZ ou splat). Pas de pack de décors : un autre conteneur, plus tard, si le besoin se confirme.
- *3D autonome* : toute déclinaison 3D est **un seul fichier** qui porte maillages, textures et rig (VRM, GLB, USDZ, 3MF, splats) ; OBJ et glTF à ressources externes refusés par le validateur, FBX déconseillé. Pas de « sous-conteneur » de fichiers en vrac : chemins relatifs fragiles, invérifiables, et les convertisseurs (Blender, gltf-transform, obj2gltf) existent.
- *Vignette système* : chemin réservé `Thumbnails/thumbnail.png` (≤ 256 px, 3e entrée, stockée), généré par la CLI et le builder.
- *Taille* : badge de taille totale dans l'en-tête du builder (détail par catégorie, orange au-delà de la classe visée).

**Après la 1.0** :
- *Miniatures dans les explorateurs* (un champ du fichier ne suffit pas : chaque OS exige un petit programme installé) — 1.1 : thumbnailer freedesktop pour Linux (un fichier `.thumbnailer` + un script de 20 lignes) ; 1.2 : extension Windows (fournisseur de miniatures COM, installeur signé) et extension Quick Look pour macOS (dans une appli) — bons candidats pour des contributeurs ; Android : aucune intégration système, seulement dans une future appli de visualisation.
- *Plafonds de taille* : tailles recommandées par usage / plateforme, plafond par défaut modifiable dans le builder, alerte au dépassement — à définir avec Yann. Pistes pour alléger : compression Draco / meshopt et textures KTX2 dans les GLB, LoRA référencés par URL + hash (`uri`) plutôt qu'embarqués, vidéos plafonnées.
- *Arrière-plans animés* : boucles vidéo courtes pour les avatars vidéo (`environment` + `videos`) si la demande apparaît.

**Indicateurs à J+14** : 10 `.cof` tiers, 1 contributeur externe, 1 outil tiers qui lit ou écrit le format, 300 étoiles.

---

# COF — Feuille de route et stratégie de communication (v2, calendrier resserré)

> Principe directeur tiré de l'état de l'art : **une spec sans consommateur meurt** (llms.txt, OMI_personality, elizaOS characterfile, rokoss21/soul.md). MCP, A2A, VRM, Character Cards et safetensors ont gagné avec : une implémentation de référence, un consommateur réel dès le jour 1, un second adoptant indépendant, une gouvernance neutre annoncée tôt.
> **Calendrier** : fenêtre d'opportunité courte → **Phase 0 bouclée le 31 octobre 2026**, **Phase 1 (lancement) entre fin novembre et mi-décembre 2026**. Les codes descriptifs (visage, corps, voix, attitude) sont dans le planning dès la phase 0, en version « structure + preuve de faisabilité ».

## Positionnement en une phrase

> **COF est le « MP4 des personnages » : un seul fichier ouvert qui transporte la personnalité, l'apparence, la voix, le corps 3D et le mouvement d'un personnage IA — avec ses droits et son consentement embarqués — et qu'on ouvre aussi bien dans un chat, un générateur d'images ou de vidéo, un moteur de jeu, Blender, ou comme âme d'un agent.**

Trois arguments, dans cet ordre :
1. **Fin de la jonglerie** : un dossier de PNG, WAV, VRM, LoRA et notes devient un fichier qu'on glisse-dépose — et le **builder** le fabrique en sept écrans, sans rien installer.
2. **Jamais prisonnier** : Ready Player Me a fermé le 31 janvier 2026 et les avatars non exportés ont disparu ; Sora cameos, Kling Elements, Soul ID ne s'exportent pas. COF est le format de *sortie* que ces plateformes ne proposent pas.
3. **Conforme par construction** : EU AI Act art. 50 applicable depuis le 2 août 2026, NO FAKES Act sorti de commission, Chine « une personne, un code » : consentement, marquage, tags de contenu et provenance sont dans le manifeste, pas dans un PDF à côté.

Et une **innovation à part** qui mérite sa propre visibilité : **COF-Vector**, le « SVG du visage et du corps » (cf. `04_COF-Vector_concept.md`) — un personnage transportable en quelques Ko, cohérent d'un outil à l'autre.

## Dépôts GitHub (sous `github.com/yannsouetre`)

| Dépôt | Rôle | Licence |
|---|---|---|
| `cof` | Spécification, schémas, vocabulaires, RFC, exemples, docs, site (GitHub Pages) | spec CC-BY-4.0, vocabulaires CC0 |
| `cof-cli` | Validateur / packer / convertisseurs en Python (+ mesures acoustiques, extraction vectorielle côté serveur) | MIT |
| `cof-builder` | La page web du builder (HTML/JS, hors ligne, GitHub Pages + Space Hugging Face statique) | MIT |
| `cof-vector` | Le code vectoriel visage/corps/vêtements : spec, schémas, JS + Python, démo photo → code → SVG | spec CC-BY-4.0, code MIT |
| `cof-examples` (optionnel) | Personnages d'exemple lourds (VRM, voix) en Git LFS / HF | CC-BY-4.0 |

## Suivi de la phase 0 (→ 31 octobre 2026) — 12 étapes

**Clôture décidée par Yann le 14 octobre** : la phase 0 se termine avec la publication de la v1.0.0 (sam. 17 oct.). Les étapes 6 et 8 passent en 1.1, l'étape 9 en 1.2, et le reste de l'étape 11 (VRM + clips, entreprise, consentement complet) en 1.1.

| # | Étape | État |
|---|---|---|
| 1 | Dépôt, licences, gouvernance, RFC 0001 | ✅ |
| 2 | Spécification + schémas + règles (complétude, tags) | ✅ (1.0 RC, schémas publiés sur GitHub Pages) |
| 3 | `cof-cli` : validate / pack / unpack / tokens / completeness / import-export PNG / SOUL / migrate / merge / extract | ✅ |
| 4 | Exemples 1–2 (texte seul ; apparence) | ✅ (9 exemples publics, Clara partout ; exemple 05 retiré le 15 oct.) |
| 5 | Découpage de planches + post-traitements (Python de référence) | ✅ (dérivés optionnels) |
| 6 | Vocabulaires : FDV (visage descriptif), HAIR, FACS↔ARKit, LMA, squelettes | → 1.1 (styles visuels fait) |
| 7 | Schémas des sous-fichiers : card, psyche, weights, voice profile, attitude, pose, skeleton, hair, body, consent, visemes — validés par la CLI | ✅ (11 schémas ; reste `outfit`, `voice.vec`, `face.mesh`) |
| 8 | `voice measure` (mesures acoustiques → code vocal) | → 1.1 |
| 9 | Pose depuis photo → OpenPose normalisé + rendu « bonhomme » | → 1.2 |
| 10 | Builder (identités, 7 catégories typées, presets multi-emplacements, fusion, export de preset, version facile — « mode simple » depuis la 1.2.3 —, interface FR/EN/DE/ES/ZH/JA) | ✅ (0.11.6 en ligne, entièrement traduit, à la charte graphique) |
| 11 | Exemples : agent avec skills ✅, plusieurs personnages ✅ ; mixte adulte/mineur gardé en fichier de test neutre (décision du 14 oct.) ; VRM + clips, entreprise, consentement complet → 1.1 | ⏳ |
| 12 | Relecture croisée, **spec figée en 1.0** (gel de structure mer. 14 oct.), builder ⇄ CLI validés | ✅ (gel le 14 oct. en 1.0.0rc3 après deux passes de relecture à l'aveugle ; 46 fichiers négatifs) |

## Phases

**Report phase 1** : traduction de la spécification et des messages de contrôle (EN d'abord, puis DE/ES/ZH/JA) ; l'interface du builder est déjà en six langues.

### Phase 0 — Fondations (→ 31 octobre 2026) · « rien n'est annoncé »

**Semaine 1 (9 → 17 oct.) — squelette et noyau**
- Création des dépôts `cof`, `cof-cli`, `cof-builder`, `cof-vector` ; `README`, `LICENSE`, `GOVERNANCE.md`, `CHANGELOG.md`, `rfcs/0001-container.md`.
- `cof/SPEC.md` = spécification v0.2 relue ; `schemas/manifest.schema.json` (fourni) + `psyche`, `consent`, `permissions` ; `docs/completeness-rules.md` (règles du KPI) ; `docs/tags-rules.md`.
- `cof-cli` : `validate`, `pack`, `unpack`, `tokens`, calcul de `completeness` et `targets_ready`, `import --png` / `export --png` (CCv3), `export --soul`.
- Exemple n° 1 : personnage texte seul (4 Ko) ; exemple n° 2 : + vues + 8 s de voix synthétique.

**Semaine 2 (18 → 24 oct.) — codes descriptifs v1 (structure + faisabilité)**
- `cof-vector` : `vocabularies/contours-face-1.0.json` (contours ← indices MediaPipe), `face.vec.schema.json`, `extract.js` (photo → 478 pts → Bézier → normalisation), `render.js` (→ SVG trait + flat), `measure.js`, `describe.js`. **Démo** : glisser une photo → code → SVG téléchargeable. Test de faisabilité sur 3 portraits synthétiques, regénération via ControlNet, comparaison côte à côte publiée dans `examples/`.
- `cof` : vocabulaires `fdv-1.0.json` (visage descriptif), `hair-1.0.json`, `facs-arkit-1.0.json`, `lma-effort-1.0.json`, **`skeletons-1.0.json`** (OpenPose BODY_25/COCO-18/WholeBody, MediaPipe 33, VRM, Mixamo/Unity, Unreal/MetaHuman, SMPL-X, Anny, MHR → squelette canonique) ; schémas `attitude.schema.json`, `pose.schema.json`, `skeleton.schema.json`.
- `cof-cli` / builder : extraction de pose depuis une photo (MediaPipe Pose 33 → BODY_25), rendu du « bonhomme OpenPose » PNG pour ControlNet.
- `cof-cli` : `voice measure` (F0, débit, pauses, HNR, jitter/shimmer via parselmouth/librosa) → `voice.vec.json` + `renderings` (phrase, SSML, Parler) ; `face.vec` en Python (mediapipe) pour l'automatisation.

**Semaine 3 (25 → 31 oct.) — builder v0 et exemples**
- `cof-builder` v0 : 7 écrans, import PNG/CharX/SOUL.md, glisser-déposer images/WAV/VRM, détection automatique (MediaPipe) → code vectoriel + tags `auto` + 52 blendshapes, mesures acoustiques, contrôles de cohérence (âge, doublons, budgets), options de **Build** (classe de taille, compression PNG→WebP/JPEG, substitution médias → code, Opus pour la voix longue), exports annexes. Déployé en GitHub Pages ; fichier HTML unique téléchargeable.
- Exemples n° 3 (VRM + clips, standard), n° 4 (« personnage d'entreprise » : avatar de formation, droits corporate, `targets: agent-persona, video-realtime`), n° 5 (flux de consentement complet, fictif).
- Relecture complète : spec, schémas, règles, exemples cohérents ; `cof validate` vert sur les 5 exemples ; `cof-builder` produit un `.cof` que `cof-cli` valide (et inversement).

**Jalon de sortie phase 0** : spec v0.3 figée pour le lancement ; builder v0 utilisable par un non-technicien ; démo COF-Vector qui tourne ; 5 exemples ; aucun composant annoncé publiquement (dépôts publics mais silencieux).

### Phase 1 — Consommateurs et lancement (1er nov. → 15 déc. 2026)

**Novembre — les consommateurs**
- **Viewer web** (`cof-builder` mode lecture ou page séparée) : glisser un `.cof` → fiche, vues, SVG vectoriel, avatar `three-vrm`, lecture des échantillons, chat via un petit modèle (WebLLM ou API au choix de l'utilisateur), voix via TTS navigateur ou Kyutai Unmute. Déployé en Space Hugging Face statique.
- **Intégration tueuse n° 1** : extension **SillyTavern** « Import/Export .cof » (carte + lorebook + voix via TTS local + galerie des vues + SOUL dérivé) — issue ouverte dès la 1re semaine de novembre avec prototype.
- **Intégration n° 2** (légère) : plugin/script **OpenClaw** : `.cof` → `SOUL.md` + `IDENTITY.md` + avatar ; et un gabarit « instructions système + avatar » pour agents OpenAI/Anthropic/xAI (`cof export --agent`).
- **Intégration n° 3** (si temps) : add-on Blender minimal « Import .cof » (extrait le VRM/GLB, applique nom/licence/vignette) — le format devient un *asset*.
- `cof-cli push/pull` OCI (ghcr.io) ; sidecar C2PA via `c2pa-python` pour les PNG/WAV ; signature Ed25519 du manifeste.
- Enregistrement IANA `application/vnd.cof.character+zip` (arbre vendor, procédure légère).
- **Import des exports Character.AI** (chantier ouvert le 4 novembre 2026, en parallèle de la publication de la 1.2) : Character.AI a déposé le Chapter 11 le 12 octobre 2026 et sa vente est attendue fin novembre – début décembre ; ses utilisateurs cherchent à sauver leurs personnages et leurs conversations. `cof import` et le builder accepteront les fichiers de l'extension CAI Tools (carte PNG ou JSON, conversation « Tavern », historique en zip), de PersonaText, le format SillyTavern et, avec un analyseur tolérant, le zip de l'export officiel (dont la structure n'est pas documentée). Le personnage devient un personnage COF ordinaire, avec des droits prudents (usage personnel, pas de redistribution ni d'entraînement) ; **chaque conversation devient un seul souvenir de type période**, `lived`, `personal`, `guarded`, avec la transcription en texte attachée : les protections des données personnelles de la 1.1 (jamais extraites, exportées ni partagées sans demande explicite) s'appliquent sans aucun changement de format. Une mini-RFC 0006 fixera la convention de transcription. Pas d'IA à cette étape ; plus tard, option : distiller des souvenirs précis avec la clé d'API de l'utilisateur, jamais automatiquement, avec relecture. **Calendrier visé** : branche privée et RFC 5-6 novembre ; formats CAI Tools et SillyTavern 12 novembre ; PersonaText aussi le 12 (structure confirmée) ; zip officiel dès qu’un vrai fichier est disponible (vers le 16) ; builder 22 novembre ; documentation et tests de Yann 25-28 novembre ; publication (cof-cli 1.2.x ou 1.3) **après la 1.2**, avant la clôture de la vente.

**Lancement (date cible : 1er → 15 décembre 2026, dès que viewer + extension SillyTavern + builder + 5 exemples sont alignés)**
- Même jour : Show HN (« COF – an open container for AI characters: personality, voice, 3D, motion and consent in one file »), r/SillyTavern, r/LocalLLaMA, r/StableDiffusion, r/VRchat, r/aivideo ; Discords SillyTavern / OpenClaw / VRM / ComfyUI ; X/Bluesky/LinkedIn ; billet long FR + EN ; vidéo de 4 minutes (builder → viewer → SillyTavern → ControlNet) ; soumissions aux *Awesome lists*.
- **Second temps (+1 semaine)** : billet dédié **COF-Vector** (« le SVG du visage ») avec la démo photo → code → SVG → regénération ; c'est le contenu le plus « viral » et il mérite sa propre vague.

**Indicateurs** : 10 personnages tiers en `.cof` ; 1 contributeur externe ; 1 outil tiers qui *lit* ou *écrit* `.cof` ; 500 étoiles cumulées.

### Phase 2 — Épaisseur, spécialistes, alliés (janvier → avril 2027)
- COF-Vector v1.0 avec spécialistes (anthropométrie, infographie, juridique) : profondeur depuis les 478 pts 3D et FLAME, `body.vec`/`garment.vec` complets, métrique publique de similarité, pont `face.vec ↔ FLAME ↔ VRM`.
- Moteurs : un TTS open source qui lit `voice/` directement (Chatterbox, Fish, Kokoro) ; viewer VRM (VSeeFace) ; mocap vidéo → `motion/` (SAM 3D Body / GVHMR) avec `rig` déclaré ; ControlNet/ComfyUI node « COF reference » qui charge le SVG + prompt.
- Normalisation par couche : *use case* « personnage multimodal portable » déposé au WG MSF Interoperable Characters/Avatars ; échanges VRM Consortium (`meta` étendu) ; Khronos CATSG si confirmé ; pont `cof ↔ ARF` à la publication ISO (début 2027).
- **Angle entreprise / AFCI** : pilote « personnages d'entreprise » (avatars de formation, agents internes) — COF comme **dossier de conformité portable** (art. 50, consentement, permissions corporate) ; atelier AFCI ; article newsletter IA & Conseil Interne ; Hub France IA / Cap Digital.
- Extension morphologique : premiers profils de contours non humains (`applies_to`), sans toucher au conteneur.

**Indicateurs** : 2 implémentations indépendantes en lecture/écriture ; 1 plateforme qui *exporte* en `.cof`.

### Phase 3 — v1.0 et gouvernance (S2 2027)
- Gel `cof 1.0` après deux implémentations indépendantes et suite de tests de conformité publique.
- Transfert de la gouvernance à un groupe neutre ; marque « COF-compatible » ; candidature comme format de *paquet* auprès des groupes qui normalisent les couches.

## Stratégie de communication (résumé)

| Axe | Contenu |
|---|---|
| **Nom & identité** | COF — Character Open File ; `.cof` ; logo simple (une silhouette dans un dossier qui se referme) ; badge « COF-compatible » ; COF-Vector a son propre visuel (un visage en traits) |
| **Message clé** | « Des personnages IA complets dans un seul fichier ouvert — portables, avec leurs droits. » (révisé le 15 oct. : un fichier peut contenir plusieurs personnages) |
| **Preuve avant parole** | Jamais d'annonce sans builder + viewer + intégration réelle + 5 exemples |
| **Deux vagues** | 1) le conteneur (utilité, lock-in, conformité) ; 2) COF-Vector (innovation, démo visuelle) |
| **Cibles prioritaires** | 1) roleplay / LLM local (SillyTavern, Risu, Chub) ; 2) VTubing / VRM ; 3) créateurs image/vidéo IA (ComfyUI, Kling, Runway) frustrés par le lock-in ; 4) auteurs d'agents (OpenClaw, GPTs, Claude, Grok) ; 5) entreprises / consultants — conformité |
| **Canaux** | GitHub (source de vérité), Show HN, Reddit (6 subs), Discords ciblés, X/Bluesky/LinkedIn, billet FR + EN, vidéo 4 min, newsletter AFCI |
| **Rythme** | release toutes les deux semaines jusqu'au lancement puis mensuelle ; une RFC publique à la fois ; réponses aux issues sous 72 h les 3 premiers mois |
| **Alliances** | mainteneurs SillyTavern/Risu (ils ont porté CCv3), VRM Consortium, auteurs d'Anny (Naver Labs Europe, Grenoble), Kyutai (voix), ComfyUI (node), MSF WG avatars, Hub France IA |
| **Différenciation défendable** | bloc droits/consentement/tags/provenance (réglementaire) + COF-Vector (technique) |
| **Risques & parades** | *plateformes indifférentes* → open source d'abord, où l'import est un PR ; *Khronos publie `KHR_character*`* → référencé par `mapping_vocabularies`, pas de conflit ; *dérives NSFW/IP* → défauts restrictifs, âge obligatoire, slots `content`/`ip`, exemples « safe » uniquement ; *solo-maintainer* → gouvernance écrite dès le jour 1 ; *quelqu'un prend la fenêtre* → calendrier resserré, dépôts publics (horodatage) dès la semaine 1 |

## Qui fait quoi — répartition de travail Yann / Claude

| Claude (dans la session, directement dans les dépôts si accès donné) | Yann (étapes guidées une à une) |
|---|---|
| Rédaction spec/schémas/vocabulaires/règles, code `cof-cli`, `cof-builder`, `cof-vector`, exemples, tests, docs, billets FR/EN | Création des dépôts (ou accès), choix et arbitrages (noms, périmètres, défauts), tests utilisateur du builder « sans lire la doc », génération des portraits/voix synthétiques d'exemple avec ses outils, prise de contact (SillyTavern, AFCI, Kyutai), publication des posts, vidéo |

## Les 10 premières actions (à faire maintenant)

1. **Yann** : créer les dépôts publics vides `cof`, `cof-cli`, `cof-builder`, `cof-vector` sur GitHub (ou un seul `cof` monorepo si tu préfères — recommandé pour démarrer : *un seul dépôt `cof` avec dossiers `spec/`, `cli/`, `builder/`, `vector/`*, découpé plus tard), et donner l'accès à Claude via le connecteur GitHub de la session.
2. **Claude** : déposer spec v0.2, schémas, exemple, `GOVERNANCE.md`, `CHANGELOG.md`, `rfcs/0001`.
3. **Claude** : coder `cof validate` / `pack` / `unpack` / `tokens` / `completeness` (Python).
4. **Claude** : coder `import --png` / `export --png` (CCv3) et `export --soul` ; tests.
5. **Claude** : `cof-vector` : `contours-face-1.0.json`, `extract.js`, `render.js`, démo photo → SVG.
6. **Yann** : produire 3 portraits synthétiques (face, et si possible profil) + 2 courtes voix synthétiques pour les exemples ; tester la démo COF-Vector et dire ce qui « ne ressemble pas ».
7. **Claude** : vocabulaires FDV-1.0, HAIR-1.0, FACS↔ARKit-1.0, LMA-Effort-1.0 ; `voice measure`.
8. **Claude** : builder v0 (7 écrans, Build, compression) ; **Yann** : test « sans lire la doc », retours.
9. **Claude** : exemples n° 3–5 ; relecture de cohérence globale ; spec v0.3 figée.
10. **Ensemble** : préparer novembre — issue SillyTavern avec prototype, viewer web, billets, vidéo ; fixer la date de lancement entre le 1er et le 15 décembre.
