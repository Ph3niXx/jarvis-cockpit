// ═══════════════════════════════════════════════════════════════
// PANEL MÉDIATHÈQUE — tracker anime / séries / films
// ─────────────────────────────────────────────
// Bandeau Sorties (Task 10) · Bibliothèque (cartes franchise, statuts
// dérivés) · Recherche AniList + TMDB, fiche préversion/ajout (Task 8) ·
// Fiche bibliothèque + progression (Task 9).
//
// DEUX ÉTAGES DE PORTÉE, et l'ordre de rendu est ce qui les distingue (ADR-42) :
// au-dessus des onglets, ce qui regarde toute la bibliothèque (bandeau Sorties,
// bande « Ce soir ») ; en dessous, ce qui appartient au rayon ouvert (hero,
// rail, agenda, collection). Avant de déplacer un bloc dans ce fichier, se
// demander à quel étage il appartient — un composant qui change de côté change
// de sens.
// Données : window.MEDIATHEQUE_DATA (T2 brut) — statuts dérivés et libellés
// calculés par cockpit/lib/mediatheque-view.js (window.mdtView).
// Spec : docs/superpowers/specs/2026-07-14-mediatheque-anime-tracker-design.md
//
// Globales du navigateur lues SANS préfixe (document, speechSynthesis,
// cockpitDataLoader via mdtLoader()) : tests/test_mediatheque_entry.mjs vérifie
// que chaque globale lue avec le préfixe a un fournisseur chargé par
// mediatheque.html, et sa table ne connaît pas ces trois-là.
// cockpitDataLoader est fourni par cockpit/lib/data-loader.js, chargé par les
// deux pages d'entrée.
// ═══════════════════════════════════════════════════════════════

const { useState: useMdtState, useMemo: useMdtMemo, useEffect: useMdtEffect, useRef: useMdtRef } = React;

// ── Délégués vers la logique pure ──────────────────────────────
// Source de vérité : cockpit/lib/mediatheque-view.js (testé sous node par
// tests/test_mediatheque_view.mjs). Rien de contractuel ne se calcule ici :
// statuts dérivés, saison courante, libellés et règle du hero y vivent, sinon
// ils dérivent sans qu'aucun test ne le voie. Ces délégués d'une ligne gardent
// les sites d'appel courts (`mdtStatus(chain, progressById, now)`).
// `nowMs` est passé partout : sans lui, un épisode diffusé à 15 h ne compterait
// qu'au sync suivant (voir released() côté vue).
function mdtReleased(e, nowMs) { return window.mdtView.released(e, nowMs); }
function mdtStatus(chainEntries, progressById, nowMs) { return window.mdtView.status(chainEntries, progressById, nowMs); }
function currentEntryOf(entries, progressById, nowMs) { return window.mdtView.currentEntryOf(entries, progressById, nowMs); }
function mdtCurLabel(cur, progressById, nowMs) { return window.mdtView.curLabel(cur, progressById, nowMs); }
function nextAiringOf(card) { return window.mdtView.nextAiringOf(card); }
function pickHero(cards) { return window.mdtView.pickHero(cards); }

// Chargeur partagé (cockpit/lib/data-loader.js), lu sans préfixe window. :
// voir l'en-tête. null en démo file:// ou si le script n'a pas chargé.
function mdtLoader() { return typeof cockpitDataLoader !== "undefined" ? cockpitDataLoader : null; }

// ── Réglages du rattrapage en rafale ───────────────────────────
// Le geste réel de l'onglet est le rattrapage : 10 « +1 » en 5 secondes le
// 2026-11-11, 5 en une seconde le 2026-11-17. Une écriture part 400 ms après
// le dernier tap ; la sélection de « Ce soir », du hero et du rail reste gelée
// tant que les taps continuent (3 s de calme), pour qu'aucun titre ne glisse
// sous le doigt.
const MDT_WRITE_DEBOUNCE_MS = 400;
const MDT_FREEZE_MS = 3000;
// Au retour au premier plan après 5 min d'absence, les données sont relues
// (iOS suspend l'application, un onglet de PC reste ouvert des jours).
const MDT_STALE_MS = 5 * 60 * 1000;
const MDT_CLOCK_MS = 5 * 60 * 1000;          // l'heure avance : épisodes sortis, bascule du soir
const MDT_RELOAD_AFTER_MS = 6 * 3600 * 1000; // onglet resté visible des heures : relecture complète
// « Vu ? » au retour d'un « Regarder » : un épisode d'anime dure 24 min.
const MDT_WATCH_MIN_MS = 15 * 60 * 1000;
const MDT_WATCH_MAX_MS = 6 * 3600 * 1000;
const MDT_TOAST_MS = { progress: 6000, rate: 15000, watched: 20000, info: 4500, error: 8000 };

// ── Budget « Ce soir » ─────────────────────────────────────────
// Daté du jour de DÉBUT de session, pas du jour calendaire : entre minuit et
// 2 h on est encore dans la soirée de la veille. Sans ça, choisir « 2 h+ » à
// 23 h 50 se réinitialiserait dix minutes plus tard, en plein film.
const MDT_BUDGET_KEY = "mdt.tonightBudget";

function mdtSessionDay(nowMs) {
  const d = new Date(nowMs);
  if (d.getHours() < 2) d.setDate(d.getDate() - 1);
  // Date locale, pas toISOString() : celui-ci convertit en UTC et ferait
  // basculer la clé d'un jour dans les fuseaux à l'est de Greenwich.
  const p2 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

function mdtReadBudget(nowMs) {
  try {
    const raw = JSON.parse(localStorage.getItem(MDT_BUDGET_KEY) || "null");
    if (raw && raw.d === mdtSessionDay(nowMs)) return raw.b;
  } catch (_) { /* clé corrompue : on repart du défaut */ }
  return 60;
}

function mdtWriteBudget(b, nowMs) {
  try { localStorage.setItem(MDT_BUDGET_KEY, JSON.stringify({ d: mdtSessionDay(nowMs), b })); }
  catch (_) { /* quota plein : le budget vit alors le temps du rendu */ }
}

// kicker + libellé du CTA primaire + affichage du bouton +1 selon le cas.
// `unit` vient de window.mdtView.unitLongOf(cur) : le hero « prochain » se
// lit sur un manga aussi, et « Prochain épisode » sur un tome est faux dans
// l'état le plus courant d'une série qu'on achète — tous les tomes parus lus,
// on attend le suivant. pickHero règle 3 y mène pour toute franchise « à jour »
// sans date de diffusion, ce qu'un manga est par construction.
function heroCopy(kind, unit) {
  switch (kind) {
    case "resume":   return { kicker: "Reprendre", cta: "▶ Reprendre", quick: true };
    case "next_ep":  return { kicker: `Prochain ${unit}`, cta: "Voir la fiche", quick: false };
    case "discover": return { kicker: "À découvrir", cta: "▶ Commencer", quick: false };
    case "seen":     return { kicker: "Déjà vu", cta: "Revoir la fiche", quick: false };
    default:         return { kicker: "", cta: "Voir la fiche", quick: false };
  }
}

function mdtFmtDate(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  } catch { return iso; }
}

// Date d'une première ou d'un événement à la précision RÉELLEMENT connue :
// « 2027 » ou « janv. 2027 » plutôt qu'un « 1 janv. 2027 » inventé.
function mdtFmtFuzzy(dateStr, precision) {
  if (!dateStr) return null;
  if (precision === "year" || precision === "month") {
    return window.mdtView.fuzzyDateLabel(dateStr, precision, Date.now());
  }
  return mdtFmtDate(dateStr);
}

// Date courte pour l'agenda (« 7 août ») : dans un horizon de 90 jours l'année
// n'apporte rien et alourdit une ligne déjà dense. On ne la remet que si elle
// diffère de l'année courante — fin décembre, « 5 janv. 2027 » reste utile.
function mdtFmtShort(ms) {
  const d = new Date(ms);
  const opts = { day: "numeric", month: "short" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("fr-FR", opts);
}

// Les événements « Date annoncée » écrits avant le 2026-11-24 portent la date
// ISO en fin de titre, précédée d'un tiret long, en doublon de la date
// affichée à côté. On la retire à l'affichage ; le sync ne l'écrit plus.
// Tirets construits par leur code (cadratin, demi-cadratin) : la source n'en
// contient pas.
const MDT_ISO_SUFFIX = new RegExp("\\s+[" + String.fromCharCode(0x2014, 0x2013) + "-]\\s+\\d{4}-\\d{2}-\\d{2}$");
function mdtReleaseTitle(t) {
  return String(t || "").replace(MDT_ISO_SUFFIX, "");
}

// Libellé d'une entrée vue jusqu'au bout de ce qui est sorti.
function mdtDoneLabel(entry, watched, nowMs) {
  if (entry.kind === "movie") return window.mdtView.nextEpLabel(entry, watched, nowMs);
  const tag = window.mdtView.kindTag(entry);
  return window.mdtView.entryFinished(entry, watched, nowMs) ? `${tag} · terminée` : `${tag} · à jour`;
}

// ── Lignes de progression : état local et état connu du serveur ─
// Chaque ligne de MEDIATHEQUE_DATA.progress porte, en plus des colonnes :
//   _local          : créée ici, pas encore confirmée par la base ;
//   _srv_updated_at : updated_at tel que la base le connaît (la colonne
//                     updated_at, elle, bouge dès le tap pour le tri) ;
//   _srv_value      : dernière valeur confirmée (pour revenir en arrière).
// L'écriture est CONDITIONNELLE à _srv_updated_at : si un autre appareil a
// écrit entre-temps, rien n'est écrasé (voir mdtPersistProgress).
function mdtRowOf(entryId) {
  const D2 = window.MEDIATHEQUE_DATA;
  return D2 && Array.isArray(D2.progress) ? D2.progress.find((p) => p.entry_id === entryId) || null : null;
}

function mdtSrvOf(row) {
  if (!row || row._local) return { exists: false, updatedAt: null, value: 0 };
  return {
    exists: true,
    updatedAt: row._srv_updated_at || row.updated_at,
    value: row._srv_value != null ? row._srv_value : (row.episodes_watched || 0),
  };
}

function mdtSetLocal(entryId, value) {
  const D2 = window.MEDIATHEQUE_DATA;
  const nowIso = new Date().toISOString();
  const row = mdtRowOf(entryId);
  if (!row) {
    D2.progress.push({ entry_id: entryId, episodes_watched: value, rating: null, updated_at: nowIso, _local: true });
    return;
  }
  if (!row._local) {
    if (row._srv_updated_at == null) row._srv_updated_at = row.updated_at;
    if (row._srv_value == null) row._srv_value = row.episodes_watched || 0;
  }
  row.episodes_watched = value;
  row.updated_at = nowIso;   // « Dernière activité » bouge tout de suite, sans attendre la base
}

function mdtAdoptRow(entryId, server) {
  const D2 = window.MEDIATHEQUE_DATA;
  const i = D2.progress.findIndex((p) => p.entry_id === entryId);
  if (!server) { if (i >= 0) D2.progress.splice(i, 1); return; }
  const fresh = Object.assign({}, server,
    { _local: false, _srv_updated_at: server.updated_at, _srv_value: server.episodes_watched });
  if (i >= 0) Object.assign(D2.progress[i], fresh);
  else D2.progress.push(fresh);
}

function mdtRollbackLocal(entryId) {
  const D2 = window.MEDIATHEQUE_DATA;
  const row = mdtRowOf(entryId);
  if (!row) return;
  if (row._local) {
    const i = D2.progress.indexOf(row);
    if (i >= 0 && row.rating == null) D2.progress.splice(i, 1);
    else row.episodes_watched = 0;
    return;
  }
  const srv = mdtSrvOf(row);
  row.episodes_watched = srv.value;
  row.updated_at = srv.updatedAt;
}

function mdtRemoveWhere(arr, pred) {
  if (!Array.isArray(arr)) return;
  for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) arr.splice(i, 1);
}

async function mdtHeaders() {
  try { if (window.sb.freshHeaders) return await window.sb.freshHeaders(); } catch (_) { /* jeton illisible : on tente avec l'actuel */ }
  return window.sb.headers;
}

// Écriture d'une valeur ABSOLUE, protégée contre une valeur plus récente en
// base. Ligne connue : PATCH conditionné à son updated_at. Ligne inconnue :
// insertion qui ignore un doublon. Zéro ligne touchée = quelqu'un a écrit
// entre-temps (le PC a déclaré 8, le téléphone en était à 5) : on relit la
// ligne au lieu d'écraser. Rend { status: "ok" | "conflict", row }.
async function mdtPersistProgress(entryId, value) {
  const base = window.SUPABASE_URL + "/rest/v1/media_progress";
  const headers = await mdtHeaders();
  const srv = mdtSrvOf(mdtRowOf(entryId));
  const nowIso = new Date().toISOString();
  const res = srv.exists
    ? await fetch(`${base}?entry_id=eq.${entryId}&updated_at=eq.${encodeURIComponent(srv.updatedAt)}`, {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json", "Prefer": "return=representation" },
        body: JSON.stringify({ episodes_watched: value, updated_at: nowIso }),
      })
    : await fetch(`${base}?on_conflict=entry_id`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", "Prefer": "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify([{ entry_id: entryId, episodes_watched: value, updated_at: nowIso }]),
      });
  if (!res.ok) throw new Error("progress " + res.status);
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length) return { status: "ok", row: rows[0] };
  return { status: "conflict", row: await mdtRereadProgress(entryId, headers) };
}

async function mdtRereadProgress(entryId, headers) {
  const res = await fetch(`${window.SUPABASE_URL}/rest/v1/media_progress?entry_id=eq.${entryId}&select=*`, { headers });
  if (!res.ok) throw new Error("progress reread " + res.status);
  const rows = await res.json();
  return (Array.isArray(rows) && rows[0]) || null;
}

