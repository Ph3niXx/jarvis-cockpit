# Miroir du soir

> Récap réflexif écrit chaque soir : "voici comment tu as pensé aujourd'hui", relu le soir même ou le lendemain (le Brief en porte une carte). Contrepartie du brief Gemini ("voici ce qu'il faut penser").

## Scope
mixte

## Finalité fonctionnelle
Boucler la journée par un retour sur l'usage réel du cockpit — sections visitées, articles lus, idées créées ou déplacées, recherches lancées, sport, poids — pour transformer la consommation passive en apprentissage actif. Le matin trace l'intention, le soir constate ce qui a vraiment occupé la pensée. L'écart entre les deux devient un signal réflexif.

## Parcours utilisateur
1. Le matin, la carte « Miroir d'hier soir » du Brief se déplie sur le texte de la veille et mène ici ; le soir, l'utilisateur ouvre « Miroir du soir » dans la barre latérale (groupe Aujourd'hui).
2. Le miroir s'ouvre sur le dernier récap écrit, daté (« Ce soir », « Hier soir » et la date) avec son heure d'écriture : focus thématique du jour, momentum personnel (action contre consommation), élément notable, éventuellement un angle pour demain.
3. L'utilisateur lit le récap. Le ton est familier et direct, jamais flagorneur.
4. Tant que le miroir du jour n'est pas écrit, celui de la veille reste affiché avec la mention « celui du jour n'est pas encore écrit » : l'écran n'est jamais vide.
5. Un bouton en bas ramène au Brief.

## Fonctionnalités
- **Récap réflexif quotidien** : un texte court (3-4 paragraphes, max 280 mots) généré chaque soir par une routine Claude qui croise sections visitées, articles lus, idées dynamiques, recherches, sport, poids, brief du matin. L'utilisateur reçoit un retour sur sa journée sans avoir à faire le travail.
- **Vocabulaire produit, ton tutoyé** : pas un tableau de bord, pas une liste de KPIs — un paragraphe écrit qui dit honnêtement ce qui s'est passé, y compris quand la journée a été creuse.
- **Lien vers le matin** : un bouton ramène au brief du jour pour confronter intention et réalité.
- **Toujours le dernier miroir** : avant l'écriture du soir, ou si la routine a sauté, le miroir de la veille reste affiché et daté, avec la mention que celui du jour n'est pas encore écrit. Plus d'heure annoncée en dur : l'écran montre l'heure réelle d'écriture.
- **Journée silencieuse** : les jours sans activité, la routine écrit un court texte assumant le silence ; il s'affiche en retrait, et la carte du Brief ne le reprend pas.
- **Relu le lendemain** : le Brief porte une carte repliable « Miroir d'hier soir » quand le dernier miroir a du contenu et moins de trois jours.

## Front — structure UI
Fichier : [cockpit/panel-evening.jsx](cockpit/panel-evening.jsx). Monté par le router dans [app.jsx](cockpit/app.jsx) sur la route `"evening"` (URL hash `#evening`). Styles dans [cockpit/styles-evening.css](cockpit/styles-evening.css).

Classes-racines :
- `.evening` — container principal (max-width 720px, padding généreux, fond `bg2`)
- `.evening-head > .evening-eyebrow + .evening-title + .evening-sub`
- `.evening-body` : corps HTML purifié via DOMPurify (liste blanche `<p>`, `<strong>`, `<em>`, `<br>`, aucun attribut). Si DOMPurify n'est pas chargé, le texte est rendu en texte : plus jamais de HTML brut en repli.
- `.evening-foot` : barre footer avec un bouton ghost de retour au Brief (le second, « Demander à Jarvis », est retiré avec l'assistant, ADR-57)
- `.evening--loading` / `.evening--empty` : variants pour les états transitoires ; `.evening--silent` : gabarit « Journée silencieuse », corps en retrait (italique, `--tx2`)

Le panel lit lui-même la table dans un effet au montage, sans passer par le data-loader : il veut le dernier miroir au moment où on l'ouvre, pas celui du chargement du Brief (la carte du Brief, elle, passe par `loadPilotMirror` du data-loader).

**Repli mobile (sous 760 px).** Ce panel ne se replie pas — c'est un récap court (3-4 paragraphes) sans section secondaire à masquer, donc rien à confier à `PanelSection`. L'audit du 2026-08-21 (lecture de code, pas d'accès appareil) n'a trouvé aucun débordement horizontal à corriger : aucun bloc à largeur fixe, `.evening-foot` déjà en `flex-wrap`, corps de texte déjà ≥15px via le palier 720px existant de `styles-evening.css`. Seul défaut réel : `.evening-foot .btn` restait sous 44px de haut (hérite `padding: 10px 16px` de `.btn` global, ~40px), sous la cible tactile — corrigé dans `cockpit/styles-mobile.css` (`min-height: 44px`, scopé à `.evening-foot .btn`).

## Front — fonctions JS
| Fonction | Rôle | Fichier/ligne |
|----------|------|---------------|
| `PanelEvening({ data, onNavigate })` | Composant racine : lit le dernier miroir, rend chargement, erreur, table vide ou miroir daté | [panel-evening.jsx](cockpit/panel-evening.jsx) |
| `eveningDayAge(iso)` | Écart en jours civils locaux entre la date du miroir et aujourd'hui (« Ce soir », « Hier soir ») | [panel-evening.jsx](cockpit/panel-evening.jsx) |
| `formatDateLong(iso)` | Formate la date en français long, initiale capitale (« Samedi 26 avril 2026 ») | [panel-evening.jsx](cockpit/panel-evening.jsx) |
| `formatGeneratedAt(ts)` | Formate l'heure réelle d'écriture (« 20:09 ») | [panel-evening.jsx](cockpit/panel-evening.jsx) |

## Back — sources de données
Table `daily_mirror` — 1 ligne par jour, PK `mirror_date` :
- `summary_html` text — corps HTML du récap (<p>, <strong>)
- `stats` jsonb — métriques d'usage agrégées (sections_visited, links_clicked_count, ideas_*, strava, withings, morning_brief_present)
- `generated_at` timestamptz — horodatage de la génération

RLS : SELECT pour `authenticated`, INSERT/UPDATE pour `service_role` uniquement (la routine Cowork écrit via MCP).

## Back — pipelines qui alimentent
- **Routine Cowork "Miroir du soir cockpit"** (cadence quotidienne, écrite vers 19:09 UTC d'après `generated_at`, soit 20 h ou 21 h à Paris selon la saison, et non 19 h Paris comme annoncé jusqu'ici ; sandbox cloud Anthropic, modèle Claude Haiku 4.5) → lit `usage_events`, `articles`, `business_ideas`, `weekly_challenges`, `strava_activities`, `withings_measurements`, `daily_briefs` du jour ; UPSERT dans `daily_mirror`. `weekly_challenges` n'a plus d'écrivain depuis le retrait des challenges (ADR-58) : table orpheline, elle ne remonte plus rien de neuf au miroir. Doc : [docs/cowork-routines/daily-mirror.md](docs/cowork-routines/daily-mirror.md).
- Aucun pipeline Python local — best-effort cloud assumé.

## Appels externes
- `window.sb.query("daily_mirror", "select=mirror_date,summary_html,stats,generated_at&order=mirror_date.desc&limit=1")` : le dernier miroir écrit, plus seulement celui du jour (qui laissait l'onglet vide de 1 h à environ 20 h).
- `window.DOMPurify.sanitize()` : filtre HTML côté front ; repli en texte s'il manque.

## Dépendances
- **Onglets aval** : `brief` (bouton retour).
- **Onglets amont** : `brief`, dont la carte « Miroir d'hier soir » du poste de pilotage mène ici ([tab-brief.md](tab-brief.md)).
- **Pipelines** : routine Cowork "Miroir du soir cockpit".
- **Variables d'env / secrets** : Cowork connecté au MCP Supabase avec service_role.

## États & edge cases
- **Loading** : `.evening--loading` avec eyebrow + "Chargement…".
- **Miroir du jour pas encore écrit** : le miroir de la veille, daté « Hier soir », avec « celui du jour n'est pas encore écrit » sous l'heure d'écriture.
- **Table vide** : « Aucun miroir écrit pour l'instant », sans heure promise.
- **Erreur fetch** : `.evening--empty` avec message d'erreur générique + bouton retour brief.
- **Journée silencieuse** : la routine insère quand même une ligne avec un seul paragraphe assumant le silence (62 lignes sur 203 au 2026-11-24) ; l'onglet l'affiche en retrait, la carte du Brief l'écarte.
- **HTML hostile** : DOMPurify retire tout sauf `<p>`, `<strong>`, `<em>`, `<br>`, sans attribut ; sans DOMPurify, texte seul.

## Limitations connues / TODO
- [ ] Pas de navigation vers les miroirs des jours précédents (V2 : carrousel ou date picker).
- [ ] Pas de notification push à 19h05 quand le miroir est généré.
- [ ] Pas de "miroir hebdo" agrégé sur 7 jours.
- [ ] Pas d'édition manuelle du miroir depuis le front (lecture seule).
- [ ] Si la routine Cowork tombe plusieurs jours d'affilée, aucune alerte — il faut ouvrir Cowork pour le voir.

## Dernière MAJ
2026-11-24 : l'onglet affiche le DERNIER miroir écrit, daté (« Ce soir », « Hier soir ») avec son heure réelle d'écriture, au lieu de la seule ligne du jour : il était vide de 1 h à environ 20 h, alors que le Brief y renvoie désormais le matin (carte « Miroir d'hier soir »). « 19:00 » écrit en dur retiré ; plus de repli en HTML brut si DOMPurify manque ; gabarit « Journée silencieuse » affiché en retrait.

2026-11-24 : retrait du bouton « Demander à Jarvis » (ADR-57), dans le récap comme dans l'état d'attente : il ne reste que le retour au Brief. Note sur `weekly_challenges`, encore lue par la routine mais orpheline depuis ADR-58.

2026-08-21 — **portage mobile (vague 1), audit lecture seule.** Aucune section à replier (pas de `PanelSection` ici). Seul correctif : `.evening-foot .btn` remonté à 44px de haut sous 760px (cible tactile WCAG 2.1 AAA), dans `cockpit/styles-mobile.css`. Voir « Front — structure UI » et ADR-46.

2026-04-26 — création initiale (panel + route + entrée sidebar Aujourd'hui, table `daily_mirror`, doc routine Cowork) ; alignement groupe sur le runtime suite au refacto NAV en source unique.
