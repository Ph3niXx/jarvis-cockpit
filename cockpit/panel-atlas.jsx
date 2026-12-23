// cockpit/panel-atlas.jsx
// Atlas : la porte vers l'application de révision, qui vit sur son propre
// domaine avec sa propre connexion. Un geste domine : ouvrir la séance du jour.
// Pas d'iframe possible (frame-src none ici, X-Frame-Options DENY là-bas) :
// chaque touche ouvre un nouvel onglet.
//
// L'adresse n'est PAS dans le code, ce dépôt est public : elle est lue dans
// user_profile.atlas_url, visible une fois connecté, et masquée de l'onglet
// Profil (HIDDEN, cockpit/panel-profile.jsx). Des boutons plutôt que des liens : le suivi
// link_clicked enregistre l'URL des liens externes, celle-ci n'a rien à y faire.
(function () {
  const { Page, Band, Head, Section, List, Row, Btn, Empty } = window.UI;
  const Icon = window.Icon;

  // Les trois autres pages d'Atlas, sous leurs noms. Sans dièse, Atlas ouvre
  // déjà la séance du jour : une touche « Ouvrir Atlas » ferait doublon.
  const DOORS = [
    { hash: "#/subjects", label: "Parcours", note: "Les étapes par sujet" },
    { hash: "#/progress", label: "Progrès", note: "Ta maîtrise par sujet" },
    { hash: "#/profile", label: "Profil", note: "Rythme et sujets" },
  ];

  // L'origine seulement, et en https : jamais javascript: ni data:.
  function atlasOrigin() {
    try {
      const url = new URL(String(window.PROFILE_DATA._values.atlas_url).trim());
      return url.protocol === "https:" ? url.origin : null;
    } catch { return null; }
  }

  // Le profil n'a pas été lu, seul ou avec tout le démarrage : l'adresse y est
  // peut-être, ne pas demander de l'ajouter.
  const isUnread = (data) => !!data.offline || data.failed.includes("user_profile");

  function PanelAtlas({ data }) {
    const origin = atlasOrigin();
    if (!origin) {
      const unread = isUnread(data);
      return (
        <Page><Band>
          <Head title="Atlas" />
          <Empty title={unread ? "Ton profil n'a pas pu être lu" : "Adresse d'Atlas introuvable"}
            action={<Btn icon={unread ? "refresh" : undefined} onClick={() => window.location.reload()}>{unread ? "Réessayer" : "Recharger"}</Btn>}>
            {unread ? "L'adresse d'Atlas s'y trouve. Vérifie ta connexion, puis réessaie."
              : "Elle doit être dans ton profil et commencer par https. Demande à Claude de l'ajouter, puis recharge."}
          </Empty>
        </Band></Page>
      );
    }
    const open = (hash) => window.open(`${origin}/${hash}`, "_blank", "noopener,noreferrer");
    return (
      <Page className="is-split">
        <Band>
          <Head title="Atlas" meta="S'ouvre à part, avec sa propre connexion" />
          <Btn kind="solid" iconEnd="external" className="atlas-session" onClick={() => open("#/")}>
            <strong>Ouvrir la séance du jour</strong><small>Elle mêle tes sujets actifs</small>
          </Btn>
        </Band>
        <Band on="paper">
          <Section title="Autres pages">
            <List className="atlas-doors">{DOORS.map((d) => <Row key={d.hash} title={d.label} meta={d.note} trail={<Icon name="external" size={16} />} onClick={() => open(d.hash)} />)}</List>
          </Section>
        </Band>
      </Page>
    );
  }

  window.PanelAtlas = PanelAtlas;
})();
