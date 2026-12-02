import type { MiniGameMeta, ArcadeProgressionState } from '../data/twentyGamesData';
import type { SkillAdminItem } from '../services/skillsService';

export type Game3DArchetype =
  | 'polyhedron_prism'
  | 'astrolabe_gyro'
  | 'helical_knot'
  | 'crown_citadel'
  | 'harmonic_crystal';

export interface MasterSkillDescriptor {
  id: string;
  title: string;
  shortLabel: string;
  category:
    | 'ui-ux-design'
    | 'frontend-mobile'
    | 'backend-data'
    | 'ai-media'
    | 'quality-security'
    | 'product-devops';
  icon: string;
  accentHex: string;
}

/**
 * Les 20 Master Skills officiels du projet (alignés avec skills/index.json)
 */
export const TWENTY_MASTER_SKILLS_META: MasterSkillDescriptor[] = [
  { id: 'ui-ux-premium', title: 'UX/UI Premium & Design System', shortLabel: 'UX/UI 3D', category: 'ui-ux-design', icon: 'palette', accentHex: '#f2ca50' },
  { id: 'animation-motion', title: 'Animation & Motion Design UI', shortLabel: 'Motion 60fps', category: 'ui-ux-design', icon: 'animation', accentHex: '#f59e0b' },
  { id: 'accessibility-i18n', title: 'Accessibilité (WCAG) & i18n', shortLabel: 'WCAG AA', category: 'ui-ux-design', icon: 'accessibility_new', accentHex: '#34d399' },
  { id: 'frontend-development', title: 'Développement Frontend Senior', shortLabel: 'React 19', category: 'frontend-mobile', icon: 'code', accentHex: '#38bdf8' },
  { id: 'performance-optimization', title: 'Optimisation des Performances', shortLabel: 'Perf GPU', category: 'frontend-mobile', icon: 'speed', accentHex: '#22d3ee' },
  { id: 'flutter-mobile', title: 'Mobile Flutter (iOS & Android)', shortLabel: 'Adaptatif', category: 'frontend-mobile', icon: 'devices', accentHex: '#60a5fa' },
  { id: 'ai-agent-development', title: "Développement d'Agents IA", shortLabel: 'IA Adaptative', category: 'ai-media', icon: 'psychology', accentHex: '#c084fc' },
  { id: 'audio-music-intelligence', title: 'Intelligence Audio & Voix', shortLabel: 'Audio & Voix', category: 'ai-media', icon: 'graphic_eq', accentHex: '#a78bfa' },
  { id: 'image-generation-vision', title: "Vision & Génération d'Images", shortLabel: 'Vision & 3D', category: 'ai-media', icon: 'visibility', accentHex: '#f472b6' },
  { id: 'video-storytelling', title: 'Storytelling & Montage Vidéo', shortLabel: 'Narration', category: 'ai-media', icon: 'movie_filter', accentHex: '#fb7185' },
  { id: 'data-analytics', title: 'Analyse de Données & Dataviz', shortLabel: 'Télémétrie', category: 'ai-media', icon: 'insights', accentHex: '#38bdf8' },
  { id: 'backend-architecture', title: 'Architecture Backend Sécurisée', shortLabel: 'Sync Temps Réel', category: 'backend-data', icon: 'dns', accentHex: '#10b981' },
  { id: 'database-engineering', title: 'Ingénierie Bases de Données', shortLabel: 'Persistance', category: 'backend-data', icon: 'storage', accentHex: '#14b8a6' },
  { id: 'api-integration', title: "Intégration d'APIs Résiliente", shortLabel: 'Résilience', category: 'backend-data', icon: 'hub', accentHex: '#06b6d4' },
  { id: 'security-audit', title: 'Audit de Sécurité Applicative', shortLabel: 'Intégrité Score', category: 'quality-security', icon: 'verified_user', accentHex: '#34d399' },
  { id: 'qa-testing', title: 'QA & Stratégie de Tests', shortLabel: 'QA Zéro-Bug', category: 'quality-security', icon: 'fact_check', accentHex: '#4ade80' },
  { id: 'debugging-code-review', title: 'Debugging & Code Review', shortLabel: 'Fiabilité', category: 'quality-security', icon: 'troubleshoot', accentHex: '#a3e635' },
  { id: 'product-management', title: 'Product Management & Roadmap', shortLabel: 'Gamification', category: 'product-devops', icon: 'emoji_events', accentHex: '#f2ca50' },
  { id: 'devops-deployment', title: 'DevOps, CI/CD & Observabilité', shortLabel: 'Temps Réel', category: 'product-devops', icon: 'monitoring', accentHex: '#fbbf24' },
  { id: 'documentation-technical-writing', title: 'Documentation Technique', shortLabel: 'Règles Claires', category: 'product-devops', icon: 'menu_book', accentHex: '#d4c78f' }
];