// Annulation d'une rafale qui avait CRÉÉ la ligne : on la supprime, sous la
// même garde que l'écriture.
async function mdtDeleteProgress(entryId) {
  const srv = mdtSrvOf(mdtRowOf(entryId));
  if (!srv.exists) return { status: "ok", row: null };
  const headers = await mdtHeaders();
  const res = await fetch(
    `${window.SUPABASE_URL}/rest/v1/media_progress?entry_id=eq.${entryId}&updated_at=eq.${encodeURIComponent(srv.updatedAt)}`,
    { method: "DELETE", headers: { ...headers, "Prefer": "return=representation" } });
  if (!res.ok) throw new Error("progress delete " + res.status);
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length) return { status: "ok", row: null };
  return { status: "conflict", row: await mdtRereadProgress(entryId, headers) };
}

function MdtStepper({ entry, progressById, onProgress, now }) {
  const [editing, setEditing] = useMdtState(false);
  const cancelEditRef = useMdtRef(false);
  const watched = progressById.get(entry.id) || 0;
  const released = mdtReleased(entry, now);
  const unitLong = window.mdtView.unitLongOf(entry);
  // Un manga dont AniList ne connaît pas encore le nombre de tomes donnerait
  // max=0, donc un stepper désactivé sur une série qu'on est en train de lire.
  // On le déplafonne plutôt que de le condamner.
  const uncapped = entry.kind === "manga" && entry.episodes_total == null;
  const max = released;
  const disabled = entry.airing_status === "NOT_YET_RELEASED" || (max === 0 && !uncapped);
  const clamp = (v) => (uncapped ? Math.max(0, v) : Math.max(0, Math.min(max, v)));
  // Une valeur inchangée n'écrit rien : pas de requête, pas d'événement, et
  // surtout pas de « mise à jour » qui ferait remonter le titre dans le tri.
  const write = (v) => { if (v !== watched) onProgress(entry, v, { origin: "fiche" }); };
  // Dénominateur : pour une saison en diffusion on montre les épisodes SORTIS
  // à date (released), pas le total planifié — évite le « x/? » quand AniList
  // n'a pas encore renseigné episodes_total. Le total prévu reste en contexte.
  const total = entry.episodes_total;
  const countLabel =
    entry.kind === "manga"
      ? `${watched}/${total != null ? total : "?"}`
      : entry.airing_status === "RELEASING"
      ? (total != null && total > released ? `${watched}/${released} · ${total} prévus` : `${watched}/${released}`)
      : entry.airing_status === "NOT_YET_RELEASED"
        ? `${watched}/${total != null ? total : "—"}`
        : `${watched}/${total != null ? total : (released || "?")}`;
  return (
    <div className="mdt-stepper">
      <button type="button" disabled={disabled || watched <= 0} onClick={() => write(clamp(watched - 1))}
        aria-label={`Un ${unitLong} de moins`}>−</button>
      {editing ? (
        <span className="mdt-stepper-count">
          <input
            autoFocus type="number" inputMode="numeric" min="0" max={uncapped ? undefined : max} defaultValue={watched}
            aria-label={`Nombre de ${unitLong}s ${entry.kind === "manga" ? "lus" : "vus"}`}
            onBlur={(e) => {
              setEditing(false);
              if (cancelEditRef.current) { cancelEditRef.current = false; return; }
              // Champ vidé : on n'écrit pas 0, on abandonne la saisie.
              const raw = String(e.target.value).trim();
              if (raw === "") return;
              const n = Number(raw);
              if (!Number.isFinite(n)) return;
              write(clamp(Math.round(n)));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.target.blur();
              if (e.key === "Escape") { cancelEditRef.current = true; e.target.blur(); }
            }}
          />
        </span>
      ) : (
        <button type="button" className="mdt-stepper-count" disabled={disabled}
          onClick={() => setEditing(true)} aria-label={`${countLabel}, modifier`}>
          {countLabel}
        </button>
      )}
      <button type="button" disabled={disabled || (!uncapped && watched >= max)} onClick={() => write(clamp(watched + 1))}
        aria-label={`Un ${unitLong} de plus`}>+</button>
      <button type="button" disabled={disabled || watched >= max} className="mdt-chip" style={{ marginLeft: 4 }}
        onClick={() => write(max)} title={`Marquer tous les ${unitLong}s sortis comme ${entry.kind === "manga" ? "lus" : "vus"}`}>✓ {entry.kind === "manga" ? "lue" : "vue"}</button>
    </div>
  );
}

function MdtRating({ entry, ratingById, onRating }) {
  const [editing, setEditing] = useMdtState(false);
  const rating = ratingById.get(entry.id);
  const clamp = (v) => Math.max(0, Math.min(100, v));
  if (editing) {
    return (
      <span className="mdt-rating">
        <input
          autoFocus type="number" inputMode="numeric" min="0" max="100"
          defaultValue={rating != null ? rating : ""}
          aria-label="Note sur 100"
          onBlur={(e) => {
            setEditing(false);
            const raw = e.target.value.trim();
            onRating(entry, raw === "" ? null : clamp(Number(raw) || 0), "fiche");
          }}
          onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") setEditing(false); }}
        />
      </span>
    );
  }
  return (
    <span className="mdt-rating">
      <button type="button" className={`mdt-rating-pill ${rating != null ? "is-rated" : ""}`}
        onClick={() => setEditing(true)} title="Noter (0–100)">
        {rating != null ? rating : "Noter"}
      </button>
    </span>
  );
}

function FicheFranchise({ fiche, D, progressById, ratingById, onClose, onAdd, onProgress, onRemove, onShelve, onRating, now }) {
  // Normalise les deux modes vers un shape commun d'affichage.
  let head, rows;
  if (fiche.mode === "preview") {
    if (fiche.loading) return (
      <div className="mdt-modal-backdrop" onClick={onClose}>
        <div className="mdt-modal" onClick={(e) => e.stopPropagation()}>
          <button className="mdt-fiche-close" onClick={onClose} aria-label="Fermer la fiche">✕</button>
          <div className="mdt-spinner">Construction de la fiche franchise…</div>
        </div>
      </div>
    );
    if (fiche.src === "tmdb") {
      // On réutilise les mappers, qui produisent déjà le vocabulaire commun :
      // la fiche n'a jamais à connaître la forme brute de l'API TMDB, et ce
      // qu'elle montre en prévisualisation est exactement ce qui sera écrit.
      const fr = window.tmdb.toFranchiseRow(fiche.detail, fiche.kind);
      head = {
        cover: fr.cover_url, banner: fr.banner_url || fr.cover_url || null,
        title: fr.title_english || "?", romaji: null, native: fr.title_native,
        genres: (fr.genres || []).join(" · "), synopsis: fr.synopsis,
      };
      rows = window.tmdb.toEntryRows(fiche.detail, fiche.kind).map((e) => ({
        key: e.source_id, in_main_chain: e.in_main_chain, kind: e.kind,
        season_number: e.season_number, title: e.title_english,
        status: e.airing_status, episodes_total: e.episodes_total,
        start_date: e.start_date, precision: "day", next_episode_number: e.next_episode_number,
        next_episode_airing_at: e.next_episode_airing_at, entry: null,
      }));
    } else {
      const root = fiche.mediaById[fiche.built.root_id];
      head = {
        cover: root.coverImage && root.coverImage.large,
        banner: root.bannerImage || (root.coverImage && root.coverImage.large) || null,
        title: (root.title && (root.title.english || root.title.romaji)) || "?",
        romaji: root.title && root.title.romaji, native: root.title && root.title.native,
        genres: (root.genres || []).join(" · "), synopsis: null,
      };
      rows = fiche.built.entries.map((e) => {
        const m = fiche.mediaById[e.source_id];
        return {
          key: e.source_id, in_main_chain: e.in_main_chain, kind: e.kind, season_number: e.season_number,
          title: (m.title && (m.title.english || m.title.romaji)) || "?",
          status: m.status, episodes_total: m.episodes != null ? m.episodes : (m.format === "MOVIE" ? 1 : null),
          start_date: window.anilist.fuzzyDate(m.startDate),
          // La fiche en direct connaît la VRAIE précision (date AniList brute).
          precision: window.anilist.fuzzyPrecision ? window.anilist.fuzzyPrecision(m.startDate) : null,
          next_episode_number: m.nextAiringEpisode && m.nextAiringEpisode.episode,
          next_episode_airing_at: m.nextAiringEpisode && m.nextAiringEpisode.airingAt ? new Date(m.nextAiringEpisode.airingAt * 1000).toISOString() : null,
          entry: null,
        };
      });
    }
  } else {
    const f = D.franchises.find((x) => x.id === fiche.franchiseId);
    if (!f) return null;
    const entries = D.entries.filter((e) => e.franchise_id === f.id).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    head = { cover: f.cover_url, banner: f.banner_url || f.cover_url || null, title: f.title_english || f.title_romaji, romaji: f.title_romaji,
      native: f.title_native, genres: (f.genres || []).join(" · "), synopsis: f.synopsis, franchise: f };
    rows = entries.map((e) => ({
      key: e.id, in_main_chain: e.in_main_chain, kind: e.kind, season_number: e.season_number,
      title: e.title_english || e.title_romaji, status: e.airing_status, episodes_total: e.episodes_total,
      start_date: e.start_date, precision: window.mdtView.datePrecisionOf(e), next_episode_number: e.next_episode_number,
      next_episode_airing_at: e.next_episode_airing_at, entry: e,
    }));
  }
  const chain = rows.filter((r) => r.in_main_chain);
  const bonus = rows.filter((r) => !r.in_main_chain);
  const rowLabel = (r) => r.kind === "season" ? `S${r.season_number}` : (r.kind === "movie" ? "Film" : r.kind.toUpperCase());
  const STATUS_FR = { FINISHED: "Terminée", RELEASING: "En diffusion", NOT_YET_RELEASED: "Annoncée", CANCELLED: "Annulée", HIATUS: "En pause" };
  // "Saisons & films canon" est faux pour un manga (ni saison, ni film) --
  // determine via la premiere ligne connue, chain ou bonus, jamais rows[0] au
  // hasard puisque chain est ce que ce titre introduit juste en dessous.
  const chainLabel = (chain[0] || bonus[0]) && (chain[0] || bonus[0]).kind === "manga" ? "Tomes" : "Saisons & films canon";
  // RELEASING vaut specifiquement "diffusion" (calendrier de chaine/streaming) :
  // faux sur un manga, qui parait, ne diffuse pas. Les quatre autres statuts
  // (terminee/annoncee/annulee/en pause) s'appliquent tels quels a un tome
  // comme a une saison, aucune branche necessaire.
  const statusLabel = (r) => (r.kind === "manga" && r.status === "RELEASING") ? "En publication" : (STATUS_FR[r.status] || r.status);
  // Une saison annoncée montre sa date à la précision connue (« 2027 »,
  // « avr. 2027 », « 9 avr. 2027 ») ; les autres, leur seule année.
  const dateLabel = (r) => {
    if (!r.start_date) return "date ?";
    if (r.status === "NOT_YET_RELEASED") return mdtFmtFuzzy(r.start_date, r.precision || "day");
    return r.start_date.slice(0, 4);
  };

  return (
    <div className="mdt-modal-backdrop" onClick={onClose}>
      <div className="mdt-modal" role="dialog" aria-modal="true" aria-label={head.title} onClick={(e) => e.stopPropagation()}>
        <button className="mdt-fiche-close" onClick={onClose} aria-label="Fermer la fiche">✕</button>
        <div className="mdt-fiche-head" style={head.banner ? { backgroundImage: `url(${head.banner})` } : undefined}>
          <div className="mdt-fiche-scrim" />
          <div className="mdt-fiche-head-inner">
            <h2>{head.title}</h2>
            <p className="mdt-fiche-native">{head.romaji}{head.native ? ` · ${head.native}` : ""}</p>
            <p className="mdt-fiche-meta">{head.genres}</p>
            {head.franchise && head.franchise.shelved &&
              <span className="mdt-badge mdt-badge--shelved" style={{ marginTop: 6, display: "inline-block" }}>Mis de côté</span>}
          </div>
        </div>
        {head.synopsis && <p className="mdt-fiche-synopsis">{head.synopsis}</p>}

        <div className="mdt-section-label">{chainLabel}</div>
        {chain.map((r) => (
          <div key={r.key} className="mdt-entry">
            <div className="mdt-entry-info">
              <strong>{rowLabel(r)}</strong> · {r.title}
              <div className="mdt-entry-sub">
                {dateLabel(r)} · {r.episodes_total != null ? `${r.episodes_total} ${window.mdtView.unitOf(r)}` : `${window.mdtView.unitOf(r)} ?`} · {statusLabel(r)}
                {/* r.next_episode_number est toujours null pour un manga : AniList ne
                    renvoie pas de nextAiringEpisode pour le type MANGA (fait cite dans
                    mediatheque-view.js::released()). Cette branche ne peut donc jamais
                    s'afficher sur un tome -- pas de garde kind necessaire ici. */}
                {r.status === "RELEASING" && r.next_episode_number
                  ? ` · ép. ${r.next_episode_number} le ${mdtFmtDate(r.next_episode_airing_at)}` : ""}
              </div>
            </div>
            {r.entry && onProgress && <MdtStepper entry={r.entry} progressById={progressById} onProgress={onProgress} now={now} />}
            {r.entry && onRating && <MdtRating entry={r.entry} ratingById={ratingById} onRating={onRating} />}
          </div>
        ))}

        {bonus.length > 0 && <>
          <div className="mdt-section-label">Bonus (hors progression)</div>
          {bonus.map((r) => (
            <div key={r.key} className="mdt-entry">
              <div className="mdt-entry-info">
                <strong>{rowLabel(r)}</strong> · {r.title}
                <div className="mdt-entry-sub">{dateLabel(r)} · {r.episodes_total != null ? `${r.episodes_total} ${window.mdtView.unitOf(r)}` : `${window.mdtView.unitOf(r)} ?`}</div>
              </div>
              {r.entry && onProgress && <MdtStepper entry={r.entry} progressById={progressById} onProgress={onProgress} now={now} />}
              {r.entry && onRating && <MdtRating entry={r.entry} ratingById={ratingById} onRating={onRating} />}
            </div>
          ))}
        </>}

        <div className="mdt-fiche-actions">
          {fiche.mode === "preview"
            ? <button className="mdt-btn" onClick={onAdd}>+ Ajouter à ma bibliothèque</button>
            : <>
                {onShelve && <button className="mdt-btn mdt-btn--ghost" onClick={onShelve}>
                  {head.franchise && head.franchise.shelved ? "Réactiver" : "Mettre de côté"}</button>}
                <button className="mdt-btn mdt-btn--ghost" onClick={onRemove}>Retirer de ma bibliothèque</button>
              </>}
          <button className="mdt-btn mdt-btn--ghost" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  );
}

