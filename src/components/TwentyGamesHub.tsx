import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  TWENTY_GAMES_METADATA,
  MiniGameMeta,
  SpeedMatchLevelKey,
  SPEED_MATCH_LEVELS,
  generateSpeedMatchQuestions,
  SpeedMatchPair,
  SPEED_MATCH_ROUNDS,
  WORD_SCRAMBLE_ITEMS,
  VERB_MASTER_ITEMS,
  HANGMAN_WORDS,
  ArcadeProgressionState,
  getStoredArcadeProgression,
  saveStoredArcadeProgression,
  hydrateArcadeProgressionFromStorage,
  saveActiveGameSession,
  getStoredActiveGameSession,
  clearStoredActiveGameSession,
  calculatePlayerLevel,
  ARCADE_DIFFICULTY_TIERS,
  ArcadeDifficultyTierKey,
  WordScrambleLevelKey,
  WORD_SCRAMBLE_LEVELS,
  generateWordScrambleQuestions,
  WordScrambleQuestion,
  WordScrambleWord,
  scrambleLetters,
  VerbMasterLevelKey,
  VERB_MASTER_LEVELS,
  generateVerbMasterQuestions,
  VerbMasterVerb,
  VerbMasterQuestion,
  AstroHangmanLevelKey,
  ASTRO_HANGMAN_LEVELS,
  generateAstroHangmanQuestions,
  AstroHangmanWord,
  AstroHangmanQuestion
} from '../data/twentyGamesData';
import { StackedGamesShowcase } from './StackedGamesShowcase';
import { GamesCityMapView } from './GamesCityMapView';
import { DefiExpressModal } from './DefiExpressModal';
import {
  WordSearchGame,
  SentenceBuilderGame,
  AudioBlitzGame,
  AntonymSynonymGame,
  OddOneOutGame,
  FillTheBlankGame,
  TrueOrFalseGame,
  MemoryPairsGame,
  BeatTheClockGame,
  WordSnakeGame,
  RiddleSolverGame,
  ToneDetectorGame,
  UkVsUsGame,
  IdiomHunterGame,
  SpellingBeeGame,
  BossBattleGame,
  SpeedMentalMathGame
} from './ArcadeMiniGameEngines';
import type { CEFRLevel } from '../firebase/types';
import { awardMszCoins } from '../utils/mszCoinsManager';
import {
  playSelectCue,
  playCorrectCue,
  playIncorrectCue,
  playVictoryCue,
  isSoundEffectsEnabled,
  toggleSoundEffects,
  SOUND_EFFECTS_EVENT
} from '../utils/soundEffects';
import { GlassSlidingCapsule } from './GlassSlidingCapsule';
import { useAdaptiveProfile } from '../hooks/useAdaptiveProfile';
import { AdaptiveGlobalBanner } from './AdaptiveGlobalBanner';
import { GameTrophyScene3D } from './GameTrophyScene3D';
import {
  TWENTY_MASTER_SKILLS_META,
  Games20SkillsPerformanceStore,
  buildGamesEcosystemSkillSummary,
  computeMasterSkillPerformanceSummary,
  computeRoundAccuracyPct,
  formatDurationCompact,
  getStoredGamesPerformanceStore,
  recordGamePerformanceOutcome,
  resolveGame20SkillsProfile,
  saveGamesPerformanceStore
} from '../utils/games20SkillsEngine';
import { fetchSkillsRegistry, type SkillAdminItem } from '../services/skillsService';

interface TwentyGamesHubProps {
  onXpEarned?: (xp: number) => void;
  onPointsDeducted?: (pts: number) => void;
  onClose?: () => void;
}

// Synthétiseur audio unifié (élégance sonore Oxford & respect du bouton Muet)
class SoundEffects {
  playPop() {
    playSelectCue();
  }

  playCorrect() {
    playCorrectCue();
  }

  playWrong() {
    playIncorrectCue();
  }

  playWin() {
    playVictoryCue();
  }
}

const sfx = new SoundEffects();

function useSafeTimeouts() {
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    return () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, []);
  return useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(fn, ms);
    timersRef.current.push(t);
    return t;
  }, []);
}