const SKILL_BY_ID = new Map<string, MasterSkillDescriptor>(
  TWENTY_MASTER_SKILLS_META.map((s) => [s.id, s])
);

export interface Game20SkillsProfile {
  gameId: string;
  archetype3D: Game3DArchetype;
  primaryAccentHex: string;
  secondaryAccentHex: string;
  primarySkills: MasterSkillDescriptor[];
  supportSkillsCount: number;
  activeSkillsRatioPct: number;
  uxBoostHeadlineFr: string;
  interactionCueFr: string;
}

const GAME_SKILL_MATRIX: Record<
  string,
  {
    archetype3D: Game3DArchetype;
    primaryAccentHex: string;
    secondaryAccentHex: string;
    skillIds: string[];
    uxBoostHeadlineFr: string;
    interactionCueFr: string;
  }
> = {
  'speed-match': {
    archetype3D: 'astrolabe_gyro',
    primaryAccentHex: '#f2ca50',
    secondaryAccentHex: '#38bdf8',
    skillIds: ['performance-optimization', 'audio-music-intelligence', 'animation-motion', 'ui-ux-premium'],
    uxBoostHeadlineFr: 'Paires audio-visuelles ultra-rapides · Combo 60fps',
    interactionCueFr: 'Clic + synthèse vocale instantanée'
  },
  'word-scramble': {
    archetype3D: 'polyhedron_prism',
    primaryAccentHex: '#34d399',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['ui-ux-premium', 'accessibility-i18n', 'frontend-development', 'qa-testing'],
    uxBoostHeadlineFr: 'Tuiles dorées haute lisibilité & chrono modulable',
    interactionCueFr: 'Placement clavier & tactile fluide'
  },
  'word-search': {
    archetype3D: 'harmonic_crystal',
    primaryAccentHex: '#22d3ee',
    secondaryAccentHex: '#34d399',
    skillIds: ['image-generation-vision', 'ui-ux-premium', 'accessibility-i18n', 'performance-optimization'],
    uxBoostHeadlineFr: 'Grille vectorielle contrastée · Repérage instantané',
    interactionCueFr: 'Sélection séquentielle précise'
  },
  'verb-master': {
    archetype3D: 'helical_knot',
    primaryAccentHex: '#fb7185',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['audio-music-intelligence', 'ai-agent-development', 'database-engineering', 'animation-motion'],
    uxBoostHeadlineFr: 'Infinitif · Prétérit · Participe avec voix native',
    interactionCueFr: '3 formes verbales révélées à l’impact'
  },
  'astro-hangman': {
    archetype3D: 'astrolabe_gyro',
    primaryAccentHex: '#818cf8',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['video-storytelling', 'animation-motion', 'accessibility-i18n', 'product-management'],
    uxBoostHeadlineFr: 'Télémétrie d’oxygène spatial & clavier contraste élevé',
    interactionCueFr: 'Clavier physique AZERTY/QWERTY actif'
  },
  'sentence-builder': {
    archetype3D: 'polyhedron_prism',
    primaryAccentHex: '#4ade80',
    secondaryAccentHex: '#38bdf8',
    skillIds: ['ai-agent-development', 'accessibility-i18n', 'documentation-technical-writing', 'ui-ux-premium'],
    uxBoostHeadlineFr: 'Architecture syntaxique modulaire & lecture audio',
    interactionCueFr: 'Assemblage de jetons en un geste'
  },
  'audio-blitz': {
    archetype3D: 'harmonic_crystal',
    primaryAccentHex: '#c084fc',
    secondaryAccentHex: '#38bdf8',
    skillIds: ['audio-music-intelligence', 'api-integration', 'performance-optimization', 'accessibility-i18n'],
    uxBoostHeadlineFr: 'Distinction phonétique native haute fidélité',
    interactionCueFr: 'Réécoute illimitée sans latence'
  },
  'antonym-synonym': {
    archetype3D: 'helical_knot',
    primaryAccentHex: '#60a5fa',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['data-analytics', 'ui-ux-premium', 'qa-testing', 'documentation-technical-writing'],
    uxBoostHeadlineFr: 'Duel sémantique double polarité & anti faux-amis',
    interactionCueFr: 'Comparaison lexicale immédiate'
  },
  'odd-one-out': {
    archetype3D: 'polyhedron_prism',
    primaryAccentHex: '#2dd4bf',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['image-generation-vision', 'ai-agent-development', 'debugging-code-review', 'ui-ux-premium'],
    uxBoostHeadlineFr: 'Détection d’intrus & explicitation sémantique live',
    interactionCueFr: 'Analyse rapide sur 4 cartes'
  },
  'fill-the-blank': {
    archetype3D: 'harmonic_crystal',
    primaryAccentHex: '#fb923c',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['documentation-technical-writing', 'qa-testing', 'accessibility-i18n', 'frontend-development'],
    uxBoostHeadlineFr: 'Micro-règles prépositionnelles contextuelles',
    interactionCueFr: 'Insertion directe & feedback immédiat'
  },
  'true-or-false': {
    archetype3D: 'astrolabe_gyro',
    primaryAccentHex: '#34d399',
    secondaryAccentHex: '#fb7185',
    skillIds: ['security-audit', 'debugging-code-review', 'animation-motion', 'product-management'],
    uxBoostHeadlineFr: 'Bascule binaire éclair & décryptage des faux-amis',
    interactionCueFr: 'Combo x2 sur série sans faute'
  },
  'memory-pairs': {
    archetype3D: 'polyhedron_prism',
    primaryAccentHex: '#a78bfa',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['animation-motion', 'flutter-mobile', 'database-engineering', 'performance-optimization'],
    uxBoostHeadlineFr: 'Cartes 3D double-face & mémorisation kinesthésique',
    interactionCueFr: 'Retournement 3D fluide 60fps'
  },
  'beat-the-clock': {
    archetype3D: 'astrolabe_gyro',
    primaryAccentHex: '#f87171',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['performance-optimization', 'devops-deployment', 'product-management', 'animation-motion'],
    uxBoostHeadlineFr: 'Moteur sprint 60s · Cadence temps réel',
    interactionCueFr: 'Réponse réflexe + bonus temps'
  },
  'word-snake': {
    archetype3D: 'helical_knot',
    primaryAccentHex: '#a3e635',
    secondaryAccentHex: '#34d399',
    skillIds: ['frontend-development', 'video-storytelling', 'ui-ux-premium', 'accessibility-i18n'],
    uxBoostHeadlineFr: 'Chaînage morphologique doré haute visibilité',
    interactionCueFr: 'Surlignage instantané de la lettre pivot'
  },
  'riddle-solver': {
    archetype3D: 'harmonic_crystal',
    primaryAccentHex: '#facc15',
    secondaryAccentHex: '#38bdf8',
    skillIds: ['ai-agent-development', 'video-storytelling', 'documentation-technical-writing', 'ui-ux-premium'],
    uxBoostHeadlineFr: 'Indices bilingues intelligents & logique culturelle',
    interactionCueFr: 'Décodage métaphorique assisté'
  },
  'tone-detector': {
    archetype3D: 'harmonic_crystal',
    primaryAccentHex: '#f472b6',
    secondaryAccentHex: '#c084fc',
    skillIds: ['audio-music-intelligence', 'ai-agent-development', 'accessibility-i18n', 'video-storytelling'],
    uxBoostHeadlineFr: 'Pragmatique émotionnelle & nuances de registre',
    interactionCueFr: 'Lecture de tonalité nuancée'
  },
  'uk-vs-us': {
    archetype3D: 'astrolabe_gyro',
    primaryAccentHex: '#38bdf8',
    secondaryAccentHex: '#fb7185',
    skillIds: ['accessibility-i18n', 'api-integration', 'data-analytics', 'documentation-technical-writing'],
    uxBoostHeadlineFr: 'Cartographie transatlantique 🇬🇧 vs 🇺🇸 instantanée',
    interactionCueFr: 'Origine & usage comparé'
  },
  'idiom-hunter': {
    archetype3D: 'helical_knot',
    primaryAccentHex: '#f59e0b',
    secondaryAccentHex: '#f472b6',
    skillIds: ['image-generation-vision', 'video-storytelling', 'ai-agent-development', 'ui-ux-premium'],
    uxBoostHeadlineFr: 'Chasse aux métaphores anglophones illustrées',
    interactionCueFr: 'Sens figuré vs piège littéral'
  },
  'spelling-bee': {
    archetype3D: 'harmonic_crystal',
    primaryAccentHex: '#10b981',
    secondaryAccentHex: '#f2ca50',
    skillIds: ['audio-music-intelligence', 'qa-testing', 'debugging-code-review', 'accessibility-i18n'],
    uxBoostHeadlineFr: 'Dictée orthographique & validation lettre par lettre',
    interactionCueFr: 'Clavier complet ou tuiles tactiles'
  },
  'boss-battle': {
    archetype3D: 'crown_citadel',
    primaryAccentHex: '#f2ca50',
    secondaryAccentHex: '#ef4444',
    skillIds: ['product-management', 'security-audit', 'backend-architecture', 'animation-motion'],
    uxBoostHeadlineFr: 'Arène Boss Citadelle 3D · 5 manches multi-compétences',
    interactionCueFr: 'Précision critique & dégâts au Boss'
  },
  'speed-math': {
    archetype3D: 'crown_citadel',
    primaryAccentHex: '#f2ca50',
    secondaryAccentHex: '#38bdf8',
    skillIds: ['data-analytics', 'performance-optimization', 'devops-deployment', 'frontend-development'],
    uxBoostHeadlineFr: 'Calcul mental bilingue & heuristiques numériques',
    interactionCueFr: 'Astuces instantanées + chrono'
  }
};