// Événements non acquittés uniquement — le calendrier des prochaines diffusions
// est passé dans <MdtWeek> (semainier). La date suit la précision connue de
// l'entrée : une suite annoncée pour « 2027 » ne s'affiche pas « 1 janv. 2027 ».
function MdtReleasesStrip({ D, onAck }) {
  const events = D.releases.filter((r) => !r.acknowledged);
  if (!events.length) return null;
  const entryById = new Map(D.entries.map((e) => [e.id, e]));
  const dateOf = (r) => {
    if (!r.event_date) return mdtFmtDate(r.detected_at);
    const e = entryById.get(r.entry_id);
    const precision = e && e.start_date === r.event_date ? window.mdtView.datePrecisionOf(e) : "day";
    return mdtFmtFuzzy(r.event_date, precision);
  };
  return (
    <section className="mdt-releases" aria-label="Sorties">
      <div className="mdt-releases-head">Sorties de ta bibliothèque</div>
      {events.map((r) => {
        const title = mdtReleaseTitle(r.title);
        return (
          <div key={r.id} className="mdt-release">
            <span>🆕 {title}</span>
            <span className="mdt-release-date">{dateOf(r)}</span>
            <button type="button" className="mdt-release-ack" onClick={() => onAck(r)} title="Marquer comme vu"
              aria-label={`Acquitter : ${title}`}>✓</button>
          </div>
        );
      })}
    </section>
  );
}

