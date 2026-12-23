# Atlas

> La porte vers l'application de révision : la séance du jour en un geste, et ses pages Parcours, Progrès et Profil.

## Scope
mixte

## Finalité fonctionnelle
Atlas est une application de révision à part, avec son propre domaine et sa propre connexion. Le cockpit étant le point d'entrée de la journée, l'onglet évite d'en chercher l'adresse et mène en un geste à la séance du jour. Il ne fait rien d'autre.

## Parcours utilisateur
1. À l'ouverture, une touche domine : « Ouvrir la séance du jour ».
2. Un clic ouvre la séance dans un nouvel onglet, sans quitter le cockpit.
3. À côté, « Autres pages » mène droit à Parcours, Progrès ou Profil, eux aussi dans un nouvel onglet.
4. À la première visite, Atlas demande sa propre connexion, puis la garde.
5. Si l'adresse d'Atlas manque dans le profil, l'écran le dit et explique comment la faire ajouter. Si c'est le profil qui n'a pas pu être lu, il propose de réessayer.

## Fonctionnalités
- **Séance du jour** : la touche principale ouvre directement la séance, qui mêle les sujets actifs.
- **Parcours, Progrès, Profil** : les trois autres pages d'Atlas, sous leurs noms. Les étapes par sujet, la maîtrise par sujet, puis le rythme des séances et les sujets actifs dont elles se servent.
- **Connexion annoncée** : l'en-tête dit qu'Atlas s'ouvre à part, pour qu'un écran de connexion ne surprenne pas.
- **Adresse privée** : l'adresse vient du profil, visible seulement une fois connecté ; elle n'apparaît nulle part à l'écran.

## Front : structure UI
Fichiers : [cockpit/panel-atlas.jsx](../../cockpit/panel-atlas.jsx) et, dans [cockpit/styles-signals.css](../../cockpit/styles-signals.css), les règles au préfixe `atlas-`. Route `"atlas"`.

Deux bandes (`Page` en `is-split`) :

| Bande | Matière | Contenu |
|---|---|---|
| gauche | tôle | `Head`, puis la séance du jour : un `Btn` plein en grande touche (`.atlas-session`), noire le jour, claire la nuit |
| droite | fiche | « Autres pages » : une `List` de trois `Row` (`.atlas-doors`) |

- Dès 800 px de zone utile, côte à côte ; sur le Duo ouvert couché, la séparation tombe sur le pli.
- En dessous, l'une sous l'autre. De 540 à 800 px (Duo fermé couché, ou ouvert debout), les trois accès tiennent sur une ligne et restent dans le premier écran.

Ce sont des boutons qui appellent `window.open(…, "_blank", "noopener,noreferrer")`, pas des liens : le suivi global `link_clicked` enregistre l'URL des liens externes dans `usage_events`, et l'adresse d'Atlas n'a pas à s'y retrouver. Aucun événement de télémétrie.

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelAtlas({ data })` | La touche de la séance et les trois accès, ou l'écran qui dit pourquoi ils manquent | panel-atlas.jsx |
| `isUnread(data)` | Vrai quand le profil n'a pas été lu, seul ou avec tout le démarrage : l'adresse n'est alors pas dite absente | panel-atlas.jsx |
| `atlasOrigin()` | Lit `atlas_url` dans le profil et n'en garde que l'origine, en https seulement | panel-atlas.jsx |
| `DOORS` | Les trois autres pages : `#/subjects`, `#/progress`, `#/profile` ; la séance est à `#/` | panel-atlas.jsx |

## Back : sources de données
| Table | Clé | Rôle |
|-------|-----|------|
| `user_profile` | `atlas_url` | Adresse d'Atlas (origine https). Chargée au démarrage avec le reste du profil, RLS `authenticated` : invisible sans connexion. Masquée de l'onglet Profil et de son export par la liste `HIDDEN` de `panel-profile.jsx`. |

**Pourquoi pas dans le code** : le dépôt est public, Atlas ne l'est pas. Un test vérifie qu'aucune adresse n'entre dans le panel ni dans cette spec ([tests/test_signals_ideas_tools.mjs](../../tests/test_signals_ideas_tools.mjs)).

## Back : pipelines qui alimentent
Aucun.

## Appels externes
Aucun appel : un nouvel onglet vers l'adresse du profil. Pas d'iframe : la CSP du cockpit interdit `frame-src`, et Atlas refuse d'être encadré (`X-Frame-Options: DENY`).

## Dépendances
- Onglets : aucun
- Pipelines : aucun
- Variables d'env / secrets : aucun (l'adresse est une donnée du profil)

## États & edge cases
- **Pas de chargement** : le profil est déjà là au démarrage. Si la base tombe ensuite, tout marche encore.
- **Profil pas lu au démarrage**, même quand c'est toute la base qui n'a pas répondu : l'onglet garde son propre écran, « Ton profil n'a pas pu être lu », avec « Réessayer », qui recharge la page. L'adresse y est peut-être : l'écran ne demande pas de l'ajouter.
- **Adresse absente, mal écrite ou sans https** : « Adresse d'Atlas introuvable ». L'écran propose de demander à Claude de l'ajouter, puis « Recharger ».
- **Atlas indisponible** : c'est le nouvel onglet qui le montre, pas le cockpit.

## Limitations connues / TODO
- [ ] Afficher ici la série et l'objectif du jour demanderait une API d'Atlas ouverte au cockpit : pas fait, volontairement.
- [ ] Les quatre adresses suivent le routeur d'Atlas : une page renommée là-bas casse son accès ici.

## Dernière MAJ
2026-12-23 : **refonte (ADR-69).** La séance du jour devient la touche principale, sur la tôle ; les autres pages passent sur une fiche à côté. « Ouvrir Atlas » disparaît : sans dièse, Atlas ouvre déjà la séance du jour, les deux boutons menaient au même endroit. « Profil » prend sa place. Un profil qui n'a pas pu être lu ne se fait plus passer pour une adresse absente. Plus de style en ligne ni de classes empruntées à la Revue.

2026-10-05 : adresse d'Atlas déplacée du code vers le profil.