export function resolveGame20SkillsProfile(
  game: MiniGameMeta,
  enabledSkillIds?: Set<string>
): Game20SkillsProfile {
  const cfg = GAME_SKILL_MATRIX[game.id] || {
    archetype3D: 'polyhedron_prism' as Game3DArchetype,
    primaryAccentHex: '#f2ca50',
    secondaryAccentHex: '#38bdf8',
    skillIds: ['ui-ux-premium', 'animation-motion', 'performance-optimization', 'frontend-development'],
    uxBoostHeadlineFr: 'Expérience d’arcade 3D optimisée multi-compétences',
    interactionCueFr: 'Contrôles fluides clavier & tactile'
  };

  const primarySkills = cfg.skillIds
    .map((id) => SKILL_BY_ID.get(id))
    .filter((s): s is MasterSkillDescriptor => Boolean(s));

  const totalEnabled = enabledSkillIds
    ? enabledSkillIds.size
    : TWENTY_MASTER_SKILLS_META.length;
  const activeSkillsRatioPct = Math.round(
    (Math.max(0, Math.min(20, totalEnabled)) / TWENTY_MASTER_SKILLS_META.length) * 100
  );

  return {
    gameId: game.id,
    archetype3D: cfg.archetype3D,
    primaryAccentHex: cfg.primaryAccentHex,
    secondaryAccentHex: cfg.secondaryAccentHex,
    primarySkills,
    supportSkillsCount: Math.max(0, totalEnabled - primarySkills.length),
    activeSkillsRatioPct,
    uxBoostHeadlineFr: cfg.uxBoostHeadlineFr,
    interactionCueFr: cfg.interactionCueFr
  };
}

