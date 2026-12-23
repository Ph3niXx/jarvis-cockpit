# <Nom de l'onglet, le même que dans la navigation>

> <Phrase-résumé de la finalité, 1 ligne>

## Scope
pro | perso | mixte

## Finalité fonctionnelle
<Pourquoi cet onglet existe, quel problème il résout>

## Parcours utilisateur
<!--
RÈGLE : cette section raconte CE QUE L'UTILISATEUR FAIT pas à pas, pas le code qui tourne en dessous.
BANNI : chemins de fichier (home.jsx:127), noms de composants (<SignalCard>), props/variables (gap=true, data.signals),
noms de colonnes DB (brief_html), formules (body.length / 280), endpoints (/rest/v1/…), bootTier1/loadPanel/localStorage.xxx.
Les détails techniques vont dans "Front : structure UI" et "Back : sources de données".
Format : liste numérotée d'étapes, verbe d'action à l'utilisateur en tête ("Ouvre l'onglet depuis la navigation…", "Parcourt les signaux…", "Lit le brief…").
-->
<Liste numérotée de ce que fait l'utilisateur, étape par étape, en vocabulaire produit>

## Fonctionnalités
<!--
RÈGLE : cette section décrit CE QUE L'UTILISATEUR VOIT ET FAIT, pas comment c'est implémenté.
BANNI : chemins de fichier (home.jsx:127), noms de composants (<SignalCard>), props/variables (gap=true, data.signals),
noms de colonnes DB (brief_html), formules (body.length / 280), endpoints (/rest/v1/…).
Les détails techniques vont dans "Front : structure UI" et "Back : sources de données".
Format bullet : **[Nom]** : [ce que l'utilisateur voit] + [ce qu'il peut faire] + [quel besoin ça couvre]. 1-2 phrases max.
-->
- **<Nom feature 1>** : <ce que l'utilisateur voit et peut faire, 1-2 phrases max, vocabulaire produit>
- **<Nom feature 2>** : <idem>

## Front : structure UI
<HTML principal, composants, interactions JS, IDs/classes clés>

## Front : fonctions JS
| Fonction | Rôle | Fichier |
|----------|------|---------|
| `PanelX({ data, onNavigate })` | L'onglet | panel-x.jsx |

## Back : sources de données
<Une ligne par table ; son nom, entre accents graves, est recopié dans le catalogue>

| Table | Colonnes lues | Volumétrie |
|-------|---------------|------------|
| `nom_de_table` | <colonnes clés> | <nombre de lignes, période> |

## Back : pipelines qui alimentent
- Daily pipeline (main.py) → <étapes/modules concernés>
- Pipelines dédiés (pipelines/*.py, GitHub Actions) → <idem>
- Routines distantes / Edge Functions → <idem>

## Appels externes
<API externes, endpoints, clés utilisées, fréquence>

## Dépendances
- Onglets : <liste>
- Pipelines : <liste>
- Variables d'env / secrets : <liste>

## États & edge cases
<Loading, empty state, erreur, mode dégradé>

## Limitations connues / TODO
- [ ] ...

## Dernière MAJ
<date ISO> : <une ligne sur ce qui change>