export const TwentyGamesHub: React.FC<TwentyGamesHubProps> = ({
  onXpEarned,
  onPointsDeducted,
  onClose
}) => {
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'map' | 'grid' | 'deck'>(() => {
    try {
      const saved = localStorage.getItem('msz_games_view_mode_v1');
      if (saved === 'map' || saved === 'grid' || saved === 'deck') return saved;
    } catch {}
    return 'map';
  });
  const [activeGame, setActiveGame] = useState<MiniGameMeta | null>(null);
  const [howToPlayModal, setHowToPlayModal] = useState<MiniGameMeta | null>(null);
  const viewModeTrackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('msz_games_view_mode_v1', viewMode);
    } catch {}
  }, [viewMode]);

  const shouldReduceMotion = useReducedMotion();
  const [registrySkills, setRegistrySkills] = useState<SkillAdminItem[] | undefined>(undefined);
  const [show20SkillsPanel, setShow20SkillsPanel] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isSoundEffectsEnabled());

  // Progression globale (Niveau 1 à 99, +10 pts victoire, -5 pts défaite, déblocage séquentiel)
  const [progression, setProgression] = useState<ArcadeProgressionState>(() => getStoredArcadeProgression());
  const [resumableSession, setResumableSession] = useState<any | null>(() => getStoredActiveGameSession());
  const [lockedGamePrompt, setLockedGamePrompt] = useState<MiniGameMeta | null>(null);
  const [showLevelUpCelebration, setShowLevelUpCelebration] = useState<{ newLevel: number; oldLevel: number } | null>(null);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [showDefiExpress, setShowDefiExpress] = useState<boolean>(false);
  const { assessment: adaptiveAssessment } = useAdaptiveProfile();
  const [expressLevel, setExpressLevel] = useState<CEFRLevel>(
    () => adaptiveAssessment.modulePlans.game.recommendedExpressCefr || 'B2'
  );
  const [pointsToast, setPointsToast] = useState<{ text: string; isGain: boolean } | null>(null);

  // Hydratation asynchrone sécurisée depuis IndexedDB, Firestore et le registre des 20 Skills
  useEffect(() => {
    hydrateArcadeProgressionFromStorage().then((hydrated) => {
      setProgression((prev) => {
        if (hydrated.points > prev.points || hydrated.unlockedMaxGameNumber > prev.unlockedMaxGameNumber) {
          return hydrated;
        }
        return prev;
      });
      const storedSess = getStoredActiveGameSession();
      if (storedSess) {
        setResumableSession(storedSess);
      }
    });

    let active = true;
    fetchSkillsRegistry()
      .then((snap) => {
        if (active && Array.isArray(snap.skills)) {
          setRegistrySkills(snap.skills);
        }
      })
      .catch(() => {
        // Fallback silencieux sur TWENTY_MASTER_SKILLS_META
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onSoundEvent = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === 'boolean') {
        setSoundEnabled(custom.detail);
      } else {
        setSoundEnabled(isSoundEffectsEnabled());
      }
    };
    window.addEventListener(SOUND_EFFECTS_EVENT, onSoundEvent);
    return () => window.removeEventListener(SOUND_EFFECTS_EVENT, onSoundEvent);
  }, []);

  const enabledSkillIds = useMemo(() => {
    if (!registrySkills) {
      return new Set(TWENTY_MASTER_SKILLS_META.map((s) => s.id));
    }
    return new Set(registrySkills.filter((s) => s.enabled).map((s) => s.id));
  }, [registrySkills]);

  const ecosystemSummary = useMemo(
    () => buildGamesEcosystemSkillSummary(TWENTY_GAMES_METADATA, progression, registrySkills),
    [progression, registrySkills]
  );

  const levelInfo = calculatePlayerLevel(progression.points);

  const [perfStore, setPerfStore] = useState<Games20SkillsPerformanceStore>(() =>
    getStoredGamesPerformanceStore()
  );
  const masterSkillsSummary = useMemo(
    () => computeMasterSkillPerformanceSummary(perfStore, TWENTY_GAMES_METADATA, enabledSkillIds),
    [perfStore, enabledSkillIds]
  );

  // Stats session & télémétrie manche en cours
  const [streak, setStreak] = useState<number>(0);
  const [sessionScore, setSessionScore] = useState<number>(0);
  const [showWinModal, setShowWinModal] = useState<boolean>(false);
  const [hearts, setHearts] = useState<number>(3);
  const [elapsedRoundSec, setElapsedRoundSec] = useState<number>(0);
  const [lastRoundTelemetry, setLastRoundTelemetry] = useState<{
    durationMs: number;
    accuracyPct: number;
    isNewRecord: boolean;
  } | null>(null);
  const heartsRef = useRef<number>(3);
  const roundStartTimeRef = useRef<number>(Date.now());
  const roundMistakesRef = useRef<number>(0);
  const pointsToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    heartsRef.current = hearts;
  }, [hearts]);

  useEffect(() => {
    if (!activeGame || showWinModal || hearts <= 0) return;
    const t = setInterval(() => {
      setElapsedRoundSec(Math.max(0, Math.floor((Date.now() - roundStartTimeRef.current) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [activeGame, showWinModal, hearts]);

  useEffect(() => {
    return () => {
      if (pointsToastTimerRef.current) clearTimeout(pointsToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (howToPlayModal) {
        setHowToPlayModal(null);
      } else if (showWinModal) {
        setShowWinModal(false);
        setActiveGame(null);
      } else if (activeGame) {
        setActiveGame(null);
      } else if (lockedGamePrompt) {
        setLockedGamePrompt(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeGame, howToPlayModal, showWinModal, lockedGamePrompt]);

  // TTS Speech helper
  const speakText = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  };

  const isGameUnlocked = (game: MiniGameMeta): boolean => {
    // Jeu #1 (Speed Match) est débloqué dès le départ
    if (game.number === 1) return true;
    // Déblocage séquentiel : le joueur doit avoir battu/débloqué le jeu précédent
    const isSequentialUnlocked = progression.unlockedMaxGameNumber >= game.number;
    // Condition de niveau requise
    const isLevelMet = levelInfo.level >= game.requiredLevel;
    return isSequentialUnlocked && isLevelMet;
  };

  const getLockDetails = (game: MiniGameMeta) => {
    const prevGame = TWENTY_GAMES_METADATA.find((g) => g.number === game.number - 1);
    const missingSeq = progression.unlockedMaxGameNumber < game.number;
    const missingLvl = levelInfo.level < game.requiredLevel;

    return {
      missingSeq,
      missingLvl,
      prevGameTitle: prevGame ? prevGame.title : `Jeu #${game.number - 1}`,
      pointsNeededForLevel: Math.max(0, (game.requiredLevel - 1) * 100 - progression.points)
    };
  };

  const handleLaunchGame = (game: MiniGameMeta) => {
    if (!isGameUnlocked(game)) {
      sfx.playWrong();
      setLockedGamePrompt(game);
      return;
    }
    sfx.playPop();
    roundStartTimeRef.current = Date.now();
    roundMistakesRef.current = 0;
    setElapsedRoundSec(0);
    setLastRoundTelemetry(null);
    setActiveGame(game);
    heartsRef.current = 3;
    setHearts(3);
    setShowWinModal(false);
  };

  const handleVictory = (bonusXp: number = 10) => {
    sfx.playWin();
    setSessionScore((prev) => prev + bonusXp);
    setStreak((prev) => prev + 1);

    const durationMs = Math.max(800, Date.now() - roundStartTimeRef.current);
    const mistakes = roundMistakesRef.current;
    const accuracyPct = computeRoundAccuracyPct(mistakes);

    if (activeGame) {
      const prevBest = perfStore.byGameId[activeGame.id]?.bestTimeMs ?? null;
      const isNewRecord = prevBest === null || durationMs < prevBest;
      const nextPerf = recordGamePerformanceOutcome(perfStore, {
        game: activeGame,
        won: true,
        durationMs,
        mistakes,
        xpEarned: bonusXp,
        enabledSkillIds
      });
      setPerfStore(nextPerf);
      saveGamesPerformanceStore(nextPerf);
      setLastRoundTelemetry({ durationMs, accuracyPct, isNewRecord });
    }

    // Système de points : +10 points cumulés par victoire réussie
    const prevPoints = progression.points;
    const newPoints = prevPoints + 10;
    const prevLevel = calculatePlayerLevel(prevPoints).level;
    const newLevel = calculatePlayerLevel(newPoints).level;

    // Déblocage séquentiel du jeu suivant si le joueur a réussi son palier actuel
    let nextUnlockedMax = progression.unlockedMaxGameNumber;
    if (activeGame && activeGame.number === progression.unlockedMaxGameNumber && progression.unlockedMaxGameNumber < TWENTY_GAMES_METADATA.length) {
      nextUnlockedMax = progression.unlockedMaxGameNumber + 1;
    }

    const updatedCompleted = activeGame && !progression.completedGames.includes(activeGame.id)
      ? [...progression.completedGames, activeGame.id]
      : progression.completedGames;

    const nextState: ArcadeProgressionState = {
      points: newPoints,
      level: newLevel,
      unlockedMaxGameNumber: nextUnlockedMax,
      completedGames: updatedCompleted,
      activeSession: null
    };

    setProgression(nextState);
    saveStoredArcadeProgression(nextState);
    clearStoredActiveGameSession();
    setResumableSession(null);

    // Gain de MSZ Coins (ex: +2 MSZ Coins avec anti-spam et limite quotidienne selon le niveau)
    const gameId = activeGame ? activeGame.id : 'arcade_game';
    const coinResult = awardMszCoins('game', gameId, 2, newLevel, activeGame?.title || 'Mini-Jeu');

    // Toast de gain
    if (coinResult.awarded > 0) {
      setPointsToast({
        text: `+10 Points • +${coinResult.awarded} MSZ Coins gagnés ! 🪙`,
        isGain: true
      });
    } else if (coinResult.alreadyPlayedToday) {
      setPointsToast({
        text: '+10 Points de niveau ! (MSZ Coins déjà obtenus aujourd’hui sur ce jeu)',
        isGain: true
      });
    } else if (coinResult.reachedDailyLimit) {
      setPointsToast({
        text: '+10 Points ! (Plafond quotidien MSZ Coins atteint pour aujourd’hui)',
        isGain: true
      });
    } else {
      setPointsToast({ text: '+10 Points de niveau gagnés ! (+10 pts)', isGain: true });
    }
    if (pointsToastTimerRef.current) clearTimeout(pointsToastTimerRef.current);
    pointsToastTimerRef.current = setTimeout(() => setPointsToast(null), 3500);

    // Célébration niveau supérieur
    if (newLevel > prevLevel) {
      setShowLevelUpCelebration({ newLevel, oldLevel: prevLevel });
    }

    setShowWinModal(true);
    if (onXpEarned) {
      onXpEarned(10);
    }
  };

  const handleDefeatPenalty = () => {
    if (activeGame) {
      const durationMs = Math.max(800, Date.now() - roundStartTimeRef.current);
      const nextPerf = recordGamePerformanceOutcome(perfStore, {
        game: activeGame,
        won: false,
        durationMs,
        mistakes: roundMistakesRef.current,
        xpEarned: 0,
        enabledSkillIds
      });
      setPerfStore(nextPerf);
      saveGamesPerformanceStore(nextPerf);
    }

    // -5 points par défaite, cumulés, minimum 0
    const prevPoints = progression.points;
    const newPoints = Math.max(0, prevPoints - 5);
    const newLevel = calculatePlayerLevel(newPoints).level;

    const nextState: ArcadeProgressionState = {
      ...progression,
      points: newPoints,
      level: newLevel,
      activeSession: null
    };

    setProgression(nextState);
    saveStoredArcadeProgression(nextState);
    clearStoredActiveGameSession();
    setResumableSession(null);

    setPointsToast({ text: '-5 Points déduits (Partie perdue)', isGain: false });
    if (pointsToastTimerRef.current) clearTimeout(pointsToastTimerRef.current);
    pointsToastTimerRef.current = setTimeout(() => setPointsToast(null), 3500);

    if (onPointsDeducted) {
      onPointsDeducted(-5);
    }
  };

  const handleHeartLost = () => {
    sfx.playWrong();
    roundMistakesRef.current += 1;
    const next = Math.max(0, heartsRef.current - 1);
    heartsRef.current = next;
    setHearts(next);
    if (next === 0) {
      handleDefeatPenalty();
    }
  };

  // Filtrage des jeux par catégorie et recherche
  const filteredGames = TWENTY_GAMES_METADATA.filter((game) => {
    const matchesCat = selectedFilter === 'all' || game.category === selectedFilter;
    if (!matchesCat) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      game.title.toLowerCase().includes(q) ||
      game.subtitle.toLowerCase().includes(q) ||
      game.howToPlay.goal.toLowerCase().includes(q) ||
      String(game.number).includes(q)
    );
  });

  return (
    <div className="w-full min-h-screen bg-[#0c1322] text-[#dce2f8] px-4 sm:px-6 py-6 pb-24 relative">
      {/* Toast Notification Points Change (+10 pts / -5 pts) */}
      <AnimatePresence>
        {pointsToast && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed top-24 right-5 z-50"
          >
            <div
              className={`px-4 py-2.5 rounded-2xl shadow-2xl border flex items-center gap-2.5 font-mono tabular-nums font-bold text-xs ${
                pointsToast.isGain
                  ? 'bg-emerald-950/95 border-emerald-400 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                  : 'bg-rose-950/95 border-rose-400 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.4)]'
              }`}
            >
              <span className="material-symbols-outlined text-base">
                {pointsToast.isGain ? 'trending_up' : 'trending_down'}
              </span>
              <span>{pointsToast.text}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Banner & Header */}
      <div className="max-w-5xl mx-auto mb-8">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#f2ca50] via-amber-500 to-amber-700 flex items-center justify-center text-[#3c2f00] shadow-[0_0_20px_rgba(242,202,80,0.4)]">
              <span className="material-symbols-outlined text-3xl font-bold">sports_esports</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#f2ca50]/20 text-[#f2ca50] text-[11px] font-mono font-bold uppercase tracking-wider border border-[#f2ca50]/40">
                  ARCADE PÉDAGOGIQUE
                </span>
                <span className="text-xs text-[#99907c] font-medium">• Les Mini-Jeux</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-serif font-black tracking-tight text-[#dce2f8]">
                La Salle d'Arcade Anglaise
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Bouton Règles & Niveaux */}
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setShowRulesModal(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] border border-[#232a3a] text-xs font-semibold text-[#f2ca50] transition-colors"
              title="Comprendre le système de niveaux et points"
            >
              <span className="material-symbols-outlined text-base">help</span>
              <span className="hidden sm:inline">Règles & Niveaux</span>
            </button>

            {/* Streak & Score pills */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#191f2f] border border-[#232a3a]">
              <span className="text-amber-400 text-sm font-bold">🔥 {streak} Streak</span>
              <span className="text-emerald-400 text-sm font-bold font-mono">+{sessionScore} XP</span>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] text-[#d0c5af] transition-colors"
                title="Fermer"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            )}
          </div>
        </div>

        {/* BANNIÈRE DE REPRISE DE PARTIE INTERROMPUE */}
        {resumableSession && !activeGame && (
          <div className="mb-4 p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-950/90 via-[#102035] to-[#0c1424] border-2 border-emerald-400/60 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3 animate-fadeIn">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center font-bold shrink-0">
                <span className="material-symbols-outlined text-2xl">history</span>
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Partie en cours sauvegardée • Aucune perte de données
                </span>
                <h5 className="font-serif font-bold text-white text-sm">
                  {resumableSession.gameTitle || 'Jeu'} &bull; Question {resumableSession.questionIndex + 1}/{resumableSession.totalQuestions}
                </h5>
                <p className="text-[11px] text-gray-300">
                  Score accumulé conservé : <strong className="text-amber-300">+{resumableSession.bonusScore || 0} pts</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  clearStoredActiveGameSession();
                  setResumableSession(null);
                }}
                className="px-3 py-2 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] text-gray-400 text-xs font-semibold transition-colors"
              >
                Ignorer
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetGame = TWENTY_GAMES_METADATA.find((g) => g.id === resumableSession.gameId) || TWENTY_GAMES_METADATA[0];
                  handleLaunchGame(targetGame);
                }}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 text-[#0c1a10] font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <span>Reprendre ma partie</span>
                <span className="material-symbols-outlined text-sm font-bold">play_arrow</span>
              </button>
            </div>
          </div>
        )}

        {/* PANNEAU DE PROGRESSION DU JOUEUR (Niveau 1 à 99 • Points • Paliers) */}
        <div className="mb-6 p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#11192a] via-[#152038] to-[#0d1424] border border-[#f2ca50]/35 shadow-xl">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            {/* Niveau & Rang Actuel */}
            <div className="flex items-center gap-3.5">
              <div className="relative shrink-0">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#f2ca50] via-amber-500 to-amber-700 flex flex-col items-center justify-center text-[#1a1200] font-black shadow-[0_0_25px_rgba(242,202,80,0.35)] border border-amber-300 tabular-nums">
                  <span className="text-[10px] font-mono leading-none uppercase tracking-tighter">NIV.</span>
                  <span className="text-2xl leading-none">{levelInfo.level}</span>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-serif font-black text-lg text-white tabular-nums">
                    Niveau {levelInfo.level} <span className="text-xs text-[#99907c] font-sans font-normal">/ 99</span>
                  </span>
                  <span className={`text-xs font-mono font-bold ${levelInfo.tier.badgeColor}`}>
                    · {levelInfo.tier.label}
                  </span>
                </div>
                <p className="text-xs text-[#d0c5af]/90 mt-0.5">
                  {levelInfo.tier.description}
                </p>
              </div>
            </div>

            {/* Statistiques synthétiques */}
            <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto tabular-nums">
              <div className="flex-1 md:flex-none px-3 py-2 rounded-xl bg-[#090f1d] border border-[#232a3a] text-center">
                <span className="text-[10px] font-mono text-[#99907c] uppercase block">Points Cumulés</span>
                <span className="text-sm font-mono font-bold text-[#f2ca50]">{progression.points} pts</span>
              </div>

              <div className="flex-1 md:flex-none px-3 py-2 rounded-xl bg-[#090f1d] border border-[#232a3a] text-center">
                <span className="text-[10px] font-mono text-[#99907c] uppercase block">Débloqués</span>
                <span className="text-sm font-mono font-bold text-emerald-400">
                  {progression.unlockedMaxGameNumber}/{TWENTY_GAMES_METADATA.length}
                </span>
              </div>

              <div className="flex-1 md:flex-none px-3 py-2 rounded-xl bg-[#090f1d] border border-[#232a3a] text-center">
                <span className="text-[10px] font-mono text-[#99907c] uppercase block">Validés</span>
                <span className="text-sm font-mono font-bold text-sky-400">
                  {progression.completedGames.length}/{TWENTY_GAMES_METADATA.length}
                </span>
              </div>
            </div>
          </div>

          {/* Jauge vers le prochain niveau (100 points = +1 niveau) */}
          <div className="mt-4 pt-3.5 border-t border-white/10">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1.5">
              <span className="text-[#d0c5af] flex items-center gap-1.5">
                <span className="text-[#f2ca50] font-bold">Progression Niveau :</span>
                {levelInfo.level >= 99 ? (
                  <strong className="text-[#f2ca50]">Niveau Maximum 99 Atteint</strong>
                ) : (
                  <span>
                    <strong>{levelInfo.pointsInCurrentLevel}</strong> / 100 pts vers{' '}
                    <strong className="text-[#f2ca50]">Niv. {levelInfo.level + 1}</strong>
                  </span>
                )}
              </span>
              <span className="text-[#99907c] font-bold">
                {levelInfo.level >= 99 ? '100%' : `${levelInfo.pointsInCurrentLevel}%`}
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[#080d1a] border border-[#232a3a] overflow-hidden p-0.5">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${levelInfo.progressPercent}%` }}
                transition={{ type: 'spring', stiffness: 110, damping: 18 }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-[#f2ca50]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px] text-[#99907c]">
              <span className="flex items-center gap-1.5 font-mono tabular-nums">
                <span className="text-emerald-400 font-semibold">+10 pts</span> victoire
                <span aria-hidden="true">·</span>
                <span className="text-rose-400 font-semibold">-5 pts</span> défaite
              </span>
              <span className="text-[#d4c78f]">
                Progressez pas à pas à travers les {TWENTY_GAMES_METADATA.length} défis d&apos;arcade
              </span>
            </div>
          </div>
        </div>

        {/* MODE DÉFI EXPRESS : SÉRIE RAPIDE DE 5 QUESTIONS CHRONOMÉTRÉES (BONUS XP) */}
        <section
          aria-label="Mode Défi Express : 5 questions rapides chronométrées"
          className="mb-5 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#17213a] via-[#151e34] to-[#11192c] border border-[#f2ca50]/50 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#f2ca50] to-amber-600 text-[#3c2f00] flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(242,202,80,0.3)]">
              <span className="material-symbols-outlined text-2xl font-bold">bolt</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-mono font-bold text-[#f2ca50] flex-wrap">
                <span>DÉFI EXPRESS</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">5 QUESTIONS · 12s / QUESTION</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">JUSQU&apos;À +75 XP BONUS</span>
              </div>
              <h2 className="font-serif font-bold text-base sm:text-lg text-[#dce2f8] leading-snug mt-0.5">
                Sprint Chrono Multi-Compétences
              </h2>
              <p className="text-xs text-[#d0c5af]/85 leading-relaxed">
                Enchaînez 5 questions inédites contre la montre pour accumuler des points bonus d&apos;XP.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Niveau CECRL du Défi Express"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0c1322] border border-[#232a3a]"
            >
              {(['A2', 'B1', 'B2', 'C1'] as CEFRLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    sfx.playPop();
                    setExpressLevel(lvl);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                    expressLevel === lvl
                      ? 'bg-[#f2ca50] text-[#3c2f00]'
                      : 'text-[#d0c5af] hover:text-[#dce2f8]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setShowDefiExpress(true);
              }}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-base">bolt</span>
              <span>Lancer Défi Express</span>
            </button>
          </div>
        </section>

        {/* MOTEUR D'APPRENTISSAGE ADAPTATIF GLOBAL (GAME CONTEXT) */}
        <div className="mb-5">
          <AdaptiveGlobalBanner
            context="game"
            onPrimaryAction={() => {
              const targetMeta =
                TWENTY_GAMES_METADATA.find(
                  (g) => g.id === adaptiveAssessment.modulePlans.game.recommendedGameId
                ) || TWENTY_GAMES_METADATA[0];
              if (isGameUnlocked(targetMeta)) {
                handleLaunchGame(targetMeta);
              } else {
                const highestUnlocked =
                  [...TWENTY_GAMES_METADATA].reverse().find((g) => isGameUnlocked(g)) ||
                  TWENTY_GAMES_METADATA[0];
                handleLaunchGame(highestUnlocked);
              }
            }}
          />
        </div>

        {/* SÉLECTEUR DE PRÉSENTATION & SYNERGIE DES 20 SKILLS 3D */}
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[#151b2b] border border-[#232a3a] mb-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif font-bold text-base sm:text-lg text-[#dce2f8]">
                  Les {TWENTY_GAMES_METADATA.length} Jeux d&apos;Apprentissage
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    sfx.playPop();
                    setShow20SkillsPanel((prev) => !prev);
                  }}
                  aria-expanded={show20SkillsPanel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#0c1322] hover:bg-[#192338] border border-[#f2ca50]/35 text-[11px] font-mono tabular-nums font-semibold text-[#f2ca50] transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xs">view_in_ar</span>
                  <span>{ecosystemSummary.enabledMasterSkills}/20 Skills 3D</span>
                  <span className="material-symbols-outlined text-xs">
                    {show20SkillsPanel ? 'expand_less' : 'expand_more'}
                  </span>
                </button>
              </div>
              <p className="text-xs text-[#99907c]">
                Plan urbain 3D, grille interactive et deck éventail propulsés par les {ecosystemSummary.enabledMasterSkills} compétences clés.
              </p>
            </div>

            <div
              ref={viewModeTrackRef}
              role="tablist"
              aria-label="Mode de présentation des jeux"
              className="relative inline-flex items-center gap-1 p-1 rounded-full bg-[#0c1322] border border-[#232a3a] self-start sm:self-auto"
            >
              <GlassSlidingCapsule containerRef={viewModeTrackRef} activeKey={viewMode} />
              {[
                { id: 'map' as const, label: 'Plan Urbain', icon: 'map' },
                { id: 'grid' as const, label: 'Grille', icon: 'grid_view' },
                { id: 'deck' as const, label: 'Deck Éventail', icon: 'style' }
              ].map((mode) => {
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-capsule-key={mode.id}
                    onClick={() => {
                      sfx.playPop();
                      setViewMode(mode.id);
                    }}
                    className={`relative z-10 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'glass-capsule-active-text font-bold'
                        : 'text-[#d0c5af] hover:text-[#dce2f8]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">{mode.icon}</span>
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {show20SkillsPanel && (
              <motion.div
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: 0.22 }}
                className="overflow-hidden pt-3 border-t border-[#232a3a]"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {masterSkillsSummary.map((entry) => {
                    const sk = entry.skill;
                    const launchable = entry.associatedGames.find((g) => isGameUnlocked(g)) || entry.recommendedGame;
                    const launchUnlocked = launchable ? isGameUnlocked(launchable) : false;
                    return (
                      <div
                        key={sk.id}
                        className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                          entry.isEnabled
                            ? 'bg-[#0c1322] border-[#26314c] text-[#dce2f8]'
                            : 'bg-[#080c16] border-[#181f2e] text-[#64748b] opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="material-symbols-outlined text-base shrink-0"
                            style={{ color: entry.isEnabled ? sk.accentHex : '#64748b' }}
                          >
                            {sk.icon}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold truncate leading-tight">
                              {sk.shortLabel}
                            </p>
                            <p className="text-[9px] font-mono tabular-nums text-[#8da2cb] truncate">
                              {entry.xpEarned > 0
                                ? `+${entry.xpEarned} XP · ${entry.winsCount} victoire${entry.winsCount > 1 ? 's' : ''}`
                                : `${entry.associatedGames.length} jeu${entry.associatedGames.length > 1 ? 'x' : ''} relié${entry.associatedGames.length > 1 ? 's' : ''}`}
                            </p>
                          </div>
                        </div>

                        {launchable && (
                          <button
                            type="button"
                            onClick={() => handleLaunchGame(launchable)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold shrink-0 cursor-pointer transition-colors ${
                              launchUnlocked
                                ? 'bg-[#192338] hover:bg-[#f2ca50] text-[#f2ca50] hover:text-[#1a1200] border border-[#f2ca50]/35'
                                : 'bg-[#111726] text-[#64748b] border border-white/5'
                            }`}
                            title={
                              launchUnlocked
                                ? `Entraîner avec ${launchable.title}`
                                : `Conditions pour débloquer ${launchable.title}`
                            }
                          >
                            #{String(launchable.number).padStart(2, '0')}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* PRÉSENTATION 1 : CITY MAP VIEW (PLAN URBAIN INTERACTIF DES JEUX) */}
        {viewMode === 'map' && (
          <GamesCityMapView
            games={TWENTY_GAMES_METADATA}
            progression={progression}
            playerLevel={levelInfo.level}
            enabledSkillIds={enabledSkillIds}
            perfByGameId={perfStore.byGameId}
            isGameUnlocked={isGameUnlocked}
            onSelectGame={handleLaunchGame}
            onShowHowToPlay={(game) => {
              sfx.playPop();
              setHowToPlayModal(game);
            }}
            onLockedGameClick={(game) => {
              sfx.playWrong();
              setLockedGamePrompt(game);
            }}
          />
        )}

        {/* PRÉSENTATION 2 : DECK SUPERPOSÉ / ÉVENTAIL INTERACTIF */}
        {viewMode === 'deck' && (
          <StackedGamesShowcase
            games={TWENTY_GAMES_METADATA}
            isGameUnlocked={isGameUnlocked}
            onSelectGame={handleLaunchGame}
            progression={progression}
            enabledSkillIds={enabledSkillIds}
          />
        )}

        {/* PRÉSENTATION 3 : GRILLE ÉDITORIALE DES JEUX AVEC RECHERCHE & FILTRES */}
        {viewMode === 'grid' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <span className="material-symbols-outlined text-base text-[#99907c] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                  search
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un jeu par nom, numéro ou compétence..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#151b2b] border border-[#232a3a] focus:border-[#f2ca50] text-xs sm:text-sm text-[#dce2f8] placeholder:text-[#99907c] focus:outline-none"
                />
              </div>

              <span className="text-xs font-mono tabular-nums text-[#99907c] px-1 shrink-0">
                {filteredGames.length} / {TWENTY_GAMES_METADATA.length} affichés
              </span>
            </div>

            {/* Filter Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {[
                { id: 'all', label: `Tous (${TWENTY_GAMES_METADATA.length})`, icon: 'apps' },
                { id: 'vocabulaire', label: 'Vocabulaire', icon: 'extension' },
                { id: 'verbes', label: 'Verbes Irréguliers', icon: 'sports_martial_arts' },
                { id: 'traduction', label: 'Traduction Express', icon: 'bolt' },
                { id: 'duolingo', label: 'Style Duolingo', icon: 'reorder' },
                { id: 'audio', label: 'Écoute & Prononciation', icon: 'headphones' },
                { id: 'defi', label: 'Boss Battle & Math', icon: 'military_tech' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    sfx.playPop();
                    setSelectedFilter(tab.id);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                    selectedFilter === tab.id
                      ? 'bg-[#f2ca50] text-[#3c2f00] shadow-[0_0_12px_rgba(242,202,80,0.3)] font-bold'
                      : 'bg-[#191f2f]/80 text-[#d0c5af] hover:bg-[#232a3a] border border-[#232a3a]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Grid of the Mini-Games (visible in Grid View Mode) */}
      {viewMode === 'grid' && (
      <div
        className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
        style={{ perspective: '1100px' }}
      >
        {filteredGames.map((game) => {
          const unlocked = isGameUnlocked(game);
          const lockDetails = !unlocked ? getLockDetails(game) : null;
          const isCompleted = progression.completedGames.includes(game.id);
          const skillProfile = resolveGame20SkillsProfile(game, enabledSkillIds);

          const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
            if (!unlocked || shouldReduceMotion) return;
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
            const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
            el.style.transform = `rotateX(${(-ny * 8).toFixed(2)}deg) rotateY(${(nx * 9).toFixed(2)}deg) translateY(-4px)`;
          };

          const handleCardPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
            e.currentTarget.style.transform = '';
          };

          return (
            <div
              key={game.id}
              onPointerMove={handleCardPointerMove}
              onPointerLeave={handleCardPointerLeave}
              onClick={() => {
                if (!unlocked) {
                  sfx.playWrong();
                  setLockedGamePrompt(game);
                }
              }}
              style={{
                transition: 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), border-color 200ms ease, box-shadow 200ms ease',
                boxShadow: unlocked
                  ? `0 12px 26px -10px rgba(0, 0, 0, 0.72), inset 0 1px 0 ${skillProfile.primaryAccentHex}2a`
                  : undefined
              }}
              className={`group relative rounded-2xl p-4.5 flex flex-col justify-between overflow-hidden ${
                unlocked
                  ? `bg-gradient-to-b ${game.bgGradient} border ${game.borderColor} hover:border-[#f2ca50]/80 cursor-default`
                  : 'bg-[#10141f] border border-stone-800 shadow-md cursor-pointer hover:border-amber-500/50'
              }`}
            >
              {/* Top Specular Edge */}
              {unlocked && (
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] opacity-65 group-hover:opacity-100 transition-opacity"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${skillProfile.primaryAccentHex}, transparent)`
                  }}
                  aria-hidden="true"
                />
              )}

              {/* COUCHE GRISE AVEC CADENAS SI VERROUILLÉ */}
              {!unlocked && (
                <div className="absolute inset-0 bg-[#070b14]/85 backdrop-blur-[2px] z-10 flex flex-col items-center justify-between p-4 text-center">
                  <div className="w-full flex items-center justify-between text-[10px] font-mono tabular-nums font-bold text-gray-400">
                    <span>JEU #{game.number.toString().padStart(2, '0')}</span>
                    <span className="px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 text-stone-300">
                      Verrouillé
                    </span>
                  </div>

                  {/* Icone Cadenas Central */}
                  <div className="my-auto flex flex-col items-center">
                    <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-stone-800 to-stone-950 border-2 border-amber-500/60 flex items-center justify-center text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.3)] mb-2 group-hover:scale-110 transition-transform">
                      <span className="material-symbols-outlined text-2xl font-black">lock</span>
                    </div>

                    <h4 className="font-serif font-bold text-sm text-white mb-1">
                      {game.title}
                    </h4>

                    {/* Explications Requises */}
                    <div className="space-y-1 my-1">
                      {lockDetails?.missingSeq && (
                        <div className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
                          Requis : Terminer Jeu #{game.number - 1}
                        </div>
                      )}
                      {lockDetails?.missingLvl && (
                        <div className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-semibold">
                          Requis : Niveau {game.requiredLevel} (Actuel: {levelInfo.level})
                        </div>
                      )}
                    </div>
                  </div>

                  <span className="text-[10px] font-mono text-gray-400 underline underline-offset-2">
                    Cliquer pour voir les conditions
                  </span>
                </div>
              )}

              {/* Contenu de la Carte (actif ou sous calque) */}
              <div className={unlocked ? 'flex flex-col flex-1 justify-between' : 'filter grayscale opacity-30 select-none flex flex-col flex-1 justify-between'}>
                {/* Top row: Number, icon, difficulty */}
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-11 h-11 rounded-xl bg-[#0c1322]/90 border flex items-center justify-center shadow-md group-hover:scale-110 transition-transform"
                        style={{
                          borderColor: `${skillProfile.primaryAccentHex}55`,
                          color: isCompleted ? '#34d399' : skillProfile.primaryAccentHex
                        }}
                      >
                        <span className="material-symbols-outlined text-2xl">{game.icon}</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-mono tabular-nums text-[#f2ca50] font-bold">
                          JEU #{game.number.toString().padStart(2, '0')}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono flex-wrap">
                          <span className="text-[#d0c5af] font-semibold">{game.difficulty}</span>
                          {isCompleted && (
                            <span className="text-emerald-400 font-bold">· Réussi</span>
                          )}
                          {game.id === adaptiveAssessment.modulePlans.game.recommendedGameId && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-950/70 border border-emerald-400/50 text-emerald-300 text-[9px] font-bold">
                              Adapté
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        sfx.playPop();
                        setHowToPlayModal(game);
                      }}
                      className="p-1.5 rounded-lg text-[#99907c] hover:text-[#f2ca50] hover:bg-white/5 transition-colors cursor-pointer"
                      title="Comment jouer (Règles)"
                    >
                      <span className="material-symbols-outlined text-[20px]">help_outline</span>
                    </button>
                  </div>

                  {/* Title & subtitle */}
                  <h3 className="font-serif font-bold text-base text-[#dce2f8] group-hover:text-[#f2ca50] transition-colors leading-snug">
                    {game.title}
                  </h3>
                  <p className="text-xs font-medium mt-0.5 mb-1.5" style={{ color: skillProfile.primaryAccentHex }}>
                    {game.subtitle}
                  </p>
                  <p className="text-[11px] text-[#d0c5af]/85 line-clamp-2 leading-relaxed">
                    {skillProfile.uxBoostHeadlineFr}
                  </p>
                </div>

                {/* Skills Attribution & Bottom Actions */}
                <div className="mt-3.5 pt-2.5 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="text-[#8da2cb] truncate">
                      {skillProfile.primarySkills
                        .slice(0, 2)
                        .map((s) => s.shortLabel)
                        .join(' · ')}
                    </span>
                    {perfStore.byGameId[game.id]?.wins ? (
                      <span className="text-emerald-300 tabular-nums shrink-0 font-bold">
                        {formatDurationCompact(perfStore.byGameId[game.id].bestTimeMs)} ·{' '}
                        {perfStore.byGameId[game.id].bestAccuracyPct}%
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono tabular-nums font-bold text-amber-300 flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">stars</span>
                      +{game.xpReward} XP
                    </span>

                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => handleLaunchGame(game)}
                      className="px-3 py-1.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <span>Jouer</span>
                      <span className="material-symbols-outlined text-sm">play_arrow</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {filteredGames.length === 0 && (
          <div className="col-span-full p-8 rounded-2xl bg-[#151b2b] border border-[#232a3a] text-center space-y-3">
            <p className="font-serif text-base font-bold text-[#dce2f8]">
              Aucun jeu ne correspond à « {searchQuery} »
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedFilter('all');
              }}
              className="px-4 py-2 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] text-xs font-bold cursor-pointer"
            >
              Afficher les {TWENTY_GAMES_METADATA.length} jeux
            </button>
          </div>
        )}
      </div>
      )}

      {/* MODAL COMMENT JOUER (How to play) */}
      {howToPlayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#131b2e] border border-[#f2ca50]/40 rounded-3xl p-6 max-w-md w-full shadow-2xl relative">
            <button
              type="button"
              onClick={() => setHowToPlayModal(null)}
              className="absolute top-4 right-4 p-1.5 rounded-xl bg-[#0c1322] text-[#d0c5af] hover:text-white"
            >
              <span className="material-symbols-outlined text-xl">close</span>
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0c1322] border border-[#f2ca50]/40 flex items-center justify-center text-[#f2ca50]">
                <span className="material-symbols-outlined text-2xl">{howToPlayModal.icon}</span>
              </div>
              <div>
                <span className="text-[11px] font-mono text-[#f2ca50] font-bold uppercase tracking-wider">
                  RÈGLES DU JEU #{howToPlayModal.number}
                </span>
                {howToPlayModal.id === 'speed-match' ? (
                  <div className="flex flex-col gap-1 mt-0.5">
                    <h3 className="font-serif font-black text-xl text-orange-500">
                      Speed Match
                    </h3>
                    <span className="w-fit px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 text-black text-xs font-black shadow-sm border border-amber-200">
                      Traduction Éclair • 3 Niveaux
                    </span>
                  </div>
                ) : (
                  <h3 className="font-serif font-bold text-lg text-white">
                    {howToPlayModal.title} - {howToPlayModal.subtitle}
                  </h3>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-bold text-[#f2ca50] uppercase tracking-wider mb-1">
                  🎯 Objectif
                </h4>
                <p className="text-xs text-[#dce2f8] leading-relaxed bg-[#0c1322]/60 p-3 rounded-xl border border-white/5">
                  {howToPlayModal.howToPlay.goal}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-bold text-[#f2ca50] uppercase tracking-wider mb-1">
                  📜 Comment Jouer
                </h4>
                <ul className="space-y-1.5 text-xs text-[#d0c5af]">
                  {howToPlayModal.howToPlay.rules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-[#f2ca50] font-bold">•</span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
                <strong>💡 Astuce Pro :</strong> {howToPlayModal.howToPlay.tip}
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = howToPlayModal;
                  setHowToPlayModal(null);
                  handleLaunchGame(target);
                }}
                className="w-full py-3 rounded-2xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
              >
                <span>C'est parti, je joue !</span>
                <span className="material-symbols-outlined text-base font-bold">arrow_forward</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME RUNNER MODAL (Interactive 3D Stage for all 21 games) */}
      {activeGame && (() => {
        const activeProfile = resolveGame20SkillsProfile(activeGame, enabledSkillIds);
        const activeCompleted = progression.completedGames.includes(activeGame.id);
        const prevGame = TWENTY_GAMES_METADATA.find((g) => g.number === activeGame.number - 1);
        const nextGame = TWENTY_GAMES_METADATA.find((g) => g.number === activeGame.number + 1);
        const canGoNext = nextGame && isGameUnlocked(nextGame);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
            <div
              className="bg-[#101726] border rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto flex flex-col shadow-2xl relative"
              style={{
                borderColor: `${activeProfile.primaryAccentHex}75`,
                boxShadow: `0 25px 60px -12px rgba(0, 0, 0, 0.85), 0 0 36px -10px ${activeProfile.primaryAccentHex}35`
              }}
            >
              {/* 3D Atelier Stage Topbar */}
              <div className="p-3.5 sm:p-4 border-b border-[#232a3a] bg-gradient-to-r from-[#0a101d] via-[#131c31] to-[#0a101d] sticky top-0 z-20 space-y-2.5">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-12 h-12 rounded-xl bg-[#070b15] border shrink-0 overflow-hidden shadow-inner"
                      style={{ borderColor: `${activeProfile.primaryAccentHex}60` }}
                    >
                      <GameTrophyScene3D
                        archetype={activeProfile.archetype3D}
                        accentHex={activeProfile.primaryAccentHex}
                        secondaryHex={activeProfile.secondaryAccentHex}
                        intensity="compact"
                        isCompleted={activeCompleted}
                        streakCount={streak}
                        className="w-full h-full"
                        label={`Emblème 3D ${activeGame.title}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums text-[#9db0d5] flex-wrap">
                        <span className="font-bold" style={{ color: activeProfile.primaryAccentHex }}>
                          JEU #{String(activeGame.number).padStart(2, '0')}/{TWENTY_GAMES_METADATA.length}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeGame.difficulty}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-sky-300 font-semibold">
                          ⏱ {elapsedRoundSec}s
                        </span>
                        {perfStore.byGameId[activeGame.id]?.bestTimeMs && (
                          <>
                            <span aria-hidden="true" className="hidden sm:inline">·</span>
                            <span className="hidden sm:inline text-emerald-300">
                              Record {formatDurationCompact(perfStore.byGameId[activeGame.id].bestTimeMs)}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-serif font-bold text-sm sm:text-base text-white truncate">
                        {activeGame.title}
                        <span className="hidden sm:inline text-xs font-sans font-normal text-[#94a3b8]">
                          {' '}— {activeGame.subtitle}
                        </span>
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Lives / Hearts */}
                    <div className="flex items-center gap-0.5 mr-1" aria-label={`${hearts} vies restantes`}>
                      {[1, 2, 3].map((h) => (
                        <span
                          key={h}
                          className={`text-sm sm:text-base transition-transform ${
                            h <= hearts ? 'text-rose-500 scale-100' : 'text-gray-700 scale-90'
                          }`}
                        >
                          ❤️
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const nextState = toggleSoundEffects();
                        setSoundEnabled(nextState);
                      }}
                      className="p-1.5 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] border border-[#2a334a] text-[#d0c5af] hover:text-[#f2ca50] transition-colors cursor-pointer"
                      title={soundEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'}
                      aria-label={soundEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'}
                    >
                      <span className="material-symbols-outlined text-base">
                        {soundEnabled ? 'volume_up' : 'volume_off'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        sfx.playPop();
                        setHowToPlayModal(activeGame);
                      }}
                      className="p-1.5 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] border border-[#2a334a] text-[#d0c5af] hover:text-[#f2ca50] transition-colors cursor-pointer"
                      title="Afficher les règles"
                      aria-label="Afficher les règles"
                    >
                      <span className="material-symbols-outlined text-base">help_outline</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveGame(null)}
                      className="p-1.5 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] border border-[#2a334a] text-[#d0c5af] hover:text-white transition-colors cursor-pointer"
                      title="Fermer (Échap)"
                      aria-label="Fermer le jeu"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>
                </div>

                {/* 20-Skills Resonance & Quick Navigation Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-[10px] font-mono">
                  <span className="text-[#9db0d5] truncate">
                    <span className="text-[#f2ca50] font-bold">Skills :</span>{' '}
                    {activeProfile.primarySkills.map((s) => s.shortLabel).join(' · ')}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {prevGame && isGameUnlocked(prevGame) && (
                      <button
                        type="button"
                        onClick={() => handleLaunchGame(prevGame)}
                        className="px-2 py-0.5 rounded-md bg-[#191f2f] hover:bg-[#253047] border border-white/10 text-[#cbd5e1] cursor-pointer transition-colors"
                      >
                        ← #{String(prevGame.number).padStart(2, '0')}
                      </button>
                    )}
                    {canGoNext && nextGame && (
                      <button
                        type="button"
                        onClick={() => handleLaunchGame(nextGame)}
                        className="px-2 py-0.5 rounded-md bg-[#191f2f] hover:bg-[#253047] border border-white/10 text-[#f2ca50] cursor-pointer transition-colors"
                      >
                        #{String(nextGame.number).padStart(2, '0')} →
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Active Game Engine */}
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-center">
                {hearts <= 0 ? (
                  <div className="text-center py-8">
                    <div className="text-5xl mb-3">💔</div>
                    <h4 className="font-serif font-bold text-xl text-white mb-2">
                      Partie terminée !
                    </h4>

                    {/* Pénalité de défaite */}
                    <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono font-bold text-xs mb-3">
                      <span className="material-symbols-outlined text-sm">trending_down</span>
                      <span>-5 Points déduits • Total : {progression.points} pts</span>
                    </div>

                    <p className="text-xs text-[#d0c5af] mb-6 max-w-xs mx-auto leading-relaxed">
                      Ne te décourage pas, l&apos;erreur fait partie de l&apos;apprentissage ! Chaque victoire te redonne <strong>+10 points</strong>. Retente ta chance pour maîtriser ce défi.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        roundStartTimeRef.current = Date.now();
                        roundMistakesRef.current = 0;
                        setElapsedRoundSec(0);
                        heartsRef.current = 3;
                        setHearts(3);
                      }}
                      className="px-6 py-2.5 rounded-xl bg-[#f2ca50] text-[#3c2f00] font-black text-xs uppercase tracking-wider hover:bg-[#ffe088] shadow-lg active:scale-95 transition-all cursor-pointer"
                    >
                      Recommencer
                    </button>
                  </div>
                ) : (
                  <ActiveGameRenderer
                    gameId={activeGame.id}
                    xpReward={activeGame.xpReward}
                    onSuccess={() => handleVictory(activeGame.xpReward)}
                    onError={handleHeartLost}
                    speak={speakText}
                    playerLevel={levelInfo.level}
                  />
                )}
              </div>

              {/* In-Game UX & Tip Footnote */}
              <div className="p-3 bg-[#0c1322] border-t border-[#232a3a] text-center text-[11px] text-[#99907c] flex flex-wrap items-center justify-center gap-2">
                <span className="material-symbols-outlined text-sm text-[#f2ca50]">tips_and_updates</span>
                <span>{activeGame.howToPlay.tip}</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline font-mono text-[#7c8eb2]">
                  {activeProfile.interactionCueFr}
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* VICTORY / WIN MODAL */}
      {showWinModal && activeGame && (() => {
        const winProfile = resolveGame20SkillsProfile(activeGame, enabledSkillIds);
        const nextUnlockable = TWENTY_GAMES_METADATA.find((g) => g.number === activeGame.number + 1);
        const canLaunchNext = nextUnlockable && isGameUnlocked(nextUnlockable);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
            <div className="bg-[#121927] border-2 border-[#f2ca50] rounded-3xl p-6 max-w-sm w-full text-center shadow-[0_0_40px_rgba(242,202,80,0.3)] animate-scaleUp">
              <div className="w-24 h-24 mx-auto mb-3 rounded-2xl bg-[#070b15] border border-[#f2ca50]/45 overflow-hidden shadow-lg">
                <GameTrophyScene3D
                  archetype={winProfile.archetype3D}
                  accentHex="#f2ca50"
                  secondaryHex={winProfile.secondaryAccentHex}
                  intensity="stage"
                  isCompleted
                  streakCount={streak}
                  className="w-full h-full"
                  label="Trophée 3D de victoire"
                />
              </div>

              <h3 className="font-serif font-black text-2xl text-white mb-1">
                Mission Réussie !
              </h3>
              <p className="text-xs text-[#d0c5af] mb-4">
                Tu as brillamment réussi le mini-jeu <strong>{activeGame.title}</strong> !
              </p>

              {/* Récompense Points & Déblocage */}
              <div className="p-3.5 rounded-2xl bg-[#0c1322] border border-[#f2ca50]/30 mb-4 space-y-2.5">
                <div className="flex items-center justify-around">
                  <div className="text-center">
                    <span className="text-[10px] text-emerald-400 uppercase font-mono font-bold block">POINTS NIVEAU</span>
                    <span className="font-mono font-black text-xl text-emerald-300">+10 pts</span>
                  </div>
                  <div className="w-[1px] h-8 bg-white/10" />
                  <div className="text-center">
                    <span className="text-[10px] text-[#99907c] uppercase font-mono block">XP GAGNÉS</span>
                    <span className="font-mono font-black text-xl text-[#f2ca50]">+{activeGame.xpReward} XP</span>
                  </div>
                  <div className="w-[1px] h-8 bg-white/10" />
                  <div className="text-center">
                    <span className="text-[10px] text-[#99907c] uppercase font-mono block">SÉRIE FEU</span>
                    <span className="font-mono font-black text-xl text-amber-400">🔥 {streak}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs font-mono">
                  <span className="text-gray-400">Niveau Actuel :</span>
                  <span className="text-amber-300 font-bold">Niv. {levelInfo.level} ({levelInfo.pointsInCurrentLevel}/100 pts)</span>
                </div>

                {lastRoundTelemetry && (
                  <div className="pt-2 border-t border-white/5 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#121927] border border-white/5">
                      <span className="text-[#99907c] block text-[9px] uppercase">Temps</span>
                      <span className="text-sky-300 font-bold">
                        {formatDurationCompact(lastRoundTelemetry.durationMs)}
                        {lastRoundTelemetry.isNewRecord ? ' ★ Record' : ''}
                      </span>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#121927] border border-white/5">
                      <span className="text-[#99907c] block text-[9px] uppercase">Précision</span>
                      <span className="text-emerald-300 font-bold">
                        {lastRoundTelemetry.accuracyPct}%
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Compétences 20-Skills renforcées */}
              <div className="mb-3 text-[10px] font-mono text-[#9db0d5]">
                Skills renforcés :{' '}
                <span className="text-[#f2ca50]">
                  {winProfile.primarySkills.map((s) => s.shortLabel).join(' · ')}
                </span>
              </div>

              {/* Déblocage du prochain jeu */}
              {activeGame.number < TWENTY_GAMES_METADATA.length && (
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mb-4 flex items-center justify-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">lock_open</span>
                  <span>Prochain Jeu #{activeGame.number + 1} Débloqué !</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowWinModal(false);
                    setActiveGame(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] text-[#d0c5af] font-bold text-xs uppercase cursor-pointer"
                >
                  Arcade
                </button>
                <button
                  type="button"
                  onClick={() => {
                    roundStartTimeRef.current = Date.now();
                    roundMistakesRef.current = 0;
                    setElapsedRoundSec(0);
                    setShowWinModal(false);
                    heartsRef.current = 3;
                    setHearts(3);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[#1f2940] hover:bg-[#293754] border border-[#f2ca50]/35 text-[#f2ca50] font-bold text-xs uppercase cursor-pointer"
                >
                  Rejouer
                </button>
                {canLaunchNext && nextUnlockable && (
                  <button
                    type="button"
                    onClick={() => handleLaunchGame(nextUnlockable)}
                    className="flex-1 py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase shadow-md cursor-pointer"
                  >
                    Suivant →
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL JEU VERROUILLÉ */}
      {lockedGamePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#121927] border-2 border-amber-500/50 rounded-3xl p-6 max-w-md w-full shadow-2xl relative">
            <button
              type="button"
              onClick={() => setLockedGamePrompt(null)}
              className="absolute top-4 right-4 p-1.5 rounded-xl bg-[#0c1322] text-[#d0c5af] hover:text-white"
            >
              <span className="material-symbols-outlined text-xl">close</span>
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-stone-800 to-stone-950 border-2 border-amber-500/60 flex items-center justify-center text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.3)] shrink-0">
                <span className="material-symbols-outlined text-3xl font-black">lock</span>
              </div>
              <div>
                <span className="text-[11px] font-mono text-amber-400 font-bold uppercase tracking-wider block">
                  ACCÈS VERROUILLÉ • JEU #{lockedGamePrompt.number}
                </span>
                <h3 className="font-serif font-black text-xl text-white">
                  {lockedGamePrompt.title}
                </h3>
                <p className="text-xs text-gray-300 font-medium">
                  {lockedGamePrompt.subtitle}
                </p>
              </div>
            </div>

            <div className="space-y-3 mb-6">
              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-[#f2ca50]">
                Conditions requises pour débloquer :
              </h4>

              {/* Condition 1 : Déblocage séquentiel */}
              {lockedGamePrompt.number > 1 && (
                <div
                  className={`p-3 rounded-2xl border flex items-start gap-3 ${
                    progression.unlockedMaxGameNumber >= lockedGamePrompt.number
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}
                >
                  <span className="material-symbols-outlined text-xl shrink-0 mt-0.5">
                    {progression.unlockedMaxGameNumber >= lockedGamePrompt.number ? 'check_circle' : 'cancel'}
                  </span>
                  <div className="text-xs">
                    <strong className="block font-bold">1. Progression séquentielle</strong>
                    {progression.unlockedMaxGameNumber >= lockedGamePrompt.number ? (
                      <span>Jeu #{lockedGamePrompt.number - 1} validé avec succès !</span>
                    ) : (
                      <span>
                        Tu dois d'abord réussir le <strong>Jeu #{lockedGamePrompt.number - 1}</strong> (
                        {TWENTY_GAMES_METADATA.find((g) => g.number === lockedGamePrompt.number - 1)?.title}) !
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Condition 2 : Niveau requis */}
              <div
                className={`p-3 rounded-2xl border flex items-start gap-3 ${
                  levelInfo.level >= lockedGamePrompt.requiredLevel
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                    : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                }`}
              >
                <span className="material-symbols-outlined text-xl shrink-0 mt-0.5">
                  {levelInfo.level >= lockedGamePrompt.requiredLevel ? 'check_circle' : 'cancel'}
                </span>
                <div className="text-xs">
                  <strong className="block font-bold">2. Niveau joueur requis : Niveau {lockedGamePrompt.requiredLevel}</strong>
                  {levelInfo.level >= lockedGamePrompt.requiredLevel ? (
                    <span>Niveau {lockedGamePrompt.requiredLevel} atteint (Actuel : Niv. {levelInfo.level})</span>
                  ) : (
                    <span>
                      Actuel : <strong>Niveau {levelInfo.level}</strong> ({levelInfo.pointsInCurrentLevel}/100 pts). Gagne encore{' '}
                      <strong>{Math.max(0, (lockedGamePrompt.requiredLevel - 1) * 100 - progression.points)} pts</strong> pour l'atteindre.
                    </span>
                  )}
                </div>
              </div>

              {/* Rappel du système */}
              <div className="p-3 rounded-2xl bg-[#0c1322] border border-white/5 text-xs text-gray-300">
                <p className="leading-relaxed">
                  💡 <strong>Comment progresser ?</strong> Chaque partie gagnée te rapporte <strong>+10 points</strong>. Tous les{' '}
                  <strong>100 points</strong>, tu montes d'un niveau (jusqu'au niveau 99 maximum).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLockedGamePrompt(null)}
                className="flex-1 py-3 rounded-2xl bg-[#191f2f] hover:bg-[#232a3a] text-[#d0c5af] font-bold text-xs uppercase tracking-wider transition-colors"
              >
                Compris
              </button>
              {progression.unlockedMaxGameNumber >= 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const currentGame = TWENTY_GAMES_METADATA.find((g) => g.number === progression.unlockedMaxGameNumber) || TWENTY_GAMES_METADATA[0];
                    setLockedGamePrompt(null);
                    handleLaunchGame(currentGame);
                  }}
                  className="flex-1 py-3 rounded-2xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-1.5 transition-all"
                >
                  <span>Jouer Jeu #{progression.unlockedMaxGameNumber}</span>
                  <span className="material-symbols-outlined text-sm font-bold">play_arrow</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL CÉLÉBRATION NIVEAU SUPÉRIEUR */}
      {showLevelUpCelebration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-gradient-to-b from-[#18233d] to-[#0c1322] border-2 border-amber-400 rounded-3xl p-6 max-w-sm w-full text-center shadow-[0_0_50px_rgba(242,202,80,0.5)] animate-scaleUp">
            <div className="text-6xl mb-3 animate-bounce">⭐</div>
            <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 text-xs font-mono font-bold uppercase tracking-wider mb-2 inline-block">
              NIVEAU SUPÉRIEUR DÉBLOQUÉ !
            </span>
            <h3 className="font-serif font-black text-3xl text-white mb-1">
              NIVEAU {showLevelUpCelebration.newLevel} !
            </h3>
            <p className="text-xs text-gray-300 mb-5 leading-relaxed">
              Félicitations ! Tu as accumulé 100 points supplémentaires et atteint le <strong>Niveau {showLevelUpCelebration.newLevel}</strong>. De nouveaux mini-jeux et paliers sont désormais accessibles !
            </p>

            <div className="p-3 rounded-2xl bg-[#090f1d] border border-amber-400/30 mb-5 text-left text-xs space-y-1">
              <div className="flex justify-between text-gray-300">
                <span>Ancien Niveau :</span>
                <strong className="text-gray-400 font-mono">Niveau {showLevelUpCelebration.oldLevel}</strong>
              </div>
              <div className="flex justify-between text-emerald-300">
                <span>Nouveau Niveau :</span>
                <strong className="text-amber-300 font-mono text-sm">Niveau {showLevelUpCelebration.newLevel} ★</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowLevelUpCelebration(null)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-[#f2ca50] to-yellow-500 text-[#3c2f00] font-black text-xs uppercase tracking-wider shadow-lg hover:brightness-110 active:scale-95 transition-all"
            >
              Continuer l'aventure
            </button>
          </div>
        </div>
      )}

      {/* MODAL GUIDE DES RÈGLES ET NIVEAUX */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#121927] border border-[#f2ca50]/40 rounded-3xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-xl bg-[#0c1322] text-[#d0c5af] hover:text-white"
            >
              <span className="material-symbols-outlined text-xl">close</span>
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-[#f2ca50] text-[#3c2f00] flex items-center justify-center shadow-lg font-black">
                <span className="material-symbols-outlined text-3xl">military_tech</span>
              </div>
              <div>
                <span className="text-[10px] font-mono text-[#f2ca50] font-bold uppercase tracking-wider block">
                  SYSTÈME DE JEU • RÈGLES OFFICIELLES
                </span>
                <h3 className="font-serif font-black text-xl text-white">
                  Niveaux 1 à 99 & Déblocages
                </h3>
              </div>
            </div>

            <div className="space-y-4 text-xs text-gray-300">
              <div className="p-3.5 rounded-2xl bg-[#0c1322] border border-white/5 space-y-2">
                <h4 className="font-bold text-amber-300 text-sm flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">stars</span>
                  1. Gain & Perte de Points Cumulés
                </h4>
                <ul className="space-y-1.5 pl-2">
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-400 font-bold">•</span>
                    <span><strong>+10 Points</strong> pour chaque mini-jeu joué et réussi avec succès.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-rose-400 font-bold">•</span>
                    <span><strong>-5 Points</strong> déduits en cas de défaite (perte des 3 cœurs).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-400 font-bold">•</span>
                    <span>Tous les <strong>100 points</strong>, tu montes d'un niveau (Niveau 1: 0-99 pts, Niveau 2: 100-199 pts... jusqu'au <strong>Niveau 99</strong>).</span>
                  </li>
                </ul>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#0c1322] border border-white/5 space-y-2">
                <h4 className="font-bold text-amber-300 text-sm flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">lock</span>
                  2. Déblocage Séquentiel des {TWENTY_GAMES_METADATA.length} Jeux
                </h4>
                <p className="leading-relaxed">
                  Tu commences avec le <strong>Jeu #1 (Speed Match)</strong>. Une fois remporté, tu débloques le Jeu #2 (Word Scramble), puis le #3, le #4, jusqu&apos;au boss final #20 et au défi #21 (Speed Mental Math) !
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#0c1322] border border-white/5 space-y-2">
                <h4 className="font-bold text-amber-300 text-sm flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">workspace_premium</span>
                  3. Les 5 Paliers de Difficulté
                </h4>
                <div className="space-y-1.5">
                  <div className="p-2 rounded-xl bg-emerald-950/30 border border-emerald-500/30 flex justify-between items-center">
                    <div>
                      <strong className="text-emerald-400 block">🟢 Débutant</strong>
                      <span className="text-[11px] text-gray-400">Accessible dès le départ (Niveaux 1 à 10)</span>
                    </div>
                    <span className="font-mono text-emerald-300 font-bold">Niv. 1+</span>
                  </div>
                  <div className="p-2 rounded-xl bg-amber-950/30 border border-amber-500/30 flex justify-between items-center">
                    <div>
                      <strong className="text-amber-400 block">🟡 Intermédiaire</strong>
                      <span className="text-[11px] text-gray-400">Débloqué au Niveau 11 (1 000 pts)</span>
                    </div>
                    <span className="font-mono text-amber-300 font-bold">Niv. 11+</span>
                  </div>
                  <div className="p-2 rounded-xl bg-blue-950/30 border border-blue-500/30 flex justify-between items-center">
                    <div>
                      <strong className="text-blue-400 block">🔵 Professionnel</strong>
                      <span className="text-[11px] text-gray-400">Débloqué au Niveau 21 (2 000 pts)</span>
                    </div>
                    <span className="font-mono text-blue-300 font-bold">Niv. 21+</span>
                  </div>
                  <div className="p-2 rounded-xl bg-purple-950/30 border border-purple-500/30 flex justify-between items-center">
                    <div>
                      <strong className="text-purple-400 block">🟣 Pro</strong>
                      <span className="text-[11px] text-gray-400">Débloqué au Niveau 31 (3 000 pts)</span>
                    </div>
                    <span className="font-mono text-purple-300 font-bold">Niv. 31+</span>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-950/30 border border-rose-500/30 flex justify-between items-center">
                    <div>
                      <strong className="text-rose-400 block">🔴 Expert</strong>
                      <span className="text-[11px] text-gray-400">Débloqué au Niveau 51 (5 000 pts)</span>
                    </div>
                    <span className="font-mono text-rose-300 font-bold">Niv. 51+</span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="w-full mt-5 py-3 rounded-2xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider shadow-lg transition-all"
            >
              J'ai compris, retour au jeu
            </button>
          </div>
        </div>
      )}

      {/* MODAL DÉFI EXPRESS (5 QUESTIONS CHRONO BONUS XP) */}
      <DefiExpressModal
        isOpen={showDefiExpress}
        onClose={() => setShowDefiExpress(false)}
        defaultLevel={expressLevel}
        playerLevel={levelInfo.level}
        onBonusXpEarned={(bonusXp, arcadePts = 0) => {
          setSessionScore((prev) => prev + bonusXp);
          if (arcadePts > 0) {
            setStreak((prev) => prev + 1);
            const nextPoints = progression.points + arcadePts;
            const nextLevel = calculatePlayerLevel(nextPoints).level;
            const nextState: ArcadeProgressionState = {
              ...progression,
              points: nextPoints,
              level: nextLevel
            };
            setProgression(nextState);
            saveStoredArcadeProgression(nextState);
          }

          setPointsToast({
            text: `+${bonusXp} XP Bonus Défi Express${arcadePts > 0 ? ` · +${arcadePts} pts` : ''}`,
            isGain: true
          });
          if (pointsToastTimerRef.current) clearTimeout(pointsToastTimerRef.current);
          pointsToastTimerRef.current = setTimeout(() => setPointsToast(null), 3500);

          if (onXpEarned) {
            onXpEarned(bonusXp);
          }
        }}
      />
    </div>
  );
};

// =====================================================================
// RENDERER INTERACTIF DES 20 JEUX SPÉCIFIQUES
// =====================================================================
interface ActiveGameRendererProps {
  gameId: string;
  xpReward: number;
  onSuccess: () => void;
  onError: () => void;
  speak: (text: string) => void;
  playerLevel: number;
}

const ActiveGameRenderer: React.FC<ActiveGameRendererProps> = ({
  gameId,
  onSuccess,
  onError,
  speak,
  playerLevel
}) => {
  switch (gameId) {
    case 'speed-match':
      return <SpeedMatchGame onSuccess={onSuccess} onError={onError} speak={speak} playerLevel={playerLevel} />;
    case 'word-scramble':
      return <WordScrambleGame onSuccess={onSuccess} onError={onError} speak={speak} playerLevel={playerLevel} />;
    case 'speed-math':
      return <SpeedMentalMathGame onSuccess={onSuccess} onError={onError} speak={speak} playerLevel={playerLevel} />;
    case 'word-search':
      return <WordSearchGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'verb-master':
      return <VerbMasterGame onSuccess={onSuccess} onError={onError} speak={speak} playerLevel={playerLevel} />;
    case 'astro-hangman':
      return <AstroHangmanGame onSuccess={onSuccess} onError={onError} speak={speak} playerLevel={playerLevel} />;
    case 'sentence-builder':
      return <SentenceBuilderGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'audio-blitz':
      return <AudioBlitzGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'antonym-synonym':
      return <AntonymSynonymGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'odd-one-out':
      return <OddOneOutGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'fill-the-blank':
      return <FillTheBlankGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'true-or-false':
      return <TrueOrFalseGame onSuccess={onSuccess} onError={onError} />;
    case 'memory-pairs':
      return <MemoryPairsGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'beat-the-clock':
      return <BeatTheClockGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'word-snake':
      return <WordSnakeGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'riddle-solver':
      return <RiddleSolverGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'tone-detector':
      return <ToneDetectorGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'uk-vs-us':
      return <UkVsUsGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'idiom-hunter':
      return <IdiomHunterGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'spelling-bee':
      return <SpellingBeeGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    case 'boss-battle':
      return <BossBattleGame onSuccess={onSuccess} onError={onError} speak={speak} />;
    default:
      return <div>Jeu en cours de chargement...</div>;
  }
};

// 1. SPEED MATCH (Mini-jeu Interactif n°1 - Niveaux Débutant 5q / Intermédiaire 25q / Avancé 50q • 12 Mots par question)
interface SpeedMatchGameProps {
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
  playerLevel: number;
}

const SpeedMatchGame: React.FC<SpeedMatchGameProps> = ({ onSuccess, onError, speak, playerLevel }) => {
  // Mode : 'select-level' ou 'playing' ou 'level-completed'
  const [selectedLevelKey, setSelectedLevelKey] = useState<SpeedMatchLevelKey | null>(null);

  // Détection d'une partie précédente interrompue (refresh / fermeture navigateur)
  const [savedSession, setSavedSession] = useState<any | null>(() => {
    const s = getStoredActiveGameSession();
    return s && s.gameId === 'speed-match' ? s : null;
  });

  // Questions du niveau actif
  const [questions, setQuestions] = useState<
    Array<{ questionNumber: number; totalQuestions: number; pairs: SpeedMatchPair[] }>
  >([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  // Colonnes mélangées (exactement 6 mots anglais + 6 traductions françaises = 12 MOTS)
  const [shuffledEn, setShuffledEn] = useState<SpeedMatchPair[]>([]);
  const [shuffledFr, setShuffledFr] = useState<SpeedMatchPair[]>([]);

  // Sélections et correspondances
  const [selectedEn, setSelectedEn] = useState<string | null>(null);
  const [selectedFr, setSelectedFr] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrongPair, setWrongPair] = useState<{ en: string; fr: string } | null>(null);

  // Stats & Progression
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [bonusScore, setBonusScore] = useState(0);
  const [activeHint, setActiveHint] = useState<string | null>(null);
  const [isLevelFinished, setIsLevelFinished] = useState(false);

  // Chronomètre de question
  const [timeLeft, setTimeLeft] = useState(45);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const safeTimeout = useSafeTimeouts();

  // Démarre un niveau avec une nouvelle sélection aléatoire non-répétitive
  const startLevel = (levelKey: SpeedMatchLevelKey) => {
    sfx.playPop();
    const config = SPEED_MATCH_LEVELS[levelKey];
    const newQuestions = generateSpeedMatchQuestions(levelKey);
    setSelectedLevelKey(levelKey);
    setQuestions(newQuestions);
    setCurrentQuestionIndex(0);
    setBonusScore(0);
    setCombo(0);
    setMaxCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerQuestion);

    // Sauvegarde immédiate du démarrage de session pour survie au refresh
    saveActiveGameSession({
      gameId: 'speed-match',
      gameTitle: 'Speed Match',
      levelKey,
      questionIndex: 0,
      totalQuestions: newQuestions.length,
      bonusScore: 0,
      timestamp: new Date().toISOString()
    });
  };

  // Reprendre la session sauvegardée exactement où le joueur s'était arrêté
  const resumeSavedSession = () => {
    if (!savedSession) return;
    sfx.playPop();
    const levelKey = (savedSession.levelKey || 'debutant') as SpeedMatchLevelKey;
    const config = SPEED_MATCH_LEVELS[levelKey] || SPEED_MATCH_LEVELS.debutant;
    const newQuestions = generateSpeedMatchQuestions(levelKey);
    setSelectedLevelKey(levelKey);
    setQuestions(newQuestions);
    const targetQ = Math.min(newQuestions.length - 1, Math.max(0, Number(savedSession.questionIndex) || 0));
    setCurrentQuestionIndex(targetQ);
    setBonusScore(Number(savedSession.bonusScore) || 0);
    setCombo(0);
    setMaxCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerQuestion);
    setSavedSession(null);
  };

  // Initialisation ou passage à la question suivante
  useEffect(() => {
    if (!selectedLevelKey || questions.length === 0 || isLevelFinished) return;

    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;

    const config = SPEED_MATCH_LEVELS[selectedLevelKey];
    const pairs = [...currentQ.pairs];
    const enArr = [...pairs].sort(() => Math.random() - 0.5);
    const frArr = [...pairs].sort(() => Math.random() - 0.5);

    setShuffledEn(enArr);
    setShuffledFr(frArr);
    setMatched([]);
    setSelectedEn(null);
    setSelectedFr(null);
    setWrongPair(null);
    setActiveHint(null);
    setTimeLeft(config.timePerQuestion);
  }, [selectedLevelKey, questions, currentQuestionIndex, isLevelFinished]);

  // Décompte du chronomètre
  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;
    if (matched.length === currentQ.pairs.length) return; // Série terminée

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [selectedLevelKey, currentQuestionIndex, matched.length, questions, isLevelFinished]);

  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ || matched.length === currentQ.pairs.length) return;
    if (timeLeft === 0) {
      sfx.playWrong();
      onErrorRef.current();
      setTimeLeft(SPEED_MATCH_LEVELS[selectedLevelKey].timePerQuestion);
    }
  }, [timeLeft, selectedLevelKey, isLevelFinished, questions, currentQuestionIndex, matched.length]);

  const handleEnClick = (word: string) => {
    sfx.playPop();
    if (speak) speak(word);
    setSelectedEn(word);
    if (selectedFr) {
      evaluateMatch(word, selectedFr);
    }
  };

  const handleFrClick = (frWord: string) => {
    sfx.playPop();
    setSelectedFr(frWord);
    if (selectedEn) {
      evaluateMatch(selectedEn, frWord);
    }
  };

  const evaluateMatch = (en: string, fr: string) => {
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;

    const pair = currentQ.pairs.find((p) => p.en === en);
    const isCorrect = pair && pair.fr === fr;

    if (isCorrect) {
      sfx.playCorrect();
      const newMatched = [...matched, en];
      setMatched(newMatched);
      setSelectedEn(null);
      setSelectedFr(null);
      setWrongPair(null);
      setActiveHint(null);

      const nextCombo = combo + 1;
      setCombo(nextCombo);
      if (nextCombo > maxCombo) setMaxCombo(nextCombo);

      const points = 10 * (nextCombo > 1 ? nextCombo : 1);
      const updatedBonus = bonusScore + points;
      setBonusScore(updatedBonus);

      // Si les 6 paires de la question sont validées (12 mots au total)
      if (newMatched.length === currentQ.pairs.length) {
        if (currentQuestionIndex + 1 < questions.length) {
          // Question suivante : Sauvegarde immédiate en temps réel
          saveActiveGameSession({
            gameId: 'speed-match',
            gameTitle: 'Speed Match',
            levelKey: selectedLevelKey,
            questionIndex: currentQuestionIndex + 1,
            totalQuestions: questions.length,
            bonusScore: updatedBonus,
            timestamp: new Date().toISOString()
          });

          safeTimeout(() => {
            sfx.playWin();
            setCurrentQuestionIndex((prev) => prev + 1);
          }, 500);
        } else {
          // Toutes les questions du niveau sont réussies !
          clearStoredActiveGameSession();
          safeTimeout(() => {
            sfx.playWin();
            setIsLevelFinished(true);
            onSuccess();
          }, 500);
        }
      }
    } else {
      sfx.playWrong();
      onError();
      setWrongPair({ en, fr });
      setCombo(0);
      safeTimeout(() => {
        setSelectedEn(null);
        setSelectedFr(null);
        setWrongPair(null);
      }, 700);
    }
  };

  // ÉCRAN 1 : SÉLECTION DU NIVEAU (Débutant 5q / Intermédiaire 25q / Avancé 50q)
  if (!selectedLevelKey) {
    return (
      <div className="flex flex-col gap-5 py-2 select-none">
        {/* BANNIÈRE DE REPRISE DE PARTIE EN COURS (SPEED MATCH) */}
        {savedSession && (
          <div className="p-4 rounded-3xl bg-gradient-to-r from-emerald-950/90 via-[#102035] to-[#0c1424] border-2 border-emerald-400/60 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3 animate-fadeIn">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center font-bold shrink-0">
                <span className="material-symbols-outlined text-2xl">history</span>
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Partie en cours retrouvée
                </span>
                <h5 className="font-serif font-bold text-white text-base">
                  Reprendre à la Question {(savedSession.questionIndex || 0) + 1} / {savedSession.totalQuestions || 5}
                </h5>
                <p className="text-xs text-gray-300">
                  Palier : <strong className="text-amber-300">{SPEED_MATCH_LEVELS[savedSession.levelKey as SpeedMatchLevelKey]?.label || 'Débutant'}</strong> &bull; Score conservé : <strong className="text-emerald-400">+{savedSession.bonusScore || 0} pts</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  clearStoredActiveGameSession();
                  setSavedSession(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#191f2f] hover:bg-[#232a3a] text-gray-400 text-xs font-semibold transition-colors"
              >
                Ignorer
              </button>
              <button
                type="button"
                onClick={resumeSavedSession}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 text-[#0c1a10] font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <span>Reprendre ma partie</span>
                <span className="material-symbols-outlined text-base font-bold">play_arrow</span>
              </button>
            </div>
          </div>
        )}

        {/* En-tête Icone Attrayante & Titre */}
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 p-4 rounded-3xl bg-gradient-to-r from-[#141d33] via-[#101728] to-[#0c1322] border-2 border-amber-400/40 shadow-xl">
          {/* Icône Attrayante Speed Match */}
          <div className="relative shrink-0 flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-[#f2ca50] via-amber-500 to-amber-700 shadow-[0_0_30px_rgba(242,202,80,0.5)] border-2 border-amber-300">
            <span className="material-symbols-outlined text-4xl text-[#1a1200] font-black">
              bolt
            </span>
            <div className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full bg-emerald-500 text-[10px] font-bold text-white shadow-md flex items-center gap-0.5 ring-2 ring-[#0c1322]">
              <span>🇬🇧</span>
              <span>⚡</span>
              <span>🇫🇷</span>
            </div>
          </div>

          <div className="text-center sm:text-left flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-400 text-xs font-mono font-bold uppercase tracking-wider border border-orange-500/30">
                JEU N°1
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 text-black font-black text-xs uppercase tracking-wider shadow-sm border border-amber-200">
                Traduction Éclair • 5 Niveaux
              </span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-serif font-black text-orange-500 tracking-tight">
              Speed Match
            </h3>
            <p className="text-xs sm:text-sm text-[#e2e8f0] font-medium leading-relaxed mt-1">
              Associe chaque mot anglais à sa traduction française le plus rapidement possible.
              Chaque manche propose <strong>12 MOTS</strong> (6 paires) à associer en un temps record !
            </p>
          </div>
        </div>

        {/* Sélection des 5 Niveaux */}
        <div>
          <h4 className="text-xs font-mono uppercase tracking-widest text-[#f2ca50] font-bold mb-3 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm">tune</span>
            Choisis ton palier de défi (Débutant à Master Avancé) :
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {(['debutant', 'intermediaire', 'professionnel', 'pro', 'expert'] as SpeedMatchLevelKey[]).map((key) => {
              const lvl = SPEED_MATCH_LEVELS[key];
              const isTierUnlocked = playerLevel >= lvl.requiredPlayerLevel;

              const borderGlow =
                key === 'debutant'
                  ? 'border-emerald-500/50 hover:border-emerald-400 hover:shadow-[0_0_20px_rgba(16,185,129,0.3)]'
                  : key === 'intermediaire'
                  ? 'border-amber-500/50 hover:border-amber-400 hover:shadow-[0_0_20px_rgba(245,158,11,0.3)]'
                  : key === 'professionnel'
                  ? 'border-blue-500/50 hover:border-blue-400 hover:shadow-[0_0_20px_rgba(59,130,246,0.3)]'
                  : key === 'pro'
                  ? 'border-purple-500/50 hover:border-purple-400 hover:shadow-[0_0_20px_rgba(168,85,247,0.3)]'
                  : 'border-rose-500/50 hover:border-rose-400 hover:shadow-[0_0_20px_rgba(244,63,94,0.3)]';

              const btnColor =
                key === 'debutant'
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
                  : key === 'intermediaire'
                  ? 'bg-[#f2ca50] hover:bg-[#ffe088] text-stone-950'
                  : key === 'professionnel'
                  ? 'bg-blue-500 hover:bg-blue-400 text-white'
                  : key === 'pro'
                  ? 'bg-purple-500 hover:bg-purple-400 text-white'
                  : 'bg-rose-500 hover:bg-rose-400 text-white';

              return (
                <div
                  key={key}
                  className={`relative p-4 rounded-2xl flex flex-col justify-between border-2 transition-all duration-200 group overflow-hidden ${
                    isTierUnlocked
                      ? `bg-[#11192a] hover:bg-[#16233b] ${borderGlow}`
                      : 'bg-[#0b101c] border-stone-800 shadow-none'
                  }`}
                >
                  {/* COUCHE GRISE AVEC CADENAS SI PALIER VERROUILLÉ */}
                  {!isTierUnlocked && (
                    <div className="absolute inset-0 bg-[#070b14]/90 backdrop-blur-[2px] z-10 flex flex-col items-center justify-between p-4 text-center">
                      <div className="w-full flex items-center justify-between text-[10px] font-mono font-bold text-gray-400">
                        <span className="capitalize">{lvl.label}</span>
                        <span className="px-2 py-0.5 rounded-md bg-stone-800 text-amber-300 border border-stone-700">
                          🔒 Verrouillé
                        </span>
                      </div>

                      <div className="my-auto flex flex-col items-center py-2">
                        <div className="w-11 h-11 rounded-2xl bg-stone-900 border border-amber-500/60 flex items-center justify-center text-amber-400 shadow-md mb-2">
                          <span className="material-symbols-outlined text-2xl">lock</span>
                        </div>
                        <h5 className="font-serif font-bold text-sm text-white mb-1">
                          {lvl.label}
                        </h5>
                        <div className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                          🔒 Débloqué au Niveau {lvl.requiredPlayerLevel}
                        </div>
                        <p className="text-[10px] text-gray-400 mt-1.5 max-w-[180px]">
                          Ton niveau : <strong className="text-white">Niveau {playerLevel}</strong>. Gagne encore{' '}
                          <strong className="text-amber-300">
                            {Math.max(0, (lvl.requiredPlayerLevel - 1) * 100 - (playerLevel - 1) * 100)} pts
                          </strong>{' '}
                          pour débloquer ce palier !
                        </p>
                      </div>

                      <div className="w-full py-2 px-3 rounded-xl bg-stone-800/80 border border-stone-700 text-gray-400 text-xs font-mono font-bold">
                        Niveau {lvl.requiredPlayerLevel} Requis
                      </div>
                    </div>
                  )}

                  {/* Contenu de la Carte du Palier */}
                  <div className={isTierUnlocked ? '' : 'filter grayscale opacity-25 select-none'}>
                    {/* Header carte */}
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-bold ${lvl.badgeBg} ${lvl.badgeText} border ${lvl.badgeBorder}`}
                      >
                        <span className="material-symbols-outlined text-xs">{lvl.icon}</span>
                        {lvl.label}
                      </span>
                      <span className="text-[11px] font-mono text-amber-300 font-bold">
                        +{lvl.xpReward} XP
                      </span>
                    </div>

                    <h5 className="font-serif font-black text-base text-white mb-1">
                      {lvl.label}
                    </h5>
                    <p className="text-[11px] text-[#cbd5e1] font-semibold mb-3">
                      {lvl.subtitle}
                    </p>

                    {/* Spécifications claires */}
                    <div className="space-y-1.5 mb-4 text-xs">
                      <div className="flex items-center justify-between p-2 rounded-xl bg-[#0a0f1d] border border-white/5 text-[#f1f5f9]">
                        <span className="text-gray-300 font-medium">Séries de questions :</span>
                        <strong className="text-white font-extrabold font-mono text-sm">
                          {lvl.questionsCount} Séries
                        </strong>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded-xl bg-[#0a0f1d] border border-white/5 text-[#f1f5f9]">
                        <span className="text-gray-300 font-medium">Mots par question :</span>
                        <strong className="text-amber-300 font-black font-mono text-sm">
                          12 MOTS (6 paires)
                        </strong>
                      </div>
                      <div className="flex items-center justify-between p-2 rounded-xl bg-[#0a0f1d] border border-white/5 text-[#f1f5f9]">
                        <span className="text-gray-300 font-medium">Total de mots :</span>
                        <strong className="text-emerald-400 font-bold font-mono">
                          {lvl.questionsCount * 12} Mots
                        </strong>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#94a3b8] leading-relaxed mb-4">
                      {lvl.description}
                    </p>
                  </div>

                  {isTierUnlocked && (
                    <button
                      type="button"
                      onClick={() => startLevel(key)}
                      className={`w-full py-2.5 px-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-md ${btnColor}`}
                    >
                      <span>Jouer ce palier</span>
                      <span className="material-symbols-outlined text-sm font-bold">play_arrow</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const currentLevelConfig = SPEED_MATCH_LEVELS[selectedLevelKey];
  const currentQ = questions[currentQuestionIndex];

  // ÉCRAN 2 : VICTOIRE DU NIVEAU TERMINÉ
  if (isLevelFinished) {
    const totalWordsMatched = currentLevelConfig.questionsCount * 12;

    return (
      <div className="flex flex-col items-center justify-center text-center py-6 px-3 select-none">
        <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-amber-400 via-yellow-500 to-amber-700 flex items-center justify-center text-4xl shadow-[0_0_35px_rgba(242,202,80,0.6)] mb-4 animate-bounce">
          🏆
        </div>

        <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-mono font-bold uppercase tracking-wider mb-2">
          NIVEAU COMPLÉTÉ AVEC SUCCÈS !
        </span>

        <h3 className="font-serif font-black text-2xl sm:text-3xl text-white mb-2">
          Bravo, Maître du Speed Match !
        </h3>

        <p className="text-sm text-[#cbd5e1] max-w-md mx-auto mb-6">
          Tu as brillamment réussi les <strong>{currentLevelConfig.questionsCount} questions</strong> du
          niveau <strong>{currentLevelConfig.label}</strong> en associant sans faiblir les{' '}
          <strong>{totalWordsMatched} mots</strong> !
        </p>

        {/* Tableau des Statistiques Récapitulatives */}
        <div className="grid grid-cols-3 gap-3 w-full max-w-md mb-6">
          <div className="p-3 rounded-2xl bg-[#0c1322] border border-white/10 text-center">
            <span className="text-[10px] uppercase font-mono text-gray-400 block mb-1">
              Questions
            </span>
            <span className="text-lg font-black text-white font-mono">
              {currentLevelConfig.questionsCount} / {currentLevelConfig.questionsCount}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#0c1322] border border-white/10 text-center">
            <span className="text-[10px] uppercase font-mono text-gray-400 block mb-1">
              Mots Associés
            </span>
            <span className="text-lg font-black text-emerald-400 font-mono">
              {totalWordsMatched}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#0c1322] border border-white/10 text-center">
            <span className="text-[10px] uppercase font-mono text-gray-400 block mb-1">
              Score Total
            </span>
            <span className="text-lg font-black text-amber-300 font-mono">
              +{bonusScore} pts
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-md">
          <button
            type="button"
            onClick={() => startLevel(selectedLevelKey)}
            className="w-full sm:flex-1 py-3 px-4 rounded-2xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#1a1200] font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95"
          >
            <span className="material-symbols-outlined text-base font-bold">replay</span>
            <span>Rejouer (Nouveaux mots)</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="w-full sm:flex-1 py-3 px-4 rounded-2xl bg-[#19233c] hover:bg-[#233152] text-white border border-white/10 font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">tune</span>
            <span>Changer de niveau</span>
          </button>
        </div>
      </div>
    );
  }

  if (!currentQ) return <div>Chargement de la question...</div>;

  const currentLevelTime = currentLevelConfig.timePerQuestion;

  return (
    <div className="flex flex-col gap-3 sm:gap-4 select-none">
      {/* Top Banner : Niveau, Numéro de Question, Chrono, Combo, Bouton Changer */}
      <div className="flex flex-col gap-2.5 p-3.5 rounded-2xl bg-[#0c1322] border border-[#2b3e64] shadow-md">
        {/* Game Title Bar */}
        <div className="flex items-center justify-between pb-2 border-b border-white/10">
          <div className="flex items-center gap-2">
            <span className="font-serif font-black text-orange-500 text-sm tracking-wide">
              Speed Match
            </span>
            <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 text-black text-[10px] font-black tracking-tight border border-amber-200 shadow-sm">
              Traduction Éclair • 5 Niveaux
            </span>
          </div>
          <span className="text-[11px] font-mono text-gray-400">
            Jeu #01
          </span>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-2">
          {/* Badge Niveau & Compteur Question */}
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1 border ${currentLevelConfig.badgeBg} ${currentLevelConfig.badgeText} ${currentLevelConfig.badgeBorder}`}
            >
              <span className="material-symbols-outlined text-xs">{currentLevelConfig.icon}</span>
              {currentLevelConfig.label}
            </span>

            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#18233a] border border-[#334668] text-white text-xs font-mono font-black">
              <span>Série</span>
              <span className="text-amber-300">
                {currentQuestionIndex + 1} / {questions.length}
              </span>
            </div>

            {/* Bouton Changer de niveau */}
            <button
              type="button"
              onClick={() => setSelectedLevelKey(null)}
              className="text-[11px] text-gray-300 hover:text-white px-2 py-0.5 rounded-lg bg-[#18233a] hover:bg-[#233352] border border-[#334668] transition-colors flex items-center gap-1"
              title="Retour aux niveaux"
            >
              <span className="material-symbols-outlined text-xs">tune</span>
              <span className="hidden sm:inline">Niveaux</span>
            </button>
          </div>

          {/* Statistiques : Chronomètre, Combo, Points */}
          <div className="flex items-center gap-2">
            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-xl font-mono text-xs font-black shadow-sm ${
                timeLeft <= 10
                  ? 'bg-rose-600 text-white animate-pulse ring-2 ring-rose-400'
                  : 'bg-[#18233a] text-amber-300 border border-[#334668]'
              }`}
            >
              <span className="material-symbols-outlined text-xs">timer</span>
              <span>{timeLeft}s</span>
            </div>

            {combo > 1 && (
              <span className="px-2 py-1 rounded-xl bg-orange-600 text-white font-mono text-xs font-black border border-orange-400 animate-bounce">
                🔥 x{combo}
              </span>
            )}

            <span className="px-2.5 py-1 rounded-xl bg-emerald-900/90 text-emerald-200 font-mono text-xs font-black border border-emerald-500/50">
              +{bonusScore} pts
            </span>
          </div>
        </div>

        {/* Barre de progression du temps de la manche */}
        <div className="w-full bg-[#18233a] h-1.5 rounded-full overflow-hidden border border-white/5">
          <div
            className={`h-full transition-all duration-1000 ease-linear ${
              timeLeft > currentLevelTime * 0.4
                ? 'bg-emerald-400'
                : timeLeft > currentLevelTime * 0.2
                ? 'bg-amber-400'
                : 'bg-rose-500'
            }`}
            style={{ width: `${(timeLeft / currentLevelTime) * 100}%` }}
          />
        </div>

        {/* Indicateur des 12 mots / 6 paires */}
        <div className="flex items-center justify-between text-xs text-gray-300 font-mono font-medium">
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-sm text-emerald-400">check_circle</span>
            <span>
              Paires validées : <strong className="text-white font-bold">{matched.length}</strong> / 6
            </span>
          </span>
          <span className="text-amber-300 font-bold">
            {matched.length * 2} / 12 Mots associés
          </span>
        </div>
      </div>

      {/* Bandeau d'instruction & Feedback Visuel Erreur */}
      <div>
        {wrongPair ? (
          <div className="p-2.5 rounded-xl bg-rose-900 border-2 border-rose-400 text-white text-xs font-bold text-center animate-shake flex items-center justify-center gap-2">
            <span className="material-symbols-outlined text-base">error</span>
            <span>Pas la bonne association ! Retente ta chance.</span>
          </div>
        ) : (
          <div className="text-center py-0.5">
            <p className="text-xs text-gray-200 font-medium">
              Clique sur un mot anglais à gauche <span className="text-amber-300 font-bold">(🇬🇧)</span> puis sur sa traduction à droite <span className="text-amber-300 font-bold">(🇫🇷)</span>.
            </p>
          </div>
        )}
      </div>

      {/* GRILLE DE JEU : 12 MOTS AU TOTAL (6 ANGLAIS + 6 FRANÇAIS) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {/* COLONNE GAUCHE : ANGLAIS (6 MOTS) */}
        <div className="flex flex-col gap-2">
          <div className="py-1.5 px-2 rounded-xl bg-[#142340] border-2 border-blue-500/50 text-center font-mono text-xs font-black uppercase tracking-wider text-blue-200 shadow-sm flex items-center justify-center gap-1.5">
            <span>🇬🇧</span>
            <span>Anglais (6 mots)</span>
          </div>

          <div className="flex flex-col gap-2">
            {shuffledEn.map((item) => {
              const isMatched = matched.includes(item.en);
              const isSelected = selectedEn === item.en;
              const isWrong = wrongPair && wrongPair.en === item.en;

              return (
                <button
                  key={item.en}
                  disabled={isMatched}
                  type="button"
                  onClick={() => handleEnClick(item.en)}
                  className={`w-full py-3 px-3 sm:px-4 rounded-xl text-xs sm:text-sm transition-all duration-150 text-left flex items-center justify-between gap-2 shadow-md cursor-pointer ${
                    isMatched
                      ? 'bg-[#064e3b] border-2 border-emerald-400 text-white font-extrabold cursor-default opacity-95'
                      : isWrong
                      ? 'bg-[#7f1d1d] border-2 border-rose-400 text-white font-black animate-shake'
                      : isSelected
                      ? 'bg-[#f2ca50] border-2 border-white text-[#0a1120] font-black ring-4 ring-[#ffe088]/50 shadow-[0_0_18px_rgba(242,202,80,0.6)] scale-[1.02]'
                      : 'bg-[#131f36] hover:bg-[#1a2b4b] border-2 border-[#2c3d5e] hover:border-[#f2ca50] text-[#ffffff] font-extrabold'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className={`material-symbols-outlined text-sm shrink-0 ${
                        isSelected ? 'text-[#0a1120] font-black' : 'text-amber-400'
                      }`}
                    >
                      volume_up
                    </span>
                    <span className="truncate tracking-wide">{item.en}</span>
                  </div>

                  {isMatched && (
                    <span className="material-symbols-outlined text-base text-emerald-300 shrink-0 font-black">
                      check_circle
                    </span>
                  )}
                  {isSelected && !isMatched && (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0a1120] animate-ping shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* COLONNE DROITE : FRANÇAIS (6 MOTS) */}
        <div className="flex flex-col gap-2">
          <div className="py-1.5 px-2 rounded-xl bg-[#191e38] border-2 border-indigo-500/50 text-center font-mono text-xs font-black uppercase tracking-wider text-indigo-200 shadow-sm flex items-center justify-center gap-1.5">
            <span>🇫🇷</span>
            <span>Français (6 mots)</span>
          </div>

          <div className="flex flex-col gap-2">
            {shuffledFr.map((item) => {
              const isMatched = matched.includes(item.en);
              const isSelected = selectedFr === item.fr;
              const isWrong = wrongPair && wrongPair.fr === item.fr;

              return (
                <button
                  key={item.fr}
                  disabled={isMatched}
                  type="button"
                  onClick={() => handleFrClick(item.fr)}
                  className={`w-full py-3 px-3 sm:px-4 rounded-xl text-xs sm:text-sm transition-all duration-150 text-left flex items-center justify-between gap-2 shadow-md cursor-pointer ${
                    isMatched
                      ? 'bg-[#064e3b] border-2 border-emerald-400 text-white font-extrabold cursor-default opacity-95'
                      : isWrong
                      ? 'bg-[#7f1d1d] border-2 border-rose-400 text-white font-black animate-shake'
                      : isSelected
                      ? 'bg-[#f2ca50] border-2 border-white text-[#0a1120] font-black ring-4 ring-[#ffe088]/50 shadow-[0_0_18px_rgba(242,202,80,0.6)] scale-[1.02]'
                      : 'bg-[#131f36] hover:bg-[#1a2b4b] border-2 border-[#2c3d5e] hover:border-[#f2ca50] text-[#ffffff] font-extrabold'
                  }`}
                >
                  <span className="truncate tracking-wide">{item.fr}</span>

                  {isMatched && (
                    <span className="material-symbols-outlined text-base text-emerald-300 shrink-0 font-black">
                      check_circle
                    </span>
                  )}
                  {isSelected && !isMatched && (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0a1120] animate-ping shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bouton Indice & Affichage */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={() => {
            sfx.playPop();
            if (selectedEn) {
              const pair = currentQ.pairs.find((p) => p.en === selectedEn);
              if (pair?.hint) setActiveHint(`💡 Indice pour "${pair.en}" : ${pair.hint}`);
            } else {
              const remaining = currentQ.pairs.find((p) => !matched.includes(p.en));
              if (remaining?.hint) {
                setActiveHint(`💡 Indice pour "${remaining.en}" : ${remaining.hint}`);
              }
            }
          }}
          className="text-xs text-[#f2ca50] hover:text-[#ffe088] flex items-center gap-1 font-bold transition-colors cursor-pointer bg-[#18233a] hover:bg-[#233352] px-3 py-1.5 rounded-xl border border-[#334668]"
        >
          <span className="material-symbols-outlined text-sm">lightbulb</span>
          <span>Besoin d'un indice ?</span>
        </button>

        {activeHint && (
          <span className="text-xs text-amber-200 font-medium bg-[#141d33] px-3 py-1.5 rounded-xl border border-amber-400/30 animate-fadeIn">
            {activeHint}
          </span>
        )}
      </div>
    </div>
  );
};

// 2. WORD SCRAMBLE (Anagrammes • 5 Niveaux: Débutant 5q / Intermédiaire 25q / Expert 50q / Expert Avancé 70q / Master 90q • 12 Mots par question)
interface WordScrambleGameProps {
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
  playerLevel: number;
}

const WordScrambleGame: React.FC<WordScrambleGameProps> = ({ onSuccess, onError, speak, playerLevel }) => {
  // Mode : 'select-level' | 'playing' | 'level-finished'
  const [selectedLevelKey, setSelectedLevelKey] = useState<WordScrambleLevelKey | null>(null);
  const [timerMode, setTimerMode] = useState<'limited' | 'elapsed'>('limited');

  // Questions du niveau actif (chacune contient 12 mots)
  const [questions, setQuestions] = useState<WordScrambleQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [currentWordIndex, setCurrentWordIndex] = useState(0);

  // Lettres du mot en cours
  const [placedLetters, setPlacedLetters] = useState<Array<{ letter: string; originalIndex: number }>>([]);
  const [availableLetters, setAvailableLetters] = useState<Array<{ letter: string; id: number }>>([]);

  // Stats & Progression
  const [combo, setCombo] = useState(0);
  const [isLevelFinished, setIsLevelFinished] = useState(false);
  const [wordSuccessAnim, setWordSuccessAnim] = useState(false);

  // Chronomètre
  const [timeLeft, setTimeLeft] = useState(60);
  const [elapsedTime, setElapsedTime] = useState(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const safeTimeout = useSafeTimeouts();

  // Démarrer un niveau
  const startLevel = (levelKey: WordScrambleLevelKey) => {
    sfx.playPop();
    const config = WORD_SCRAMBLE_LEVELS[levelKey];
    const generated = generateWordScrambleQuestions(levelKey);
    setSelectedLevelKey(levelKey);
    setQuestions(generated);
    setCurrentQuestionIndex(0);
    setCurrentWordIndex(0);
    setCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerQuestionLimited);
    setElapsedTime(0);

    // Initialiser premier mot
    const firstWord = generated[0]?.words[0];
    if (firstWord) {
      setupWord(firstWord);
    }
  };

  // Préparer un mot (mélange garanti non-identique)
  const setupWord = (wordObj: WordScrambleWord) => {
    const scrambled = scrambleLetters(wordObj.word);
    setPlacedLetters([]);
    setAvailableLetters(scrambled.map((letter, idx) => ({ letter, id: idx })));
    setWordSuccessAnim(false);
  };

  // Changement de question ou de mot
  useEffect(() => {
    if (!selectedLevelKey || questions.length === 0 || isLevelFinished) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;
    const currentW = currentQ.words[currentWordIndex];
    if (!currentW) return;
    setupWord(currentW);
  }, [selectedLevelKey, questions, currentQuestionIndex, currentWordIndex, isLevelFinished]);

  // Gestion du chronomètre (temps limité ou temps écoulé)
  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished) return;

    const interval = setInterval(() => {
      if (timerMode === 'limited') {
        setTimeLeft((prev) => Math.max(0, prev - 1));
      } else {
        setElapsedTime((prev) => prev + 1);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [selectedLevelKey, timerMode, isLevelFinished, currentQuestionIndex, currentWordIndex]);

  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished || timerMode !== 'limited') return;
    if (timeLeft === 0) {
      sfx.playWrong();
      onErrorRef.current();
      setTimeLeft(WORD_SCRAMBLE_LEVELS[selectedLevelKey].timePerQuestionLimited);
    }
  }, [timeLeft, selectedLevelKey, isLevelFinished, timerMode]);

  // Choisir une lettre disponible
  const handlePickLetter = (item: { letter: string; id: number }) => {
    sfx.playPop();
    const currentQ = questions[currentQuestionIndex];
    const currentW = currentQ?.words[currentWordIndex];
    if (!currentW) return;

    const newPlaced = [...placedLetters, { letter: item.letter, originalIndex: item.id }];
    setPlacedLetters(newPlaced);
    setAvailableLetters((prev) => prev.filter((l) => l.id !== item.id));

    // Si toutes les lettres sont placées, vérification
    if (newPlaced.length === currentW.word.length) {
      const spelledWord = newPlaced.map((p) => p.letter).join('');
      if (spelledWord.toUpperCase() === currentW.word.toUpperCase()) {
        sfx.playCorrect();
        setCombo((c) => c + 1);
        setWordSuccessAnim(true);
        if (speak) speak(currentW.word);

        safeTimeout(() => {
          // Si on est au dernier mot de la question (12 mots par question)
          if (currentWordIndex >= 11) {
            onSuccess(); // Gagne 10 XP
            // Si c'est la dernière question du niveau
            if (currentQuestionIndex >= questions.length - 1) {
              setIsLevelFinished(true);
            } else {
              setCurrentQuestionIndex((q) => q + 1);
              setCurrentWordIndex(0);
              const nextTime = selectedLevelKey ? WORD_SCRAMBLE_LEVELS[selectedLevelKey].timePerQuestionLimited : 120;
              setTimeLeft(nextTime);
            }
          } else {
            setCurrentWordIndex((w) => w + 1);
          }
        }, 650);
      } else {
        sfx.playWrong();
        onError();
      }
    }
  };

  // Retirer une lettre déjà placée pour la renvoyer aux lettres disponibles
  const handleRemovePlacedLetter = (indexToRemove: number) => {
    sfx.playPop();
    const target = placedLetters[indexToRemove];
    if (!target) return;

    setPlacedLetters((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setAvailableLetters((prev) => [...prev, { letter: target.letter, id: target.originalIndex }].sort((a, b) => a.id - b.id));
  };

  // Réinitialiser le mot en cours
  const handleResetCurrentWord = () => {
    sfx.playPop();
    const currentQ = questions[currentQuestionIndex];
    const currentW = currentQ?.words[currentWordIndex];
    if (currentW) {
      setupWord(currentW);
    }
  };

  // Indice gratuit : place automatiquement la première lettre manquante
  const handleGiveHint = () => {
    sfx.playPop();
    const currentQ = questions[currentQuestionIndex];
    const currentW = currentQ?.words[currentWordIndex];
    if (!currentW) return;

    const neededLetter = currentW.word[placedLetters.length];
    if (!neededLetter) return;

    const matchingAvail = availableLetters.find((a) => a.letter.toUpperCase() === neededLetter.toUpperCase());
    if (matchingAvail) {
      handlePickLetter(matchingAvail);
    }
  };

  // Formater le temps écoulé (ex: 02:45)
  const formatElapsedTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // 1. ÉCRAN DE SÉLECTION DU NIVEAU
  if (!selectedLevelKey) {
    return (
      <div className="space-y-6 text-slate-100">
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black border border-[#f2ca50] text-[#f2ca50] text-xs font-mono font-bold uppercase tracking-widest shadow-md shadow-black">
            <span className="material-symbols-outlined text-sm">extension</span>
            Système de Niveaux • 12 Mots par Question
          </div>
          <h3 className="text-2xl sm:text-3xl font-serif font-black text-white">
            Word Scramble — Anagrammes en Folie
          </h3>
          <p className="text-xs text-zinc-300 max-w-lg mx-auto font-sans leading-relaxed">
            Reconstituez les mots anglais avec des lettres à fort contraste en <strong className="text-[#f2ca50] font-mono">orange (#f2ca50)</strong> sur fond sombre. Sélectionnez votre niveau avec nos boutons professionnels noirs.
          </p>
        </div>

        {/* Sélecteur de mode de temps — Boutons noirs professionnels */}
        <div className="flex items-center justify-center gap-2.5 p-1.5 rounded-2xl bg-black border-2 border-zinc-800 max-w-md mx-auto shadow-xl shadow-black/80">
          <button
            type="button"
            onClick={() => setTimerMode('limited')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              timerMode === 'limited'
                ? 'bg-black text-[#f2ca50] border-2 border-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                : 'bg-black text-zinc-400 hover:text-white border border-zinc-900 hover:border-zinc-700'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">timer</span>
            <span>Temps Limité (Chrono)</span>
          </button>
          <button
            type="button"
            onClick={() => setTimerMode('elapsed')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              timerMode === 'elapsed'
                ? 'bg-black text-[#f2ca50] border-2 border-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                : 'bg-black text-zinc-400 hover:text-white border border-zinc-900 hover:border-zinc-700'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">schedule</span>
            <span>Temps Écoulé (Sans stress)</span>
          </button>
        </div>

        {/* Grille des 5 Niveaux — Boutons en NOIR professionnel et lisible */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
          {(Object.keys(WORD_SCRAMBLE_LEVELS) as WordScrambleLevelKey[]).map((key) => {
            const lvl = WORD_SCRAMBLE_LEVELS[key];
            const isLocked = playerLevel < lvl.requiredPlayerLevel;

            return (
              <button
                key={key}
                type="button"
                disabled={isLocked}
                onClick={() => {
                  if (!isLocked) startLevel(key);
                }}
                className={`w-full text-left relative rounded-2xl p-5 transition-all border-2 flex flex-col justify-between overflow-hidden shadow-2xl ${
                  isLocked
                    ? 'bg-black/90 border-zinc-900 opacity-60 cursor-not-allowed filter grayscale'
                    : 'bg-black hover:bg-[#0a0a0c] border-zinc-800 hover:border-[#f2ca50] hover:scale-[1.01] cursor-pointer group shadow-black'
                }`}
              >
                {/* Overlay cadenas si verrouillé */}
                {isLocked && (
                  <div className="absolute inset-0 bg-black/90 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center p-3 text-center">
                    <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300 mb-2 shadow">
                      <span className="material-symbols-outlined text-xl">lock</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-zinc-200">
                      Niveau {lvl.requiredPlayerLevel} requis
                    </span>
                    <span className="text-[10px] text-[#f2ca50] mt-1 font-semibold">
                      Atteindre niveau {lvl.requiredPlayerLevel} pour débloquer
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border border-[#f2ca50]/50 bg-black text-[#f2ca50] shadow-sm">
                      {lvl.label}
                    </span>
                    <span className="text-xs font-mono text-[#f2ca50] font-bold">
                      +{lvl.xpReward} XP
                    </span>
                  </div>

                  <h4 className="font-serif font-black text-lg text-white group-hover:text-[#f2ca50] transition-colors">
                    {lvl.questionsCount} Questions • 12 Mots
                  </h4>
                  <p className="text-xs text-zinc-300 mt-1.5 font-sans leading-relaxed">
                    {lvl.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-800 flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-400">Total : {lvl.questionsCount * 12} mots</span>
                  <div className="px-3 py-1 rounded-xl bg-black border border-[#f2ca50] text-[#f2ca50] group-hover:bg-[#f2ca50] group-hover:text-black font-bold flex items-center gap-1 transition-all shadow-sm">
                    <span>Jouer</span>
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. ÉCRAN DE VICTOIRE DU NIVEAU
  if (isLevelFinished) {
    const config = WORD_SCRAMBLE_LEVELS[selectedLevelKey];
    return (
      <div className="text-center p-8 rounded-2xl bg-black border-2 border-[#f2ca50] shadow-2xl space-y-5 animate-fadeIn max-w-xl mx-auto">
        <div className="w-20 h-20 mx-auto rounded-full bg-black border-2 border-[#f2ca50] p-1 flex items-center justify-center shadow-xl shadow-[#f2ca50]/30 animate-bounce">
          <span className="text-4xl">👑</span>
        </div>
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-[#f2ca50] font-bold">
            Palier Réussi avec Brio !
          </span>
          <h3 className="text-2xl sm:text-3xl font-serif font-black text-white mt-1">
            Niveau {config.label} Terminé
          </h3>
          <p className="text-sm text-zinc-300 mt-2">
            Vous avez déchiffré l'intégralité des <strong>{config.questionsCount} questions</strong> (soit {config.questionsCount * 12} mots au total) !
          </p>
        </div>

        <div className="p-3 bg-black rounded-xl border border-zinc-800 inline-flex items-center gap-4 text-xs font-mono">
          <span className="text-[#f2ca50]">🔥 Combo Max : {combo}</span>
          <span className="text-white">⏱️ {timerMode === 'limited' ? 'Sous Chrono' : `Temps : ${formatElapsedTime(elapsedTime)}`}</span>
          <span className="text-emerald-400 font-bold">+{config.xpReward} XP</span>
        </div>

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="px-5 py-2.5 rounded-xl bg-black hover:bg-[#f2ca50] text-[#f2ca50] hover:text-black border-2 border-[#f2ca50] font-bold text-xs uppercase tracking-wider shadow-lg shadow-[#f2ca50]/20 transition-all active:scale-95 cursor-pointer"
          >
            Choisir un autre niveau
          </button>
          <button
            type="button"
            onClick={() => startLevel(selectedLevelKey)}
            className="px-4 py-2.5 rounded-xl bg-black hover:bg-zinc-900 text-white hover:text-[#f2ca50] border-2 border-zinc-700 hover:border-[#f2ca50] font-semibold text-xs transition-all active:scale-95 cursor-pointer"
          >
            Rejouer ce niveau
          </button>
        </div>
      </div>
    );
  }

  // 3. ÉCRAN DE JEU EN COURS
  const currentQ = questions[currentQuestionIndex];
  const currentW = currentQ?.words[currentWordIndex];
  const config = WORD_SCRAMBLE_LEVELS[selectedLevelKey];

  if (!currentQ || !currentW) {
    return <div className="text-center p-8 text-zinc-400">Chargement de la question...</div>;
  }

  const targetChars = currentW.word.split('');

  return (
    <div className="space-y-6 max-w-2xl mx-auto text-center select-none">
      {/* Barre d'en-tête de manche */}
      <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-black border-2 border-zinc-800 text-xs font-mono shadow-lg">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="p-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 hover:border-[#f2ca50] text-[#f2ca50] transition-colors cursor-pointer"
            title="Revenir au choix des niveaux"
          >
            <span className="material-symbols-outlined text-sm">arrow_back</span>
          </button>
          <span className="font-bold text-[#f2ca50]">
            Question {currentQuestionIndex + 1} / {config.questionsCount}
          </span>
          <span className="text-zinc-600">•</span>
          <span className="text-zinc-300 font-semibold">
            Mot {currentWordIndex + 1} / 12
          </span>
        </div>

        {/* Chronomètre haute précision */}
        <div className="flex items-center gap-2">
          {timerMode === 'limited' ? (
            <div className={`flex items-center gap-1 px-3 py-1 rounded-full font-mono font-bold ${
              timeLeft <= 10
                ? 'bg-rose-950 text-rose-300 border-2 border-rose-500 animate-pulse'
                : 'bg-black text-[#f2ca50] border-2 border-[#f2ca50]'
            }`}>
              <span className="material-symbols-outlined text-xs">timer</span>
              <span>{timeLeft}s</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-black text-[#f2ca50] border-2 border-[#f2ca50] font-mono font-bold">
              <span className="material-symbols-outlined text-xs">schedule</span>
              <span>{formatElapsedTime(elapsedTime)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Barre de progression des 12 mots de la question */}
      <div className="w-full bg-black h-2.5 rounded-full overflow-hidden border border-zinc-800">
        <div
          className="h-full bg-[#f2ca50] transition-all duration-300 shadow-[0_0_10px_#f2ca50]"
          style={{ width: `${((currentWordIndex) / 12) * 100}%` }}
        />
      </div>

      {/* Cartel Indice & Traduction avec Contraste Optimal Fond Sombre / Texte Net */}
      <div className="relative p-5 rounded-2xl bg-black border-2 border-[#f2ca50]/70 shadow-2xl text-left">
        <div className="flex items-center justify-between mb-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-black border border-[#f2ca50] text-[#f2ca50] text-[11px] font-mono font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-[13px]">lightbulb</span>
            Indice • {currentW.category || 'Vocabulaire'}
          </span>
          {speak && (
            <button
              type="button"
              onClick={() => speak(currentW.word)}
              className="p-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-[#f2ca50] text-[#f2ca50] transition-colors cursor-pointer"
              title="Écouter la prononciation anglaise"
            >
              <span className="material-symbols-outlined text-base">volume_up</span>
            </button>
          )}
        </div>

        <p className="font-serif font-bold text-base sm:text-lg text-white leading-snug">
          {currentW.clue}
        </p>

        <div className="mt-3 pt-2.5 border-t border-zinc-800 flex items-center justify-between text-xs">
          <span className="text-zinc-300 font-sans">
            Sens en français : <strong className="text-[#f2ca50] font-mono font-bold text-base ml-1">{currentW.translation}</strong>
          </span>
          <span className="text-[11px] font-mono text-zinc-400">
            {targetChars.length} lettres
          </span>
        </div>
      </div>

      {/* CASES CIBLES (Slots) — LETTRES EN ORANGE (#f2ca50) SUR FOND SOMBRE */}
      <div className="space-y-2">
        <div className="text-[11px] text-zinc-400 font-sans">
          Cliquez sur les lettres disponibles • Cliquez sur une lettre pour la retirer :
        </div>

        <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap min-h-[64px] p-3 bg-black rounded-2xl border-2 border-zinc-800 shadow-xl">
          {targetChars.map((_, idx) => {
            const placed = placedLetters[idx];

            return (
              <button
                key={idx}
                type="button"
                disabled={!placed}
                onClick={() => handleRemovePlacedLetter(idx)}
                className={`w-12 h-15 sm:w-14 sm:h-17 rounded-xl flex flex-col items-center justify-center transition-all ${
                  placed
                    ? 'bg-black border-2 border-[#f2ca50] text-[#f2ca50] font-mono font-black text-2xl sm:text-3xl shadow-lg shadow-[#f2ca50]/25 hover:border-amber-300 hover:scale-105 cursor-pointer active:scale-95'
                    : 'bg-[#050508] border-2 border-dashed border-[#f2ca50]/40 text-[#f2ca50]/40 font-mono text-xs'
                }`}
                title={placed ? 'Cliquer pour retirer cette lettre' : `Emplacement ${idx + 1}`}
              >
                {placed ? (
                  <span>{placed.letter}</span>
                ) : (
                  <span className="text-[10px] text-zinc-600 font-mono">{idx + 1}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* LETTRES DISPONIBLES — LETTRES EN ORANGE (#f2ca50) SUR FOND SOMBRE */}
      <div className="space-y-2">
        <div className="text-xs text-[#f2ca50] font-mono uppercase tracking-wider font-bold">
          Lettres Disponibles :
        </div>

        <div className="flex items-center justify-center gap-2.5 sm:gap-3.5 flex-wrap p-4 rounded-2xl bg-black border-2 border-zinc-800 shadow-xl">
          {availableLetters.length > 0 ? (
            availableLetters.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePickLetter(item)}
                className="w-12 h-14 sm:w-14 sm:h-16 rounded-xl bg-black hover:bg-zinc-900 border-2 border-[#f2ca50] text-[#f2ca50] hover:text-[#ffe088] font-mono font-black text-2xl sm:text-3xl shadow-lg shadow-[#f2ca50]/15 hover:shadow-[#f2ca50]/30 transition-all active:scale-90 cursor-pointer flex items-center justify-center"
              >
                {item.letter}
              </button>
            ))
          ) : (
            <span className="text-xs text-emerald-400 font-mono font-bold animate-pulse py-2">
              Toutes les lettres sont placées...
            </span>
          )}
        </div>
      </div>

      {/* Boutons d'aide et réinitialisation — Boutons noirs professionnels */}
      <div className="flex items-center justify-center gap-4 pt-1 text-xs">
        <button
          type="button"
          onClick={handleGiveHint}
          disabled={placedLetters.length >= targetChars.length}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-zinc-900 border-2 border-[#f2ca50] text-[#f2ca50] font-bold transition-all active:scale-95 disabled:opacity-40 cursor-pointer shadow-md shadow-black"
        >
          <span className="material-symbols-outlined text-[16px]">tips_and_updates</span>
          <span>Indice (+1 lettre)</span>
        </button>

        <button
          type="button"
          onClick={handleResetCurrentWord}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-zinc-900 border-2 border-zinc-700 hover:border-zinc-500 text-zinc-300 hover:text-white font-bold transition-all active:scale-95 cursor-pointer shadow-md shadow-black"
        >
          <span className="material-symbols-outlined text-[16px]">restart_alt</span>
          <span>Effacer et recommencer</span>
        </button>
      </div>

      {/* Animation flash de succès pour le mot validé */}
      {wordSuccessAnim && (
        <div className="p-3 rounded-xl bg-black border-2 border-emerald-500 text-emerald-400 font-bold text-xs font-mono animate-fadeIn flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40">
          <span>✨</span>
          <span>Mot validé avec succès ! Mot suivant...</span>
        </div>
      )}
    </div>
  );
};

// Les moteurs #3 (WordSearchGame) et #21 (SpeedMentalMathGame) sont importés depuis ./ArcadeMiniGameEngines.

// 4. VERB MASTER (Mini-Jeu n°4 - Association Verbes Éclair • 3 Niveaux • 12 Mots par question)
interface VerbMasterGameProps {
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
  playerLevel: number;
}

const VerbMasterGame: React.FC<VerbMasterGameProps> = ({ onSuccess, onError, speak, playerLevel }) => {
  // Mode : choix du niveau ou jeu en cours
  const [selectedLevelKey, setSelectedLevelKey] = useState<VerbMasterLevelKey | null>(null);
  const [timerMode, setTimerMode] = useState<'limited' | 'elapsed'>('limited');

  // Reprise de session active au refresh
  const [savedSession, setSavedSession] = useState<any | null>(() => {
    const s = getStoredActiveGameSession();
    return s && s.gameId === 'verb-master' ? s : null;
  });

  // Questions du niveau actif (chaque question = 12 MOTS, soit 6 paires verbe/traduction)
  const [questions, setQuestions] = useState<VerbMasterQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  // Colonnes mélangées (6 verbes anglais à gauche 🇬🇧 + 6 traductions françaises à droite 🇫🇷 = 12 MOTS)
  const [shuffledEn, setShuffledEn] = useState<VerbMasterVerb[]>([]);
  const [shuffledFr, setShuffledFr] = useState<VerbMasterVerb[]>([]);

  // Sélections et appariements
  const [selectedEn, setSelectedEn] = useState<string | null>(null);
  const [selectedFr, setSelectedFr] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrongPair, setWrongPair] = useState<{ en: string; fr: string } | null>(null);
  const [activeVerbInfo, setActiveVerbInfo] = useState<VerbMasterVerb | null>(null);

  // Progression & Chronométrage
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [bonusScore, setBonusScore] = useState(0);
  const [isLevelFinished, setIsLevelFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [pairSuccessAnim, setPairSuccessAnim] = useState<string | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const safeTimeout = useSafeTimeouts();

  // Démarrer un niveau (tirage aléatoire non-répétitif)
  const startLevel = (levelKey: VerbMasterLevelKey) => {
    sfx.playPop();
    const config = VERB_MASTER_LEVELS[levelKey];
    const generated = generateVerbMasterQuestions(levelKey);

    setSelectedLevelKey(levelKey);
    setQuestions(generated);
    setCurrentQuestionIndex(0);
    setMatched([]);
    setSelectedEn(null);
    setSelectedFr(null);
    setWrongPair(null);
    setActiveVerbInfo(null);
    setBonusScore(0);
    setCombo(0);
    setMaxCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerQuestionLimited);
    setElapsedTime(0);

    saveActiveGameSession({
      gameId: 'verb-master',
      gameTitle: 'Verb Master',
      levelKey,
      questionIndex: 0,
      totalQuestions: generated.length,
      bonusScore: 0,
      timestamp: new Date().toISOString()
    });
  };

  // Reprendre la session sauvegardée
  const resumeSavedSession = () => {
    if (!savedSession) return;
    sfx.playPop();
    const levelKey = (savedSession.levelKey || 'debutant') as VerbMasterLevelKey;
    const config = VERB_MASTER_LEVELS[levelKey] || VERB_MASTER_LEVELS.debutant;
    const generated = generateVerbMasterQuestions(levelKey);

    setSelectedLevelKey(levelKey);
    setQuestions(generated);
    const targetQ = Math.min(generated.length - 1, Math.max(0, Number(savedSession.questionIndex) || 0));
    setCurrentQuestionIndex(targetQ);
    setBonusScore(Number(savedSession.bonusScore) || 0);
    setCombo(0);
    setMaxCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerQuestionLimited);
    setSavedSession(null);
  };

  // Préparer les 12 mots (6 verbes anglais à gauche, 6 traductions à droite)
  useEffect(() => {
    if (!selectedLevelKey || questions.length === 0 || isLevelFinished) return;

    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;

    const config = VERB_MASTER_LEVELS[selectedLevelKey];
    const pairs = [...currentQ.pairs];
    const enArr = [...pairs].sort(() => Math.random() - 0.5);
    const frArr = [...pairs].sort(() => Math.random() - 0.5);

    setShuffledEn(enArr);
    setShuffledFr(frArr);
    setMatched([]);
    setSelectedEn(null);
    setSelectedFr(null);
    setWrongPair(null);
    setActiveVerbInfo(enArr[0] || null);
    setTimeLeft(config.timePerQuestionLimited);
  }, [selectedLevelKey, questions, currentQuestionIndex, isLevelFinished]);

  // Chronomètre de manche
  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;
    if (matched.length === currentQ.pairs.length) return;

    const interval = setInterval(() => {
      if (timerMode === 'limited') {
        setTimeLeft((prev) => Math.max(0, prev - 1));
      } else {
        setElapsedTime((prev) => prev + 1);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [selectedLevelKey, currentQuestionIndex, matched.length, questions, isLevelFinished, timerMode]);

  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished || timerMode !== 'limited') return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ || matched.length === currentQ.pairs.length) return;
    if (timeLeft === 0) {
      sfx.playWrong();
      onErrorRef.current();
      const config = VERB_MASTER_LEVELS[selectedLevelKey];
      setTimeLeft(config.timePerQuestionLimited);
    }
  }, [timeLeft, selectedLevelKey, isLevelFinished, timerMode, questions, currentQuestionIndex, matched.length]);

  // Clic sur un verbe anglais (gauche)
  const handleEnClick = (verb: VerbMasterVerb) => {
    sfx.playPop();
    if (speak) speak(`${verb.infinitive}, ${verb.preterite}, ${verb.pastParticiple}`);
    setSelectedEn(verb.infinitive);
    setActiveVerbInfo(verb);
    if (selectedFr) {
      evaluateMatch(verb.infinitive, selectedFr);
    }
  };

  // Clic sur une traduction française (droite)
  const handleFrClick = (frWord: string) => {
    sfx.playPop();
    setSelectedFr(frWord);
    if (selectedEn) {
      evaluateMatch(selectedEn, frWord);
    }
  };

  // Évaluation de l'association anglais <-> français
  const evaluateMatch = (enInf: string, fr: string) => {
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;

    const targetPair = currentQ.pairs.find((p) => p.infinitive.toUpperCase() === enInf.toUpperCase());
    const isCorrect = targetPair && targetPair.translation.trim().toLowerCase() === fr.trim().toLowerCase();

    if (isCorrect) {
      sfx.playCorrect();
      setPairSuccessAnim(enInf);
      safeTimeout(() => setPairSuccessAnim(null), 800);

      const newMatched = [...matched, enInf];
      setMatched(newMatched);
      setSelectedEn(null);
      setSelectedFr(null);
      setWrongPair(null);

      const nextCombo = combo + 1;
      setCombo(nextCombo);
      if (nextCombo > maxCombo) setMaxCombo(nextCombo);

      const points = 10 * (nextCombo > 1 ? nextCombo : 1);
      const updatedBonus = bonusScore + points;
      setBonusScore(updatedBonus);

      // Si les 6 paires de la question sont validées (12 mots)
      if (newMatched.length === currentQ.pairs.length) {
        if (currentQuestionIndex + 1 < questions.length) {
          saveActiveGameSession({
            gameId: 'verb-master',
            gameTitle: 'Verb Master',
            levelKey: selectedLevelKey,
            questionIndex: currentQuestionIndex + 1,
            totalQuestions: questions.length,
            bonusScore: updatedBonus,
            timestamp: new Date().toISOString()
          });

          safeTimeout(() => {
            sfx.playWin();
            setCurrentQuestionIndex((prev) => prev + 1);
          }, 600);
        } else {
          // Niveau complété dans son intégralité !
          clearStoredActiveGameSession();
          safeTimeout(() => {
            sfx.playWin();
            setIsLevelFinished(true);
            onSuccess(); // +10 XP
          }, 600);
        }
      }
    } else {
      sfx.playWrong();
      onError(); // -5 XP
      setWrongPair({ en: enInf, fr });
      setCombo(0);
      safeTimeout(() => {
        setSelectedEn(null);
        setSelectedFr(null);
        setWrongPair(null);
      }, 700);
    }
  };

  const formatElapsedTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // 1. ÉCRAN DE SÉLECTION DU NIVEAU (3 Niveaux • Boutons noirs et orange haute lisibilité)
  if (!selectedLevelKey) {
    return (
      <div className="space-y-6 text-slate-100 select-none">
        {/* Bannière de reprise si session trouvée */}
        {savedSession && (
          <div className="p-4 rounded-3xl bg-black border-2 border-emerald-400 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-3 animate-fadeIn">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-black border border-emerald-400 text-emerald-400 flex items-center justify-center font-bold shrink-0">
                <span className="material-symbols-outlined text-2xl">history</span>
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Partie en cours retrouvée
                </span>
                <h5 className="font-serif font-black text-white text-base">
                  Reprendre à la Question {(savedSession.questionIndex || 0) + 1} / {savedSession.totalQuestions || 5}
                </h5>
                <p className="text-xs text-zinc-300">
                  Niveau : <strong className="text-[#f2ca50]">{VERB_MASTER_LEVELS[savedSession.levelKey as VerbMasterLevelKey]?.label || 'Débutant'}</strong> &bull; Score : <strong className="text-emerald-400">+{savedSession.bonusScore || 0} pts</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  clearStoredActiveGameSession();
                  setSavedSession(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-700 text-zinc-400 text-xs font-semibold cursor-pointer"
              >
                Ignorer
              </button>
              <button
                type="button"
                onClick={resumeSavedSession}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-black hover:bg-[#f2ca50] text-[#f2ca50] hover:text-black border-2 border-[#f2ca50] font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95"
              >
                <span>Reprendre ma partie</span>
                <span className="material-symbols-outlined text-sm font-bold">play_arrow</span>
              </button>
            </div>
          </div>
        )}

        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black border border-[#f2ca50] text-[#f2ca50] text-xs font-mono font-bold uppercase tracking-widest shadow-md shadow-black">
            <span className="material-symbols-outlined text-sm">auto_fix_high</span>
            Jeu N°4 • 5 Niveaux • 12 Mots par Question
          </div>
          <h3 className="text-2xl sm:text-3xl font-serif font-black text-white">
            Verb Master — Association Verbes Éclair
          </h3>
          <p className="text-xs text-zinc-300 max-w-lg mx-auto font-sans leading-relaxed">
            Associez chaque verbe anglais à sa traduction française le plus rapidement possible. Lettres en <strong className="text-[#f2ca50] font-mono">orange (#f2ca50)</strong> sur fond sombre pour une lisibilité parfaite.
          </p>
        </div>

        {/* Sélecteur de chronomètre — Boutons noirs professionnels */}
        <div className="flex items-center justify-center gap-2.5 p-1.5 rounded-2xl bg-black border-2 border-zinc-800 max-w-md mx-auto shadow-xl">
          <button
            type="button"
            onClick={() => setTimerMode('limited')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              timerMode === 'limited'
                ? 'bg-black text-[#f2ca50] border-2 border-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                : 'bg-black text-zinc-400 hover:text-white border border-zinc-900'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">timer</span>
            <span>Temps Limité (Chrono)</span>
          </button>
          <button
            type="button"
            onClick={() => setTimerMode('elapsed')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              timerMode === 'elapsed'
                ? 'bg-black text-[#f2ca50] border-2 border-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                : 'bg-black text-zinc-400 hover:text-white border border-zinc-900'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">schedule</span>
            <span>Temps Écoulé (Sans stress)</span>
          </button>
        </div>

        {/* Grille des 5 Niveaux : Débutant, Intermédiaire, Expert, Expert Avancé, Master */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
          {(Object.keys(VERB_MASTER_LEVELS) as VerbMasterLevelKey[]).map((key) => {
            const lvl = VERB_MASTER_LEVELS[key];
            const isLocked = playerLevel < lvl.requiredPlayerLevel;

            return (
              <button
                key={key}
                type="button"
                disabled={isLocked}
                onClick={() => {
                  if (!isLocked) startLevel(key);
                }}
                className={`w-full text-left relative rounded-2xl p-5 transition-all border-2 flex flex-col justify-between overflow-hidden shadow-2xl ${
                  isLocked
                    ? 'bg-black/90 border-zinc-900 opacity-60 cursor-not-allowed filter grayscale'
                    : 'bg-black hover:bg-[#0a0a0c] border-zinc-800 hover:border-[#f2ca50] hover:scale-[1.01] cursor-pointer group shadow-black'
                }`}
              >
                {/* Overlay cadenas si verrouillé */}
                {isLocked && (
                  <div className="absolute inset-0 bg-black/90 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center p-3 text-center">
                    <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300 mb-2 shadow">
                      <span className="material-symbols-outlined text-xl">lock</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-zinc-200">
                      Niveau {lvl.requiredPlayerLevel} requis
                    </span>
                    <span className="text-[10px] text-[#f2ca50] mt-1 font-semibold">
                      Atteindre niveau {lvl.requiredPlayerLevel} pour débloquer
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border border-[#f2ca50]/50 bg-black text-[#f2ca50] shadow-sm">
                      {lvl.label}
                    </span>
                    <span className="text-xs font-mono text-[#f2ca50] font-bold">
                      +{lvl.xpReward} XP
                    </span>
                  </div>

                  <h4 className="font-serif font-black text-lg text-white group-hover:text-[#f2ca50] transition-colors">
                    {lvl.questionsCount} Questions • 12 Mots
                  </h4>
                  <p className="text-xs text-zinc-300 mt-1.5 font-sans leading-relaxed">
                    {lvl.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-800 flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-400">Total : {lvl.questionsCount * 12} mots</span>
                  <div className="px-3 py-1 rounded-xl bg-black border border-[#f2ca50] text-[#f2ca50] group-hover:bg-[#f2ca50] group-hover:text-black font-bold flex items-center gap-1 transition-all shadow-sm">
                    <span>Jouer</span>
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. ÉCRAN DE VICTOIRE DU NIVEAU
  if (isLevelFinished) {
    const config = VERB_MASTER_LEVELS[selectedLevelKey];
    const totalWords = config.questionsCount * 12;

    return (
      <div className="text-center p-8 rounded-2xl bg-black border-2 border-[#f2ca50] shadow-2xl space-y-5 animate-fadeIn max-w-xl mx-auto select-none">
        <div className="w-20 h-20 mx-auto rounded-full bg-black border-2 border-[#f2ca50] p-1 flex items-center justify-center shadow-xl shadow-[#f2ca50]/30 animate-bounce">
          <span className="text-4xl">👑</span>
        </div>
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-[#f2ca50] font-bold">
            Palier Réussi avec Brio !
          </span>
          <h3 className="text-2xl sm:text-3xl font-serif font-black text-white mt-1">
            Niveau {config.label} Terminé
          </h3>
          <p className="text-sm text-zinc-300 mt-2">
            Tu as brillamment associé l'intégralité des <strong>{config.questionsCount} questions</strong> (soit {totalWords} mots au total) !
          </p>
        </div>

        <div className="p-3 bg-black rounded-xl border border-zinc-800 inline-flex items-center gap-4 text-xs font-mono">
          <span className="text-[#f2ca50]">🔥 Combo Max : x{maxCombo}</span>
          <span className="text-white">⏱️ {timerMode === 'limited' ? 'Sous Chrono' : `Temps : ${formatElapsedTime(elapsedTime)}`}</span>
          <span className="text-emerald-400 font-bold">+{config.xpReward} XP</span>
        </div>

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="px-5 py-2.5 rounded-xl bg-black hover:bg-[#f2ca50] text-[#f2ca50] hover:text-black border-2 border-[#f2ca50] font-bold text-xs uppercase tracking-wider shadow-lg shadow-[#f2ca50]/20 transition-all active:scale-95 cursor-pointer"
          >
            Choisir un autre niveau
          </button>
          <button
            type="button"
            onClick={() => startLevel(selectedLevelKey)}
            className="px-4 py-2.5 rounded-xl bg-black hover:bg-zinc-900 text-white hover:text-[#f2ca50] border-2 border-zinc-700 hover:border-[#f2ca50] font-semibold text-xs transition-all active:scale-95 cursor-pointer"
          >
            Rejouer ce niveau
          </button>
        </div>
      </div>
    );
  }

  // 3. ÉCRAN DE JEU EN COURS (Association de 12 mots : 6 verbes anglais 🇬🇧 à gauche + 6 traductions 🇫🇷 à droite)
  const currentQ = questions[currentQuestionIndex];
  const config = VERB_MASTER_LEVELS[selectedLevelKey];

  if (!currentQ) {
    return <div className="text-center p-8 text-zinc-400">Chargement de la question...</div>;
  }

  return (
    <div className="space-y-5 max-w-2xl mx-auto text-center select-none">
      {/* Barre d'en-tête de manche */}
      <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-black border-2 border-zinc-800 text-xs font-mono shadow-lg">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="p-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 hover:border-[#f2ca50] text-[#f2ca50] transition-colors cursor-pointer"
            title="Revenir au choix des niveaux"
          >
            <span className="material-symbols-outlined text-sm">arrow_back</span>
          </button>
          <span className="font-bold text-[#f2ca50]">
            Question {currentQuestionIndex + 1} / {config.questionsCount}
          </span>
          <span className="text-zinc-600">•</span>
          <span className="text-zinc-300 font-semibold">
            Paires {matched.length} / 6 (12 mots)
          </span>
        </div>

        {/* Chronomètre & Combo */}
        <div className="flex items-center gap-2">
          {combo > 1 && (
            <span className="px-2 py-0.5 rounded-lg bg-black text-[#f2ca50] border border-[#f2ca50] font-bold text-xs animate-bounce">
              🔥 x{combo}
            </span>
          )}

          {timerMode === 'limited' ? (
            <div className={`flex items-center gap-1 px-3 py-1 rounded-full font-mono font-bold ${
              timeLeft <= 10
                ? 'bg-rose-950 text-rose-300 border-2 border-rose-500 animate-pulse'
                : 'bg-black text-[#f2ca50] border-2 border-[#f2ca50]'
            }`}>
              <span className="material-symbols-outlined text-xs">timer</span>
              <span>{timeLeft}s</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-black text-[#f2ca50] border-2 border-[#f2ca50] font-mono font-bold">
              <span className="material-symbols-outlined text-xs">schedule</span>
              <span>{formatElapsedTime(elapsedTime)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Barre de progression des 6 paires de la question */}
      <div className="w-full bg-black h-2.5 rounded-full overflow-hidden border border-zinc-800">
        <div
          className="h-full bg-[#f2ca50] transition-all duration-300 shadow-[0_0_10px_#f2ca50]"
          style={{ width: `${(matched.length / 6) * 100}%` }}
        />
      </div>

      {/* Cartel Trio de Conjugaison (Infinitif • Prétérit • Participe Passé) — Haute Lisibilité */}
      <div className="p-4 rounded-2xl bg-black border-2 border-[#f2ca50]/70 shadow-2xl text-left">
        <div className="flex items-center justify-between mb-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-black border border-[#f2ca50] text-[#f2ca50] text-[11px] font-mono font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-[13px]">school</span>
            Formes du Verbe Actif
          </span>
          {activeVerbInfo && speak && (
            <button
              type="button"
              onClick={() => speak(`${activeVerbInfo.infinitive}, ${activeVerbInfo.preterite}, ${activeVerbInfo.pastParticiple}`)}
              className="p-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-[#f2ca50] text-[#f2ca50] transition-colors cursor-pointer"
              title="Écouter les 3 formes verbales en anglais"
            >
              <span className="material-symbols-outlined text-base">volume_up</span>
            </button>
          )}
        </div>

        {activeVerbInfo ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center py-1">
            <div className="p-2.5 rounded-xl bg-black border-2 border-[#f2ca50] shadow-md">
              <span className="text-[10px] text-zinc-300 font-mono font-bold uppercase block mb-0.5">1. Infinitif</span>
              <strong className="text-xl font-mono font-black text-[#f2ca50] tracking-wide">
                {activeVerbInfo.infinitive}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-black border-2 border-amber-400 shadow-md">
              <span className="text-[10px] text-zinc-300 font-mono font-bold uppercase block mb-0.5">2. Prétérit</span>
              <strong className="text-xl font-mono font-black text-amber-300 tracking-wide">
                {activeVerbInfo.preterite}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-black border-2 border-emerald-400 shadow-md">
              <span className="text-[10px] text-zinc-300 font-mono font-bold uppercase block mb-0.5">3. Participe Passé</span>
              <strong className="text-xl font-mono font-black text-emerald-300 tracking-wide">
                {activeVerbInfo.pastParticiple}
              </strong>
            </div>
          </div>
        ) : (
          <div className="py-2.5 text-center text-xs text-zinc-300 font-medium">
            Cliquez sur un verbe anglais pour afficher ses 3 formes complètes.
          </div>
        )}
      </div>

      {/* Grille des 12 MOTS : 6 verbes anglais à gauche 🇬🇧 + 6 traductions à droite 🇫🇷 */}
      <div className="space-y-2">
        <div className="text-xs font-mono uppercase tracking-wider text-[#f2ca50] font-bold text-left flex items-center justify-between">
          <span>Associez chaque verbe anglais à son équivalent français :</span>
          <span className="text-zinc-300 text-[11px] font-bold">{matched.length}/6 paires (12 mots)</span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 p-3.5 bg-black rounded-2xl border-2 border-zinc-800 shadow-2xl">
          {/* Colonne Gauche : 6 Verbes Anglais (🇬🇧) — LETTRES ORANGE #f2ca50 SUR FOND NOIR */}
          <div className="space-y-2">
            <span className="text-[11px] font-mono font-bold text-[#f2ca50] uppercase tracking-widest block text-left">
              🇬🇧 Verbes Anglais
            </span>

            {shuffledEn.map((verb) => {
              const isMatched = matched.includes(verb.infinitive);
              const isSelected = selectedEn === verb.infinitive;
              const isWrong = wrongPair && wrongPair.en === verb.infinitive;

              return (
                <button
                  key={verb.infinitive}
                  type="button"
                  disabled={isMatched}
                  onClick={() => handleEnClick(verb)}
                  className={`w-full py-3.5 px-3 rounded-xl transition-all border-2 text-left flex items-center justify-between font-mono font-black text-base sm:text-lg cursor-pointer ${
                    isMatched
                      ? 'bg-[#064e3b] border-2 border-[#34d399] text-[#34d399] opacity-80 cursor-default shadow-sm'
                      : isWrong
                      ? 'bg-[#7f1d1d] border-2 border-[#ef4444] text-[#ffffff] animate-shake'
                      : isSelected
                      ? 'bg-[#f2ca50] border-2 border-white text-black ring-4 ring-[#ffe088]/80 shadow-[0_0_20px_rgba(242,202,80,0.8)] scale-[1.03]'
                      : 'bg-black hover:bg-zinc-900 border-2 border-[#f2ca50] text-[#f2ca50] hover:text-[#ffe088] shadow-md shadow-black'
                  }`}
                >
                  <span className="truncate">{verb.infinitive}</span>
                  {isMatched ? (
                    <span className="material-symbols-outlined text-base text-[#34d399]">check_circle</span>
                  ) : (
                    <span className="material-symbols-outlined text-xs text-[#f2ca50]/80">touch_app</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Colonne Droite : 6 Traductions Françaises (🇫🇷) — LETTRES CYAN #38bdf8 SUR FOND SOMBRE */}
          <div className="space-y-2">
            <span className="text-[11px] font-mono font-bold text-[#38bdf8] uppercase tracking-widest block text-left">
              🇫🇷 Traductions Françaises
            </span>

            {shuffledFr.map((verb) => {
              const isMatched = matched.includes(verb.infinitive);
              const isSelected = selectedFr === verb.translation;
              const isWrong = wrongPair && wrongPair.fr === verb.translation;

              return (
                <button
                  key={verb.infinitive}
                  type="button"
                  disabled={isMatched}
                  onClick={() => handleFrClick(verb.translation)}
                  className={`w-full py-3.5 px-3 rounded-xl transition-all border-2 text-left flex items-center justify-between font-bold text-sm sm:text-base cursor-pointer ${
                    isMatched
                      ? 'bg-[#064e3b] border-2 border-[#34d399] text-[#34d399] opacity-80 cursor-default shadow-sm'
                      : isWrong
                      ? 'bg-[#7f1d1d] border-2 border-[#ef4444] text-[#ffffff] animate-shake'
                      : isSelected
                      ? 'bg-[#38bdf8] border-2 border-white text-black ring-4 ring-[#38bdf8]/80 shadow-[0_0_20px_rgba(56,189,248,0.8)] scale-[1.03]'
                      : 'bg-[#081226] hover:bg-[#0f1f3d] border-2 border-[#38bdf8] text-[#38bdf8] hover:text-white shadow-md shadow-black'
                  }`}
                >
                  <span className="truncate">{verb.translation}</span>
                  {isMatched && (
                    <span className="material-symbols-outlined text-base text-[#34d399]">check_circle</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Animation flash de succès pour la paire validée */}
      {pairSuccessAnim && (
        <div className="p-2.5 rounded-xl bg-black border-2 border-emerald-500 text-emerald-400 font-bold text-xs font-mono animate-fadeIn flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40">
          <span>✨</span>
          <span>Paire validée : {pairSuccessAnim} ! Mot suivant...</span>
        </div>
      )}
    </div>
  );
};

// 5. ASTRO HANGMAN (Pendu Cosmique • 5 Niveaux • 12 Mots par Question)
interface AstroHangmanGameProps {
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
  playerLevel: number;
}

const AstroHangmanGame: React.FC<AstroHangmanGameProps> = ({ onSuccess, onError, speak, playerLevel }) => {
  // Sélection du niveau et mode de chronomètre
  const [selectedLevelKey, setSelectedLevelKey] = useState<AstroHangmanLevelKey | null>(null);
  const [timerMode, setTimerMode] = useState<'limited' | 'elapsed'>('limited');

  // Reprise de session active en cas de rafraîchissement
  const [savedSession, setSavedSession] = useState<any | null>(() => {
    const s = getStoredActiveGameSession();
    return s && s.gameId === 'astro-hangman' ? s : null;
  });

  // Questions du niveau actif (Chaque question = 12 MOTS)
  const [questions, setQuestions] = useState<AstroHangmanQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [currentWordIndex, setCurrentWordIndex] = useState(0); // 0 à 11

  // État du mot en cours
  const [guessedLetters, setGuessedLetters] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState(0); // Maximum 6 erreurs permises par mot
  const maxMistakes = 6;
  const [wordSuccessAnim, setWordSuccessAnim] = useState(false);
  const [wordFailedAnim, setWordFailedAnim] = useState(false);

  // Progression & Chronomètre
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [bonusScore, setBonusScore] = useState(0);
  const [isLevelFinished, setIsLevelFinished] = useState(false);
  const [timeLeft, setTimeLeft] = useState(55);
  const [elapsedTime, setElapsedTime] = useState(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const safeTimeout = useSafeTimeouts();

  // Clavier virtuel (A-Z)
  const keyboard = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  // Démarrer un niveau (génération aléatoire non-répétitive)
  const startLevel = (levelKey: AstroHangmanLevelKey) => {
    sfx.playPop();
    const config = ASTRO_HANGMAN_LEVELS[levelKey];
    const generated = generateAstroHangmanQuestions(levelKey);

    setSelectedLevelKey(levelKey);
    setQuestions(generated);
    setCurrentQuestionIndex(0);
    setCurrentWordIndex(0);
    setGuessedLetters([]);
    setMistakes(0);
    setBonusScore(0);
    setCombo(0);
    setMaxCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerWordLimited);
    setElapsedTime(0);
    setWordSuccessAnim(false);
    setWordFailedAnim(false);

    saveActiveGameSession({
      gameId: 'astro-hangman',
      gameTitle: 'Astro Hangman',
      levelKey,
      questionIndex: 0,
      totalQuestions: generated.length,
      bonusScore: 0,
      timestamp: new Date().toISOString()
    });
  };

  // Reprendre une partie sauvegardée
  const resumeSavedSession = () => {
    if (!savedSession) return;
    sfx.playPop();
    const levelKey = (savedSession.levelKey || 'debutant') as AstroHangmanLevelKey;
    const config = ASTRO_HANGMAN_LEVELS[levelKey] || ASTRO_HANGMAN_LEVELS.debutant;
    const generated = generateAstroHangmanQuestions(levelKey);

    setSelectedLevelKey(levelKey);
    setQuestions(generated);
    const targetQ = Math.min(generated.length - 1, Math.max(0, Number(savedSession.questionIndex) || 0));
    setCurrentQuestionIndex(targetQ);
    setCurrentWordIndex(0);
    setGuessedLetters([]);
    setMistakes(0);
    setBonusScore(Number(savedSession.bonusScore) || 0);
    setCombo(0);
    setMaxCombo(0);
    setIsLevelFinished(false);
    setTimeLeft(config.timePerWordLimited);
    setSavedSession(null);
  };

  // Configuration du mot courant lors des changements d'index
  useEffect(() => {
    if (!selectedLevelKey || questions.length === 0 || isLevelFinished) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;
    const currentW = currentQ.words[currentWordIndex];
    if (!currentW) return;

    setGuessedLetters([]);
    setMistakes(0);
    setWordSuccessAnim(false);
    setWordFailedAnim(false);
    const config = ASTRO_HANGMAN_LEVELS[selectedLevelKey];
    setTimeLeft(config.timePerWordLimited);
  }, [selectedLevelKey, questions, currentQuestionIndex, currentWordIndex, isLevelFinished]);

  // Chronomètre de mot
  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished || wordSuccessAnim || wordFailedAnim) return;

    const interval = setInterval(() => {
      if (timerMode === 'limited') {
        setTimeLeft((prev) => Math.max(0, prev - 1));
      } else {
        setElapsedTime((prev) => prev + 1);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [selectedLevelKey, timerMode, isLevelFinished, wordSuccessAnim, wordFailedAnim, currentQuestionIndex, currentWordIndex]);

  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished || wordSuccessAnim || wordFailedAnim || timerMode !== 'limited') return;
    if (timeLeft === 0) {
      sfx.playWrong();
      onErrorRef.current();
      handleWordFailed();
      setTimeLeft(ASTRO_HANGMAN_LEVELS[selectedLevelKey].timePerWordLimited);
    }
  }, [timeLeft, selectedLevelKey, isLevelFinished, wordSuccessAnim, wordFailedAnim, timerMode]);

  // Échec d'un mot (oxygène épuisé ou temps écoulé)
  const handleWordFailed = () => {
    const currentQ = questions[currentQuestionIndex];
    const currentW = currentQ?.words[currentWordIndex];
    if (!currentW) return;

    setWordFailedAnim(true);
    setCombo(0);
    if (speak) speak(currentW.word);

    safeTimeout(() => {
      moveToNextWord();
    }, 1200);
  };

  // Passage au mot suivant ou à la question suivante (12 mots par question)
  const moveToNextWord = () => {
    const config = ASTRO_HANGMAN_LEVELS[selectedLevelKey || 'debutant'];
    // Si c'est le 12e mot de la question (index 11)
    if (currentWordIndex >= 11) {
      onSuccess(); // Gagne 10 XP pour la question validée
      // Si c'est la dernière question du niveau
      if (currentQuestionIndex >= questions.length - 1) {
        clearStoredActiveGameSession();
        setIsLevelFinished(true);
      } else {
        const nextQ = currentQuestionIndex + 1;
        setCurrentQuestionIndex(nextQ);
        setCurrentWordIndex(0);
        saveActiveGameSession({
          gameId: 'astro-hangman',
          gameTitle: 'Astro Hangman',
          levelKey: selectedLevelKey,
          questionIndex: nextQ,
          totalQuestions: questions.length,
          bonusScore,
          timestamp: new Date().toISOString()
        });
      }
    } else {
      setCurrentWordIndex((w) => w + 1);
    }
  };

  // Proposition d'une lettre (via clic souris ou touche clavier)
  const handleGuess = (letter: string) => {
    const char = letter.toUpperCase();
    if (guessedLetters.includes(char) || wordSuccessAnim || wordFailedAnim) return;

    sfx.playPop();
    const currentQ = questions[currentQuestionIndex];
    const currentW = currentQ?.words[currentWordIndex];
    if (!currentW) return;

    const targetClean = currentW.word.toUpperCase().replace(/[^A-Z]/g, '');
    const nextGuessed = [...guessedLetters, char];
    setGuessedLetters(nextGuessed);

    if (targetClean.includes(char)) {
      // Lettre présente
      sfx.playCorrect();
      // Vérifier si toutes les lettres uniques ont été trouvées
      const isComplete = targetClean.split('').every((l) => nextGuessed.includes(l));
      if (isComplete) {
        sfx.playWin();
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        if (nextCombo > maxCombo) setMaxCombo(nextCombo);
        setBonusScore((b) => b + 15 * nextCombo);
        setWordSuccessAnim(true);

        if (speak) speak(currentW.word);

        safeTimeout(() => {
          moveToNextWord();
        }, 800);
      }
    } else {
      // Lettre absente : perte d'une unité d'oxygène
      sfx.playWrong();
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);

      if (nextMistakes >= maxMistakes) {
        onError(); // Perte d'un cœur
        handleWordFailed();
      }
    }
  };

  // Gestion du clavier physique (Touches A-Z)
  useEffect(() => {
    if (!selectedLevelKey || isLevelFinished) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toUpperCase();
      if (/^[A-Z]$/.test(key)) {
        handleGuess(key);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedLevelKey, guessedLetters, isLevelFinished, wordSuccessAnim, wordFailedAnim, currentQuestionIndex, currentWordIndex]);

  // Indice cosmique : révèle la première lettre non trouvée
  const handleHint = () => {
    sfx.playPop();
    const currentQ = questions[currentQuestionIndex];
    const currentW = currentQ?.words[currentWordIndex];
    if (!currentW) return;

    const unrevealed = currentW.word.toUpperCase().split('').find((l) => /^[A-Z]$/.test(l) && !guessedLetters.includes(l));
    if (unrevealed) {
      handleGuess(unrevealed);
    }
  };

  // Formatage du temps
  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // 1. ÉCRAN DE SÉLECTION DU NIVEAU (5 Niveaux avec boutons professionnels noirs)
  if (!selectedLevelKey) {
    return (
      <div className="space-y-6 text-slate-100 select-none">
        {/* En-tête du jeu */}
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black border border-[#f2ca50] text-[#f2ca50] text-xs font-mono font-bold uppercase tracking-widest shadow-md shadow-black">
            <span className="material-symbols-outlined text-sm">rocket_launch</span>
            Pendu Cosmique • 5 Niveaux • 12 Mots par Question
          </div>
          <h3 className="text-2xl sm:text-3xl font-serif font-black text-white">
            Astro Hangman — Mission Spatiale
          </h3>
          <p className="text-xs text-zinc-300 max-w-lg mx-auto font-sans leading-relaxed">
            Associez chaque mot anglais à sa traduction française. Visualisation ultra-nette avec lettres en <strong className="text-[#f2ca50] font-mono">orange (#f2ca50)</strong> sur fond sombre, sans aucun reflet blanc.
          </p>
        </div>

        {/* Bannière de reprise de session */}
        {savedSession && (
          <div className="p-4 rounded-3xl bg-black border-2 border-emerald-400 text-left flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-black border border-emerald-400 text-emerald-400 flex items-center justify-center font-bold shrink-0">
                <span className="material-symbols-outlined text-2xl">history</span>
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Mission en cours retrouvée
                </span>
                <h5 className="font-serif font-bold text-white text-base">
                  Reprendre à la Question {(savedSession.questionIndex || 0) + 1} / {savedSession.totalQuestions || 5}
                </h5>
                <p className="text-xs text-zinc-300">
                  Niveau : <strong className="text-[#f2ca50]">{ASTRO_HANGMAN_LEVELS[savedSession.levelKey as AstroHangmanLevelKey]?.label || 'Débutant'}</strong> &bull; Score : <strong className="text-emerald-400">+{savedSession.bonusScore || 0} pts</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={resumeSavedSession}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-black border-2 border-emerald-400 text-emerald-400 hover:bg-emerald-400 hover:text-black font-bold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md"
              >
                Reprendre
              </button>
              <button
                type="button"
                onClick={() => {
                  clearStoredActiveGameSession();
                  setSavedSession(null);
                }}
                className="p-2 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                title="Ignorer la sauvegarde"
              >
                <span className="material-symbols-outlined text-sm">delete</span>
              </button>
            </div>
          </div>
        )}

        {/* Sélecteur de mode de temps */}
        <div className="flex items-center justify-center gap-2.5 p-1.5 rounded-2xl bg-black border-2 border-zinc-800 max-w-md mx-auto shadow-xl shadow-black/80">
          <button
            type="button"
            onClick={() => setTimerMode('limited')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              timerMode === 'limited'
                ? 'bg-black text-[#f2ca50] border-2 border-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                : 'bg-black text-zinc-400 hover:text-white border border-zinc-900 hover:border-zinc-700'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">timer</span>
            <span>Temps Limité (Chrono)</span>
          </button>
          <button
            type="button"
            onClick={() => setTimerMode('elapsed')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              timerMode === 'elapsed'
                ? 'bg-black text-[#f2ca50] border-2 border-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                : 'bg-black text-zinc-400 hover:text-white border border-zinc-900 hover:border-zinc-700'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">schedule</span>
            <span>Temps Écoulé (Sans stress)</span>
          </button>
        </div>

        {/* Grille des 5 Niveaux avec boutons professionnels noirs */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
          {(Object.keys(ASTRO_HANGMAN_LEVELS) as AstroHangmanLevelKey[]).map((key) => {
            const lvl = ASTRO_HANGMAN_LEVELS[key];
            const isLocked = playerLevel < lvl.requiredPlayerLevel;

            return (
              <button
                key={key}
                type="button"
                disabled={isLocked}
                onClick={() => {
                  if (!isLocked) startLevel(key);
                }}
                className={`w-full text-left relative rounded-2xl p-5 transition-all border-2 flex flex-col justify-between overflow-hidden shadow-2xl ${
                  isLocked
                    ? 'bg-black/90 border-zinc-900 opacity-60 cursor-not-allowed filter grayscale'
                    : 'bg-black hover:bg-[#0a0a0c] border-zinc-800 hover:border-[#f2ca50] hover:scale-[1.01] cursor-pointer group shadow-black'
                }`}
              >
                {/* Overlay cadenas si verrouillé */}
                {isLocked && (
                  <div className="absolute inset-0 bg-black/90 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center p-3 text-center">
                    <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300 mb-2 shadow">
                      <span className="material-symbols-outlined text-xl">lock</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-zinc-200">
                      Niveau {lvl.requiredPlayerLevel} requis
                    </span>
                    <span className="text-[10px] text-[#f2ca50] mt-1 font-semibold">
                      Atteindre niveau {lvl.requiredPlayerLevel} pour débloquer
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border border-[#f2ca50]/50 bg-black text-[#f2ca50] shadow-sm">
                      {lvl.label}
                    </span>
                    <span className="text-xs font-mono text-[#f2ca50] font-bold">
                      +{lvl.xpReward} XP
                    </span>
                  </div>

                  <h4 className="font-serif font-black text-lg text-white mb-1 group-hover:text-[#f2ca50] transition-colors">
                    {lvl.questionsCount} Questions • 12 Mots
                  </h4>
                  <p className="text-xs text-zinc-400 font-sans leading-relaxed line-clamp-2">
                    {lvl.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-800 flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-400">Total : {lvl.questionsCount * 12} mots</span>
                  <div className="px-3 py-1 rounded-xl bg-black border border-[#f2ca50] text-[#f2ca50] group-hover:bg-[#f2ca50] group-hover:text-black font-bold flex items-center gap-1 transition-all shadow-sm">
                    <span>Jouer</span>
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. ÉCRAN DE VICTOIRE DU NIVEAU
  if (isLevelFinished) {
    const config = ASTRO_HANGMAN_LEVELS[selectedLevelKey];
    const totalWords = config.questionsCount * 12;

    return (
      <div className="text-center p-8 rounded-2xl bg-black border-2 border-[#f2ca50] shadow-2xl space-y-5 animate-fadeIn max-w-xl mx-auto select-none">
        <div className="w-20 h-20 mx-auto rounded-full bg-black border-2 border-[#f2ca50] p-1 flex items-center justify-center shadow-xl shadow-[#f2ca50]/30 animate-bounce">
          <span className="text-4xl">🚀</span>
        </div>
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-[#f2ca50] font-bold">
            Mission Spatiale Accomplie !
          </span>
          <h3 className="text-2xl sm:text-3xl font-serif font-black text-white mt-1">
            Niveau {config.label} Terminé
          </h3>
          <p className="text-sm text-zinc-300 mt-2">
            Tu as brillamment résolu l'ensemble des <strong>{config.questionsCount} questions</strong> (soit {totalWords} mots au total) sans rupture d'oxygène !
          </p>
        </div>

        <div className="p-3 bg-black rounded-xl border border-zinc-800 inline-flex items-center gap-4 text-xs font-mono">
          <span className="text-[#f2ca50]">🔥 Combo Max : x{maxCombo}</span>
          <span className="text-white">⏱️ {timerMode === 'limited' ? 'Mode Chrono' : `Temps : ${formatTime(elapsedTime)}`}</span>
          <span className="text-emerald-400 font-bold">+{config.xpReward} XP</span>
        </div>

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="px-5 py-2.5 rounded-xl bg-black hover:bg-[#f2ca50] text-[#f2ca50] hover:text-black border-2 border-[#f2ca50] font-bold text-xs uppercase tracking-wider shadow-lg shadow-[#f2ca50]/20 transition-all active:scale-95 cursor-pointer"
          >
            Choisir un autre niveau
          </button>
          <button
            type="button"
            onClick={() => startLevel(selectedLevelKey)}
            className="px-4 py-2.5 rounded-xl bg-black hover:bg-zinc-900 text-white hover:text-[#f2ca50] border-2 border-zinc-700 hover:border-[#f2ca50] font-semibold text-xs transition-all active:scale-95 cursor-pointer"
          >
            Rejouer ce niveau
          </button>
        </div>
      </div>
    );
  }

  // 3. ÉCRAN DE JEU EN COURS (Pendu Cosmique • 12 Mots par Question)
  const currentQ = questions[currentQuestionIndex];
  const config = ASTRO_HANGMAN_LEVELS[selectedLevelKey];
  const currentW = currentQ?.words[currentWordIndex];

  if (!currentQ || !currentW) {
    return <div className="text-center p-8 text-zinc-400">Initialisation de la mission spatiale...</div>;
  }

  const targetChars = currentW.word.toUpperCase().split('');
  const remainingOxygen = Math.max(0, maxMistakes - mistakes);

  return (
    <div className="space-y-4 max-w-2xl mx-auto text-center select-none">
      {/* Barre d'en-tête de manche */}
      <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-black border-2 border-zinc-800 text-xs font-mono shadow-lg">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedLevelKey(null)}
            className="p-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 hover:border-[#f2ca50] text-[#f2ca50] transition-colors cursor-pointer"
            title="Revenir au choix des niveaux"
          >
            <span className="material-symbols-outlined text-sm">arrow_back</span>
          </button>
          <span className="font-bold text-[#f2ca50]">
            Question {currentQuestionIndex + 1} / {config.questionsCount}
          </span>
          <span className="text-zinc-600">•</span>
          <span className="text-zinc-300 font-semibold">
            Mot {currentWordIndex + 1} / 12
          </span>
        </div>

        {/* Combo & Chrono */}
        <div className="flex items-center gap-2">
          {combo > 1 && (
            <span className="px-2 py-0.5 rounded-lg bg-black text-[#f2ca50] border border-[#f2ca50] font-bold text-xs animate-bounce">
              🔥 x{combo}
            </span>
          )}

          {timerMode === 'limited' ? (
            <div className={`flex items-center gap-1 px-3 py-1 rounded-full font-mono font-bold ${
              timeLeft <= 10
                ? 'bg-rose-950 text-rose-300 border-2 border-rose-500 animate-pulse'
                : 'bg-black text-[#f2ca50] border-2 border-[#f2ca50]'
            }`}>
              <span className="material-symbols-outlined text-xs">timer</span>
              <span>{timeLeft}s</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-black text-[#f2ca50] border-2 border-[#f2ca50] font-mono font-bold">
              <span className="material-symbols-outlined text-xs">schedule</span>
              <span>{formatTime(elapsedTime)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Jauge de progression des 12 mots de la question */}
      <div className="w-full bg-black h-2.5 rounded-full overflow-hidden border border-zinc-800">
        <div
          className="h-full bg-[#f2ca50] transition-all duration-300 shadow-[0_0_10px_#f2ca50]"
          style={{ width: `${((currentWordIndex) / 12) * 100}%` }}
        />
      </div>

      {/* Jauge d'oxygène / Cosmonaute (6 unités maximum) */}
      <div className="p-3 rounded-2xl bg-black border-2 border-zinc-800 flex items-center justify-between text-xs font-mono shadow-md">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#f2ca50] text-base">air</span>
          <span className="text-zinc-400">Réserve d'Oxygène :</span>
          <span className={`font-bold ${
            remainingOxygen <= 2 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
          }`}>
            {remainingOxygen} / {maxMistakes}
          </span>
        </div>

        {/* Bulles d'oxygène visualisées */}
        <div className="flex items-center gap-1">
          {Array.from({ length: maxMistakes }).map((_, i) => (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border transition-all ${
                i < remainingOxygen
                  ? 'bg-emerald-500 border-emerald-300 shadow-[0_0_6px_#10b981]'
                  : 'bg-zinc-900 border-zinc-700 opacity-40'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Cartel d'indice contextuel & Traduction française (Haute Lisibilité) */}
      <div className="p-4 rounded-2xl bg-black border-2 border-[#f2ca50] shadow-2xl text-left">
        <div className="flex items-center justify-between mb-1.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-black border border-[#f2ca50] text-[#f2ca50] text-[11px] font-mono font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-[13px]">translate</span>
            Traduction & Association Française
          </span>
          {currentW && speak && (
            <button
              type="button"
              onClick={() => speak(currentW.word)}
              className="p-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-[#f2ca50] text-[#f2ca50] transition-colors cursor-pointer"
              title="Prononcer le mot anglais"
            >
              <span className="material-symbols-outlined text-base">volume_up</span>
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <div className="text-base sm:text-lg font-serif font-black text-white">
            🇫🇷 Traduction : <span className="text-[#f2ca50] underline underline-offset-4">{currentW.translation}</span>
          </div>
          {currentW.category && (
            <span className="text-[11px] font-mono text-zinc-400">
              Thème : {currentW.category}
            </span>
          )}
        </div>

        <p className="text-xs text-zinc-300 mt-1 italic font-sans">
          💡 Indice de mission : {currentW.hint}
        </p>
      </div>

      {/* LETTRES DU MOT MYSTÈRE — HAUT CONTRASTE ORANGE #f2ca50 SUR FOND NOIR */}
      <div className="p-4 rounded-2xl bg-black border-2 border-zinc-800 shadow-2xl">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 py-2">
          {targetChars.map((char, idx) => {
            const isRevealed = guessedLetters.includes(char) || wordSuccessAnim || wordFailedAnim;
            const isLetter = /^[A-Z]$/.test(char);

            if (!isLetter) {
              return (
                <div key={idx} className="w-8 h-12 flex items-center justify-center font-mono font-black text-xl text-zinc-400">
                  {char}
                </div>
              );
            }

            return (
              <div
                key={idx}
                className={`w-10 h-13 sm:w-12 sm:h-15 rounded-xl flex items-center justify-center font-mono font-black text-2xl sm:text-3xl transition-all border-2 ${
                  isRevealed
                    ? wordSuccessAnim
                      ? 'bg-black border-2 border-emerald-400 text-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.5)] scale-105'
                      : wordFailedAnim
                      ? 'bg-black border-2 border-rose-500 text-rose-400'
                      : 'bg-black border-2 border-[#f2ca50] text-[#f2ca50] shadow-md shadow-[#f2ca50]/20'
                    : 'bg-black border-2 border-zinc-700 text-transparent'
                }`}
              >
                {isRevealed ? char : ''}
              </div>
            );
          })}
        </div>

        {/* Actions rapides : Indice et Passer */}
        <div className="mt-3 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleHint}
            className="px-3.5 py-1.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-700 hover:border-[#f2ca50] text-[#f2ca50] font-mono font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">lightbulb</span>
            <span>Révéler une lettre</span>
          </button>
        </div>
      </div>

      {/* CLAVIER VIRTUEL A-Z — LETTRES BLANCHES ET ÉTAT CONTRASTÉ SUR FOND NOIR */}
      <div className="p-3.5 rounded-2xl bg-black border-2 border-zinc-800 shadow-2xl">
        <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider mb-2.5 flex items-center justify-between">
          <span>Clavier Virtuel (Touches directes A-Z) :</span>
          <span className="text-zinc-500">Ou tapez sur votre clavier physique</span>
        </div>

        <div className="grid grid-cols-7 sm:grid-cols-9 gap-1.5 max-w-lg mx-auto">
          {keyboard.map((letter) => {
            const isGuessed = guessedLetters.includes(letter);
            const isTarget = currentW.word.toUpperCase().includes(letter);

            return (
              <button
                key={letter}
                disabled={isGuessed || wordSuccessAnim || wordFailedAnim}
                type="button"
                onClick={() => handleGuess(letter)}
                className={`h-11 sm:h-12 rounded-xl text-base sm:text-lg font-mono font-black transition-all cursor-pointer flex items-center justify-center border-2 ${
                  isGuessed
                    ? isTarget
                      ? 'bg-emerald-950 border-2 border-emerald-400 text-emerald-300 font-black cursor-default shadow-sm'
                      : 'bg-rose-950/70 border-2 border-rose-800 text-rose-500 line-through opacity-50 cursor-default'
                    : 'bg-black hover:bg-zinc-900 border-zinc-700 hover:border-[#f2ca50] text-white hover:text-[#f2ca50] active:scale-95 shadow-md shadow-black'
                }`}
              >
                {letter}
              </button>
            );
          })}
        </div>
      </div>

      {/* Flash d'information mot validé */}
      {wordSuccessAnim && (
        <div className="p-3 rounded-xl bg-black border-2 border-emerald-500 text-emerald-400 font-bold text-sm font-mono animate-fadeIn flex items-center justify-center gap-2 shadow-lg">
          <span>✨</span>
          <span>Mot validé : {currentW.word} ({currentW.translation}) ! Mot suivant...</span>
        </div>
      )}

      {wordFailedAnim && (
        <div className="p-3 rounded-xl bg-black border-2 border-rose-500 text-rose-400 font-bold text-sm font-mono animate-fadeIn flex items-center justify-center gap-2 shadow-lg">
          <span>⚠️</span>
          <span>Le mot était : {currentW.word} ({currentW.translation}). Sas sécurisé !</span>
        </div>
      )}
    </div>
  );
};

// Les moteurs #6 à #20 (SentenceBuilderGame à BossBattleGame) sont fournis par ./ArcadeMiniGameEngines.
