# Miroir du soir — anomalie 2026-11-28

**Signal** : aucune action créatrice détectée depuis au moins 14 jours (fenêtre 2026-11-15 → 2026-11-28).

| Indicateur (14 j) | Valeur |
|---|---|
| `idea_moved` | 0 |
| `challenge_completed` | 0 |
| `skill_radar_bumped` | 0 |
| `wiki_shared` | 0 |
| `business_ideas` créées | 0 |
| Events totaux / jour | 2 à 28 (médiane ~7), 0 le 2026-11-28 et le 2026-11-21 |

**Lecture** : l'usage du cockpit est réduit à de la consommation (sections ouvertes, liens cliqués). Le seuil « 3 jours consécutifs sans action créatrice » est dépassé largement.

**À vérifier avant de conclure à un décrochage** : que les appels `track('idea_moved' | 'challenge_completed' | 'skill_radar_bumped' | 'wiki_shared', …)` émettent toujours (cf. [docs/telemetry.md](../telemetry.md)). Zéro sur 4 event types pendant 2 semaines peut aussi être une régression d'instrumentation.
