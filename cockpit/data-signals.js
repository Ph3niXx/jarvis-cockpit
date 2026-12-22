// ═══════════════════════════════════════════════════════════════
// SIGNALS_DATA : signaux faibles de DÉMONSTRATION (mode file:// seulement)
// ─────────────────────────────────────────────
// En production, le loader remplace tout ce qui suit par signal_tracking
// (ou par un état vide si la table l'est). Ici, l'axe des semaines et les
// libellés de semaine se calculent à partir de la date du jour : rien n'est
// écrit en dur.
//
// Champs par signal : id, name, category, trend (rising|new|declining|stable
// |absent), present, count, delta, history[12], first_seen, sources[],
// maturity (seed|emerging|hype|plateau|declining), related[].
// ═══════════════════════════════════════════════════════════════
(function () {
  const DAY = 86400000;
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const at = (k) => monday - k * 7 * DAY;           // lundi d'il y a k semaines
  const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
  function weekNum(t) {
    const d = new Date(t);
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
    return Math.ceil(((d - yearStart) / DAY + 1) / 7);
  }
  const W = (k) => "S" + String(weekNum(at(k))).padStart(2, "0");
  const M = (k) => new Date(at(k)).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const D = (k) => new Date(at(k)).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const weeks = [];
  for (let k = 11; k >= 0; k--) weeks.push({ iso: isoOf(at(k)), label: W(k) });

  const data = {
  week: W(0),
  week_start: isoOf(at(0)),
  week_in_progress: true,
  weeks_behind: 0,
  window_weeks: 12,
  weeks,

  signals: [

    // ═══ Agents ══════════════════════════════════════════
    {
      id: "sg1",
      name: "agent memory",
      category: "Agents",
      trend: "rising",
      count: 34, delta: +18,
      history: [2, 2, 3, 4, 5, 7, 10, 14, 19, 24, 28, 34],
      first_seen: M(6), first_seen_full: D(6),
      maturity: "hype",
      sources: [
        { who: "Anthropic", what: "Claude Agent memory primitives", when: W(0), kind: "blog" },
        { who: "Replit", what: "Agent V2 : session recall", when: W(0), kind: "changelog" },
        { who: "arXiv", what: "Memory-Augmented Retrieval for Long-Horizon Agents", when: W(1), kind: "paper" },
        { who: "LangChain", what: "LangMem GA release", when: W(1), kind: "release" },
        { who: "GitHub trends", what: "mem0 crosses 18k stars", when: W(2), kind: "metric" },
      ],
      related: ["sg2", "sg3", "sg16"],
    },
    {
      id: "sg2",
      name: "agent evals",
      category: "Agents",
      trend: "rising",
      count: 31, delta: +11,
      history: [5, 7, 9, 12, 14, 17, 19, 22, 24, 26, 28, 31],
      first_seen: M(9), first_seen_full: D(9),
      maturity: "emerging",
      sources: [
        { who: "LangSmith", what: "Evals 2.0 : LLM-as-judge par défaut", when: W(0), kind: "release" },
        { who: "Braintrust", what: "Eval Templates for Agents", when: W(1), kind: "product" },
        { who: "OpenAI", what: "Evals SDK : ajout de patterns multi-turn", when: W(1), kind: "changelog" },
        { who: "arXiv", what: "AgentBench v2", when: W(2), kind: "paper" },
      ],
      related: ["sg1", "sg3", "sg15"],
    },
    {
      id: "sg3",
      name: "swarm v2",
      category: "Agents",
      trend: "new",
      count: 16, delta: null,
      history: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16],
      first_seen: M(0), first_seen_full: D(0),
      maturity: "seed",
      sources: [
        { who: "OpenAI", what: "Swarm v2 : handoffs + tracing natif", when: W(0), kind: "release" },
        { who: "Hacker News", what: "Discussion front page (412 pts)", when: W(0), kind: "community" },
        { who: "Simon Willison", what: "First impressions post", when: W(0), kind: "blog" },
      ],
      related: ["sg1", "sg2", "sg16"],
    },

    // ═══ RAG ═════════════════════════════════════════════
    {
      id: "sg4",
      name: "context engineering",
      category: "RAG",
      trend: "rising",
      count: 42, delta: +22,
      history: [3, 4, 6, 8, 11, 15, 20, 26, 31, 35, 38, 42],
      first_seen: M(7), first_seen_full: D(7),
      maturity: "hype",
      sources: [
        { who: "Shopify Eng", what: "How we engineer context for Sidekick", when: W(0), kind: "blog" },
        { who: "LlamaIndex", what: "Context routing patterns", when: W(1), kind: "doc" },
        { who: "Lance Martin", what: "Series: Context Engineering 101", when: W(1), kind: "blog" },
        { who: "a16z", what: "The Context Engineering Stack", when: W(2), kind: "post" },
      ],
      related: ["sg5", "sg6", "sg7"],
    },
    {
      id: "sg5",
      name: "context cache",
      category: "RAG",
      trend: "rising",
      count: 19, delta: +8,
      history: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19],
      first_seen: M(6), first_seen_full: D(6),
      maturity: "emerging",
      sources: [
        { who: "Anthropic", what: "Prompt caching GA + extended TTL", when: W(0), kind: "release" },
        { who: "Gemini", what: "Implicit caching on by default", when: W(1), kind: "release" },
        { who: "OpenAI", what: "Cached prompts pricing update", when: W(2), kind: "pricing" },
      ],
      related: ["sg4"],
    },
    {
      id: "sg6",
      name: "vector store",
      category: "RAG",
      trend: "declining",
      count: 19, delta: -9,
      history: [38, 36, 34, 32, 30, 28, 26, 24, 23, 22, 21, 19],
      first_seen: M(16), first_seen_full: D(16),
      maturity: "declining",
      sources: [
        { who: "Pinecone blog", what: "Beyond vector search : hybrid retrieval", when: W(1), kind: "blog" },
        { who: "Reddit r/LocalLLaMA", what: "Débat : BM25 > dense pour code", when: W(2), kind: "community" },
      ],
      related: ["sg4", "sg5"],
    },

    // ═══ Prompting ═══════════════════════════════════════
    {
      id: "sg7",
      name: "prompt chaining",
      category: "Prompting",
      trend: "declining",
      count: 12, delta: -10,
      history: [26, 25, 24, 23, 22, 21, 20, 18, 17, 15, 14, 12],
      first_seen: M(16), first_seen_full: D(16),
      maturity: "declining",
      sources: [
        { who: "LangChain blog", what: "When not to chain : use an agent", when: W(1), kind: "blog" },
      ],
      related: ["sg4", "sg8"],
    },
    {
      id: "sg8",
      name: "constitutional prompts",
      category: "Prompting",
      trend: "new",
      count: 9, delta: null,
      history: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 9],
      first_seen: M(1), first_seen_full: D(1),
      maturity: "seed",
      sources: [
        { who: "Anthropic", what: "Constitutional prompting guide", when: W(0), kind: "doc" },
        { who: "Lilian Weng", what: "Blog post: values-first prompting", when: W(0), kind: "blog" },
      ],
      related: ["sg4", "sg7"],
    },

    // ═══ Fine-tuning ═════════════════════════════════════
    {
      id: "sg9",
      name: "qwen3 fine-tune",
      category: "Fine-tuning",
      trend: "rising",
      count: 28, delta: +14,
      history: [1, 2, 3, 5, 7, 10, 13, 17, 20, 23, 26, 28],
      first_seen: M(7), first_seen_full: D(7),
      maturity: "hype",
      sources: [
        { who: "Unsloth", what: "Qwen3 QLoRA notebooks", when: W(0), kind: "code" },
        { who: "HuggingFace", what: "Qwen3 tops FR-MT leaderboard", when: W(1), kind: "leaderboard" },
        { who: "Mistral", what: "Partenariat training infra", when: W(2), kind: "press" },
      ],
      related: ["sg10", "sg13"],
    },
    {
      id: "sg10",
      name: "lora assurance",
      category: "Fine-tuning",
      trend: "rising",
      count: 14, delta: +7,
      history: [1, 1, 2, 3, 4, 5, 7, 9, 10, 12, 13, 14],
      first_seen: M(7), first_seen_full: D(7),
      maturity: "emerging",
      sources: [
        { who: "arXiv", what: "FR-InsurLLM: domain-adapted fine-tuning", when: W(0), kind: "paper" },
        { who: "Axa Labs", what: "Case study publié sur Medium", when: W(1), kind: "blog" },
      ],
      related: ["sg9", "sg12"],
    },

    // ═══ Régulation ══════════════════════════════════════
    {
      id: "sg11",
      name: "ai act phase 3",
      category: "Régulation",
      trend: "new",
      count: 18, delta: null,
      history: [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 8, 18],
      first_seen: M(2), first_seen_full: D(2),
      maturity: "emerging",
      sources: [
        { who: "Commission EU", what: "Guidance phase 3 publiée", when: W(0), kind: "official" },
        { who: "CNIL", what: "FAQ AI Act mise à jour", when: W(0), kind: "official" },
        { who: "Les Echos", what: "Comment les banques FR s'adaptent", when: W(1), kind: "presse" },
      ],
      related: ["sg12"],
    },
    {
      id: "sg12",
      name: "sovereign cloud",
      category: "Régulation",
      trend: "rising",
      count: 22, delta: +5,
      history: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22],
      first_seen: M(11), first_seen_full: D(11),
      maturity: "emerging",
      sources: [
        { who: "OVHcloud", what: "Inference stack sovereign", when: W(0), kind: "product" },
        { who: "Scaleway", what: "Managed LLMs EU-only", when: W(1), kind: "release" },
        { who: "Bpifrance", what: "AAP Cloud de confiance", when: W(2), kind: "grant" },
      ],
      related: ["sg11", "sg10"],
    },

    // ═══ LLMs ════════════════════════════════════════════
    {
      id: "sg13",
      name: "small language models",
      category: "LLMs",
      trend: "rising",
      count: 24, delta: +9,
      history: [4, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 24],
      first_seen: M(10), first_seen_full: D(10),
      maturity: "emerging",
      sources: [
        { who: "Microsoft", what: "Phi-4 mini benchmarks", when: W(0), kind: "blog" },
        { who: "Google", what: "Gemma 3 on-device kit", when: W(1), kind: "release" },
        { who: "Hugging Face", what: "SLM leaderboard launch", when: W(2), kind: "product" },
      ],
      related: ["sg14", "sg9"],
    },
    {
      id: "sg14",
      name: "reasoning models",
      category: "LLMs",
      trend: "rising",
      count: 38, delta: +16,
      history: [8, 10, 13, 16, 20, 23, 26, 29, 32, 34, 36, 38],
      first_seen: M(9), first_seen_full: D(9),
      maturity: "hype",
      sources: [
        { who: "OpenAI", what: "o3 full model released", when: W(0), kind: "release" },
        { who: "Anthropic", what: "Extended thinking: controls for budget", when: W(1), kind: "release" },
        { who: "DeepSeek", what: "R1-next open weights", when: W(2), kind: "release" },
      ],
      related: ["sg13", "sg15"],
    },

    // ═══ Outils / DevEx ══════════════════════════════════
    {
      id: "sg15",
      name: "claude code",
      category: "Outils",
      trend: "rising",
      count: 54, delta: +18,
      history: [12, 18, 24, 28, 32, 36, 40, 44, 46, 48, 51, 54],
      first_seen: M(12), first_seen_full: D(12),
      maturity: "hype",
      sources: [
        { who: "Anthropic", what: "Claude Code : enterprise pricing", when: W(0), kind: "release" },
        { who: "Hacker News", what: "2 discussions front page cette sem.", when: W(0), kind: "community" },
        { who: "Thoughtworks", what: "Radar : place en Adopt", when: W(1), kind: "review" },
      ],
      related: ["sg16", "sg14"],
    },
    {
      id: "sg16",
      name: "mcp servers",
      category: "Outils",
      trend: "rising",
      count: 27, delta: +12,
      history: [2, 3, 5, 7, 9, 12, 15, 18, 21, 23, 25, 27],
      first_seen: M(8), first_seen_full: D(8),
      maturity: "emerging",
      sources: [
        { who: "Anthropic", what: "MCP registry officiel", when: W(0), kind: "release" },
        { who: "GitHub", what: "awesome-mcp-servers : 8k stars", when: W(1), kind: "metric" },
      ],
      related: ["sg1", "sg15", "sg3"],
    },
  ],

  // Positions X sur le cycle de hype (0 → 1), alignées sur le loader :
  // le creux de désillusion est à 0,78, le plateau à 0,92.
  maturity_positions: {
    seed:       0.12,
    emerging:   0.35,
    hype:       0.55,
    plateau:    0.92,
    declining:  0.78,
  },
  };

  data.signals.forEach(s => {
    s.present = true;
    s.last_seen = W(0);
    s.last_seen_iso = isoOf(at(0));
    s.last_count = s.count;
    s.mention_count = s.count;
    s.delta_4w = s.delta;
    (s.sources || []).forEach(src => { src.domain = src.who; src.hint = src.what; });
  });
  data.present_count = data.signals.length;
  data.absent_count = 0;
  window.SIGNALS_DATA = data;
})();
