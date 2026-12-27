// Ce qu'on tape dans une recherche : la Recherche, l'Historique et la palette.
// Run: node tests/test_search_words.mjs
//
// Ce que ces tests verrouillent :
//   - tous les mots, un chiffre compris ; les guillemets ; les accents ; un mot du
//     langage (« constructor ») se cherche comme un autre ;
//   - un mot français trouve les articles en anglais, seul ou dans une phrase ;
//   - un mot court en début de mot seulement ; jusqu'à trois lettres, le mot
//     entier ; une recherche reconnaît le sujet qu'elle nomme ;
//   - un texte saisi, quel qu'il soit, ne casse pas le filtre envoyé à la base.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const S = createRequire(import.meta.url)("../cockpit/lib/search-words.js");
const SECTIONS = { claude: "Claude", agents: "Agents", papers: "Recherche", energy: "Énergie", biz: "Business" };

let failures = 0;
function check(name, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) { failures++; console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
  else console.log(`ok   ${name}`);
}

const test0 = (q, text) => S.finder(S.understand(q)).test(text);
// ── Comprendre, retrouver ────────────────────────────────────
check("tous les mots, un chiffre compris ; une lettre seule ne dit rien", ["claude agent", "gemini 3", "vitamine c"].map(S.understand), [[["claude"], ["agent"]], [["gemini"], ["3"]], [["vitamine"]]]);
check("des guillemets gardent l'expression, sans la traduire", ["« claude agent » vitamine", '"agents ia"'].map(S.understand), [[["claude agent"], ["vitamine"]], [["agents ia"]]]);
check("un concept français cherche aussi ses noms anglais, accents et majuscules à part", [S.understand("Inférence"), S.understand("RAG (Retrieval-Augmented Generation)")[0].slice(0, 3)],
  [[["Inférence", "inference"]], ["RAG", "Retrieval-Augmented Generation", "retrieval-augmented"]]);
const says = (q, ...forms) => S.understand(q).map((term) => forms.filter((f) => term.includes(f)));
check("un mot français cherche aussi son équivalent anglais, et l'inverse", [says("ia", "ia", "ai"), says("Assurances", "assurance", "insurance"), says("régulation", "regulation", "régulation"), says("insurance", "assurance")],
  [[["ia", "ai"]], [["assurance", "insurance"]], [["regulation", "régulation"]], [["assurance"]]]);
check("dans une phrase aussi, mot à mot ou par expression, sans les petits mots", [says("régulation de l'IA", "regulation", "ai"), says("le coût des données synthétiques", "cost", "synthetic data", "data"), says("réseau", "network", "grid"), says("grid", "network")],
  [[["regulation"], ["ai"]], [["cost"], ["synthetic data"]], [["network", "grid"]], [[]]]);
check("un mot inconnu perd son pluriel, puis ses accents et son trait d'union", ["agents", "éducation", "gpt-5", "news"].map(S.understand), [[["agent"]], [["éducation", "education"]], [["gpt-5", "gpt 5"]], [["news"]]]);
check("un pluriel en x se reconnaît, « index » n'est pas « Inde »", [says("réseaux électriques", "power grid"), says("index", "index", "india")], [[["power grid"]], [["index"]]]);
check("un mot seul garde ce qui est tapé", [S.understand("GA")[0].includes("GA"), S.understand("Energies")[0].includes("Energie"), test0("GA", "Now in GA")], [true, true, true]);
check("une élision seule ne dit rien, et ne laisse aucune forme vide", [["l'", "qu\u2019", "ia", "g", "  ", "l'ia"].map(S.enough), S.understand("régulation de l'").length, S.pieces("La regulation de l'IA", S.finder(S.understand("régulation de l'"))).filter((_, i) => i % 2)],
  [[false, false, true, false, false, true], 1, ["regulation"]]);
{
  // Les puces de la Recherche nomment les concepts comptés par main.py : chacune doit
  // retrouver tous les mots qui l'ont fait compter.
  const py = readFileSync(new URL("../main.py", import.meta.url), "utf8"), block = py.slice(py.indexOf("CONCEPT_KEYWORDS = {"));
  const words = [...block.slice(0, block.indexOf("\n}")).matchAll(/^\s+"([^"]+)":\s*"([^"]+)"/gm)];
  check("chaque concept de la veille retrouve ses articles depuis sa puce",
    [words.length > 50, words.filter(([, word, name]) => !test0(name.replace(/\s*\(.+\)$/, ""), `New ${word} results`)).map(([, word, name]) => `${name} : ${word}`)], [true, []]);
}
check("un mot du langage se cherche comme un autre", ["constructor", "toString", "__proto__"].map(S.understand), [[["constructor"]], [["toString"]], [["__proto__"]]]);