export interface GamesEcosystemSkillSummary {
  totalMasterSkills: number;
  enabledMasterSkills: number;
  totalGames: number;
  completedGames: number;
  unlockedGames: number;
  completionRatePct: number;
  coveredCategoriesCount: number;
  topActiveSkills: MasterSkillDescriptor[];
}

export function buildGamesEcosystemSkillSummary(
  games: MiniGameMeta[],
  progression: ArcadeProgressionState,
  registrySkills?: SkillAdminItem[]
): GamesEcosystemSkillSummary {
  const enabledSet = registrySkills
    ? new Set(registrySkills.filter((s) => s.enabled).map((s) => s.id))
    : new Set(TWENTY_MASTER_SKILLS_META.map((s) => s.id));

  const coveredCategories = new Set(
    TWENTY_MASTER_SKILLS_META.filter((s) => enabledSet.has(s.id)).map((s) => s.category)
  );

  const completedCount = progression.completedGames.filter((id) =>
    games.some((g) => g.id === id)
  ).length;
  const totalGames = Math.max(1, games.length);

  return {
    totalMasterSkills: TWENTY_MASTER_SKILLS_META.length,
    enabledMasterSkills: enabledSet.size,
    totalGames: games.length,
    completedGames: completedCount,
    unlockedGames: Math.min(games.length, Math.max(1, progression.unlockedMaxGameNumber)),
    completionRatePct: Math.round((completedCount / totalGames) * 100),
    coveredCategoriesCount: coveredCategories.size,
    topActiveSkills: TWENTY_MASTER_SKILLS_META.filter((s) => enabledSet.has(s.id)).slice(0, 6)
  };
}

