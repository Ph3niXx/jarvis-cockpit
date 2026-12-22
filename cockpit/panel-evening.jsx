// Panel "Miroir du soir" : récap réflexif quotidien de l'usage du cockpit.
// Lit la table daily_mirror (1 ligne par jour, écrite le soir par une routine
// distante). On affiche le DERNIER miroir écrit, daté : celui du jour une fois
// écrit, celui de la veille avant. Lire seulement la ligne du jour laissait
// l'onglet vide de 1 h à environ 20 h, alors que le Brief y renvoie le matin.
function PanelEvening({ data, onNavigate }) {
  const [mirror, setMirror] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [err, setErr] = React.useState(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await window.sb.query(
          "daily_mirror",
          "select=mirror_date,summary_html,stats,generated_at&order=mirror_date.desc&limit=1"
        );
        if (cancelled) return;
        if (Array.isArray(rows) && rows[0]) setMirror(rows[0]);
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div className="evening evening--loading">
        <div className="evening-eyebrow">Miroir du soir</div>
        <p className="evening-loading-text">Chargement…</p>
      </div>
    );
  }

  if (err) {
    return (
      <div className="evening evening--empty">
        <div className="evening-eyebrow">Miroir du soir · erreur</div>
        <h1 className="evening-title">Le miroir n'a pas pu se charger</h1>
        <p className="evening-body-text">
          Vérifie ta connexion ou ton authentification, puis recharge la page.
        </p>
        <div className="evening-foot">
          <button type="button" className="btn btn--ghost" onClick={() => onNavigate("brief")}>← Brief</button>
        </div>
      </div>
    );
  }

  if (!mirror) {
    return (
      <div className="evening evening--empty">
        <div className="evening-eyebrow">Miroir du soir · en attente</div>
        <h1 className="evening-title">Aucun miroir écrit pour l'instant</h1>
        <p className="evening-body-text">
          Le miroir s'écrit chaque soir à partir de l'activité du cockpit. Le premier apparaîtra ici.
        </p>
        <div className="evening-foot">
          <button type="button" className="btn btn--ghost" onClick={() => onNavigate("brief")}>← Brief</button>
        </div>
      </div>
    );
  }

  const age = eveningDayAge(mirror.mirror_date);
  const whenLabel = age === 0 ? "Ce soir" : age === 1 ? "Hier soir" : formatDateLong(mirror.mirror_date);
  const dateLabel = formatDateLong(mirror.mirror_date);
  const generatedLabel = formatGeneratedAt(mirror.generated_at);
  // Le gabarit « Journée silencieuse » est un vrai contenu de la routine (un
  // jour sans activité) : on l'affiche, en le disant.
  const silent = /^\s*(<[^>]+>\s*)*journ[ée]e silencieuse/i.test(mirror.summary_html || "");
  // Filtré par DOMPurify (paragraphes et emphases seulement). Si le filtre
  // n'est pas chargé, le texte est rendu en texte : jamais de HTML brut.
  const clean = window.DOMPurify && window.DOMPurify.sanitize
    ? window.DOMPurify.sanitize(mirror.summary_html || "", {
        ALLOWED_TAGS: ["p", "strong", "em", "br"],
        ALLOWED_ATTR: [],
      })
    : null;
  const plain = clean == null
    ? String(mirror.summary_html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    : null;

  return (
    <div className={`evening${silent ? " evening--silent" : ""}`}>
      <header className="evening-head">
        <div className="evening-eyebrow">
          {age != null && age <= 1 ? `${whenLabel} · ${dateLabel}` : dateLabel}
        </div>
        <h1 className="evening-title">Miroir du soir</h1>
        <p className="evening-sub">
          {generatedLabel ? `Écrit à ${generatedLabel}` : null}
          {age != null && age >= 1 ? `${generatedLabel ? " · " : ""}celui du jour n'est pas encore écrit` : null}
        </p>
      </header>
      {clean != null
        ? <div className="evening-body" dangerouslySetInnerHTML={{ __html: clean }} />
        : <div className="evening-body"><p>{plain}</p></div>}
      <footer className="evening-foot">
        <button type="button" className="btn btn--ghost" onClick={() => onNavigate("brief")}>← Brief</button>
      </footer>
    </div>
  );
}

// Écart en jours civils locaux entre la date du miroir et aujourd'hui.
function eveningDayAge(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return null;
  const now = new Date();
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
}

function formatDateLong(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso + "T12:00:00");
    const s = d.toLocaleDateString("fr-FR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
    return s.charAt(0).toUpperCase() + s.slice(1);
  } catch { return iso; }
}

function formatGeneratedAt(ts) {
  if (!ts) return "";
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

window.PanelEvening = PanelEvening;