const test = (q, text) => S.finder(S.understand(q)).test(text);
check(`un mot court se cherche en début de mot`, [test("rag", "Agentic RAG"), test("rag", "RAG-ready"), test("rag", "Cold storage"), test("agent", "Les agents")], [true, true, false, true]);
check(`sans accents ni majuscules`, [test("energie", "L'ÉNERGIE"), test("énergie", "Energie"), test("d'ia", "L’art d’IA")], [true, true, true]);
check(`tous les mots, dans n'importe quel ordre`, [test("agent claude", "Claude et ses agents"), test("agent claude", "Claude seul"), test("« claude agent »", "agent Claude")], [true, false, false]);
check(`la ponctuation se cherche telle quelle`, [test("v2.1", "SDK v2.1"), test("v2.1", "SDK v2x1"), test("(ml)", "Équipe (ML)")], [true, false, true]);
check("jusqu'à trois lettres, le mot entier, au pluriel près", [["ia", "AI labs"], ["ia", "IAM roles"], ["ia", "aim"], ["llm", "LLMs"], ["api", "Rapid APIs"], ["api", "Apiary"]].map(([q, text]) => test(q, text)), [true, false, false, true, true, false]);
check("les équivalents ne ramènent pas leurs faux amis",
  [["données", "Open data portal"], ["données", "Datasette 1.0"], ["chine", "China's grip"], ["chine", "Machines I built"], ["model serving", "LoRA serving"], ["model serving", "Privacy-preserving"], ["investissement", "Investors wait"], ["investissement", "FBI investigates"]].map(([q, text]) => test(q, text)),
  [true, false, true, false, true, false, true, false]);
check("une expression se reconnaît avec ou sans trait d'union, accents et petits mots",
  [["états unis", "U.S. grid"], ["États-Unis", "United States"], ["startup", "Une start-up"], ["pompes à chaleur", "Heat pump sales"], ["few shot learning", "Few-shot"]].map(([q, text]) => test(q, text)), [true, true, true, true, true]);
check("« ia » ne surligne pas le verbe avoir", ["j'ai noté", "L'IA", "The 'AI slop' wave"].map((text) => test("ia", text)), [false, true, true]);
check("une étoile lève la règle", [S.finder([["mis*"]]).test("Mistral"), S.finder([["mis"]]).test("Mistral")], [true, false]);
check("le sujet que nomme une recherche", ["énergie", "Energy", "agents", "claude", "agents ia", "mistral", "constructor"].map((q) => S.nameOf(q, SECTIONS)), ["energy", "energy", "agents", "claude", "", "", ""]);
check("la longueur du texte est gardée : une place trouvée vaut dans l'original", ["Énergie", "« œuvre » d’été", "a\u2011b", "ﬁn 🎬"].map((s) => S.fold(s).length === s.length), [true, true, true, true]);
check("les morceaux d'un texte : ceux d'indice impair répondent, jusqu'au bout du mot", S.pieces("L\u2019énergie des agents RAG", S.finder(S.understand("agent energie"))), ["L\u2019", "énergie", " des ", "agents", " RAG"]);
check("un mot de trois lettres pas fini s'ouvre, un sigle connu non", S.started(S.understand("mis rag ia")).map((forms) => forms[0]), ["mis*", "rag", "ia"]);
check("dans un texte français, « ai » n'est que le verbe", S.inFrench(S.understand("ia claude")), [["ia"], ["claude"]]);

// ── Écrire pour la base ──────────────────────────────────────
const plain = (param) => param.split("&").map((p) => decodeURIComponent(p));
check("chaque terme dans l'une des colonnes, tous exigés", plain(S.where(["title", "summary"], S.understand("claude agents"))),
  ['or=(title.ilike."*claude*",summary.ilike."*claude*")', 'or=(title.ilike."*agent*",summary.ilike."*agent*")']);
check("un mot court : le mot entier, ou son début avec une étoile", plain(S.where(["title"], [["mcp", "mis*", "auto"]])), ['or=(title.imatch."\\\\mmcps?\\\\M",title.imatch."\\\\mmis",title.imatch."\\\\mauto")']);
check("base sans recherche en début de mot : partout", plain(S.where(["title"], [["mcp", "mis*"]], false)), ['or=(title.ilike."*mcp*",title.ilike."*mis*")']);
check("un terme au moins manque à la colonne", plain(S.lacks("title", [["ia", "ai"], ["claude"]])), ['or=(and(title.not.imatch."\\\\mias?\\\\M",title.not.imatch."\\\\mais?\\\\M"),and(title.not.ilike."*claude*"))']);
check("virgule, parenthèses et guillemets ne cassent pas le filtre", plain(S.where(["title"], [['gpt-4.5, (o1) "x" \\ y']])), ['or=(title.ilike."*gpt-4.5, (o1) \\"x\\" \\\\\\\\ y*")']);
check("% et _ se cherchent tels quels ; l'apostrophe droite et la courbe se valent", plain(S.where(["title"], [["50%_off", "l\u2019IA"]])), ['or=(title.ilike."*50\\\\%\\\\_off*",title.ilike."*l_IA*")']);
check("ce qui couperait l'adresse est encodé", /[&#+= "]/.test(S.where(["title"], [['R&D #1 a+b="c"']]).slice(3)), false);

console.log(failures ? `\n${failures} test(s) en échec` : "\nTous les tests passent");
process.exit(failures ? 1 : 0);