// Agenda des diffusions : une ligne par jour qui a quelque chose, jaquette à
// l'appui, jours creux repliés en une seule ligne. La grille de 7 colonnes
// qu'il remplace donnait le même poids visuel à un jour vide qu'à un jour
// chargé et laissait ~120 px de large à des titres de 40 caractères : il
// fallait lire chaque case pour savoir laquelle portait quelque chose.
function MdtWeek({ D, tick, section, onOpen, now }) {
  // Le filtre de section s'applique via la map de franchises : buildWeek écarte
  // déjà toute entrée dont la franchise est absente, on n'a donc pas à
  // dupliquer la règle côté logique pure.
  const franchiseById = useMdtMemo(
    () => new Map(D.franchises
      .filter((f) => window.mdtView.typeOf(f) === section)
      .map((f) => [f.id, f])),
    [D.franchises, section, tick]);
  const week = useMdtMemo(
    () => window.mdtView.buildWeek(D.entries, franchiseById, now),
    [D.entries, franchiseById, tick, now]);

  if (!week.count && !week.later.length) return null;

  // Repère relatif d'abord : « demain » se lit sans calcul mental, « dim. 26 » non.
  const relDay = (i) => (i === 0 ? "aujourd'hui" : i === 1 ? "demain" : null);
  const weekday = (ts) => new Date(ts).toLocaleDateString("fr-FR", { weekday: "short" });
  const dayNum = (ts) => new Date(ts).getDate();
  const quietLabel = (ts, i) =>
    relDay(i) || new Date(ts).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
  const timeLabel = (ts) => new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const open = (item) => {
    onOpen(item.franchiseId);
    mdtTrack("mediatheque_week_click", { days_ahead: item.daysAhead, entry_kind: item.kind });
  };
  const laterNote = (item) => {
    if (item.reason === "undated") return "date inconnue";
    if (item.reason === "premiere") {
      return item.precision === "month"
        ? `première ${window.mdtView.fuzzyDateLabel(item.dateStr, "month", now)}`
        : `première ${mdtFmtShort(item.at)}`;
    }
    return `ép. ${item.ep || "?"} · ${mdtFmtShort(item.at)}`;
  };
  // Une diffusion TMDB n'a qu'une date : pas d'heure inventée.
  const epLabel = (item) => (item.dateOnly ? `ép. ${item.ep}` : `ép. ${item.ep} · ${timeLabel(item.at)}`);

  const withIndex = week.days.map((d, i) => ({ d, i }));
  const filled = withIndex.filter((x) => x.d.items.length);
  const quiet = withIndex.filter((x) => !x.d.items.length);

  return (
    <section className="mdt-section" aria-label="Cette semaine">
      <div className="mdt-section-head">
        <h3 className="mdt-section-title">Cette semaine</h3>
        {week.count > 0 && <span className="mdt-section-count">{week.count}</span>}
      </div>

      {filled.length > 0 && (
        <ol className="mdt-agenda">
          {filled.map(({ d, i }) => (
            <li key={d.ts} className={`mdt-agenda-day ${i === 0 ? "is-today" : ""}`}>
              <div className="mdt-agenda-date">
                <span className="mdt-agenda-wd">{relDay(i) || weekday(d.ts)}</span>
                <span className="mdt-agenda-num">{dayNum(d.ts)}</span>
              </div>
              <div className="mdt-agenda-items">
                {d.items.map((item) => (
                  <button key={item.entryId} className="mdt-agenda-item" onClick={() => open(item)}>
                    {item.cover
                      ? <img className="mdt-agenda-thumb" src={item.cover} alt="" loading="lazy" />
                      : <span className="mdt-agenda-thumb" />}
                    <span className="mdt-agenda-txt">
                      <span className="mdt-agenda-name">{item.label}</span>
                      <span className="mdt-agenda-ep">
                        {item.ep ? epLabel(item) : "première"}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}

      {filled.length === 0
        ? <p className="mdt-agenda-quiet mdt-agenda-quiet--all">Rien de prévu d'ici sept jours.</p>
        : quiet.length > 0 && (
          <p className="mdt-agenda-quiet">
            <span className="mdt-agenda-quiet-days">
              {quiet.map(({ d, i }) => (
                <span key={d.ts} className={i === 0 ? "is-today" : undefined}>{quietLabel(d.ts, i)}</span>
              ))}
            </span>
            {" — rien de prévu"}
          </p>
        )}

      {week.later.length > 0 && (
        <div className="mdt-week-later">
          <span className="mdt-week-later-lbl">plus tard</span>
          {week.later.map((item) => (
            <button key={item.entryId} className="mdt-later-pill" onClick={() => open(item)}>
              <strong>{item.label}</strong>
              <span>{laterNote(item)}</span>
            </button>
          ))}
          {week.laterTotal > week.later.length &&
            <span className="mdt-week-later-more">+{week.laterTotal - week.later.length}</span>}
        </div>
      )}
    </section>
  );
}

// Bouton « Regarder » : un lien, pas un bouton (nouvel onglet, rel protégé),
// affiché seulement quand un service joignable depuis la France est connu.
// Le site vient d'AniList ou de TMDB : rendu en texte, jamais en HTML.
function MdtWatchLink({ link, compact, onClick }) {
  if (!link) return null;
  const tmdb = link.source === "tmdb";
  const label = tmdb ? "Où regarder" : "Regarder";
  const aria = tmdb
    ? `Où regarder en France : ${link.site}, données JustWatch via TMDB (nouvel onglet)`
    : `Regarder ${link.episode ? `l'épisode ${link.episode} ` : ""}sur ${link.site} (nouvel onglet)`;
  return (
    <a className={"mdt-watch" + (compact ? " mdt-watch--compact" : "")} href={link.url}
      target="_blank" rel="noopener noreferrer" aria-label={aria}
      title={tmdb ? "Disponibilités en France, données JustWatch via TMDB" : undefined}
      onClick={onClick}>
      <span aria-hidden="true">▶</span> {label}
      <span className="mdt-watch-site">{link.site}{tmdb ? " · JustWatch" : ""}</span>
    </a>
  );
}

function MdtHero({ hero, progressById, onOpen, onProgress, now }) {
  if (!hero) {
    return (
      <section className="mdt-hero mdt-hero--empty">
        <div className="mdt-hero-inner">
          <div className="mdt-hero-kicker">Ta médiathèque</div>
          <h2 className="mdt-hero-title">Commence ta collection</h2>
          <p className="mdt-hero-meta">Cherche un anime ci-dessous pour l'ajouter à ta bibliothèque.</p>
        </div>
      </section>
    );
  }
  const { card, kind } = hero;
  const fr = card.f;
  const cur = currentEntryOf(card.entries, progressById, now);
  const st = card.st;
  // cur peut être null si tout est rattrapé (currentEntryOf) -- exactement le
  // cas manga "à jour" que ce correctif cible. On retombe sur card.entries[0]
  // pour connaître le kind même sans entrée "courante" ; unitLongOf gère déjà
  // un argument absent (retombe sur "épisode"), donc ceci ne peut pas planter.
  const copy = heroCopy(kind, window.mdtView.unitLongOf(cur || card.entries[0]));
  const nextAt = nextAiringOf(card);
  const meta = [
    mdtCurLabel(cur, progressById, now),
    st.id === "seen" ? "Terminé" : null,
    kind === "next_ep" && nextAt ? `nouvel ép. ${mdtFmtDate(new Date(nextAt).toISOString())}` : null,
  ].filter(Boolean).join(" · ");
  const pct = st.released ? Math.min(100, Math.round((100 * st.watched) / st.released)) : 0;
  const bg = fr.banner_url || fr.cover_url;
  const openFiche = () => {
    onOpen(fr);
    mdtTrack("mediatheque_hero_action", {
      action: kind === "resume" ? "resume" : kind === "discover" ? "start" : "open", status: st.id });
  };
  return (
    <section className="mdt-hero" style={bg ? { backgroundImage: `url(${bg})` } : undefined}>
      <div className="mdt-hero-scrim" />
      <div className="mdt-hero-inner">
        <div className="mdt-hero-kicker">{copy.kicker}</div>
        <h2 className="mdt-hero-title">{fr.title_english || fr.title_romaji}</h2>
        {meta && <p className="mdt-hero-meta">{meta}</p>}
        {st.watched > 0 && st.id !== "seen" && (
          <div className="mdt-hero-bar" aria-hidden="true"><div style={{ width: pct + "%" }} /></div>
        )}
        <div className="mdt-hero-actions">
          <button className="mdt-btn mdt-hero-cta" onClick={openFiche}>{copy.cta}</button>
          {copy.quick && cur && (
            <button type="button" className="mdt-btn mdt-btn--ghost mdt-hero-quick"
              disabled={(progressById.get(cur.id) || 0) >= mdtReleased(cur, now)}
              onClick={() => onProgress(cur, Math.min(mdtReleased(cur, now), (progressById.get(cur.id) || 0) + 1), { origin: "hero" })}>
              +1 {window.mdtView.unitLongOf(cur)}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// ── Bande « Ce soir » ──────────────────────────────────────────
// Remplace le hero de 18 h à 2 h. Trois propositions au plus, à rôles
// distincts — la sélection vit dans window.mdtView.pickTonight().
const MDT_BUDGETS = [
  { value: 30, label: "30 min" },
  { value: 60, label: "1 h" },
  { value: null, label: "2 h+" },
];

const MDT_ROLE_LABEL = {
  fresh: "Ça vient de sortir",
  resume: "Reprendre",
  discover: "Sortir du lot",
};

// ── Sections ───────────────────────────────────────────────────
// Une section = un `media_type`, et cette table est la seule chose à toucher
// pour en ajouter une (manga, livre…). Elle a remplacé les chips de type
// multi-sélection : ceux-ci vivaient dans l'en-tête de « Ma collection » avec
// « Anime » seul coché par défaut, si bien que les séries et les films — déjà
// supportés de bout en bout depuis ADR-29 — n'étaient jamais visibles.
//
// `japanese` n'est pas un réglage esthétique : pipelines/jp_vocab_sync.py
// filtre `media_type == "anime"`, il n'existe aucun mot pour une franchise
// TMDB. La bande serait structurellement vide ailleurs.
const MDT_SECTION_KEY = "mdt.section";
const MDT_SECTIONS = [
  { id: "anime", label: "Anime",  kicker: "Personnel · anime",
    japanese: true,  emptyHint: "cherche un anime ci-dessus pour commencer",
    searchLabel: "Rechercher un anime" },
  { id: "tv",    label: "Séries", kicker: "Personnel · séries",
    japanese: false, emptyHint: "cherche une série ci-dessus pour commencer",
    searchLabel: "Rechercher une série" },
  { id: "movie", label: "Films",  kicker: "Personnel · films",
    japanese: false, emptyHint: "cherche un film ci-dessus pour commencer",
    searchLabel: "Rechercher un film" },
  { id: "manga", label: "Manga",  kicker: "Personnel · manga",
    japanese: false, emptyHint: "cherche un manga ci-dessus pour commencer",
    searchLabel: "Rechercher un manga" },
];
const MDT_SECTION_IDS = MDT_SECTIONS.map((s) => s.id);

function mdtSectionOf(id) {
  return MDT_SECTIONS.find((s) => s.id === id) || MDT_SECTIONS[0];
}

function mdtReadSection() {
  try {
    const raw = localStorage.getItem(MDT_SECTION_KEY);
    if (raw && MDT_SECTION_IDS.includes(raw)) return raw;
  } catch (_) { /* clé corrompue : on repart du défaut */ }
  return "anime";
}

// Le compteur sur l'onglet rend la section vide lisible AVANT le clic : sans
// lui, « Films » promet un rayon et livre un écran vide.
function MdtSectionTabs({ section, counts, onSelect }) {
  return (
    <div className="mdt-sections" role="tablist" aria-label="Sections de la médiathèque">
      {MDT_SECTIONS.map((s) => (
        <button key={s.id} role="tab" className={`mdt-section-tab ${section === s.id ? "is-active" : ""}`}
          aria-selected={section === s.id} onClick={() => onSelect(s.id)}>
          {s.label}
          <span className="mdt-section-tab-count">{counts[s.id] || 0}</span>
        </button>
      ))}
    </div>
  );
}

function mdtBudgetLabel(budget) {
  const b = MDT_BUDGETS.find((x) => x.value === budget);
  return b ? b.label : "1 h";
}

// ── Bande « Avant l'épisode » : rappel actif ───────────────────
// Le mot seul d'abord. Un tap révèle la lecture et le sens (et la
// prononciation si l'appareil a une voix japonaise), puis on répond
// « je l'avais » ou « pas encore ». La carte reste affichée avec sa réponse :
// la récompense d'un geste n'est plus de faire disparaître le contenu.
//
// Répétition espacée SANS DETTE (mediatheque-view.js::pickJpWords) : trois
// mots au plus, aucun compteur de retard, rien ne s'accumule si on saute une
// soirée : c'est un arriéré de 47 cartes qui a tué l'outil précédent (app
// Atlas, une seule journée de pratique en trois mois).

// Voix japonaise de l'appareil, si elle existe. Les voix arrivent parfois
// après le premier rendu (Chrome) : on réécoute « voiceschanged ».
function useMdtJaVoice() {
  const [voice, setVoice] = useMdtState(null);
  useMdtEffect(() => {
    if (typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") return undefined;
    const pick = () => {
      try {
        const v = (speechSynthesis.getVoices() || []).find((x) => /^ja([-_]|$)/i.test(x.lang || ""));
        setVoice(v || null);
      } catch (_) { setVoice(null); }
    };
    pick();
    try { speechSynthesis.addEventListener("voiceschanged", pick); } catch (_) { /* vieux Safari */ }
    return () => { try { speechSynthesis.removeEventListener("voiceschanged", pick); } catch (_) {} };
  }, []);
  return voice;
}

function mdtSpeak(text, voice) {
  if (!voice || !text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.voice = voice;
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (_) { /* synthèse indisponible : rien à faire */ }
}

function MdtJpCard({ w, onReview, voice }) {
  const [revealed, setRevealed] = useMdtState(false);
  const [answer, setAnswer] = useMdtState(null);   // { row, result }
  const [busy, setBusy] = useMdtState(false);
  const reveal = () => setRevealed(true);
  const respond = async (result) => {
    if (busy) return;
    setBusy(true);
    const row = await onReview(w, result);
    setBusy(false);
    if (row) setAnswer({ row, result });
  };
  return (
    <li className={"mdt-jp-card" + (revealed ? " is-revealed" : "") + (answer ? " is-answered" : "")}>
      {!revealed ? (
        <button type="button" className="mdt-jp-face" onClick={reveal}
          aria-label={`${w.word} : afficher la lecture et le sens`}>
          <span className="mdt-jp-kanji" lang="ja">{w.word}</span>
          <span className="mdt-jp-hint">Tu le lis ? Retourne la carte pour vérifier</span>
        </button>
      ) : (
        <div className="mdt-jp-back">
          <div className="mdt-jp-main">
            <span className="mdt-jp-kanji" lang="ja">{w.word}</span>
            <span className="mdt-jp-reading" lang="ja">{w.reading}</span>
            {voice && (
              <button type="button" className="mdt-jp-say" onClick={() => mdtSpeak(w.reading, voice)}
                aria-label={`Écouter ${w.reading}`} title="Écouter">🔊</button>
            )}
          </div>
          <span className="mdt-jp-meaning">{w.meaning_fr}</span>
          {answer ? (
            <p className="mdt-jp-result" role="status">
              {answer.result === "known" ? "Je l'avais" : "Pas encore"} · {window.mdtView.jpNextLabel(answer.row)}
            </p>
          ) : (
            <div className="mdt-jp-answers" role="group" aria-label={`Ta réponse pour ${w.word}`}>
              <button type="button" className="mdt-jp-btn mdt-jp-btn--known" disabled={busy}
                onClick={() => respond("known")}>Je l'avais</button>
              <button type="button" className="mdt-jp-btn" disabled={busy}
                onClick={() => respond("again")}>Pas encore</button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function MdtJapanese({ pick, onReview, onTouch }) {
  const voice = useMdtJaVoice();
  if (!pick || !pick.key) return null;
  const { words, franchise, featuredHasWords } = pick;
  const title = franchise ? (franchise.title_romaji || franchise.title_english || franchise.title_native) : null;
  if (!words.length) {
    // Rien à réviser : on le dit sobrement plutôt que de faire disparaître la
    // bande : une UI qui s'évapore se lit comme un bug. Seulement si le titre
    // mis en avant a des mots : sans mot, la bande n'a rien à dire.
    if (!featuredHasWords) return null;
    return (
      <section className="mdt-jp mdt-jp--done" aria-label="Avant l'épisode">
        <span className="mdt-jp-kicker">Avant l'épisode</span>
        <p className="mdt-jp-done-text">Rien à réviser ce soir : les mots de ce titre reviendront plus tard.</p>
      </section>
    );
  }
  const featured = franchise && words.some((w) => w.franchise_id === franchise.id);
  return (
    <section className="mdt-jp" aria-label="Avant l'épisode" onClickCapture={onTouch}>
      <header className="mdt-jp-head">
        <span className="mdt-jp-kicker">Avant l'épisode</span>
        <span className="mdt-jp-sub">{featured && title ? title : "Révision"}</span>
      </header>
      <ul className="mdt-jp-words">
        {words.map((w) => <MdtJpCard key={w.word} w={w} onReview={onReview} voice={voice} />)}
      </ul>
    </section>
  );
}

function MdtTonight({ picks, headline, budget, onBudget, progressById, onOpen, onProgress, now, watchFor, onWatch }) {
  return (
    <section className="mdt-tonight" aria-label="Ce soir">
      <header className="mdt-tonight-head">
        <h2 className="mdt-tonight-title">{headline || "Ce soir"}</h2>
        <div className="mdt-tonight-budgets" role="group" aria-label="Temps disponible">
          {MDT_BUDGETS.map((b) => (
            <button key={String(b.value)} type="button"
              className={"mdt-budget" + (b.value === budget ? " is-active" : "")}
              aria-pressed={b.value === budget}
              onClick={() => onBudget(b.value)}>{b.label}</button>
          ))}
        </div>
      </header>

      {picks.length === 0 ? (
        <div className="mdt-tonight-empty">
          <p>Rien qui rentre dans {budget === null ? "ta soirée" : mdtBudgetLabel(budget)}.</p>
          {budget !== null && (
            <button type="button" className="mdt-tonight-widen" onClick={() => onBudget(null)}>
              Élargir à 2 h+
            </button>
          )}
        </div>
      ) : (
        <ul className="mdt-tonight-list">
          {picks.map((p) => {
            const watched = progressById.get(p.entry.id) || 0;
            const rel = mdtReleased(p.entry, now);
            // La sélection est gelée pendant une rafale : la carte peut montrer
            // une saison qu'on vient de finir. Le +1 s'arrête net plutôt que de
            // déborder sur un épisode qui n'existe pas.
            const done = rel > 0 && watched >= rel;
            const title = p.card.f.title_english || p.card.f.title_romaji || "?";
            const aired = p.role === "fresh" ? window.mdtView.airedLabel(p.entry, now) : null;
            const link = done ? null : watchFor(p.card, p.entry, watched);
            return (
              // Indexée par FRANCHISE, pas par rôle : quand un titre change de
              // rôle (Sortir du lot → Reprendre au premier épisode), React ne
              // recycle pas la carte d'un autre titre sous le doigt.
              <li key={p.card.f.id} className="mdt-tonight-card">
                <button type="button" className="mdt-tonight-cover"
                  onClick={() => onOpen(p.card.f)} aria-label={`Ouvrir la fiche de ${title}`}>
                  {p.card.f.cover_url
                    ? <img src={p.card.f.cover_url} alt="" loading="lazy" />
                    : <span className="mdt-tonight-nocover" aria-hidden="true" />}
                </button>
                <div className="mdt-tonight-meta">
                  <span className="mdt-tonight-role">{MDT_ROLE_LABEL[p.role]}{aired ? ` · ${aired}` : ""}</span>
                  <span className="mdt-tonight-name" title={title}>{title}</span>
                  <span className="mdt-tonight-sub">
                    {done ? mdtDoneLabel(p.entry, watched, now) : window.mdtView.nextEpLabel(p.entry, watched, now)}
                    {p.runtime != null ? ` · ${p.runtime} min` : ""}
                  </span>
                  <div className="mdt-tonight-actions">
                    <button type="button" className="mdt-tonight-cta" disabled={done}
                      onClick={() => onProgress(p.entry, Math.min(rel, watched + 1), {
                        origin: "tonight", role: p.role,
                        // Émis une fois par rafale, au premier tap (voir onProgressIntent).
                        pick: { role: p.role, media_type: p.card.f.media_type || "anime",
                          runtime_minutes: p.runtime, budget_min: budget },
                      })}>
                      {/* Jamais de manga ici : pickTonight l'exclut par construction
                         (WATCHABLE_TYPES, mediatheque-view.js, Tâche 1-3) : "+1 épisode"
                         reste toujours vrai ; ne pas le remplacer par unitLongOf. */}
                      {p.role === "discover" && watched === 0 ? "▶ Commencer" : "+1 épisode"}
                    </button>
                    <MdtWatchLink link={link}
                      onClick={() => onWatch(link, p.card, p.entry, watched, "tonight", p.role)} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function MdtRail({ cards, progressById, onOpen, onProgress, now, watchFor, onWatch }) {
  if (!cards.length) return null;
  return (
    <section className="mdt-section" aria-label="Continuer à regarder">
      <div className="mdt-section-head">
        <h3 className="mdt-section-title">Continuer à regarder</h3>
        <span className="mdt-section-count">{cards.length}</span>
      </div>
      <div className="mdt-rail">
        {cards.map((card) => {
          const { f, entries } = card;
          const cur = currentEntryOf(entries, progressById, now);
          const watched = cur ? (progressById.get(cur.id) || 0) : 0;
          const rel = cur ? mdtReleased(cur, now) : 0;
          const pct = rel ? Math.min(100, Math.round((100 * watched) / rel)) : 0;
          const shot = f.banner_url || f.cover_url;
          const link = cur ? watchFor(card, cur, watched) : null;
          return (
            <div className="mdt-rail-card" key={f.id}>
              <button className="mdt-rail-shot" onClick={() => onOpen(f)}
                aria-label={`Ouvrir ${f.title_english || f.title_romaji}`}>
                {shot ? <img src={shot} alt="" loading="lazy" /> : <div className="mdt-rail-ph" />}
                <div className="mdt-rail-bar" aria-hidden="true"><div style={{ width: pct + "%" }} /></div>
              </button>
              <div className="mdt-rail-body">
                <p className="mdt-rail-title">{f.title_english || f.title_romaji}</p>
                <p className="mdt-rail-sub">{window.mdtView.nextEpLabel(cur, watched, now)}</p>
                {cur && (
                  <div className="mdt-rail-actions">
                    <button type="button" className="mdt-chip mdt-rail-plus" disabled={watched >= rel}
                      onClick={() => onProgress(cur, Math.min(rel, watched + 1), { origin: "rail" })}>
                      +1 {window.mdtView.unitLongOf(cur)}
                    </button>
                    <MdtWatchLink link={link} compact
                      onClick={() => onWatch(link, card, cur, watched, "rail", null)} />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MdtCard({ f, entries, st, cur, progressById, onOpen, now }) {
  const chainLen = entries.filter((e) => e.in_main_chain).length;
  const pct = st.released ? Math.min(100, Math.round((100 * st.watched) / st.released)) : 0;
  const showBar = st.watched > 0 && st.id !== "to_watch";
  const curLabel = mdtCurLabel(cur, progressById, now);
  return (
    <div className="mdt-card">
      <button className="mdt-card-poster" onClick={() => onOpen(f)}
        aria-label={`Ouvrir ${f.title_english || f.title_romaji}`}>
        {f.cover_url
          ? <img className="mdt-card-cover" src={f.cover_url} alt="" loading="lazy" />
          : <div className="mdt-card-cover" />}
        <span className={`mdt-card-badge mdt-badge--${st.id}`}>{st.label}</span>
        {showBar && (
          <div className="mdt-card-bar" aria-hidden="true"><div style={{ width: pct + "%" }} /></div>
        )}
      </button>
      <div className="mdt-card-meta">
        <p className="mdt-card-title">{f.title_english || f.title_romaji}</p>
        <p className="mdt-card-sub">{curLabel || st.label} · {chainLen} entrée{chainLen > 1 ? "s" : ""}</p>
      </div>
    </div>
  );
}

// Tout le rayon ouvert (actifs inclus) : c'est la seule vue exhaustive d'une
// section. Repliée par défaut — l'essentiel des franchises est « Vu » et
// n'appelle aucune action. `total` est borné à la SECTION : un « 12 / 47 » sur
// un rayon qui n'en contient que 12 se lirait comme un filtre actif.
// Les chips de type ont quitté cet en-tête pour devenir les onglets du panel
// (ADR-42) ; ne restent ici que le statut et le tri, qui sont propres au rayon.
function MdtCollection({ visible, total, open, onToggle, statusFilter, onStatusFilter,
                         sort, onSort, progressById, onOpen, queryActive, query, emptyHint, manga, now }) {
  return (
    <section className="mdt-section" aria-label="Ma collection">
      <div className="mdt-section-head">
        <button className="mdt-collection-toggle" aria-expanded={open}
          onClick={onToggle} disabled={queryActive || total === 0}>
          <span className="mdt-chev" aria-hidden="true">▸</span>
          <span className="mdt-section-title">Ma collection</span>
          <span className="mdt-section-count">{visible.length}{visible.length !== total ? ` / ${total}` : ""}</span>
        </button>
        {open && !queryActive && (
          <div className="mdt-filters" role="group" aria-label="Filtrer par statut">
            {/* "Tous"/"Mis de côté" ne nomment aucune action de visionnage : ils
                restent tels quels. Les deux autres suivent exactement le même
                partage que status() (mediatheque-view.js) -- watching/up_to_date
                n'y sont pas concernés non plus. */}
            {[["all", "Tous"], ["to_watch", manga ? "À lire" : "À voir"], ["watching", "En cours"], ["seen", manga ? "Lu" : "Vu"], ["shelved", "Mis de côté"]].map(([id, label]) => (
              <button key={id} className={`mdt-chip ${statusFilter === id ? "is-active" : ""}`}
                aria-pressed={statusFilter === id}
                onClick={() => onStatusFilter(id)}>{label}</button>
            ))}
          </div>
        )}
        {open && (
          <select className="mdt-select" value={sort} onChange={(e) => onSort(e.target.value)} aria-label="Trier">
            <option value="activity">Dernière activité</option>
            <option value="added">Date d'ajout</option>
            <option value="alpha">Alphabétique</option>
          </select>
        )}
      </div>
      {open && (
        visible.length === 0 ? (
          <div className="mdt-empty">
            {total === 0
              ? `Rien dans cette section — ${emptyHint}.`
              : queryActive
                ? `Aucun titre de ta bibliothèque ne correspond à « ${query} » — bascule sur « En ligne » pour l'ajouter.`
                : "Aucune franchise ne correspond à ce filtre."}
          </div>
        ) : (
          <div className="mdt-grid">
            {visible.map(({ f, entries, st }) => (
              <MdtCard key={f.id} f={f} entries={entries} st={st}
                cur={currentEntryOf(entries, progressById, now)}
                progressById={progressById}
                onOpen={onOpen} now={now} />
            ))}
          </div>
        )
      )}
    </section>
  );
}

// Toast propre au panel : le toast partagé (cockpitToast) n'a pas d'action,
// or « Annuler », la note de fin de saison et « Vu ? +1 » en demandent une.
// Annoncé poliment aux lecteurs d'écran ; la minuterie s'arrête tant que la
// souris ou le focus clavier est dessus.
function MdtToast({ toast, onClose, onUndo, onRate, onAction }) {
  const timerRef = useMdtRef(null);
  const start = () => {
    clearTimeout(timerRef.current);
    if (toast) timerRef.current = setTimeout(onClose, MDT_TOAST_MS[toast.kind] || 5000);
  };
  const pause = () => clearTimeout(timerRef.current);
  useMdtEffect(() => { start(); return pause; }, [toast && toast.id]);
  if (!toast) return null;
  return (
    <div className={`mdt-toast mdt-toast--${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}
      onMouseEnter={pause} onMouseLeave={start} onFocus={pause} onBlur={start}>
      <p className="mdt-toast-text">{toast.text}</p>
      {toast.kind === "rate" && (
        <div className="mdt-toast-rates" role="group" aria-label="Ta note">
          {window.mdtView.QUICK_RATINGS.map((r) => (
            <button key={r.value} type="button" className="mdt-rate-chip"
              aria-label={`${r.label}, ${r.value} sur 100`} title={`${r.value}/100`}
              onClick={() => onRate(toast, r)}>{r.label}</button>
          ))}
        </div>
      )}
      <div className="mdt-toast-actions">
        {toast.undo && (
          <button type="button" className="mdt-toast-btn" onClick={() => onUndo(toast)}>Annuler</button>
        )}
        {toast.action && (
          <button type="button" className="mdt-toast-btn mdt-toast-btn--primary"
            onClick={() => onAction(toast)}>{toast.action.label}</button>
        )}
        <button type="button" className="mdt-toast-close" onClick={onClose} aria-label="Fermer le message">✕</button>
      </div>
    </div>
  );
}

// Sonde de survie de la PWA mobile. Le payload de usage_events est un JSONB
// ouvert : un champ suffit, pas de migration ni de nouvel event_type.
// Question a laquelle elle repond dans trois semaines : le telephone est-il
// reellement sorti pour ca ? Un volume nul est une reponse, pas un retard.
function mdtSurface(){
  try {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
      || window.navigator.standalone
      ? "pwa" : "cockpit";
  } catch { return "cockpit"; }
}
function mdtTrack(type, payload){
  // payload EN DERNIER : sinon un futur payload portant sa propre cle
  // `surface` ecraserait celle calculee ici, et docs/telemetry.md:11 promet
  // que ca n'arrive jamais.
  window.track && window.track(type, Object.assign({}, payload || {}, { surface: mdtSurface() }));
}

// Libellé d'unité pour les toasts (« Ép. 9 », « Tome 4 », « Film »).
function mdtUnitShort(entry, value) {
  const s = entry.kind === "movie" ? "film" : `${window.mdtView.unitOf(entry)} ${value}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function PanelMediatheque({ data, onNavigate }) {
  const D = window.MEDIATHEQUE_DATA || { franchises: [], entries: [], progress: [], releases: [] };
  const [tick, setTick] = useMdtState(0);            // bump après mutation locale de D
  // L'instant de référence du rendu : un seul Date.now() par tick, passé à
  // toute la logique pure, pour que libellés, sélection et agenda parlent du
  // même moment.
  const now = useMdtMemo(() => Date.now(), [tick]);
  const [statusFilter, setStatusFilter] = useMdtState("all");
  const [sort, setSort] = useMdtState("activity");
  const [collectionOpen, setCollectionOpen] = useMdtState(() => {
    try { return localStorage.getItem("mdt-collection-open") === "1"; } catch { return false; }
  });
  // Effets de bord (persistance + télémétrie) dans le handler, PAS dans
  // l'updater : un updater doit rester pur, sinon un rendu concurrent rejoué
  // ré-émettrait l'événement.
  function toggleCollection() {
    const next = !collectionOpen;
    setCollectionOpen(next);
    try { localStorage.setItem("mdt-collection-open", next ? "1" : "0"); } catch {}
    mdtTrack("mediatheque_collection_toggle", { open: next, count: visible.length });
  }
  const [query, setQuery] = useMdtState("");          // >= 1 char => filtre la bibliothèque locale, >= 3 chars => recherche AniList aussi
  const [view, setView] = useMdtState("library");     // "library" | "search" — bascule explicite recherche/bibliothèque
  const [fiche, setFiche] = useMdtState(null);        // {mode:"library"|"preview", ...} (Tasks 8-9)
  const q = query.trim();
  const queryActive = q.length >= 1;      // filtrage local instantané
  const searching = q.length >= 3;        // seuil d'appel AniList (inchangé)
  const [results, setResults] = useMdtState(null);   // null = idle, [] = zéro résultat
  const [section, setSection] = useMdtState(mdtReadSection);
  const sectionDef = mdtSectionOf(section);
  // Clé plate dans user_profile, lue au Tier 1. Absente => la recherche
  // n'interroge qu'AniList.
  const tmdbKey = ((window.PROFILE_DATA && window.PROFILE_DATA._values) || {}).tmdb_api_key || null;
  const [searchErr, setSearchErr] = useMdtState(null);
  const inSearchView = queryActive && view === "search"; // corps = résultats AniList ; sinon = bibliothèque
  // Section vide : la collection est forcée ouverte, sinon son en-tête ne cache
  // que du vide et son message d'accueil reste inatteignable. Le critère est
  // devenu la SECTION et non la bibliothèque entière — sur « Séries » à zéro
  // titre, un pli fermé au milieu d'une page vide ne se lit pas comme un pli.
  // Déclaré plus bas, après `sectionCards` (voir l'avertissement Babel).

  const [toast, setToast] = useMdtState(null);
  const showToast = (t) => setToast(Object.assign({ id: Date.now() + Math.random() }, t));
  // Rafales en cours (entryId -> rafale), écritures sérialisées par entrée,
  // gel de la sélection. Hors état React : ces valeurs changent à chaque tap
  // et n'ont pas à déclencher de rendu par elles-mêmes.
  const burstsRef = useMdtRef(new Map());
  const chainsRef = useMdtRef(new Map());
  const freezeRef = useMdtRef({ active: false, timer: null });
  const [frozen, setFrozen] = useMdtState(null);     // { tonight, hero, rail } pendant une rafale
  const mountedRef = useMdtRef(true);
  const pendingWatchRef = useMdtRef(null);           // dernier « Regarder » : { entry, ep, at, title }
  const lastLoadRef = useMdtRef(Date.now());
  const refreshingRef = useMdtRef(false);

  const prevQ = useMdtRef("");
  // Vue par défaut : ta bibliothèque d'abord. On ne bascule sur AniList que si
  // la requête ne correspond à rien de ce que tu possèdes déjà.
  // INVARIANT : ce choix automatique n'a lieu qu'au DÉBUT d'une requête (q
  // précédent vide). Dès qu'une recherche est en cours, la bascule manuelle de
  // l'utilisateur gagne — sinon chaque frappe le ramenait sur « Ma bibliothèque ».
  // Vider le champ remet tout à zéro. `localMatches` est volontairement HORS
  // des dépendances : l'effet ne doit pas rejouer quand la bibliothèque mute en
  // arrière-plan (un +1 épisode ailleurs sur la page changerait la vue sous les
  // doigts de l'utilisateur).
  useMdtEffect(() => {
    if (!queryActive) {
      prevQ.current = "";
      setView("library"); setResults(null); setSearchErr(null);
      return;
    }
    if (!prevQ.current) setView(localMatches.length > 0 ? "library" : "search");
    prevQ.current = q;
    const t = setTimeout(() => {
      mdtTrack("mediatheque_filter_local", { q_len: q.length, matches: localMatches.length });
    }, 400);
    return () => clearTimeout(t);
  }, [q, queryActive]);

  // Les deux sources sont interrogées EN PARALLÈLE et leurs résultats fusionnés
  // dans une forme commune : le rendu n'a alors aucun `if (src === …)`, et une
  // troisième source ne toucherait que cette fonction.
  useMdtEffect(() => {
    if (!searching) { setResults(null); setSearchErr(null); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const [ani, manga, tmdb] = await Promise.allSettled([
        window.anilist.searchAnime(q),
        window.anilist.searchManga(q),
        tmdbKey && window.tmdb ? window.tmdb.search(q, tmdbKey) : Promise.resolve([]),
      ]);
      if (cancelled) return;

      // Forme commune aux deux corpus AniList : seul le badge diffère.
      const aniMap = (badge) => (m) => ({
        src: "anilist", kind: null, id: m.id,
        title: (m.title && (m.title.english || m.title.romaji)) || "?",
        native: (m.title && m.title.native) || null,
        year: (m.startDate && m.startDate.year) || null,
        format: m.format || null, poster: (m.coverImage && m.coverImage.large) || null,
        genres: m.genres || [], badge, score: m.averageScore || 0,
      });
      const aniRows = ani.status === "fulfilled" ? ani.value.map(aniMap("Anime")) : [];
      const mangaRows = manga.status === "fulfilled" ? manga.value.map(aniMap("Manga")) : [];

      const tmdbRows = tmdb.status === "fulfilled" ? tmdb.value.map((r) => ({
        src: "tmdb", kind: r.kind, id: r.tmdb_id,
        title: r.title, native: null, year: r.year ? Number(r.year) : null,
        format: r.kind === "tv" ? "TV" : "MOVIE", poster: r.poster_url,
        genres: [], badge: r.kind === "tv" ? "Série" : "Film",
        // popularity TMDB n'a pas la même échelle qu'averageScore : on la
        // ramène sur 0-100 pour que le tri commun ait un sens.
        score: Math.min(100, Math.round(r.popularity || 0)),
      })) : [];

      // Une source qui tombe ne doit pas masquer l'autre : on affiche ce qu'on
      // a et on le signale, plutôt qu'un écran d'erreur alors que la moitié du
      // résultat est disponible. Erreur bloquante seulement si TOUT a échoué.
      const sources = [ani, manga, tmdb];
      const failed = sources.filter((p) => p.status === "rejected").length;
      setResults([...aniRows, ...mangaRows, ...tmdbRows].sort((a, b) => b.score - a.score));
      setSearchErr(failed === sources.length ? "Aucune source ne répond — réessaie dans un instant."
        : failed >= 1 ? "Une source n'a pas répondu — résultats partiels." : null);
      mdtTrack("mediatheque_search", {
        q_len: q.length, results: aniRows.length + mangaRows.length + tmdbRows.length,
        sources: (aniRows.length ? 1 : 0) + (mangaRows.length ? 1 : 0) + (tmdbRows.length ? 1 : 0),
      });
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q, searching, tmdbKey]);

  const entriesByFranchise = useMdtMemo(() => {
    const map = new Map();
    for (const e of D.entries) {
      if (!map.has(e.franchise_id)) map.set(e.franchise_id, []);
      map.get(e.franchise_id).push(e);
    }
    for (const list of map.values()) list.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    return map;
  }, [D.entries, tick]);

  const progressById = useMdtMemo(() => {
    const map = new Map();
    for (const p of D.progress) map.set(p.entry_id, p.episodes_watched || 0);
    return map;
  }, [D.progress, tick]);

  const ratingById = useMdtMemo(() => {
    const map = new Map();
    for (const p of D.progress) if (p.rating != null) map.set(p.entry_id, p.rating);
    return map;
  }, [D.progress, tick]);

  const libSourceIds = useMdtMemo(
    // La cle porte la source : un id TMDB et un id AniList peuvent etre le
    // meme nombre. `tmdb_season` se replie sur `tmdb` car un resultat de
    // recherche designe la serie entiere, pas une saison.
    () => new Set(D.entries.map((e) => `${e.source.startsWith("tmdb") ? "tmdb" : e.source}:${e.source_id}`)),
    [D.entries, tick]);

  const cards = useMdtMemo(() => {
    const touchById = new Map(D.progress.map((p) => [p.entry_id, new Date(p.updated_at || 0).getTime()]));
    return D.franchises.map((f) => {
      const entries = entriesByFranchise.get(f.id) || [];
      const chain = entries.filter((e) => e.in_main_chain);
      const derived = mdtStatus(chain, progressById, now);
      const st = f.shelved ? { ...derived, id: "shelved", label: "Mis de côté" } : derived;
      const lastTouch = Math.max(
        new Date(f.added_at || 0).getTime(),
        ...entries.map((e) => touchById.get(e.id) || 0)
      );
      return { f, entries, st, lastTouch };
    });
  }, [D.franchises, entriesByFranchise, progressById, tick, now]);

  // La section gouverne la NAVIGATION (hero, rail, agenda, collection), jamais
  // la décision : `pickTonight` lit `cards`, pas `sectionCards`. Restreindre
  // « Ce soir » à l'anime rendrait runtime_minutes et le budget « 2 h+ »
  // inutiles, puisqu'un épisode d'anime dure 24 minutes — et la question du
  // soir est « qu'est-ce que je regarde », pas « quel anime ». C'est pour ça
  // que la bande est rendue AU-DESSUS des onglets : sa portée est la
  // bibliothèque entière, et sa place doit le dire.
  const sectionCards = useMdtMemo(
    () => window.mdtView.cardsOfSection(cards, section),
    [cards, section]);

  const sectionCounts = useMdtMemo(
    () => window.mdtView.countBySection(cards, MDT_SECTION_IDS),
    [cards]);

  // Voir plus haut : le pli forcé se décide sur la section, pas sur D.franchises.
  const sectionEmpty = sectionCards.length === 0;

  // ⚠️ sectionCards doit rester DÉCLARÉ AVANT `visible`, qui le consomme.
  // Babel standalone transpile `const` en `var` : une utilisation trop tôt ne
  // lève pas d'erreur de zone morte mais donne `undefined.filter`, et le panel
  // entier tombe dans l'error boundary. Bug vécu en prod le 2026-07-25.

  const localMatches = useMdtMemo(
    () => (queryActive ? cards.filter((c) => window.mdtView.matchesQuery(c.f, q)) : []),
    [cards, q, queryActive]);

  const visible = useMdtMemo(() => {
    // Une recherche active prime sur la section : elle porte sur TOUTE la
    // bibliothèque, mises de côté comprises (chercher doit retrouver ce qu'on a
    // rangé — et ne pas dépendre de l'onglet où on se trouvait). C'est aussi
    // pourquoi les onglets se masquent tant qu'une requête est en cours : ils
    // annonceraient un périmètre que la liste ne respecte pas.
    let list = localMatches;
    if (!queryActive) {
      list = sectionCards;
      if (statusFilter === "shelved") {
        list = list.filter((c) => c.f.shelved);
      } else {
        list = list.filter((c) => !c.f.shelved);   // "Tous" + buckets actifs excluent les mis de côté
        if (statusFilter === "to_watch") list = list.filter((c) => c.st.id === "to_watch");
        else if (statusFilter === "watching") list = list.filter((c) => c.st.id === "watching" || c.st.id === "up_to_date");
        else if (statusFilter === "seen") list = list.filter((c) => c.st.id === "seen");
      }
    }
    const bySort = {
      activity: (a, b) => b.lastTouch - a.lastTouch,
      added: (a, b) => new Date(b.f.added_at || 0) - new Date(a.f.added_at || 0),
      alpha: (a, b) => (a.f.title_english || a.f.title_romaji || "").localeCompare(b.f.title_english || b.f.title_romaji || ""),
    };
    return [...list].sort(bySort[sort] || bySort.activity);
  }, [sectionCards, localMatches, queryActive, statusFilter, sort]);

  // Le gate de rendu ({!inSearchView && …}) porte seul la visibilité ; on calcule
  // toujours le vrai pick pour éviter que le hero d'accueil vide s'affiche par-dessus
  // une grille pleine quand on revient sur « Ma bibliothèque » pendant une recherche.
  // Le hero est PROPRE À LA SECTION : c'est la mise en avant du rayon qu'on
  // regarde, pas de la bibliothèque entière — sinon ouvrir « Séries » afficherait
  // un anime en tête d'écran.
  const hero = useMdtMemo(() => pickHero(sectionCards), [sectionCards]);

  // ── « Ce soir » ────────────────────────────────────────────
  // De 18 h à 2 h, la bande remplace le hero. Le reste de la journée, rien
  // n'est calculé : `evening` est faux et `tonight` reste vide.
  // Elle reste UNIQUE et globale même avec les sections : aucun hero n'est
  // rendu nulle part entre 18 h et 2 h. Deux surfaces de mise en avant à 22 h,
  // c'en est une de trop — les séparer de 200 px ne les réconcilie pas.
  const [budget, setBudget] = useMdtState(() => mdtReadBudget(Date.now()));
  const evening = useMdtMemo(() => window.mdtView.isEvening(now), [now]);

  const tonight = useMdtMemo(
    () => (evening
      ? window.mdtView.pickTonight(cards, progressById, { budgetMin: budget }, now)
      : []),
    [evening, cards, progressById, budget, now]);

  // Un même titre ne doit jamais apparaître deux fois : le rail retire ce que
  // la page met déjà en avant : le hero en journée, « Ce soir » après 18 h.
  const railCards = useMdtMemo(
    () => window.mdtView.pickRail(sectionCards, evening
      ? tonight.map((p) => p.card.f.id)
      : (hero && hero.card ? [hero.card.f.id] : [])),
    [sectionCards, hero, tonight, evening]);

  // Pendant une rafale, la page montre la sélection d'AVANT la rafale : le
  // titre qu'on rattrape ne saute pas d'une carte à l'autre, et la carte qu'il
  // libère n'est pas remplacée sous le doigt par un autre titre.
  const tonightShown = frozen ? frozen.tonight : tonight;
  const heroShown = frozen ? frozen.hero : hero;
  const railShown = frozen ? frozen.rail : railCards;

  const tonightHeadline = useMdtMemo(
    () => window.mdtView.tonightHeadline(tonightShown, now),
    [tonightShown, now]);

  // Dernière sélection calculée. Les gestionnaires posés au montage (retour au
  // premier plan, « Vu ? +1 », démontage) appellent des fonctions de CE rendu-là :
  // sans cette ref, une rafale lancée depuis eux gèlerait la sélection du
  // premier rendu.
  const latestRef = useMdtRef({});
  latestRef.current = { tonight, hero, railCards, cards };

  // ── Progression : rafales, écriture groupée, annulation ──────
  function mdtChain(entryId, task) {
    const prev = chainsRef.current.get(entryId) || Promise.resolve();
    const next = prev.catch(() => {}).then(task);
    chainsRef.current.set(entryId, next);
    next.catch(() => {}).then(() => {
      if (chainsRef.current.get(entryId) === next) chainsRef.current.delete(entryId);
    });
    return next;
  }

  function onProgressIntent(entry, value, meta) {
    if (!entry || value == null || !Number.isFinite(value)) return;
    const m = meta || {};
    const L = latestRef.current;
    const row = mdtRowOf(entry.id);
    const current = row ? (row.episodes_watched || 0) : 0;
    if (value === current) return;
    const card = (L.cards || []).find((c) => c.f.id === entry.franchise_id);
    let b = burstsRef.current.get(entry.id);
    // Retaper après « Annuler » ouvre une NOUVELLE rafale : l'annulée se clôt
    // tout de suite (son événement part), sinon les nouveaux taps seraient
    // comptés comme annulés. Les écritures restent dans l'ordre (mdtChain).
    if (b && b.undone) { finalizeBurst(entry.id, b); b = null; }
    if (!b) {
      b = {
        entry, startValue: current, startExisted: !!row && !row._local,
        title: card ? (card.f.title_english || card.f.title_romaji || "") : "",
        taps: 0, origin: m.origin || "fiche", timer: null, inflight: 0,
        target: current, written: null, undone: false,
      };
      burstsRef.current.set(entry.id, b);
      // Un seul « choix du soir » par rafale : 10 des 22 choix comptés sur 90
      // jours venaient d'une seule rafale de 10 taps.
      if (m.pick) mdtTrack("mediatheque_tonight_pick", m.pick);
    }
    b.taps += 1;
    b.target = value;
    mdtSetLocal(entry.id, value);
    if (!freezeRef.current.active) {
      freezeRef.current.active = true;
      setFrozen({ tonight: L.tonight || [], hero: L.hero || null, rail: L.railCards || [] });
    }
    clearTimeout(freezeRef.current.timer);
    freezeRef.current.timer = setTimeout(endFreeze, MDT_FREEZE_MS);
    clearTimeout(b.timer);
    b.timer = setTimeout(() => flushWrite(entry.id), MDT_WRITE_DEBOUNCE_MS);
    setTick((t) => t + 1);
  }

  function dropBurst(entryId) {
    const b = burstsRef.current.get(entryId);
    if (b) clearTimeout(b.timer);
    burstsRef.current.delete(entryId);
  }

  function flushWrite(entryId) {
    const b = burstsRef.current.get(entryId);
    if (!b) return;
    clearTimeout(b.timer);
    b.timer = null;
    const value = b.target;
    // Rien à écrire si la base a déjà cette valeur (+1 puis −1 dans la même
    // rafale, ou valeur déjà envoyée).
    if (value === (b.written == null ? b.startValue : b.written)) return;
    b.inflight += 1;
    mdtChain(entryId, async () => {
      try {
        const r = await mdtPersistProgress(entryId, value);
        if (r.status === "conflict") { handleConflict(entryId, r.row); return; }
        const row = mdtRowOf(entryId);
        if (row) {
          row._local = false;
          row._srv_updated_at = r.row.updated_at;
          row._srv_value = r.row.episodes_watched;
          if (b.target === value) row.updated_at = r.row.updated_at;
        }
        b.written = value;
        afterWrite(b, value);
      } catch (e) {
        mdtRollbackLocal(entryId);
        dropBurst(entryId);
        if (mountedRef.current) showToast({ kind: "error", text: "Progression non enregistrée. Réessaie." });
      } finally {
        b.inflight -= 1;
        if (mountedRef.current) setTick((t) => t + 1);
      }
    });
  }

  function afterWrite(b, value) {
    // Rafale annulée pendant qu'une écriture était en vol : pas de « enregistré »
    // après « Annuler ».
    if (!mountedRef.current || b.undone || burstsRef.current.get(b.entry.id) !== b) return;
    const nowMs = Date.now();
    const finishedNow = window.mdtView.entryFinished(b.entry, value, nowMs)
      && !window.mdtView.entryFinished(b.entry, b.startValue, nowMs);
    const row = mdtRowOf(b.entry.id);
    const rated = row && row.rating != null;
    const undo = { entryId: b.entry.id, startValue: b.startValue, startExisted: b.startExisted };
    if (finishedNow && !rated) {
      const what = b.entry.kind === "movie" ? "Film vu" : b.entry.kind === "manga" ? "Série terminée" : "Saison terminée";
      showToast({ kind: "rate", text: `${what}${b.title ? ` (${b.title})` : ""}, ta note ?`, entry: b.entry, undo });
      return;
    }
    showToast({ kind: "progress", text: `${mdtUnitShort(b.entry, value)} enregistré${b.title ? ` · ${b.title}` : ""}`,
      entry: b.entry, undo });
  }

  function finalizeBurst(entryId, b) {
    burstsRef.current.delete(entryId);
    if (b.undone) {
      mdtTrack("mediatheque_progress", { entry_kind: b.entry.kind, delta: 0, completed: false,
        taps: b.taps, origin: b.origin, undo: true });
      return;
    }
    if (b.written == null || b.written === b.startValue) return;
    const rel = mdtReleased(b.entry, Date.now());
    mdtTrack("mediatheque_progress", { entry_kind: b.entry.kind, delta: b.written - b.startValue,
      completed: b.written >= rel && rel > 0, taps: b.taps, origin: b.origin, undo: false });
  }

  function endFreeze() {
    const pending = [...burstsRef.current.values()].some((b) => b.timer || b.inflight > 0);
    if (pending) { freezeRef.current.timer = setTimeout(endFreeze, 500); return; }
    for (const [id, b] of [...burstsRef.current]) finalizeBurst(id, b);
    freezeRef.current.active = false;
    freezeRef.current.timer = null;
    if (mountedRef.current) { setFrozen(null); setTick((t) => t + 1); }
  }

  function flushAll() {
    for (const id of [...burstsRef.current.keys()]) {
      const b = burstsRef.current.get(id);
      if (b && b.timer) flushWrite(id);
    }
  }

  function handleConflict(entryId, serverRow) {
    dropBurst(entryId);
    mdtAdoptRow(entryId, serverRow);
    if (!mountedRef.current) return;
    const entry = D.entries.find((e) => e.id === entryId);
    const v = serverRow ? (serverRow.episodes_watched || 0) : 0;
    const where = v === 0 ? "rien de déclaré" : (entry ? `${mdtUnitShort(entry, v).toLowerCase()} vu` : `${v} vu`);
    showToast({ kind: "info",
      text: `Mis à jour depuis un autre appareil (${where}) : rien n'a été écrasé. Vérifie avant de retaper.` });
    setTick((t) => t + 1);
  }

  function undoProgress(t) {
    const u = t && t.undo;
    if (!u) return;
    setToast(null);
    const entryId = u.entryId;
    const b = burstsRef.current.get(entryId);
    if (b) { clearTimeout(b.timer); b.timer = null; b.target = u.startValue; b.undone = true; }
    const row = mdtRowOf(entryId);
    const before = row ? (row.episodes_watched || 0) : 0;
    if (u.startExisted) mdtSetLocal(entryId, u.startValue);
    else if (row) row.episodes_watched = 0;
    setTick((x) => x + 1);
    const entry = t.entry;
    mdtChain(entryId, async () => {
      try {
        const r = u.startExisted ? await mdtPersistProgress(entryId, u.startValue) : await mdtDeleteProgress(entryId);
        if (r.status === "conflict") { handleConflict(entryId, r.row); return; }
        mdtAdoptRow(entryId, u.startExisted ? r.row : null);
        if (b) b.written = u.startValue;
        // Annulation après la fin de la rafale : événement propre, en négatif.
        // Pendant la rafale, c'est la rafale elle-même qui se clôt en « annulée ».
        if (!b) {
          mdtTrack("mediatheque_progress", { entry_kind: entry.kind, delta: u.startValue - before,
            completed: false, taps: 0, origin: "undo", undo: true });
        }
        if (mountedRef.current) showToast({ kind: "info", text: "Annulé." });
      } catch (e) {
        mdtRollbackLocal(entryId);
        if (mountedRef.current) showToast({ kind: "error", text: "Annulation non enregistrée. Réessaie." });
      } finally {
        if (mountedRef.current) setTick((x) => x + 1);
      }
    });
  }

  // Écrire sans attendre : un tap suivi d'un changement d'onglet ou d'une mise
  // en veille ne doit rien perdre. Au démontage, les événements des rafales
  // partent une fois les écritures terminées.
  useMdtEffect(() => {
    const onHide = () => flushAll();
    addEventListener("pagehide", onHide);
    return () => {
      mountedRef.current = false;
      removeEventListener("pagehide", onHide);
      flushAll();
      clearTimeout(freezeRef.current.timer);
      Promise.allSettled([...chainsRef.current.values()]).then(() => {
        for (const [id, b] of [...burstsRef.current]) finalizeBurst(id, b);
      });
    };
  }, []);

  // ── Fraîcheur des données ───────────────────────────────────
  // Relit les tables de la médiathèque (jeton renouvelé d'abord : au réveil
  // du PC ou d'un iPhone, l'ancien a souvent expiré). En cas d'échec, l'écran
  // garde ce qu'il montrait et le dit : jamais une bibliothèque vidée.
  async function refreshFromServer() {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    try {
      flushAll();
      await Promise.allSettled([...chainsRef.current.values()]);
      const dl = mdtLoader();
      if (!dl || !window.sb) return;
      await mdtHeaders();
      dl.invalidateCache("media_");
      dl.invalidateCache("jp_");
      await dl.loadPanel("mediatheque");
      lastLoadRef.current = Date.now();
      if (mountedRef.current) {
        setBudget(mdtReadBudget(Date.now()));
        setTick((t) => t + 1);
      }
    } catch (e) {
      if (mountedRef.current) {
        showToast({ kind: "error", text: "Rafraîchissement impossible : l'écran montre les données d'avant.",
          action: { label: "Réessayer", run: () => refreshFromServer() } });
      }
    } finally {
      refreshingRef.current = false;
    }
  }

  function maybePromptWatched() {
    const pw = pendingWatchRef.current;
    if (!pw) return;
    const away = Date.now() - pw.at;
    if (away < MDT_WATCH_MIN_MS) return;
    pendingWatchRef.current = null;
    if (away > MDT_WATCH_MAX_MS || !mountedRef.current) return;
    const row = mdtRowOf(pw.entry.id);
    if ((row ? row.episodes_watched || 0 : 0) >= pw.ep) return;
    const movie = pw.entry.kind === "movie";
    showToast({ kind: "watched",
      text: movie ? `${pw.title || "Film"} vu ?` : `${mdtUnitShort(pw.entry, pw.ep)}${pw.title ? ` de ${pw.title}` : ""} vu ?`,
      action: { label: movie ? "Marquer vu" : "+1 épisode",
        run: () => onProgressIntent(pw.entry, pw.ep, { origin: "retour" }) } });
  }

  useMdtEffect(() => {
    let hiddenAt = null;
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        flushAll();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      if (away > MDT_STALE_MS) refreshFromServer().then(maybePromptWatched, maybePromptWatched);
      else maybePromptWatched();
    };
    document.addEventListener("visibilitychange", onVis);
    // L'heure avance même sans interaction : un épisode sort à 15 h, la bande
    // du soir prend la place du hero à 18 h. Un onglet resté visible des heures
    // relit aussi la base.
    const clock = setInterval(() => {
      if (document.visibilityState !== "visible" || freezeRef.current.active) return;
      if (Date.now() - lastLoadRef.current > MDT_RELOAD_AFTER_MS) refreshFromServer();
      else setTick((t) => t + 1);
    }, MDT_CLOCK_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(clock);
    };
  }, []);

  // ── « Regarder » ────────────────────────────────────────────
  // Liens demandés à la demande, pour les seuls titres affichés en carte du
  // soir ou au rail : un appel AniList groupé, un appel TMDB par film ou
  // série, le tout gardé en cache dans le navigateur.
  const [watchInfo, setWatchInfo] = useMdtState({});
  const watchTargets = useMdtMemo(() => {
    const list = [];
    for (const p of tonightShown) list.push({ card: p.card, entry: p.entry });
    for (const c of railShown) {
      const cur = currentEntryOf(c.entries, progressById, now);
      if (cur) list.push({ card: c, entry: cur });
    }
    return list.filter(({ card }) => window.mdtView.typeOf(card.f) !== "manga");
  }, [tonightShown, railShown, progressById, now]);
  const watchKey = watchTargets.map(({ card, entry }) =>
    `${card.f.source || "anilist"}:${card.f.source_root_id}:${entry.source_id}`).sort().join("|");

  useMdtEffect(() => {
    if (!watchTargets.length) return undefined;
    let cancelled = false;
    const ani = [], tm = [];
    for (const { card, entry } of watchTargets) {
      const src = card.f.source || "anilist";
      if (src === "anilist" && entry.source_id != null) ani.push(entry.source_id);
      else if (src === "tmdb_tv" || src === "tmdb_movie") {
        tm.push({ kind: src === "tmdb_tv" ? "tv" : "movie", id: card.f.source_root_id });
      }
    }
    (async () => {
      const next = {};
      if (ani.length && window.anilist && window.anilist.fetchStreamingInfo) {
        try {
          const info = await window.anilist.fetchStreamingInfo(ani);
          for (const id of Object.keys(info)) next["a:" + id] = info[id];
        } catch (_) { /* AniList muet : pas de bouton */ }
      }
      if (tm.length && tmdbKey && window.tmdb && window.tmdb.fetchWatchProvider) {
        for (const t of tm) {
          try { next[`t:${t.kind}:${t.id}`] = await window.tmdb.fetchWatchProvider(t.id, t.kind, tmdbKey); }
          catch (_) { /* TMDB muet : pas de bouton */ }
        }
      }
      if (!cancelled && Object.keys(next).length) setWatchInfo((prev) => Object.assign({}, prev, next));
    })();
    return () => { cancelled = true; };
  }, [watchKey, tmdbKey]);

  function watchFor(card, entry, watched) {
    const src = card.f.source || "anilist";
    if (src === "anilist") {
      const info = watchInfo["a:" + entry.source_id];
      const l = info && window.anilist && window.anilist.pickStreamingLink
        ? window.anilist.pickStreamingLink(info, watched + 1) : null;
      return l ? { url: l.url, site: l.site, episode: l.episode, source: "anilist", link: l.episode ? "episode" : "series" } : null;
    }
    const kind = src === "tmdb_tv" ? "tv" : src === "tmdb_movie" ? "movie" : null;
    const p = kind ? watchInfo[`t:${kind}:${card.f.source_root_id}`] : null;
    return p ? { url: p.url, site: p.site, episode: null, source: "tmdb", link: "providers", offer: p.offer } : null;
  }

  function onWatch(link, card, entry, watched, origin, role) {
    mdtTrack("mediatheque_watch_click", { source: link.source, site: link.site, link: link.link,
      origin, role: role || null });
    if (entry.kind !== "movie" || watched === 0) {
      pendingWatchRef.current = { entry, ep: watched + 1, at: Date.now(),
        title: card.f.title_english || card.f.title_romaji || "" };
    }
  }

  // ── « Avant l'épisode » ────────────────────────────────────
  // Les mots suivent la série que la page met déjà en avant : la première
  // proposition de « Ce soir » le soir, le hero en journée. On ne crée pas
  // une troisième sélection concurrente.
  //
  // La bande ne vit QUE dans la section Anime (`sectionDef.japanese`) :
  // pipelines/jp_vocab_sync.py filtre `media_type == "anime"`, il n'existe
  // aucun mot pour une franchise TMDB. La rendre ailleurs ne produirait pas
  // une bande pauvre, mais une bande vide à tous les coups.
  // Le soir, « Ce soir » est global : sa première proposition peut être une
  // série. On prend alors la première proposition ANIME, et à défaut le hero
  // de la section — plutôt que de laisser la bande disparaître un soir sur deux.
  const jpWords = D.jpWords || [];
  const jpSeenByWord = useMdtMemo(
    () => new Map((D.jpSeen || []).map((r) => [r.word, r])),
    [D.jpSeen, tick]);
  const jpFranchise = useMdtMemo(() => {
    if (!sectionDef.japanese) return null;
    const pick = evening
      ? (tonightShown.find((p) => window.mdtView.typeOf(p.card.f) === "anime") || null)
      : heroShown;
    return (pick && pick.card && pick.card.f) || null;
  }, [sectionDef, evening, tonightShown, heroShown]);

  // Les cartes sont tirées UNE fois par titre mis en avant et restent posées :
  // répondre ne les fait pas disparaître, et une fois qu'on a commencé à en
  // retourner, un changement de titre mis en avant ne rebat plus les cartes.
  const [jpPick, setJpPick] = useMdtState({ key: null, words: [], franchise: null, featuredHasWords: false });
  const jpTouchedRef = useMdtRef(false);
  const jpKey = sectionDef.japanese ? `${jpFranchise ? jpFranchise.id : "-"}:${jpWords.length}` : null;
  useMdtEffect(() => {
    if (!jpKey) return;
    if (jpTouchedRef.current && jpPick.key) return;
    const fid = jpFranchise ? jpFranchise.id : null;
    const words = window.mdtView.pickJpWords(jpWords, jpSeenByWord, fid, Date.now());
    const featuredHasWords = fid != null
      && jpWords.some((w) => w.franchise_id === fid && window.mdtView.jpCheckWord(w));
    setJpPick({ key: jpKey, words, franchise: jpFranchise, featuredHasWords });
  }, [jpKey]);

  // Dénominateur de la sonde de survie. Sans lui, « 0 marquage » ne distingue
  // pas « jamais affiché » de « affiché et ignoré » — et le critère d'arrêt
  // (volume nul sur 3 semaines → retirer la bande) serait ininterprétable.
  // Une seule fois par montage : c'est une mesure d'exposition, pas de rendu.
  const jpShownRef = useMdtRef(false);
  useMdtEffect(() => {
    if (jpShownRef.current || !jpPick.words.length || queryActive) return;
    jpShownRef.current = true;
    mdtTrack("jp_band_shown", { words: jpPick.words.length, evening,
      featured: !!(jpPick.franchise && jpPick.words.some((w) => w.franchise_id === jpPick.franchise.id)) });
  }, [jpPick, queryActive]);

  // Une seule section active, toujours : contrairement aux chips qu'elle
  // remplace, il n'existe pas d'état « rien de coché » à garder contre
  // l'utilisateur. Persistée pour retomber sur le même rayon au prochain
  // chargement — y compris depuis la PWA, qui monte le même panel.
  function pickSection(id) {
    if (id === section || !MDT_SECTION_IDS.includes(id)) return;
    setSection(id);
    setStatusFilter("all");   // « Mis de côté » d'un rayon n'a pas de sens dans l'autre
    try { localStorage.setItem(MDT_SECTION_KEY, id); } catch (_) {}
    mdtTrack("mediatheque_section", { section: id, count: sectionCounts[id] || 0 });
  }

  function pickBudget(value) {
    setBudget(value);
    mdtWriteBudget(value, Date.now());
    mdtTrack("mediatheque_tonight_budget",
      { budget_min: value, candidates: tonight.length });
  }

  // L'état vide est un signal produit : si « Ce soir » ne propose rien, c'est
  // que le budget est trop serré ou la bibliothèque à jour. On veut le savoir.
  useMdtEffect(() => {
    if (evening && !tonight.length) {
      mdtTrack("mediatheque_tonight_empty",
        { budget_min: budget, hour: new Date().getHours() });
    }
  }, [evening, tonight.length, budget]);

  // `res` est une ligne de résultat normalisée ({src, kind, id, …}). La fiche
  // de prévisualisation porte désormais sa source pour qu'addFranchise sache
  // quel mapper appeler.
  async function openPreview(res) {
    setFiche({ mode: "preview", loading: true });
    try {
      if (res.src === "tmdb") {
        const { detail, kind } = await window.tmdb.fetchFranchiseLive(res.id, res.kind, tmdbKey);
        // Dédup par (source, id) et non par id seul : les ids TMDB et AniList
        // vivent dans des namespaces distincts et peuvent collider.
        const src = kind === "tv" ? "tmdb_tv" : "tmdb_movie";
        const existing = D.franchises.find((f) => f.source === src && f.source_root_id === detail.id);
        if (existing) { setFiche({ mode: "library", franchiseId: existing.id }); return; }
        setFiche({ mode: "preview", src: "tmdb", detail, kind });
        return;
      }
      const { built, mediaById } = await window.anilist.fetchFranchiseLive(res.id);
      const existing = D.franchises.find((f) => f.source === "anilist" && f.source_root_id === built.root_id);
      if (existing) { setFiche({ mode: "library", franchiseId: existing.id }); return; }
      setFiche({ mode: "preview", src: "anilist", built, mediaById });
    } catch (e) {
      setFiche(null);
      window.cockpitToast && cockpitToast("Fiche indisponible — réessaie.", { kind: "error" });
    }
  }

  async function addFranchise(fiche) {
    const base = window.SUPABASE_URL + "/rest/v1/";
    const isTmdb = fiche.src === "tmdb";
    const frRow = isTmdb
      ? window.tmdb.toFranchiseRow(fiche.detail, fiche.kind)
      : window.anilist.toFranchiseRow(fiche.built, fiche.mediaById);
    const rootId = isTmdb ? fiche.detail.id : fiche.built.root_id;
    let created = null;
    try {
      const [fr] = await window.sb.postJSON(base + "media_franchises", frRow);
      created = fr;
      const rows = isTmdb
        ? window.tmdb.toEntryRows(fiche.detail, fiche.kind)
        : window.anilist.toEntryRows(fiche.built, fiche.mediaById);
      const entryRows = rows.map((r) => ({ ...r, franchise_id: fr.id }));
      const savedEntries = await window.sb.postJSON(base + "media_entries", entryRows);
      window.MEDIATHEQUE_DATA.franchises.unshift(fr);
      window.MEDIATHEQUE_DATA.entries.push(...savedEntries);
      setTick((t) => t + 1);
      // On atterrit dans la section du titre ajouté. Sans ça, ajouter une série
      // depuis la recherche (globale) la ferait disparaître à la fermeture de la
      // fiche : elle serait bien en base, mais dans un onglet qu'on ne regarde
      // pas — indiscernable d'un ajout raté.
      const addedSection = window.mdtView.typeOf(fr);
      if (addedSection !== section && MDT_SECTION_IDS.includes(addedSection)) {
        setSection(addedSection);
        setStatusFilter("all");
        try { localStorage.setItem(MDT_SECTION_KEY, addedSection); } catch (_) {}
      }
      setFiche({ mode: "library", franchiseId: fr.id });
      mdtTrack("mediatheque_add", {
        franchise_root_id: rootId, entries: savedEntries.length, source: frRow.source,
      });
      cockpitToast(`${fr.title_english || fr.title_romaji} ajouté à ta bibliothèque.`, { kind: "success" });
    } catch (e) {
      if (created) { try { await window.sb.deleteRequest(base + "media_franchises?id=eq." + created.id); } catch (_) {} }
      cockpitToast("Échec de l'ajout — réessaie.", { kind: "error" });
    }
  }

  // Avant l'épisode : réponse à une carte. Optimiste + retour arrière, comme la
  // progression. Rend la ligne enregistrée (pour afficher « il revient dans
  // 4 jours ») ou null en cas d'échec.
  async function reviewWord(word, result) {
    const D2 = window.MEDIATHEQUE_DATA;
    if (!Array.isArray(D2.jpSeen)) D2.jpSeen = [];
    const prev = D2.jpSeen.find((r) => r.word === word.word);
    const snapshot = prev ? { ...prev } : null;
    const row = Object.assign({ word: word.word }, window.mdtView.jpReview(prev || null, result, Date.now()));
    if (prev) Object.assign(prev, row);
    else D2.jpSeen.push(row);
    try {
      const headers = await mdtHeaders();
      const res = await fetch(window.SUPABASE_URL + "/rest/v1/jp_seen?on_conflict=word", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify([row]),
      });
      if (!res.ok) throw new Error("jp_seen " + res.status);
      mdtTrack("jp_word_marked", { status: row.status, first_time: snapshot === null, streak: row.seen_count });
      return row;
    } catch (e) {
      if (snapshot === null) {
        const i = D2.jpSeen.findIndex((r) => r.word === word.word);
        if (i >= 0) D2.jpSeen.splice(i, 1);
      } else if (prev) {
        Object.assign(prev, snapshot);
      }
      if (mountedRef.current) showToast({ kind: "error", text: "Réponse non enregistrée. Réessaie." });
      return null;
    }
  }

  async function writeRating(entry, value, origin) {
    const D2 = window.MEDIATHEQUE_DATA;
    const prev = mdtRowOf(entry.id);
    const prevRating = prev ? (prev.rating != null ? prev.rating : null) : undefined; // undefined = aucune ligne
    // Optimiste. On n'envoie PAS episodes_watched → merge-duplicates préserve la valeur existante.
    if (prev) prev.rating = value;
    else D2.progress.push({ entry_id: entry.id, episodes_watched: 0, rating: value, updated_at: new Date().toISOString(), _local: true });
    setTick((t) => t + 1);
    // Même file que la progression : une note ne double jamais une écriture
    // d'épisodes en vol, et l'updated_at qu'elle rend sert à la suivante.
    return mdtChain(entry.id, async () => {
      try {
        const headers = await mdtHeaders();
        const res = await fetch(window.SUPABASE_URL + "/rest/v1/media_progress?on_conflict=entry_id", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify([{ entry_id: entry.id, rating: value, updated_at: new Date().toISOString() }]),
        });
        if (!res.ok) throw new Error("rating " + res.status);
        const rows = await res.json();
        const srv = Array.isArray(rows) ? rows[0] : null;
        const row = mdtRowOf(entry.id);
        if (srv && row) {
          row._local = false;
          row._srv_updated_at = srv.updated_at;
          row._srv_value = srv.episodes_watched;
          row.updated_at = srv.updated_at;
          // La base peut en savoir plus (autre appareil) : sans rafale en
          // cours, on s'aligne sur elle.
          if (!burstsRef.current.has(entry.id)) row.episodes_watched = srv.episodes_watched;
        }
        mdtTrack("mediatheque_rate", { entry_kind: entry.kind, rating: value, cleared: value === null, origin: origin || "fiche" });
        return true;
      } catch (e) {
        if (prevRating === undefined) {
          const row = mdtRowOf(entry.id);
          if (row && row._local) { const i = D2.progress.indexOf(row); if (i >= 0) D2.progress.splice(i, 1); }
        } else { const p = mdtRowOf(entry.id); if (p) p.rating = prevRating; }
        if (mountedRef.current) showToast({ kind: "error", text: "Note non enregistrée. Réessaie." });
        return false;
      } finally {
        if (mountedRef.current) setTick((t) => t + 1);
      }
    });
  }

  async function rateFromToast(t, choice) {
    setToast(null);
    const ok = await writeRating(t.entry, choice.value, "toast");
    if (ok && mountedRef.current) showToast({ kind: "info", text: `Noté « ${choice.label} » (${choice.value}/100).` });
  }

  async function removeFranchise(franchiseId) {
    const f = D.franchises.find((x) => x.id === franchiseId);
    const ok = await cockpitConfirm(
      `Retirer « ${f ? (f.title_english || f.title_romaji) : "cette franchise"} » ? La progression sera supprimée.`,
      { danger: true });
    if (!ok) return;
    try {
      const res = await window.sb.deleteRequest(window.SUPABASE_URL + "/rest/v1/media_franchises?id=eq." + franchiseId);
      if (!res.ok) throw new Error("delete " + res.status);
      const D2 = window.MEDIATHEQUE_DATA;
      const entryIds = new Set(D2.entries.filter((e) => e.franchise_id === franchiseId).map((e) => e.id));
      // EN PLACE, pas des copies filtrées : les tableaux sont ceux que le
      // chargeur garde en cache. Des copies laissaient le cache intact, et la
      // franchise retirée réapparaissait au retour sur l'onglet (tandis qu'un
      // titre ajouté après disparaissait). Le cache est aussi invalidé : la
      // prochaine visite relit la base.
      mdtRemoveWhere(D2.franchises, (x) => x.id === franchiseId);
      mdtRemoveWhere(D2.entries, (e) => e.franchise_id === franchiseId);
      mdtRemoveWhere(D2.progress, (p) => entryIds.has(p.entry_id));
      mdtRemoveWhere(D2.releases, (r) => r.franchise_id === franchiseId);
      const dl = mdtLoader();
      if (dl) dl.invalidateCache("media_");
      setTick((t) => t + 1);
      setFiche(null);
      mdtTrack("mediatheque_remove", { franchise_root_id: f ? f.source_root_id : null });
    } catch (e) {
      cockpitToast("Suppression impossible — réessaie.", { kind: "error" });
    }
  }

  async function toggleShelved(franchiseId) {
    const f = window.MEDIATHEQUE_DATA.franchises.find((x) => x.id === franchiseId);
    if (!f) return;
    const next = !f.shelved;
    f.shelved = next;                         // optimiste
    setTick((t) => t + 1);
    try {
      const res = await window.sb.patchJSON(
        window.SUPABASE_URL + "/rest/v1/media_franchises?id=eq." + franchiseId,
        { shelved: next });
      if (!res.ok) throw new Error("shelve " + res.status);
      mdtTrack("mediatheque_shelve", { shelved: next, franchise_root_id: f.source_root_id });
    } catch (e) {
      f.shelved = !next;                      // rollback
      setTick((t) => t + 1);
      cockpitToast("Statut non enregistré — réessaie.", { kind: "error" });
    }
  }

  async function ackRelease(release) {
    release.acknowledged = true;            // optimiste
    setTick((t) => t + 1);
    try {
      const res = await window.sb.patchJSON(
        window.SUPABASE_URL + "/rest/v1/media_releases?id=eq." + release.id,
        { acknowledged: true });
      if (!res.ok) throw new Error("ack " + res.status);
      mdtTrack("mediatheque_release_ack", { event_type: release.event_type });
    } catch (e) {
      release.acknowledged = false;
      setTick((t) => t + 1);
      cockpitToast("Acquittement non enregistré — réessaie.", { kind: "error" });
    }
  }

  const openLibrary = (fr) => setFiche({ mode: "library", franchiseId: fr.id });

  return (
    <div className="panel-mediatheque">
      <div className="mdt-kicker">{sectionDef.kicker}</div>
      <h1 className="mdt-title">Médiathèque</h1>

      {/* Surfaces GLOBALES, au-dessus des onglets : sorties toutes sections
          confondues, puis la décision du soir. Leur place dit leur portée. */}
      <MdtReleasesStrip D={D} onAck={ackRelease} />

      {/* De 18 h à 2 h la décision prime sur la mise en avant : deux surfaces
          qui se disputent la même place à 22 h, c'est une de trop. */}
      {!queryActive && evening && (
        <MdtTonight picks={tonightShown} headline={tonightHeadline}
          budget={budget} onBudget={pickBudget} progressById={progressById}
          onOpen={openLibrary} onProgress={onProgressIntent} now={now}
          watchFor={watchFor} onWatch={onWatch} />
      )}

      {/* Masqués pendant une recherche : celle-ci porte sur toute la
          bibliothèque, des onglets visibles annonceraient un périmètre faux. */}
      {!queryActive && (
        <MdtSectionTabs section={section} counts={sectionCounts} onSelect={pickSection} />
      )}

      {!queryActive && !evening && (
        <MdtHero hero={heroShown} progressById={progressById}
          onOpen={openLibrary} onProgress={onProgressIntent} now={now} />
      )}

      {/* Après la mise en avant, jamais avant : on décide quoi regarder, puis
          on s'échauffe. L'inverse ferait barrage à l'usage principal. */}
      {!queryActive && sectionDef.japanese && (
        <MdtJapanese pick={jpPick} onReview={reviewWord}
          onTouch={() => { jpTouchedRef.current = true; }} />
      )}

      {!queryActive && (
        <MdtRail cards={railShown} progressById={progressById}
          onOpen={openLibrary} onProgress={onProgressIntent} now={now}
          watchFor={watchFor} onWatch={onWatch} />
      )}

      {!queryActive && (
        <MdtWeek D={D} tick={tick} section={section} now={now}
          onOpen={(id) => setFiche({ mode: "library", franchiseId: id })} />
      )}

      {/* Le champ, lui, reste GLOBAL : il interroge la bibliothèque entière et
          les deux sources en ligne quelle que soit la section ouverte. */}
      <div className="mdt-toolbar">
        <input
          className="mdt-search"
          type="search"
          placeholder="Rechercher — ta bibliothèque, puis AniList et TMDB…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={sectionDef.searchLabel}
        />
      </div>

      {queryActive && (
        <div className="mdt-viewtoggle" role="group" aria-label="Basculer entre ma bibliothèque et les résultats en ligne">
          <button className={`mdt-viewtoggle-btn ${view === "library" ? "is-active" : ""}`}
            aria-pressed={view === "library"} onClick={() => setView("library")}>
            Ma bibliothèque · {localMatches.length}
          </button>
          <button className={`mdt-viewtoggle-btn ${view === "search" ? "is-active" : ""}`}
            aria-pressed={view === "search"} onClick={() => setView("search")}>
            En ligne{results ? ` · ${results.length}` : ""}
          </button>
        </div>
      )}

      {inSearchView ? (
        !searching ? <div className="mdt-empty">Tape au moins 3 caractères pour chercher en ligne.</div> :
        results === null ? <div className="mdt-spinner">Recherche…</div> :
        results.length === 0 ? (
          searchErr ? <div className="mdt-error">{searchErr}</div>
            : <div className="mdt-empty">Aucun résultat pour « {q} ».</div>
        ) : (
          <div className="mdt-results">
            {results.map((m) => {
              const inLib = libSourceIds.has(`${m.src}:${m.id}`);
              return (
                <button key={`${m.src}:${m.id}`} className="mdt-result" onClick={() => openPreview(m)}>
                  {m.poster ? <img src={m.poster} alt="" loading="lazy" /> : <div style={{ width: 56 }} />}
                  <div>
                    <p className="mdt-result-title">
                      {m.title}<span className="mdt-result-src">{m.badge}</span>
                    </p>
                    <p className="mdt-result-sub">
                      {m.format || "?"} · {m.year || "?"}
                      {m.score ? ` · ${m.score}%` : ""}
                      {m.native ? ` · ${m.native}` : ""}
                    </p>
                    <p className="mdt-result-genres">{(m.genres || []).slice(0, 3).join(" · ")}</p>
                    {inLib && <span className="mdt-inlib">déjà dans ta bibliothèque</span>}
                  </div>
                </button>
              );
            })}
            {/* Une source muette ne masque pas l'autre : on le dit en pied. */}
            {searchErr && <p className="mdt-results-partial">{searchErr}</p>}
          </div>
        )
      ) : (
        <MdtCollection
          visible={visible} total={sectionCards.length}
          open={collectionOpen || queryActive || sectionEmpty}
          onToggle={toggleCollection}
          statusFilter={statusFilter} onStatusFilter={setStatusFilter}
          sort={sort} onSort={setSort}
          progressById={progressById}
          onOpen={openLibrary}
          queryActive={queryActive} query={q}
          emptyHint={sectionDef.emptyHint} manga={sectionDef.id === "manga"} now={now} />
      )}

      {fiche && (
        <FicheFranchise
          fiche={fiche} D={D} progressById={progressById} ratingById={ratingById} now={now}
          onClose={() => setFiche(null)}
          onAdd={fiche.mode === "preview" && (fiche.built || fiche.detail) ? () => addFranchise(fiche) : null}
          onProgress={fiche.mode === "library" ? onProgressIntent : null}
          onRemove={fiche.mode === "library" ? () => removeFranchise(fiche.franchiseId) : null}
          onShelve={fiche.mode === "library" ? () => toggleShelved(fiche.franchiseId) : null}
          onRating={fiche.mode === "library" ? writeRating : null}
        />
      )}

      <MdtToast toast={toast} onClose={() => setToast(null)}
        onUndo={undoProgress} onRate={rateFromToast}
        onAction={(t) => { setToast(null); if (t.action && t.action.run) t.action.run(); }} />
    </div>
  );
}

window.PanelMediatheque = PanelMediatheque;