// =====================================================================
// TÉLÉMÉTRIE RÉELLE DES 21 JEUX & MAÎTRISE DES 20 SKILLS (ZÉRO DONNÉE FICTIVE)
// =====================================================================

export const GAMES_20SKILLS_PERF_STORAGE_KEY = 'msz_games_20skills_perf_v1';

export interface GamePerformanceRecord {
  gameId: string;
  attempts: number;
  wins: number;
  losses: number;
  bestTimeMs: number | null;
  lastTimeMs: number | null;
  bestAccuracyPct: number;
  lastAccuracyPct: number | null;
  totalMistakes: number;
  totalXpEarned: number;
  lastPlayedAt: string | null;
}

export interface Games20SkillsPerformanceStore {
  byGameId: Record<string, GamePerformanceRecord>;
  skillXpById: Record<string, number>;
  skillWinsById: Record<string, number>;
  updatedAt: string | null;
}

export function createEmptyGamesPerformanceStore(): Games20SkillsPerformanceStore {
  return {
    byGameId: {},
    skillXpById: {},
    skillWinsById: {},
    updatedAt: null
  };
}

export function getStoredGamesPerformanceStore(): Games20SkillsPerformanceStore {
  if (typeof window === 'undefined') {
    return createEmptyGamesPerformanceStore();
  }
  try {
    const raw = localStorage.getItem(GAMES_20SKILLS_PERF_STORAGE_KEY);
    if (!raw) return createEmptyGamesPerformanceStore();
    const parsed = JSON.parse(raw) as Partial<Games20SkillsPerformanceStore>;
    return {
      byGameId: parsed.byGameId && typeof parsed.byGameId === 'object' ? parsed.byGameId : {},
      skillXpById: parsed.skillXpById && typeof parsed.skillXpById === 'object' ? parsed.skillXpById : {},
      skillWinsById: parsed.skillWinsById && typeof parsed.skillWinsById === 'object' ? parsed.skillWinsById : {},
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null
    };
  } catch {
    return createEmptyGamesPerformanceStore();
  }
}

export function saveGamesPerformanceStore(store: Games20SkillsPerformanceStore): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GAMES_20SKILLS_PERF_STORAGE_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn('Unable to persist 20-Skills performance store:', e);
  }
}

export function computeRoundAccuracyPct(mistakes: number): number {
  const safeMistakes = Math.max(0, Math.round(mistakes));
  if (safeMistakes === 0) return 100;
  // Base 3 lives model: 0 mistakes = 100%, 1 = 80%, 2 = 60%, 3+ = 35%
  if (safeMistakes === 1) return 80;
  if (safeMistakes === 2) return 60;
  return Math.max(20, 60 - (safeMistakes - 2) * 15);
}

export interface RecordOutcomeParams {
  game: MiniGameMeta;
  won: boolean;
  durationMs: number;
  mistakes: number;
  xpEarned: number;
  enabledSkillIds?: Set<string>;
}

