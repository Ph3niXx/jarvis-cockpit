// cockpit/panel-stacks.jsx
// Stacks et limites : est-ce qu'un quota gratuit va lâcher ?
//
// Deux bandes :
// - instruments (tôle) : un service mesuré par ligne, le plus proche de sa
//   limite en tête ; sa case ne s'allume que si un seuil est franchi. Dessous,
//   trente jours d'appels à Gemini : des échecs sans refus ne sont pas une
//   affaire de quota, la phrase le dit et mène à Santé ;
// - fiche (papier) : le détail par service, sans redire les cases.
//
// Lecture : window.STACKS_DATA (cockpit/lib/data-loader.js) pour les limites et
// les seuils, sa partie _raw pour les relevés. Une mesure absente s'écrit « – »
// et se dit : jamais un zéro, jamais un « tout va bien ».
(function () {
  const { useState, useRef, useEffect } = React;
  const { cx, fmt, toast, Page, Band, Glass, Head, Section, Btn, Ext, Lamp, Lines, Meter, Bars, Legend, Field, Notice, Sheet } = window.UI;

  const DAY = 86400000;
  const RECENT_DAYS = 7;     // un plafond touché se rappelle encore une semaine
  const SHOWN = 8;           // tables montrées ; toutes sur un grand écran
  const NOT_SAVED = "Non enregistré : la base n'a pas répondu. Réessaie.";

  // Les plus grosses tables, en clair. Une table absente d'ici garde son nom.
  const TABLES = {
    news_articles: "Articles d'actualité", sport_articles: "Articles de sport", gaming_articles: "Articles de jeux vidéo",
    anime_articles: "Articles d'anime", articles: "Articles de veille IA", memories_vectors: "Ancien assistant",
    steam_games_snapshot: "Relevés Steam", jobs: "Offres d'emploi", creator_post_readings: "Relevés des publications",
    creator_public_readings: "Relevés de la chaîne", strava_activities_raw: "Séances Strava", usage_events: "Journal d'usage",
  };
  const isArticles = (table) => /(^|_)articles$/.test(table);
  const tableName = (table) => TABLES[table] || table.charAt(0).toUpperCase() + table.slice(1).replace(/_/g, " ");

  // Un fait ne se coupe pas en fin de ligne : ses espaces sont insécables.
  const { tie } = fmt;
  const pctOf = (share) => tie(fmt.pct(share, share >= 0.1 || !share ? 0 : 1));
  const rate = (v) => fmt.n(v, Number.isInteger(v) ? 0 : 1);
  const mega = (bytes) => { const mb = bytes / 1048576; return fmt.n(mb, mb < 100 ? 1 : 0) + " Mo"; };
  const levelOf = (share, quota) => (share >= (quota.critical_above || 0.9) ? "bad" : share >= (quota.warn_above || 0.75) ? "warn" : undefined);

  // Le jour d'un plafond noté : « aujourd'hui », sinon « le 21 décembre ».
  // Des jours de Paris, comme les compte la base (get_gemini_usage_stats).
  const dayIn = (zone, t) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
  const today = () => dayIn("Europe/Paris", Date.now());
  const whenOf = (date) => (date === today() ? "aujourd'hui" : "le " + fmt.date(date));
  const ageOf = (date) => Math.round((new Date(today()) - new Date(date)) / DAY);

  // ── Relevés ───────────────────────────────────────────────────────────
  // Tout ce que l'onglet affiche, à partir du dernier chargement.
  function read() {
    const data = window.STACKS_DATA || {}, raw = data._raw || {};
    const service = (id) => (data.services || []).find((s) => s.id === id) || {};
    const quota = (s, type) => (s.quotas || []).find((q) => q.type === type && typeof q.limit === "number") || null;
    const usage = raw.gemUsage && typeof raw.gemUsage === "object" ? raw.gemUsage : null;
    const supabase = service("supabase"), gemini = service("gemini"), github = service("github");
    const room = quota(supabase, "storage"), day = quota(gemini, "daily");
    return {
      supabase: { ...supabase, room, stats: room ? raw.dbStats : null },
      gemini: { ...gemini, day, usage, minute: quota(gemini, "rate"), noted: gemini.manual_rate_limit || null },
      github, at: raw.dbStats && raw.dbStats.generated_at,
    };
  }

  // Une ligne d'instrument par service mesuré : { id, name, share, value, unit,
  // tone, detail, news }. GitHub ne donne pas son usage : il reste sur la fiche.
  function rowsOf({ supabase, gemini }) {
    const rows = [];
    const { room } = supabase;
    if (room) {
      const share = room.used / room.limit;
      rows.push({ id: "supabase", name: "Supabase", quota: room, share, tone: levelOf(share, room), detail: `${fmt.n(room.used)} Mo sur ${fmt.n(room.limit)}`, news: `Supabase est à ${pctOf(share)} de sa limite` });
    } else rows.push({ id: "supabase", name: "Supabase", tone: "known", unit: "non lu", detail: "Taille de la base non lue", missing: true });

    // Un plafond noté à la main commande la case le jour même. Ensuite la mesure
    // du jour la reprend, et un plafond touché se rappelle en détail.
    const { day, usage, minute, noted } = gemini;
    const refused = Number(usage && usage.today_rate_limits) || 0;
    // Google remet le quota à zéro à minuit, heure du Pacifique : un refus d'avant
    // compte pour la veille. Et un refus parmi des réussites est la limite par
    // minute : la collecte a recommencé, le quota du jour n'est pas épuisé.
    const lastRefusal = usage && usage.last_rate_limit_at, before = !!lastRefusal && dayIn("America/Los_Angeles", lastRefusal) !== dayIn("America/Los_Angeles", Date.now());
    const all = Math.max(refused, Number(usage && usage.today_calls) || 0), spent = refused / all >= 0.5;
    const pace = minute ? minute.used / minute.limit : null;
    const age = noted && noted.observed_at ? ageOf(noted.observed_at) : null;
    const base = { id: "gemini", name: "Gemini", more: noted && noted.hit && age > 0 && age <= RECENT_DAYS ? "Plafond par minute touché " + whenOf(noted.observed_at) : null };
    if (refused && !before && !spent) {
      rows.push({ ...base, quota: day, share: day ? day.used / day.limit : undefined, tone: "warn", detail: `${fmt.plural(refused, "refus", "refus")} sur ${fmt.plural(all, "appel")} aujourd'hui, les autres sont passés`, news: `Gemini a refusé ${fmt.plural(refused, "appel")} sur ${fmt.n(all)} aujourd'hui`, refused });
    } else if (refused && !before) {
      rows.push({ ...base, quota: day, share: 1, tone: "bad", value: fmt.n(refused), unit: "refus", detail: `Limite atteinte aujourd'hui, après ${tie(fmt.plural(day ? day.used : usage.today_calls, "appel"))}, remise à zéro ${tie("vers 9 h")}`, news: `Gemini a refusé ${fmt.plural(refused, "appel")} aujourd'hui`, refused });
    } else if (age === 0 && (noted.hit || levelOf(pace, minute))) {
      rows.push({ ...base, quota: minute, share: pace, tone: noted.hit ? "bad" : levelOf(pace, minute), unit: "par minute", detail: "Plafond par minute, noté aujourd'hui", news: noted.hit ? "Gemini a atteint son plafond par minute aujourd'hui" : `Gemini était à ${pctOf(pace)} de son plafond par minute aujourd'hui` });
    } else if (day) {
      const share = day.used / day.limit;
      rows.push({ ...base, more: refused ? `${fmt.plural(refused, "refus", "refus")} avant la remise à zéro de 9 h` : base.more, quota: day, share, tone: levelOf(share, day), detail: `${fmt.plural(day.used, "appel")} sur ${fmt.n(day.limit)} aujourd'hui`, news: `Gemini est à ${pctOf(share)} de sa limite du jour` });
    } else rows.push({ ...base, tone: "known", unit: "non lu", detail: "Compteur d'appels non lu", missing: true });
    return rows.sort((a, b) => (b.share ?? -1) - (a.share ?? -1));
  }

  // La nouvelle : ce qui est allumé, sinon ce qui manque, sinon des appels qui
  // échouent alors qu'aucun n'est refusé (`failing`), sinon que tout va bien.
  // `told` : la coque dit déjà, juste dessous, ce qui n'a pas pu être lu.
  function newsOf(rows, failing, told) {
    const lit = rows.filter((r) => r.tone === "bad" || r.tone === "warn"), missing = rows.filter((r) => r.missing);
    const also = failing && !rows.some((r) => r.refused) ? failing : null;
    if (!lit.length && !missing.length && !also) return "Aucun quota proche de sa limite";
    const main = lit.length ? lit.map((r) => r.news).join(", ") : told || !missing.length ? null : missing.map((r) => r.name).join(" et ") + " : mesure indisponible";
    const text = [main, also].filter(Boolean).join(", ");
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
  }

  // Trente jours d'appels. Un jour absent du compteur est un jour sans appel ;
  // un refus est un échec, que la base compte à part des erreurs.
  function daysOf(usage) {
    const byDate = {};
    (usage.series || []).forEach((d) => { byDate[d.date] = d; });
    const end = Date.parse(today());
    return Array.from({ length: 30 }, (_, i) => {
      const date = new Date(end - (29 - i) * DAY).toISOString().slice(0, 10), d = byDate[date] || {};
      const calls = Number(d.calls) || 0, refused = Number(d.rate_limits) || 0, failed = Math.min(calls, (Number(d.errors) || 0) + refused);
      return { date, calls, failed, refused, done: calls - failed, tokens: Number(d.tokens) || 0 };
    });
  }
  const sum = (days, key) => days.reduce((s, d) => s + d[key], 0);
  // Le dernier jour où il y a eu des appels, et combien il en est resté là :
  // « 7 appels Gemini sur 8 », « ont échoué le 10 décembre ».
  const lastOf = (days) => [...days].reverse().find((d) => d.calls) || null;
  const countOf = (d) => tie(`${fmt.plural(d.failed, "appel")} Gemini sur ${fmt.n(d.calls)}`);
  const theDay = (d) => "le " + fmt.date(d.date);
  const pastOf = (days, d) => `${countOf(d)} ${d.failed > 1 ? "ont" : "a"} échoué ${d === days[days.length - 1] ? "aujourd'hui" : theDay(d)}`;
  // Le mois échoue, et le dernier jour aussi : ce que la phrase d'état ajoute.
  // Au présent si c'est d'hier ou d'aujourd'hui ; plus tard, les appels ont
  // cessé, et c'est cela qu'il faut savoir.
  const stopped = (days) => days.length - 1 - days.indexOf(lastOf(days)) > 1;
  function failingOf(days) {
    const last = lastOf(days);
    if (!last || last.failed / last.calls < 0.5 || sum(days, "failed") / sum(days, "calls") < 0.5) return null;
    return stopped(days) ? "aucun appel à Gemini depuis " + theDay(last) : `${countOf(last)} ${last.failed > 1 ? "échouent" : "échoue"}`;
  }
  // Le titre dit la conclusion : le mois s'il échoue, sinon le dernier jour où il
  // y a eu des appels.
  // `touched` : une limite notée à la main, que le compteur n'a pas vue.
  function conclusionOf(days, touched) {
    const last = lastOf(days), failing = failingOf(days), failed = sum(days, "failed"), refused = sum(days, "refused");
    if (!last) return "Aucun appel à Gemini en 30 jours";
    if (failing && stopped(days)) return pastOf(days, last) + ", " + tie("aucun appel depuis");
    const month = failing && `${countOf({ failed, calls: sum(days, "calls") })} en échec en 30 jours`;
    if (failing) return touched && !refused ? month : `${month}, ${tie(`${refused ? fmt.n(refused) : "aucun"} refus de quota`)}`;
    if (last.failed) return pastOf(days, last);
    return failed ? `Gemini : ${fmt.plural(failed, "appel")} en échec en 30 jours` : "Gemini : aucun échec en 30 jours";
  }

  // ── Instruments ───────────────────────────────────────────────────────
  // Jauge de 0 à 100 % : la plage ambre puis la rouge sont celles où la case
  // s'allume.
  function Gauge({ share, quota, tone }) {
    const zone = { "--warn-at": (quota.warn_above || 0.75) * 100 + "%", "--bad-at": (quota.critical_above || 0.9) * 100 + "%" };
    const lit = tone === "bad" || tone === "warn";
    return <span className={cx("st-gauge", lit && "is-lit", share > 0 && "is-used")} style={zone}><Meter value={share} tone={lit ? tone : undefined} label={pctOf(share) + " de la limite"} /></span>;
  }

  function Dials({ rows, at }) {
    return (
      <Glass label="Quotas" className="st-quotas">
        <ul className="st-rows">
          {rows.map((r) => (
            <li key={r.id} className="st-row">
              <Lamp tone={r.tone} value={r.value || (r.share === undefined ? null : pctOf(r.share))} unit={r.unit || "utilisé"} />
              <div className="st-row-text">
                <strong>{r.name}</strong>
                <span>{r.detail}</span>
                {r.more ? <span>{r.more}</span> : null}
                {r.share === undefined ? null : <Gauge share={r.share} quota={r.quota || {}} tone={r.tone} />}
              </div>
            </li>
          ))}
        </ul>
        <p className="st-foot" role="status">{at ? "Lu à " + fmt.time(at) : null}</p>
      </Glass>
    );
  }

  // L'enregistreur : trente jours d'appels, réussis et en échec.
  const ticksOf = (days) => [0, 10, 20, 29].map((i) => ({ at: i, label: i === 29 ? "auj." : fmt.dayShort(days[i].date) }));
  const soFar = (i) => (i === 29 ? "jusqu'ici" : undefined);
  function Recorder({ days, touched, onSante }) {
    const data = days.map((d, i) => ({
      key: d.date, label: fmt.day(d.date), note: soFar(i),
      parts: [{ series: "tx", value: d.done, label: "réussis" }, { series: "st-failed", value: d.failed, label: "en échec" }],
    }));
    return (
      <Glass className="is-roomy st-recorder" label="Appels à Gemini">
        <h2>{conclusionOf(days, touched)}</h2>
        <Bars data={data} height={104} ticks={ticksOf(days)} label="Appels par jour, sur 30 jours" />
        <div className="st-foot">
          <Legend items={[{ label: "Réussis", series: "tx", value: fmt.n(sum(days, "done")) }, { label: "En échec", series: "st-failed", value: fmt.n(sum(days, "failed")) }]} />
          {onSante ? <Btn size="sm" onClick={onSante}>Voir dans Santé</Btn> : null}
        </div>
      </Glass>
    );
  }

  // ── Fiche ─────────────────────────────────────────────────────────────
  function Console({ service, name }) {
    if (!service.console_url) return null;
    return <Ext href={service.console_url} className="u-btn is-quiet is-sm" aria-label={`Console ${name}, nouvel onglet`}><span className="u-btn-text">Console</span><Icon name="external" size={16} /></Ext>;
  }

  function SupabaseDetail({ service }) {
    const { stats, room } = service;
    const tables = (stats && stats.top_tables) || [], total = stats ? Number(stats.db_size_bytes) : 0;
    const bytes = (t) => Number(t.size_bytes) || 0, size = (list) => list.reduce((s, t) => s + bytes(t), 0);
    const share = total ? size(tables.filter((t) => isArticles(t.table_name))) / total : 0;
    // La piste entière, c'est toute la base ; « Tout le reste » suit la même règle.
    const row = (key, name, weight, lines, className) => (
      <li key={key} className={className}>
        <span>{name}</span><i style={{ "--p": total ? weight / total : 0 }} /><small>{lines ? tie(fmt.plural(lines, "ligne")) : null}</small><b>{mega(weight)}</b>
      </li>
    );
    const rest = (from, className) => row("reste-" + from, "Tout le reste", Math.max(0, total - size(tables.slice(0, from))), 0, className);
    return (
      <Section title="Supabase" className="st-supabase" note={room ? `${fmt.n(room.limit)} Mo gratuits` : "Base de données"} actions={<Console service={service} name="Supabase" />}>
        {tables.length ? (
          <>
            <h3 className="u-h3">{share >= 0.4 ? `Les articles de veille occupent ${pctOf(share)} de la base` : "Ce qui prend de la place"}</h3>
            <ul className="st-tables">
              {tables.map((t, i) => row(t.table_name, tableName(t.table_name), bytes(t), Number(t.estimated_rows) || 0, cx(isArticles(t.table_name) && "is-strong", i >= SHOWN && "is-more")))}
              {rest(SHOWN, "is-rest")}
              {tables.length > SHOWN ? rest(tables.length, "is-more") : null}
            </ul>
          </>
        ) : null}
      </Section>
    );
  }

  // `unknown` : le profil, où le plafond est noté, n'a pas pu être lu.
  function GeminiDetail({ service, days, unknown, onNote }) {
    const { usage, day, minute, noted } = service;
    // Le compteur et la main : le dernier refus est le plus récent des deux.
    const hits = [usage && usage.last_rate_limit_at, noted && noted.hit && noted.observed_at].filter(Boolean).sort((a, b) => new Date(b) - new Date(a));
    // Le plafond noté reste ici avec sa date, sans couleur d'alarme : c'est la
    // case du service qui s'allume, une seule fois. Google ne publie plus la
    // limite du jour de l'offre gratuite : celle du chargeur est la dernière connue.
    return (
      <Section title="Gemini" note={day ? `${fmt.n(day.limit)} appels gratuits par jour, ${tie("dernière limite")} connue` : "Offre gratuite"} actions={<Console service={service} name="Gemini" />}>
        {usage ? <Lines items={[{ key: "jetons", label: "Jetons en 30 jours", value: fmt.n(usage.total_tokens) }]} /> : null}
        {days && sum(days, "tokens") ? <Bars className="st-tokens" data={days.map((d, i) => ({ key: d.date, label: fmt.day(d.date), note: soFar(i), value: d.tokens }))} series="st-quiet" height={76} ticks={ticksOf(days)} label="Jetons par jour, sur 30 jours" /> : null}
        <Lines items={[
          usage || hits.length ? { key: "refus", label: "Dernier refus", value: hits.length ? fmt.date(hits[0]) : "aucun" } : null,
          { key: "minute", label: "Plafond par minute", value: minute ? `${rate(minute.used)} sur ${rate(minute.limit)}` : unknown ? "pas lu" : "pas noté" },
        ]} />
        {minute ? <Gauge share={minute.used / minute.limit} quota={minute} /> : null}
        {noted ? <p className="u-note">{[noted.model_limited, noted.observed_at ? "noté " + whenOf(noted.observed_at) : null, noted.hit ? "limite atteinte" + (noted.observed_at === today() ? "" : " ce jour-là") : null].filter(Boolean).join(", ")}</p> : null}
        {unknown ? null : <Btn icon="edit" onClick={onNote}>Noter un plafond</Btn>}
      </Section>
    );
  }

  // ── Plafond constaté ──────────────────────────────────────────────────
  // Google ne donne pas la cadence par minute hors de sa console : elle se
  // recopie ici. Une seule requête, donc tout s'enregistre ou rien.
  async function saveReading({ hit, model, peak, limit }) {
    const updated_at = new Date().toISOString();
    const row = (key, value) => ({ key: "stacks.gemini_" + key, value, updated_at });
    await window.sb.write("POST", "user_profile?on_conflict=key", [
      row("rate_limit_hit", hit ? "true" : "false"), row("peak_rpm", String(peak)), row("peak_rpm_limit", String(limit)),
      row("model_limited", model), row("observed_at", today()),
    ], "resolution=merge-duplicates");
  }
  const numberOf = (text) => (text.trim() ? Number(text.trim().replace(",", ".")) : NaN);
  // Ce qui manque à la saisie, champ par champ. Zéro n'est pas une cadence :
  // buildStacks ne le retiendrait pas.
  function faultsOf({ model, peak, limit }) {
    const found = {}, ask = "Écris un nombre plus grand que zéro.";
    if (!model.trim()) found.model = "Écris le nom du modèle.";
    if (!(numberOf(peak) > 0)) found.peak = ask;
    if (!(numberOf(limit) > 0)) found.limit = ask;
    return found;
  }

  function ReadingSheet({ noted, onClose, onSaved }) {
    // Le modèle et sa limite reviennent d'un relevé à l'autre ; la mesure, elle,
    // ne se reprend que pour corriger celle du jour.
    const [start] = useState(() => {
      const last = noted || {}, fix = last.observed_at === today(), text = (v) => (Number.isFinite(v) ? String(v).replace(".", ",") : "");
      return {
        model: last.model_limited || "Gemini 2.5 Flash Lite", limit: text(last.peak_rpm_limit) || "10",
        peak: fix ? text(last.peak_rpm) : "", hit: fix && !!last.hit,
      };
    });
    const [form, setForm] = useState(start);
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);
    const sheet = useRef(null);
    // Le premier champ refusé prend le focus.
    useEffect(() => { const el = sheet.current.querySelector("[aria-invalid]"); if (el) el.focus(); }, [errors]);
    const put = (key, value) => setForm((f) => ({ ...f, [key]: value }));
    const leave = async () => {
      const dirty = Object.keys(form).some((k) => form[k] !== start[k]);
      if (!dirty || (await window.cockpitConfirm("Fermer sans enregistrer ?", { confirmLabel: "Fermer", cancelLabel: "Continuer" }))) onClose();
    };
    const submit = async (e) => {
      e.preventDefault();
      if (busy) return;
      const found = faultsOf(form);
      setErrors(found);
      if (Object.keys(found).length) return;
      setBusy(true);
      try { await saveReading({ hit: form.hit, model: form.model.trim(), peak: numberOf(form.peak), limit: numberOf(form.limit) }); await onSaved(); } catch { setErrors({ base: true }); setBusy(false); }
    };
    return (
      <Sheet open onClose={leave} on="paper" title="Noter un plafond"
        actions={<Btn kind="solid" type="submit" form="st-reading" busy={busy}>Enregistrer</Btn>}>
        <form ref={sheet} id="st-reading" className="st-form" onSubmit={submit} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }}>
          {errors.base ? <Notice tone="bad" title={NOT_SAVED} /> : null}
          <p className="u-note">La cadence par minute ne se lit que dans la console de Google.</p>
          <label className="u-check"><input type="checkbox" checked={form.hit} onChange={(e) => put("hit", e.target.checked)} />La limite est atteinte aujourd'hui</label>
          <Field label="Modèle" error={errors.model}><input data-autofocus className="u-input" value={form.model} onChange={(e) => put("model", e.target.value)} autoComplete="off" /></Field>
          <div className="st-pair">
            <Field label="Appels par minute" error={errors.peak}><input className="u-input" inputMode="decimal" value={form.peak} onChange={(e) => put("peak", e.target.value)} autoComplete="off" /></Field>
            <Field label="Limite par minute" error={errors.limit}><input className="u-input" inputMode="decimal" value={form.limit} onChange={(e) => put("limit", e.target.value)} autoComplete="off" /></Field>
          </div>
        </form>
      </Sheet>
    );
  }

  // ── L'onglet ──────────────────────────────────────────────────────────
  function PanelStacks({ onNavigate }) {
    const [busy, setBusy] = useState(false);
    const [noting, setNoting] = useState(false);
    const [, redraw] = useState(0);
    const now = read(), rows = rowsOf(now), { usage, noted } = now.gemini;
    const days = usage ? daysOf(usage) : null, failing = days ? failingOf(days) : null;
    const touched = !!noted && noted.hit && ageOf(noted.observed_at) < 30;
    const loader = window.cockpitDataLoader, told = loader.unread("stacks").length > 0;

    // Le chargeur réécrit window.STACKS_DATA sur place et rend vide ce qu'il n'a
    // pas pu lire : le relevé précédent reste alors à l'écran, et ce qui manque
    // encore après une relecture se dit.
    async function reload() {
      const data = window.STACKS_DATA;
      const before = { ...data }, had = before._raw || {};
      await loader.loadPanel("stacks");
      const missing = ["dbStats", "gemUsage"].filter((key) => !(data._raw || {})[key]);
      if (missing.some((key) => had[key])) Object.assign(data, before);
      redraw((n) => n + 1);
      if (missing.length) throw new Error("relevé incomplet");
    }
    // La plupart des appels sont ceux de la veille IA : Santé s'ouvre sur sa fiche.
    function toHealth() {
      try { localStorage.setItem("sante-open", JSON.stringify("daily_digest")); } catch {}
      onNavigate("sante");
    }
    async function refresh() {
      if (busy) return;
      setBusy(true);
      try { await reload(); } catch { toast("Pas de nouvelle lecture : la base n'a pas répondu.", { kind: "error" }); }
      setBusy(false);
    }
    // Les limites notées passent par le profil, que le chargeur garde en mémoire.
    async function afterNote() {
      setNoting(false);
      toast("Plafond enregistré");
      try {
        loader.invalidateCache("user_profile");
        await reload();
      } catch { toast("Plafond enregistré, mais l'écran n'a pas pu se mettre à jour.", { kind: "error" }); }
    }

    return (
      <Page className="is-split st">
        <Band>
          <Head title="Stacks et limites" meta={newsOf(rows, failing, told)} actions={told ? null : <Btn icon="refresh" label="Rafraîchir" busy={busy} onClick={refresh} />} />
          <div className="st-dials">
            <Dials rows={rows} at={now.at} />
            {days ? <Recorder days={days} touched={touched} onSante={failing ? toHealth : null} /> : null}
          </div>
        </Band>
        <Band on="paper" className="st-read">
          <SupabaseDetail service={now.supabase} />
          <GeminiDetail service={now.gemini} days={days} unknown={loader.unread("stacks").includes("ton profil")} onNote={() => setNoting(true)} />
          <Section title="GitHub" note={"Gratuit pour un dépôt public\u00a0; son usage ne se lit que dans la console."} actions={<Console service={now.github} name="GitHub" />} />
        </Band>
        {noting ? <ReadingSheet noted={noted} onClose={() => setNoting(false)} onSaved={afterNote} /> : null}
      </Page>
    );
  }

  window.PanelStacks = PanelStacks;
})();
