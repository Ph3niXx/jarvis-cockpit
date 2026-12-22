// Apprentissage : forme de repli du Radar compétences (seul onglet du groupe
// qui lit ce global). hydrateGlobalsFromTier1 (cockpit/lib/data-loader.js)
// la remplace par skill_radar dès que la table a des lignes.
window.APPRENTISSAGE_DATA = {
  // ─── Radar compétences : 10 axes, score /100
  radar: {
    axes: [
      { id: "prompting", label: "Prompting / context eng", score: 78, level: "Avancé", delta_30d: +3, target: 85 },
      { id: "agents", label: "Agents & outils", score: 62, level: "Intermédiaire", delta_30d: +12, target: 80 },
      { id: "rag", label: "RAG & retrieval", score: 71, level: "Avancé", delta_30d: +5, target: 80 },
      { id: "finetuning", label: "Fine-tuning", score: 38, level: "Débutant", delta_30d: 0, target: 70 },
      { id: "eval", label: "Évaluation & bench", score: 54, level: "Intermédiaire", delta_30d: +2, target: 75 },
      { id: "regulation", label: "Régulation / AI Act", score: 82, level: "Avancé", delta_30d: +4, target: 85 },
      { id: "mlops", label: "MLOps / déploiement", score: 48, level: "Intermédiaire", delta_30d: -1, target: 70 },
      { id: "multimodal", label: "Multimodal", score: 41, level: "Débutant", delta_30d: +7, target: 65 },
      { id: "security", label: "Sécurité / alignement", score: 58, level: "Intermédiaire", delta_30d: +3, target: 75 },
      { id: "architecture", label: "Architecture LLM", score: 67, level: "Avancé", delta_30d: +1, target: 80 },
    ],
    summary: {
      avg: 60,
      strongest: "regulation",
      weakest: "finetuning",
      biggest_gain: "agents",
      biggest_drop: "mlops",
      level_global: "Intermédiaire +",
      position_peers: "Top 12% de ton réseau pro",
    },
  },
};