export function recordGamePerformanceOutcome(
  currentStore: Games20SkillsPerformanceStore,
  params: RecordOutcomeParams
): Games20SkillsPerformanceStore {
  const { game, won, durationMs, mistakes, xpEarned, enabledSkillIds } = params;
  const safeDuration = Math.max(500, Math.round(durationMs));
  const safeMistakes = Math.max(0, Math.round(mistakes));
  const accuracy = won ? computeRoundAccuracyPct(safeMistakes) : Math.max(15, 50 - safeMistakes * 10);
  const nowIso = new Date().toISOString();

  const prev = currentStore.byGameId[game.id] || {
    gameId: game.id,
    attempts: 0,
    wins: 0,
    losses: 0,
    bestTimeMs: null,
    lastTimeMs: null,
    bestAccuracyPct: 0,
    lastAccuracyPct: null,
    totalMistakes: 0,
    totalXpEarned: 0,
    lastPlayedAt: null
  };

  const nextBestTime = won
    ? prev.bestTimeMs === null
      ? safeDuration
      : Math.min(prev.bestTimeMs, safeDuration)
    : prev.bestTimeMs;

  const nextRecord: GamePerformanceRecord = {
    gameId: game.id,
    attempts: prev.attempts + 1,
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (won ? 0 : 1),
    bestTimeMs: nextBestTime,
    lastTimeMs: safeDuration,
    bestAccuracyPct: Math.max(prev.bestAccuracyPct, accuracy),
    lastAccuracyPct: accuracy,
    totalMistakes: prev.totalMistakes + safeMistakes,
    totalXpEarned: prev.totalXpEarned + (won ? Math.max(0, xpEarned) : 0),
    lastPlayedAt: nowIso
  };

  const profile = resolveGame20SkillsProfile(game, enabledSkillIds);
  const nextSkillXp = { ...currentStore.skillXpById };
  const nextSkillWins = { ...currentStore.skillWinsById };

  if (won && xpEarned > 0) {
    const share = Math.max(1, Math.round(xpEarned / Math.max(1, profile.primarySkills.length)));
    const accuracyBonus = accuracy === 100 ? 3 : 0;
    for (const sk of profile.primarySkills) {
      if (!enabledSkillIds || enabledSkillIds.has(sk.id)) {
        nextSkillXp[sk.id] = (nextSkillXp[sk.id] || 0) + share + accuracyBonus;
        nextSkillWins[sk.id] = (nextSkillWins[sk.id] || 0) + 1;
      }
    }
  }

  return {
    byGameId: {
      ...currentStore.byGameId,
      [game.id]: nextRecord
    },
    skillXpById: nextSkillXp,
    skillWinsById: nextSkillWins,
    updatedAt: nowIso
  };
}

export interface MasterSkillPerformanceEntry {
  skill: MasterSkillDescriptor;
  isEnabled: boolean;
  xpEarned: number;
  winsCount: number;
  associatedGames: MiniGameMeta[];
  recommendedGame: MiniGameMeta | null;
}

export function computeMasterSkillPerformanceSummary(
  store: Games20SkillsPerformanceStore,
  games: MiniGameMeta[],
  enabledSkillIds?: Set<string>
): MasterSkillPerformanceEntry[] {
  return TWENTY_MASTER_SKILLS_META.map((skill) => {
    const isEnabled = !enabledSkillIds || enabledSkillIds.has(skill.id);
    const associatedGames = games.filter((g) => {
      const cfg = GAME_SKILL_MATRIX[g.id];
      return cfg ? cfg.skillIds.includes(skill.id) : false;
    });
    const sortedGames = [...associatedGames].sort((a, b) => a.number - b.number);
    return {
      skill,
      isEnabled,
      xpEarned: store.skillXpById[skill.id] || 0,
      winsCount: store.skillWinsById[skill.id] || 0,
      associatedGames: sortedGames,
      recommendedGame: sortedGames[0] || null
    };
  });
}

export function formatDurationCompact(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = ms / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.round(totalSec % 60);
  return `${mins}m ${String(remSec).padStart(2, '0')}s`;
}

