// tests/banc/ecrans.mjs
// Les écrans à regarder (docs/architecture/design-system.md, section 6). Pour
// l'iPhone Duo : la fenêtre d'une application posée sur l'écran d'accueil et les
// bords que le système garde pour lui, tels que la page les reçoit (iOS 27.3).
const bords = (top, right, bottom, left) => ({ top, right, bottom, left });
const souris = (width, height) => ({ width, height, touch: false, safe: bords(0, 0, 0, 0) });
const doigt = (width, height, safe = bords(0, 0, 0, 0)) => ({ width, height, touch: true, safe });

export const ECRANS = {
  pc: souris(1440, 900),
  pcl: souris(1920, 1080),
  pcs: souris(1180, 760),
  ext: doigt(466, 678, bords(0, 84, 34, 0)),    // fermé, debout : la colonne système est à droite
  int: doigt(951, 669, bords(0, 84, 34, 0)),    // ouvert en paysage : le pli tombe à 475,5 px
  intp: doigt(669, 951, bords(82, 0, 34, 0)),   // ouvert debout : la bande système est en haut
  extl: doigt(678, 466, bords(0, 84, 34, 0)),   // fermé, couché
  extg: doigt(678, 466, bords(0, 0, 34, 84)),   // fermé, couché dans l'autre sens
  extw: doigt(382, 678, bords(0, 0, 34, 0)),    // iOS 27.2 : la colonne est hors de la page
  intw: doigt(867, 669, bords(0, 0, 34, 0)),
  int82: doigt(951, 587, bords(0, 84, 34, 0)),  // fenêtre raccourcie de 82 px, un défaut d'iOS
  split: doigt(385, 571, bords(0, 0, 34, 0)),   // deux applications côte à côte
  tel: doigt(360, 740),
};

// Un nom du tableau, ou une taille libre : « 1280x800 » à la souris, « t320x700 » au doigt.
export function ecran(nom) {
  const libre = /^(t?)(\d+)x(\d+)$/.exec(nom);
  return ECRANS[nom] || (libre ? (libre[1] ? doigt : souris)(+libre[2], +libre[3]) : null);
}

// L'heure et la barre d'accueil, dessinées là où le système les met : la capture
// montre ce qu'elles recouvrent. Script à exécuter dans la page, avant la photo.
export const habillage = ({ safe, touch }) => !touch ? "true" : `(() => {
  document.getElementById("banc-systeme")?.remove();
  const calque = document.createElement("div");
  calque.id = "banc-systeme"; calque.setAttribute("aria-hidden", "true");
  calque.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
  const encre = document.documentElement.dataset.theme === "nuit" ? "#fff" : "#111";
  const poser = (texte, style) => { const e = document.createElement("div"); e.textContent = texte; e.style.cssText = "position:absolute;font:600 15px/1 system-ui;text-align:center;color:" + encre + ";" + style; calque.append(e); };
  ${safe.right ? 'poser("9:41", "top:34px;right:0;width:84px");' : ""}
  ${safe.left ? 'poser("9:41", "top:34px;left:0;width:84px");' : ""}
  ${safe.top ? 'poser("9:41", "top:34px;right:28px");' : ""}
  ${safe.bottom ? 'poser("", "bottom:9px;left:50%;width:138px;height:5px;margin-left:-69px;border-radius:3px;background:" + encre);' : ""}
  document.documentElement.append(calque);
  return true;
})()`;
