// tests/banc/controle.js
// Relevé automatique de la page affichée, exécuté dans la page par captures.mjs.
// Des indices, pas un verdict : l'image reste le juge. Ne modifie rien.
((bords) => {
  const doigt = matchMedia("(pointer: coarse)").matches;
  const racine = document.querySelector("dialog[open]") || document.body;
  const largeur = document.documentElement.clientWidth, hauteur = innerHeight;
  const nom = (el) => el.tagName.toLowerCase() + [...el.classList].slice(0, 3).map((c) => "." + c).join("");
  const court = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 46);
  const styles = new Map(), css = (el) => styles.get(el) || styles.set(el, getComputedStyle(el)).get(el);
  const visible = (el) => { const r = el.getBoundingClientRect(); return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 1 && r.height > 1; };
  const coupe = (el) => /hidden|clip|auto|scroll/.test(css(el).overflowX + css(el).overflowY);
  const out = { deborde: [], chevauche: [], coupe: [], abrege: [], contraste: [], petit: [], cible: [], sans_nom: [], sous_le_systeme: [], tiret_cadratin: [] };

  // ── Couleurs : le contraste d'un texte sur son vrai fond ──
  const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), lues = new Map();
  const rgba = (c) => {
    if (!lues.has(c)) { toile.clearRect(0, 0, 1, 1); toile.fillStyle = c; toile.fillRect(0, 0, 1, 1); const [r, g, b, a] = toile.getImageData(0, 0, 1, 1).data; lues.set(c, [r, g, b, a / 255]); }
    return lues.get(c);
  };
  const sur = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const clarte = (c) => { const f = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const rapport = (a, b) => { const [x, y] = [clarte(a), clarte(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // Rend null si une image ou un dégradé passe derrière : on ne sait pas mesurer.
  const fond = (el) => {
    const pile = [];
    for (let p = el; p; p = p.parentElement) {
      if (css(p).backgroundImage !== "none") return null;
      const c = rgba(css(p).backgroundColor);
      if (c[3] > 0) pile.push(c);
      if (c[3] > 0.99 || p.tagName === "DIALOG") break;
    }
    return pile.reverse().reduce((dessous, c) => sur(c, dessous), sur(rgba(css(document.documentElement).backgroundColor), [255, 255, 255, 1]));
  };

  // ── Textes ──
  const textes = [], marche = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT), plage = document.createRange();
  for (let n = marche.nextNode(); n && textes.length < 6000; n = marche.nextNode()) {
    const el = n.parentElement;
    if (n.nodeValue.trim() && el && !/^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(el.tagName) && visible(el)) textes.push({ n, el, t: court(n.nodeValue) });
  }
  // La part d'un rectangle qui reste visible dans les boîtes qui défilent ou masquent.
  const reste = (el, { left, right, top, bottom }) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) if (coupe(p)) { const k = p.getBoundingClientRect(); left = Math.max(left, k.left); right = Math.min(right, k.right); top = Math.max(top, k.top); bottom = Math.min(bottom, k.bottom); }
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  };
  const vus = new Set();
  for (const { n, el, t } of textes) {
    const taille = parseFloat(css(el).fontSize), gras = Number(css(el).fontWeight) >= 700;
    if (taille < 12) out.petit.push(`${taille}px ${nom(el)} « ${t} »`);
    if (t.includes("\u2014")) out.tiret_cadratin.push(`${nom(el)} « ${t} »`);
    if (!vus.has(el) && !el.closest("[disabled],[aria-disabled=true]")) {
      const f = fond(el);
      let opacite = 1; for (let p = el; p; p = p.parentElement) opacite *= Number(css(p).opacity);
      const encre = rgba(css(el).color), r = f ? rapport(sur([...encre.slice(0, 3), encre[3] * opacite], f), f) : 21;
      if (r < (taille >= 24 || (taille >= 18.66 && gras) ? 3 : 4.5)) out.contraste.push(`${r.toFixed(2)} ${nom(el)} « ${t} »`);
    }
    vus.add(el);
    // La navigation a le droit d'aller sous l'heure ; la bande peinte en haut (.main-cap) cache ce qui défile dessous.
    if (!el.closest(".nav, .main-cap")) {
      plage.selectNodeContents(n);
      const b = reste(el, plage.getBoundingClientRect());
      const dessus = bords.top && b.top < bords.top - 1 && b.bottom > 2 && el.closest("button,a[href],input,select,textarea") && document.elementFromPoint(b.left + 2, Math.max(b.top, 1)) === el;
      if (b.width > 1 && b.height > 1 && b.bottom > 0 && b.top < hauteur && (b.right > largeur - bords.right + 1 || b.left < bords.left - 1 || dessus)) out.sous_le_systeme.push(`${nom(el)} « ${t} »`);
    }
  }

  // Deux lignes de texte dont les encres se croisent. Ce qui passe sous un fond opaque est caché, pas superposé.
  // Un élément épinglé passe exprès devant le reste ; la coque (.app) est fixe elle aussi, et porte tout.
  const epingle = (el) => { for (let p = el; p && p !== racine; p = p.parentElement) if (/fixed|sticky/.test(css(p).position) && !p.matches(".app")) return true; return false; };
  const boites = [];
  for (const { n, el } of textes.slice(0, 3500)) {
    if (el.closest("svg, [aria-hidden=true]") || epingle(el)) continue;
    plage.selectNodeContents(n);
    for (const b of plage.getClientRects()) {
      const marge = Math.max(0, (b.height - parseFloat(css(el).fontSize)) / 2) + 2;
      const r = reste(el, { left: b.left + 1, right: b.right - 1, top: b.top + marge, bottom: b.bottom - marge });
      if (r.width > 2 && r.height > 2) boites.push({ ...r, el });
    }
  }
  const cache = (x, y, px, py) => {
    const pile = document.elementsFromPoint(px, py), a = pile.indexOf(x.el), b = pile.indexOf(y.el);
    return a >= 0 && b >= 0 && pile.slice(Math.min(a, b), Math.max(a, b)).some((e) => !e.contains(pile[Math.max(a, b)]) && rgba(css(e).backgroundColor)[3] > 0.95);
  };
  boites.sort((x, y) => x.top - y.top);
  for (let i = 0; i < boites.length; i++) for (let j = i + 1; j < boites.length && boites[j].top < boites[i].bottom; j++) {
    const x = boites[i], y = boites[j], gauche = Math.max(x.left, y.left), haut = Math.max(x.top, y.top), l = Math.min(x.right, y.right) - gauche, h = Math.min(x.bottom, y.bottom) - haut;
    if (l > 3 && h > 2 && !x.el.contains(y.el) && !y.el.contains(x.el) && !cache(x, y, gauche + l / 2, haut + h / 2)) out.chevauche.push(`${nom(x.el)} « ${court(x.el.innerText)} » et ${nom(y.el)} « ${court(y.el.innerText)} »`);
  }
  for (const el of vus) if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && /hidden|clip/.test(css(el).overflowX)) {
    plage.selectNodeContents(el);
    if (plage.getBoundingClientRect().right > el.getBoundingClientRect().right + 1) out[css(el).textOverflow === "ellipsis" ? "abrege" : "coupe"].push(`${nom(el)} « ${court(el.innerText)} »`);
  }

  // ── Commandes : un nom, et 40 px sous le doigt ──
  for (const el of racine.querySelectorAll("button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]")) {
    if (!visible(el) || css(el).pointerEvents === "none") continue;
    const nomme = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title || el.labels?.length || court(el.innerText) || el.querySelector("img[alt]:not([alt='']),[aria-label]");
    if (!nomme) out.sans_nom.push(nom(el));
    if (!doigt) continue;
    if (el.matches("input:not([type=checkbox],[type=radio],[type=range]),select,textarea") && parseFloat(css(el).fontSize) < 16) out.cible.push(`champ sous 16 px, l'iPhone zoome : ${nom(el)}`);
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (Math.min(r.width, r.height) >= 40 || (el.tagName === "A" && css(el).display === "inline") || y < 20 || y > hauteur - 20 || x < 20 || x > largeur - 20 || reste(el, r).width < r.width - 1) continue;
    // Un pseudo-élément peut agrandir la zone, et une case se touche par son étiquette : on sonde à 19 px du centre.
    const touche = (px, py) => { const e = document.elementFromPoint(px, py); return !e || el.contains(e) || el.labels?.[0]?.contains(e); };
    if (touche(x, y) && !(touche(x, y - 19) && touche(x, y + 19) && touche(x - 19, y) && touche(x + 19, y))) out.cible.push(`${Math.round(r.width)} × ${Math.round(r.height)} ${nom(el)} « ${court(nomme === true ? "" : el.innerText || el.getAttribute("aria-label"))} »`);
  }

  // ── Débordement latéral : l'élément qui commence à dépasser ──
  const page = document.querySelector("dialog[open]") || document.getElementById("main-content") || document.documentElement;
  const limite = page.getBoundingClientRect().left + page.clientWidth + 1, depasse = (el) => el.getBoundingClientRect().right > limite;
  if (page.scrollWidth > page.clientWidth + 1) for (const el of page.querySelectorAll("*")) if (depasse(el) && !(el.parentElement !== page && depasse(el.parentElement))) out.deborde.push(nom(el));

  return Object.fromEntries(Object.entries(out).filter(([, l]) => l.length).map(([cle, l]) => [cle, { combien: l.length, exemples: [...new Set(l)].slice(0, 8) }]));
})
