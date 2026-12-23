// Les nombres et les dates du kit (UI.fmt), tels que les onglets les reçoivent.
// `Clock` : une horloge arrêtée, pour ce qui se compare à aujourd'hui.
import fs from "node:fs";

const kit = fs.readFileSync(new URL("../cockpit/ui.jsx", import.meta.url), "utf8");
const from = kit.indexOf("  const NONE ="), to = kit.indexOf("  // ── Petits outils d'état");
export const fmtAt = (Clock = Date) => new Function("Date", kit.slice(from, to) + "\nreturn fmt;")(Clock);
