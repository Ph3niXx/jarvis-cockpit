# Jarvis

Un cockpit personnel : 28 onglets qui rassemblent chaque matin la veille (IA, jeux, animés, sport, actualités), le suivi d'une chaîne, des offres d'emploi, une médiathèque et l'état de toutes les collectes. Il s'utilise sur ordinateur et sur téléphone, où il s'installe sur l'écran d'accueil. La médiathèque peut aussi s'installer seule (`mediatheque.html`).

Le code est public, les données ne le sont pas : elles vivent dans une base fermée, lue après connexion.

## Comment c'est fait

- **Interface** : React 18 sans étape de construction. Les `.jsx` sont compilés par le navigateur une fois par version, puis gardés. GitHub Pages sert le dossier tel quel ; un service worker garde l'interface, qui s'ouvre aussi hors ligne, sans ses données.
- **Données** : Supabase (Postgres, connexion Google, accès réservé au compte autorisé).
- **Collectes** : des scripts Python lancés par GitHub Actions, des résumés écrits par Gemini, quelques routines Claude distantes.

## Lancer en local

```sh
npx http-server . -p 8080 -c-1
```

Puis `http://localhost:8080/`. Sans compte autorisé, la page s'arrête à l'écran de connexion.

## Avant de publier

Tout ce qui arrive sur `main` est en ligne quelques minutes plus tard.

```sh
# Après toute modification de l'interface : l'empreinte de chaque fichier et la liste gardée hors ligne
node scripts/sync-sw.mjs

# Les quatre contrôles, bloquants en CI
export PYTHONUTF8=1
for s in lint_claude_md lint_specs_produit validate_architecture validate_spec; do python scripts/$s.py || break; done

# Les tests : chaque fichier est un script, qui sort en erreur si une vérification échoue
for f in tests/test_*.mjs; do node "$f" || break; done
for f in tests/test_*.py; do python "$f" || break; done
```

## Où lire la suite

| Pour | Lire |
|---|---|
| Savoir où se trouve chaque fichier | [docs/architecture/repo-structure.md](docs/architecture/repo-structure.md) |
| Dessiner ou modifier un écran | [docs/architecture/design-system.md](docs/architecture/design-system.md) |
| Comprendre un onglet | [docs/specs/](docs/specs/), une fiche par onglet |
| Suivre une donnée de sa source à l'écran | [docs/architecture/](docs/architecture/) (collectes, tables, trajets) |
| Retrouver pourquoi un choix a été fait | [docs/architecture/decisions.md](docs/architecture/decisions.md) |
| Installer une collecte | [Strava](docs/strava-setup.md), [Withings](docs/withings-setup.md), [Steam](docs/steam-setup.md), [secrets](docs/secrets.md) |
| Travailler avec Claude Code sur ce dépôt | [CLAUDE.md](CLAUDE.md) |
