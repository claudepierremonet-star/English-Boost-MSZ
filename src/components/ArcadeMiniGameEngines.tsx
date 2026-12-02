import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  WORD_SEARCH_PUZZLES,
  SENTENCE_BUILDER_ITEMS,
  AUDIO_BLITZ_ITEMS,
  ANTONYM_SYNONYM_ITEMS,
  ODD_ONE_OUT_ITEMS,
  FILL_THE_BLANK_ITEMS,
  TRUE_OR_FALSE_ITEMS,
  MEMORY_PAIRS_DATA,
  BEAT_THE_CLOCK_WORDS,
  WORD_SNAKE_CHAINS,
  RIDDLE_ITEMS,
  TONE_DETECTOR_ITEMS,
  UK_VS_US_ITEMS,
  IDIOM_HUNTER_ITEMS,
  SPELLING_BEE_ITEMS,
  BOSS_BATTLE_ROUNDS,
  SPEED_MATH_PROBLEMS
} from '../data/twentyGamesData';
import {
  playSelectCue,
  playCorrectCue,
  playIncorrectCue
} from '../utils/soundEffects';

// Synthétiseur local léger partagé
const sfx = {
  playPop: () => playSelectCue(),
  playCorrect: () => playCorrectCue(),
  playWrong: () => playIncorrectCue()
};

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

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function speakSlowly(text: string, fallbackSpeak?: (t: string) => void) {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.68;
    window.speechSynthesis.speak(utterance);
  } else if (fallbackSpeak) {
    fallbackSpeak(text);
  }
}

/**
 * Raccourcis clavier 1..4 (options), R (audio), H (indice 20-Skills)
 * Désactivé automatiquement si le focus est sur un champ de saisie.
 */
function useOptionKeyboardShortcuts(
  enabled: boolean,
  optionCount: number,
  onPickIndex: (idx: number) => void,
  onReplayAudio?: () => void,
  onTriggerHint?: () => void
) {
  const pickRef = useRef(onPickIndex);
  const audioRef = useRef(onReplayAudio);
  const hintRef = useRef(onTriggerHint);
  pickRef.current = onPickIndex;
  audioRef.current = onReplayAudio;
  hintRef.current = onTriggerHint;

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        if (idx < optionCount) {
          e.preventDefault();
          pickRef.current(idx);
        }
      } else if ((e.key === 'r' || e.key === 'R') && audioRef.current) {
        e.preventDefault();
        audioRef.current();
      } else if ((e.key === 'h' || e.key === 'H') && hintRef.current) {
        e.preventDefault();
        hintRef.current();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, optionCount]);
}

interface RoundProgressHeaderProps {
  current: number;
  total: number;
  label: string;
  accentClass?: string;
  hintLabel?: string;
  hintDisabled?: boolean;
  onHint?: () => void;
  onAudio?: () => void;
}

const RoundProgressHeader: React.FC<RoundProgressHeaderProps> = ({
  current,
  total,
  label,
  accentClass = 'text-[#f2ca50]',
  hintLabel = 'Indice 20-Skills (H)',
  hintDisabled = false,
  onHint,
  onAudio
}) => {
  const pct = Math.min(100, Math.round((current / Math.max(1, total)) * 100));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <span className={`font-bold uppercase tracking-wider ${accentClass}`}>
          {label} · <span className="tabular-nums">{Math.min(current, total)}/{total}</span>
        </span>
        <div className="flex items-center gap-1.5">
          {onAudio && (
            <button
              type="button"
              onClick={onAudio}
              className="px-2.5 py-1 rounded-lg bg-[#191f2f] hover:bg-[#242e47] border border-[#2a344d] text-[#38bdf8] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Écouter la prononciation (R)"
            >
              <span className="material-symbols-outlined text-sm">volume_up</span>
              <span className="hidden sm:inline">Audio (R)</span>
            </button>
          )}
          {onHint && (
            <button
              type="button"
              disabled={hintDisabled}
              onClick={onHint}
              className="px-2.5 py-1 rounded-lg bg-[#1c2338] hover:bg-[#283252] border border-[#f2ca50]/35 text-[#f2ca50] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title="Activer l'assistance 20-Skills (H)"
            >
              <span className="material-symbols-outlined text-sm">auto_awesome</span>
              <span>{hintLabel}</span>
            </button>
          )}
        </div>
      </div>
      <div className="w-full h-1.5 rounded-full bg-[#090f1d] border border-white/5 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#f2ca50] to-emerald-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

// =====================================================================
// #3 WORD SEARCH — Grille vectorielle interactive réelle (clic début -> fin)
// =====================================================================
export const WordSearchGame: React.FC<{
  onSuccess: () => void;
  onError?: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const puzzle = WORD_SEARCH_PUZZLES[puzzleIdx % WORD_SEARCH_PUZZLES.length];
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [startCell, setStartCell] = useState<{ r: number; c: number } | null>(null);
  const [hintCell, setHintCell] = useState<{ r: number; c: number } | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const safeTimeout = useSafeTimeouts();

  const targetCount = Math.min(4, puzzle.words.length);

  // Map of grid cell keys that belong to already found words
  const foundCellSet = useMemo(() => {
    const set = new Set<string>();
    for (const w of puzzle.words) {
      if (!foundWords.includes(w.word)) continue;
      for (let i = 0; i < w.word.length; i++) {
        const rr = w.dir === 'H' ? w.row : w.row + i;
        const cc = w.dir === 'H' ? w.col + i : w.col;
        set.add(`${rr}-${cc}`);
      }
    }
    return set;
  }, [puzzle, foundWords]);

  const handleCellClick = (r: number, c: number) => {
    if (foundWords.length >= targetCount) return;

    if (!startCell) {
      sfx.playPop();
      setStartCell({ r, c });
      setFeedback({ text: `Départ sélectionné (${puzzle.grid[r][c]}). Clique sur la dernière lettre du mot !`, ok: true });
      return;
    }

    if (startCell.r === r && startCell.c === c) {
      setStartCell(null);
      setFeedback(null);
      return;
    }

    const dr = r - startCell.r;
    const dc = c - startCell.c;

    // Only horizontal or vertical straight selection
    if (dr !== 0 && dc !== 0) {
      sfx.playWrong();
      setStartCell(null);
      setFeedback({ text: 'Sélection en ligne droite (horizontale ou verticale) uniquement.', ok: false });
      return;
    }

    const len = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
    const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
    const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;

    let forward = '';
    for (let i = 0; i < len; i++) {
      forward += puzzle.grid[startCell.r + stepR * i][startCell.c + stepC * i];
    }
    const backward = forward.split('').reverse().join('');

    const matched = puzzle.words.find(
      (w) => !foundWords.includes(w.word) && (w.word === forward || w.word === backward)
    );

    setStartCell(null);

    if (matched) {
      sfx.playCorrect();
      if (speak) speak(matched.word);
      const next = [...foundWords, matched.word];
      setFoundWords(next);
      setHintCell(null);
      setFeedback({ text: `✓ ${matched.word} (${matched.fr}) trouvé !`, ok: true });
      if (next.length >= targetCount) {
        safeTimeout(onSuccess, 550);
      }
    } else {
      sfx.playWrong();
      setFeedback({ text: `✗ "${forward}" ne correspond pas à un mot caché.`, ok: false });
      if (onError) onError();
    }
  };

  const handleHint = () => {
    const remaining = puzzle.words.find((w) => !foundWords.includes(w.word));
    if (!remaining) return;
    sfx.playPop();
    setHintCell({ r: remaining.row, c: remaining.col });
    setStartCell({ r: remaining.row, c: remaining.col });
    setFeedback({
      text: `Indice 20-Skills : "${remaining.fr}" commence sur la case surlignée en or (${remaining.word[0]}) !`,
      ok: true
    });
  };

  const handleSwitchPuzzle = () => {
    sfx.playPop();
    setPuzzleIdx((p) => (p + 1) % WORD_SEARCH_PUZZLES.length);
    setFoundWords([]);
    setStartCell(null);
    setHintCell(null);
    setFeedback(null);
  };

  return (
    <div className="space-y-4 select-none">
      <RoundProgressHeader
        current={foundWords.length}
        total={targetCount}
        label={`Grille · ${puzzle.theme}`}
        accentClass="text-cyan-300"
        hintLabel="Indice 1ʳᵉ lettre"
        onHint={handleHint}
      />

      <div className="flex items-center justify-between gap-2 text-[11px] text-[#cbd5e1] bg-[#0c1322] px-3 py-2 rounded-xl border border-cyan-500/25">
        <span>Clique sur la <strong>1ʳᵉ lettre</strong> puis la <strong>dernière lettre</strong> d&apos;un mot dans la grille.</span>
        <button
          type="button"
          onClick={handleSwitchPuzzle}
          className="px-2 py-1 rounded-lg bg-[#191f2f] hover:bg-[#25304a] text-cyan-300 font-mono font-bold shrink-0 cursor-pointer"
        >
          Autre grille
        </button>
      </div>

      {/* Interactive 7x7 Grid */}
      <div className="grid grid-cols-7 gap-1.5 max-w-[322px] mx-auto bg-[#090f1d] p-3 rounded-2xl border border-cyan-500/35 shadow-inner">
        {puzzle.grid.map((row, rIdx) =>
          row.map((char, cIdx) => {
            const key = `${rIdx}-${cIdx}`;
            const isFound = foundCellSet.has(key);
            const isStart = startCell?.r === rIdx && startCell?.c === cIdx;
            const isHint = hintCell?.r === rIdx && hintCell?.c === cIdx;

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleCellClick(rIdx, cIdx)}
                className={`w-10 h-10 sm:w-10 sm:h-10 rounded-xl font-mono font-black text-sm transition-all cursor-pointer flex items-center justify-center border ${
                  isStart
                    ? 'bg-[#f2ca50] text-[#1a1200] border-white scale-105 shadow-[0_0_12px_rgba(242,202,80,0.65)]'
                    : isFound
                    ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                    : isHint
                    ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                    : 'bg-[#151e32] hover:bg-[#22304e] text-white border-[#27334e]'
                }`}
              >
                {char}
              </button>
            );
          })
        )}
      </div>

      {feedback && (
        <div
          className={`text-center text-xs font-medium px-3 py-2 rounded-xl border ${
            feedback.ok
              ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-950/40 border-rose-500/35 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Clue Word Bank (only shows French translation + letter count until found!) */}
      <div className="flex flex-wrap gap-2 justify-center">
        {puzzle.words.map((w) => {
          const isFound = foundWords.includes(w.word);
          return (
            <div
              key={w.word}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                isFound
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45'
                  : 'bg-[#141c2f] text-[#dce2f8] border-[#26314c]'
              }`}
            >
              {isFound ? (
                <span>✓ {w.word} ({w.fr})</span>
              ) : (
                <span>{w.fr} · <span className="text-cyan-300">{w.word.length} lettres</span></span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// =====================================================================
// #6 SENTENCE BUILDER — 3 Phrases aléatoires + Syntaxe + Audio
// =====================================================================
export const SentenceBuilderGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const deck = useMemo(() => shuffleArray(SENTENCE_BUILDER_ITEMS).slice(0, 3), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const item = deck[roundIdx];
  const [selectedTokens, setSelectedTokens] = useState<string[]>([]);
  const [poolTokens, setPoolTokens] = useState<string[]>(() => shuffleArray(item.targetTokens));
  const [roundSolved, setRoundSolved] = useState(false);
  const [hintUsed, setHintUsed] = useState(false);
  const safeTimeout = useSafeTimeouts();

  useEffect(() => {
    setSelectedTokens([]);
    setPoolTokens(shuffleArray(deck[roundIdx].targetTokens));
    setRoundSolved(false);
    setHintUsed(false);
  }, [roundIdx, deck]);

  const handleAddToken = (token: string, idx: number) => {
    if (roundSolved) return;
    sfx.playPop();
    setSelectedTokens((prev) => [...prev, token]);
    setPoolTokens((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRemoveToken = (token: string, idx: number) => {
    if (roundSolved) return;
    sfx.playPop();
    setSelectedTokens((prev) => prev.filter((_, i) => i !== idx));
    setPoolTokens((prev) => [...prev, token]);
  };

  const handleHintNextWord = () => {
    if (roundSolved || hintUsed) return;
    // Reset any misplaced prefix up to first divergence and place next right token
    let validPrefixLen = 0;
    while (
      validPrefixLen < selectedTokens.length &&
      selectedTokens[validPrefixLen] === item.targetTokens[validPrefixLen]
    ) {
      validPrefixLen++;
    }
    const nextExpected = item.targetTokens[validPrefixLen];
    if (!nextExpected) return;

    sfx.playPop();
    setHintUsed(true);
    const keepPrefix = selectedTokens.slice(0, validPrefixLen);
    const returned = selectedTokens.slice(validPrefixLen);
    const rebuiltPool = [...poolTokens, ...returned];
    const targetPoolIdx = rebuiltPool.indexOf(nextExpected);
    if (targetPoolIdx >= 0) {
      rebuiltPool.splice(targetPoolIdx, 1);
    }
    setSelectedTokens([...keepPrefix, nextExpected]);
    setPoolTokens(rebuiltPool);
  };

  const handleValidate = () => {
    if (roundSolved) return;
    const constructed = selectedTokens.join(' ');
    const target = item.targetTokens.join(' ');
    if (constructed === target) {
      setRoundSolved(true);
      sfx.playCorrect();
      speak(constructed);
      if (roundIdx + 1 >= deck.length) {
        safeTimeout(onSuccess, 900);
      }
    } else {
      onError();
    }
  };

  return (
    <div className="space-y-4">
      <RoundProgressHeader
        current={roundIdx + (roundSolved ? 1 : 0)}
        total={deck.length}
        label="Syntaxe Anglaise"
        accentClass="text-emerald-400"
        hintLabel="Placer mot suivant"
        hintDisabled={hintUsed || roundSolved}
        onHint={handleHintNextWord}
        onAudio={roundSolved ? () => speak(item.targetTokens.join(' ')) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-emerald-500/25 text-center">
        <span className="text-[10px] text-emerald-400 font-mono uppercase block">
          TRADUIS CETTE PHRASE ({roundIdx + 1}/{deck.length})
        </span>
        <p className="font-serif font-bold text-base sm:text-lg text-white mt-1">{item.french}</p>
      </div>

      {/* Assembly Area */}
      <div className="min-h-[68px] p-3.5 rounded-2xl bg-[#191f2f]/80 border-2 border-dashed border-[#2b3550] flex flex-wrap gap-2 items-center">
        {selectedTokens.length === 0 ? (
          <span className="text-sm text-[#99907c] italic">
            Clique sur les mots ci-dessous dans l&apos;ordre anglais...
          </span>
        ) : (
          selectedTokens.map((tok, idx) => (
            <button
              key={`${tok}-${idx}`}
              type="button"
              disabled={roundSolved}
              onClick={() => handleRemoveToken(tok, idx)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#f2ca50] text-[#3c2f00] font-bold text-sm sm:text-base shadow-md transition-transform active:scale-95 cursor-pointer"
            >
              {tok}
            </button>
          ))
        )}
      </div>

      {/* Word Pool */}
      <div className="flex flex-wrap gap-2 justify-center">
        {poolTokens.map((tok, idx) => (
          <button
            key={`${tok}-pool-${idx}`}
            type="button"
            disabled={roundSolved}
            onClick={() => handleAddToken(tok, idx)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#191f2f] hover:bg-[#232d45] border border-[#2d3854] text-white font-bold text-sm sm:text-base transition-transform active:scale-95 shadow cursor-pointer"
          >
            {tok}
          </button>
        ))}
      </div>

      {roundSolved && item.grammarTip && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/50 border border-emerald-500/45 text-xs text-emerald-100 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-300">✓ Exact : « {item.targetTokens.join(' ')} »</span>
            <button
              type="button"
              onClick={() => speak(item.targetTokens.join(' '))}
              className="text-sky-300 hover:text-sky-200 font-mono font-bold cursor-pointer"
            >
              🔊 Réécouter
            </button>
          </div>
          <p className="text-[#dce2f8]/90">{item.grammarTip}</p>
          {roundIdx + 1 < deck.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Phrase suivante →
            </button>
          )}
        </div>
      )}

      {!roundSolved && (
        <button
          type="button"
          disabled={selectedTokens.length === 0}
          onClick={handleValidate}
          className="w-full min-h-[46px] py-3 rounded-2xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-sm uppercase tracking-wider shadow-md cursor-pointer transition-all disabled:opacity-45"
        >
          Valider la phrase
        </button>
      )}
    </div>
  );
};

// =====================================================================
// #7 AUDIO BLITZ — 4 Écoutes séquentielles + Vitesse lente + Raccourcis 1-3
// =====================================================================
export const AudioBlitzGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => {
    return shuffleArray(AUDIO_BLITZ_ITEMS)
      .slice(0, 4)
      .map((raw) => {
        const tagged = raw.options.map((text, i) => ({ text, isCorrect: i === raw.correctIndex }));
        const shuffled = shuffleArray(tagged);
        return {
          audioText: raw.audioText,
          options: shuffled.map((o) => o.text),
          correctIndex: Math.max(0, shuffled.findIndex((o) => o.isCorrect))
        };
      });
  }, []);

  const [roundIdx, setRoundIdx] = useState(0);
  const [eliminatedIdx, setEliminatedIdx] = useState<number | null>(null);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];

  useEffect(() => {
    setEliminatedIdx(null);
    setSolved(false);
    speak(rounds[roundIdx].audioText);
  }, [roundIdx, rounds]);

  const handleChoice = useCallback(
    (idx: number) => {
      if (solved || eliminatedIdx === idx) return;
      sfx.playPop();
      if (idx === item.correctIndex) {
        setSolved(true);
        sfx.playCorrect();
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 450);
        } else {
          safeTimeout(() => setRoundIdx((r) => r + 1), 650);
        }
      } else {
        onError();
      }
    },
    [solved, eliminatedIdx, item, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  const handleHint = useCallback(() => {
    if (eliminatedIdx !== null || solved) return;
    const wrongIndices = item.options
      .map((_, i) => i)
      .filter((i) => i !== item.correctIndex);
    if (wrongIndices.length > 0) {
      sfx.playPop();
      setEliminatedIdx(wrongIndices[0]);
    }
  }, [eliminatedIdx, solved, item]);

  useOptionKeyboardShortcuts(
    !solved,
    item.options.length,
    handleChoice,
    () => speak(item.audioText),
    handleHint
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Compréhension Orale"
        accentClass="text-purple-300"
        hintLabel="Éliminer 1 leurre (H)"
        hintDisabled={eliminatedIdx !== null || solved}
        onHint={handleHint}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-purple-500/30 space-y-3">
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => speak(item.audioText)}
            className="w-16 h-16 rounded-full bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center shadow-lg shadow-purple-600/35 transition-transform active:scale-90 cursor-pointer"
            title="Écouter à vitesse normale (R)"
          >
            <span className="material-symbols-outlined text-3xl">volume_up</span>
          </button>
          <button
            type="button"
            onClick={() => speakSlowly(item.audioText, speak)}
            className="px-3.5 py-2 rounded-xl bg-[#191f2f] hover:bg-[#252e45] border border-purple-400/35 text-purple-200 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer"
            title="Écoute articulée à vitesse réduite"
          >
            <span className="material-symbols-outlined text-base">slow_motion_video</span>
            <span>0.7× Lente</span>
          </button>
        </div>
        <span className="text-[11px] text-[#f2ca50] font-mono block">
          Écoute {roundIdx + 1}/{rounds.length} · Raccourcis : touches 1 à {item.options.length} · R pour réécouter
        </span>
      </div>

      <div className="space-y-2.5">
        {item.options.map((opt, idx) => {
          const isEliminated = eliminatedIdx === idx;
          const isRight = solved && idx === item.correctIndex;
          return (
            <button
              key={idx}
              type="button"
              disabled={isEliminated || solved}
              onClick={() => handleChoice(idx)}
              className={`w-full min-h-[48px] p-4 rounded-xl border text-sm sm:text-base font-semibold text-left transition-all flex items-center gap-3 cursor-pointer ${
                isRight
                  ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                  : isEliminated
                  ? 'bg-[#0a0f1d] border-white/5 text-slate-500 line-through opacity-40'
                  : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white'
              }`}
            >
              <span className="w-6 h-6 rounded-md bg-[#0c1322] border border-white/10 text-[11px] font-mono font-bold text-[#f2ca50] flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// =====================================================================
// #8 SYNONYM & ANTONYM CLASH — 4 Manches + Explications + Audio + 50/50
// =====================================================================
export const AntonymSynonymGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(ANTONYM_SYNONYM_ITEMS).slice(0, 4), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];

  const shuffledOptions = useMemo(() => shuffleArray(item.options), [item]);

  useEffect(() => {
    setEliminated([]);
    setSolved(false);
  }, [roundIdx]);

  const handlePick = useCallback(
    (choice: string) => {
      if (solved || eliminated.includes(choice)) return;
      sfx.playPop();
      if (choice === item.correct) {
        setSolved(true);
        sfx.playCorrect();
        if (speak) speak(`${item.target}, ${item.correct}`);
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, eliminated, item, speak, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  const handleBoost = useCallback(() => {
    if (eliminated.length > 0 || solved) return;
    const wrongs = shuffledOptions.filter((o) => o !== item.correct).slice(0, 2);
    sfx.playPop();
    setEliminated(wrongs);
  }, [eliminated.length, solved, shuffledOptions, item.correct]);

  useOptionKeyboardShortcuts(
    !solved,
    shuffledOptions.length,
    (idx) => handlePick(shuffledOptions[idx]),
    speak ? () => speak(item.target) : undefined,
    handleBoost
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Polarité Lexicale"
        accentClass="text-sky-300"
        hintLabel="50/50 (H)"
        hintDisabled={eliminated.length > 0 || solved}
        onHint={handleBoost}
        onAudio={speak ? () => speak(item.target) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-blue-500/35">
        <span
          className={`px-3 py-1 rounded-md border text-[11px] font-mono font-bold uppercase ${
            item.type === 'SYNONYME'
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
          }`}
        >
          TROUVE LE {item.type}
        </span>
        <h4 className="font-serif font-black text-3xl text-white mt-3">&ldquo;{item.target}&rdquo;</h4>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {shuffledOptions.map((opt, idx) => {
          const isOut = eliminated.includes(opt);
          const isWin = solved && opt === item.correct;
          return (
            <button
              key={opt}
              type="button"
              disabled={isOut || solved}
              onClick={() => handlePick(opt)}
              className={`min-h-[52px] py-3.5 px-3 rounded-xl border text-base sm:text-lg font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isWin
                  ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                  : isOut
                  ? 'bg-[#090d18] border-white/5 text-slate-600 line-through opacity-40'
                  : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white active:scale-95'
              }`}
            >
              <span className="text-[11px] font-mono text-[#f2ca50] opacity-80">{idx + 1}.</span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-emerald-300">✓ Explication :</strong> {item.explanation}
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Duel suivant →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #9 ODD ONE OUT — 4 Manches + Explication sémantique + 50/50
// =====================================================================
export const OddOneOutGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(ODD_ONE_OUT_ITEMS).slice(0, 4), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const words = useMemo(() => shuffleArray(item.words), [item]);

  useEffect(() => {
    setEliminated([]);
    setSolved(false);
  }, [roundIdx]);

  const handleChoice = useCallback(
    (word: string) => {
      if (solved || eliminated.includes(word)) return;
      sfx.playPop();
      if (word === item.odd) {
        setSolved(true);
        sfx.playCorrect();
        if (speak) speak(word);
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, eliminated, item.odd, speak, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  const handleBoost = useCallback(() => {
    if (eliminated.length > 0 || solved) return;
    sfx.playPop();
    setEliminated(words.filter((w) => w !== item.odd).slice(0, 2));
  }, [eliminated.length, solved, words, item.odd]);

  useOptionKeyboardShortcuts(
    !solved,
    words.length,
    (idx) => handleChoice(words[idx]),
    undefined,
    handleBoost
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Analyse Sémantique"
        accentClass="text-teal-300"
        hintLabel="50/50 (H)"
        hintDisabled={eliminated.length > 0 || solved}
        onHint={handleBoost}
      />

      <div className="p-3.5 bg-[#0c1322] rounded-xl border border-teal-500/30">
        <p className="text-sm text-[#dce2f8]">
          Repère l&apos;intrus qui n&apos;appartient pas à la même catégorie :
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {words.map((w, idx) => {
          const isOut = eliminated.includes(w);
          const isWin = solved && w === item.odd;
          return (
            <button
              key={w}
              type="button"
              disabled={isOut || solved}
              onClick={() => handleChoice(w)}
              className={`min-h-[54px] py-4 px-3 rounded-2xl border text-base sm:text-lg font-bold shadow transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isWin
                  ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                  : isOut
                  ? 'bg-[#090d18] border-white/5 text-slate-600 line-through opacity-40'
                  : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white active:scale-95'
              }`}
            >
              <span className="text-[11px] font-mono text-teal-300 opacity-80">{idx + 1}.</span>
              <span>{w}</span>
            </button>
          );
        })}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-emerald-300">✓ Intrus identifié :</strong> {item.reason}
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Groupe suivant →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #10 FILL THE BLANK — 4 Manches + Aperçu en direct + Règle grammaticale
// =====================================================================
export const FillTheBlankGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(FILL_THE_BLANK_ITEMS).slice(0, 4), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const options = useMemo(() => shuffleArray(item.options), [item]);

  useEffect(() => {
    setEliminated([]);
    setSolved(false);
  }, [roundIdx]);

  const completedSentence = item.sentence.replace('___', item.correct);

  const handleChoice = useCallback(
    (opt: string) => {
      if (solved || eliminated.includes(opt)) return;
      sfx.playPop();
      if (opt === item.correct) {
        setSolved(true);
        sfx.playCorrect();
        if (speak) speak(completedSentence);
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, eliminated, item.correct, completedSentence, speak, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  const handleBoost = useCallback(() => {
    if (eliminated.length > 0 || solved) return;
    sfx.playPop();
    setEliminated(options.filter((o) => o !== item.correct).slice(0, 2));
  }, [eliminated.length, solved, options, item.correct]);

  useOptionKeyboardShortcuts(
    !solved,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak ? () => speak(completedSentence) : undefined,
    handleBoost
  );

  const parts = item.sentence.split('___');

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Prépositions & Grammaire"
        accentClass="text-orange-300"
        hintLabel="50/50 (H)"
        hintDisabled={eliminated.length > 0 || solved}
        onHint={handleBoost}
        onAudio={solved && speak ? () => speak(completedSentence) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-orange-500/35">
        <span className="text-[10px] text-orange-400 font-mono block mb-1">COMPLÈTE LA PHRASE</span>
        <p className="font-serif font-bold text-lg sm:text-xl text-white leading-relaxed">
          {parts[0]}
          <span
            className={`inline-block px-2.5 py-0.5 mx-1 rounded-lg font-mono text-base border ${
              solved
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-[#191f2f] border-[#f2ca50]/50 text-[#f2ca50]'
            }`}
          >
            {solved ? item.correct : '___'}
          </span>
          {parts[1]}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {options.map((opt, idx) => {
          const isOut = eliminated.includes(opt);
          const isWin = solved && opt === item.correct;
          return (
            <button
              key={opt}
              type="button"
              disabled={isOut || solved}
              onClick={() => handleChoice(opt)}
              className={`min-h-[48px] py-3.5 rounded-xl border font-bold text-base sm:text-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isWin
                  ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                  : isOut
                  ? 'bg-[#090d18] border-white/5 text-slate-600 line-through opacity-40'
                  : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white active:scale-95'
              }`}
            >
              <span className="text-[11px] font-mono text-orange-300 opacity-80">{idx + 1}.</span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-emerald-300">✓ Règle clé :</strong> {item.rule}
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Phrase suivante →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #11 TRUE OR FALSE — 4 Manches + Explication Faux-Amis + Chrono 18s
// =====================================================================
export const TrueOrFalseGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
}> = ({ onSuccess, onError }) => {
  const rounds = useMemo(() => shuffleArray(TRUE_OR_FALSE_ITEMS).slice(0, 4), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const [timeLeft, setTimeLeft] = useState(18);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    setSolved(false);
    setTimeLeft(18);
  }, [roundIdx]);

  useEffect(() => {
    if (solved) return;
    const t = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [solved, roundIdx]);

  useEffect(() => {
    if (!solved && timeLeft === 0) {
      onErrorRef.current();
      setTimeLeft(18);
    }
  }, [timeLeft, solved]);

  const handleAnswer = useCallback(
    (choice: boolean) => {
      if (solved) return;
      sfx.playPop();
      if (choice === item.isTrue) {
        setSolved(true);
        sfx.playCorrect();
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, item.isTrue, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  useOptionKeyboardShortcuts(!solved, 2, (idx) => handleAnswer(idx === 0));

  return (
    <div className="space-y-4 text-center">
      <div className="flex items-center justify-between text-xs font-mono">
        <span className="text-emerald-300 font-bold">
          VRAI OU FAUX · <span className="tabular-nums">{roundIdx + (solved ? 1 : 0)}/{rounds.length}</span>
        </span>
        <span className={`font-bold tabular-nums ${timeLeft <= 5 ? 'text-rose-400' : 'text-sky-300'}`}>
          ⏱ {timeLeft}s
        </span>
      </div>

      <div className="p-5 bg-[#0c1322] rounded-2xl border border-emerald-500/35">
        <p className="font-serif text-base sm:text-lg text-white leading-relaxed">{item.statement}</p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <button
          type="button"
          disabled={solved}
          onClick={() => handleAnswer(true)}
          className="min-h-[50px] py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm uppercase tracking-wider shadow-lg transition-transform active:scale-95 cursor-pointer disabled:opacity-60"
        >
          1 · ✓ Vrai
        </button>
        <button
          type="button"
          disabled={solved}
          onClick={() => handleAnswer(false)}
          className="min-h-[50px] py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm uppercase tracking-wider shadow-lg transition-transform active:scale-95 cursor-pointer disabled:opacity-60"
        >
          2 · ✗ Faux
        </button>
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>{item.explanation}</p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Affirmation suivante →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #12 MEMORY PAIRS — Toutes les 6 Paires (12 cartes) + Flip 3D GPU + Audio
// =====================================================================
export const MemoryPairsGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const safeTimeout = useSafeTimeouts();
  const [cards] = useState(() => {
    const base = MEMORY_PAIRS_DATA.flatMap((pair) => [
      { id: `${pair.id}-en`, text: pair.en, matchId: pair.id, lang: 'en' as const },
      { id: `${pair.id}-fr`, text: pair.fr, matchId: pair.id, lang: 'fr' as const }
    ]);
    return shuffleArray(base);
  });

  const [flipped, setFlipped] = useState<number[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [seenIndices, setSeenIndices] = useState<Set<number>>(() => new Set());
  const [moves, setMoves] = useState(0);
  const [peekActive, setPeekActive] = useState(false);

  const handleCardClick = (idx: number) => {
    if (peekActive || matchedPairs.includes(cards[idx].matchId) || flipped.includes(idx) || flipped.length === 2) {
      return;
    }
    sfx.playPop();
    const clickedCard = cards[idx];
    if (clickedCard.lang === 'en' && speak) {
      speak(clickedCard.text);
    }

    const nextFlipped = [...flipped, idx];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1);
      const [i1, i2] = nextFlipped;
      const card1 = cards[i1];
      const card2 = cards[i2];

      if (card1.matchId === card2.matchId) {
        sfx.playCorrect();
        const nextMatched = [...matchedPairs, card1.matchId];
        setMatchedPairs(nextMatched);
        setFlipped([]);
        if (nextMatched.length === MEMORY_PAIRS_DATA.length) {
          safeTimeout(onSuccess, 500);
        }
      } else {
        // Deduct a heart only if at least one of the two cards had already been revealed before
        const alreadySeenMismatch = seenIndices.has(i1) && seenIndices.has(i2);
        setSeenIndices((prev) => {
          const next = new Set(prev);
          next.add(i1);
          next.add(i2);
          return next;
        });
        if (alreadySeenMismatch) {
          onError();
        } else {
          sfx.playWrong();
        }
        safeTimeout(() => setFlipped([]), 750);
      }
    }
  };

  const handlePeekBoost = () => {
    if (peekActive || matchedPairs.length >= MEMORY_PAIRS_DATA.length) return;
    sfx.playPop();
    setPeekActive(true);
    safeTimeout(() => setPeekActive(false), 1200);
  };

  return (
    <div className="space-y-4 text-center select-none">
      <RoundProgressHeader
        current={matchedPairs.length}
        total={MEMORY_PAIRS_DATA.length}
        label={`Paires trouvées · ${moves} coups`}
        accentClass="text-violet-300"
        hintLabel="Flash Mémoire 1.2s"
        hintDisabled={peekActive}
        onHint={handlePeekBoost}
      />

      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-w-md mx-auto">
        {cards.map((card, idx) => {
          const isMatched = matchedPairs.includes(card.matchId);
          const isFlipped = peekActive || flipped.includes(idx) || isMatched;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardClick(idx)}
              className={`h-20 sm:h-22 rounded-2xl font-bold text-sm sm:text-base flex flex-col items-center justify-center p-2 transition-all duration-300 cursor-pointer border ${
                isMatched
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 scale-[1.02]'
                  : isFlipped
                  ? 'bg-[#f2ca50] border-white text-[#1a1200] shadow-md'
                  : 'bg-[#171f33] border-[#293552] text-violet-300/60 hover:bg-[#222d4a]'
              }`}
            >
              {isFlipped ? (
                <>
                  <span className="text-[9px] font-mono uppercase opacity-70">
                    {card.lang === 'en' ? '🇬🇧 EN' : '🇫🇷 FR'}
                  </span>
                  <span>{card.text}</span>
                </>
              ) : (
                <span className="material-symbols-outlined text-2xl opacity-60">style</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// =====================================================================
// #13 BEAT THE CLOCK — Sprint 45s · Deck mélangé · Bonus temps combo x3
// =====================================================================
export const BeatTheClockGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const deck = useMemo(() => shuffleArray(BEAT_THE_CLOCK_WORDS), []);
  const targetGoal = 7;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(45);
  const [isFinished, setIsFinished] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (isFinished) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isFinished]);

  useEffect(() => {
    if (!isFinished && timeLeft === 0) {
      setIsFinished(true);
      sfx.playWrong();
      onErrorRef.current();
    }
  }, [timeLeft, isFinished]);

  const current = deck[currentIndex % deck.length];
  const options = useMemo(() => shuffleArray(current.options), [current]);

  const handleChoice = useCallback(
    (opt: string) => {
      if (isFinished) return;
      sfx.playPop();
      if (opt === current.correct) {
        sfx.playCorrect();
        const nextScore = score + 1;
        const nextCombo = combo + 1;
        setScore(nextScore);
        setCombo(nextCombo);
        if (nextCombo % 3 === 0) {
          setTimeLeft((t) => t + 2);
        }
        if (nextScore >= targetGoal) {
          setIsFinished(true);
          safeTimeout(onSuccess, 300);
        } else {
          setCurrentIndex((i) => i + 1);
        }
      } else {
        setCombo(0);
        onError();
      }
    },
    [isFinished, current.correct, score, combo, onSuccess, onError, safeTimeout]
  );

  useOptionKeyboardShortcuts(
    !isFinished,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak ? () => speak(current.en) : undefined
  );

  return (
    <div className="space-y-4 text-center">
      <div className="flex items-center justify-between px-2 text-xs font-mono font-bold tabular-nums">
        <span className={timeLeft <= 10 ? 'text-rose-400' : 'text-amber-300'}>
          ⏱ {timeLeft}s {combo >= 3 && <span className="text-emerald-400">(🔥 x{combo})</span>}
        </span>
        <span className="text-emerald-400">
          Objectif : {score}/{targetGoal}
        </span>
      </div>

      <div className="p-5 bg-[#0c1322] rounded-2xl border border-red-500/35 space-y-1">
        <span className="text-[10px] text-[#99907c] font-mono block">TRADUIS EN 1 RÉFLEXE (1-3)</span>
        <div className="flex items-center justify-center gap-2">
          <h4 className="font-serif font-black text-3xl text-white">{current.en}</h4>
          {speak && (
            <button
              type="button"
              onClick={() => speak(current.en)}
              className="p-1.5 rounded-lg bg-[#191f2f] text-[#f2ca50] hover:bg-[#252e45] cursor-pointer"
              title="Prononcer (R)"
            >
              <span className="material-symbols-outlined text-base">volume_up</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {options.map((opt, idx) => (
          <button
            key={opt}
            type="button"
            disabled={isFinished}
            onClick={() => handleChoice(opt)}
            className="min-h-[50px] py-3.5 px-3 rounded-xl bg-[#191f2f] hover:bg-[#232c42] border border-[#26314c] text-sm sm:text-base font-bold text-white transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
          >
            <span className="text-[11px] font-mono text-rose-300">{idx + 1}.</span>
            <span>{opt}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// =====================================================================
// #14 WORD SNAKE — Chaîne complète sur les 4 maillons + Breadcrumb visuel
// =====================================================================
export const WordSnakeGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [chain, setChain] = useState<string[]>([WORD_SNAKE_CHAINS[0].current]);
  const [isDone, setIsDone] = useState(false);
  const safeTimeout = useSafeTimeouts();

  const item = WORD_SNAKE_CHAINS[stepIdx];
  const options = useMemo(() => shuffleArray(item.options), [item]);

  const handleChoice = useCallback(
    (word: string) => {
      if (isDone) return;
      sfx.playPop();
      if (word === item.correct) {
        sfx.playCorrect();
        if (speak) speak(word);
        setChain((prev) => [...prev, word]);
        if (stepIdx + 1 >= WORD_SNAKE_CHAINS.length) {
          setIsDone(true);
          safeTimeout(onSuccess, 550);
        } else {
          setStepIdx((s) => s + 1);
        }
      } else {
        onError();
      }
    },
    [isDone, item.correct, speak, stepIdx, onSuccess, onError, safeTimeout]
  );

  useOptionKeyboardShortcuts(!isDone, options.length, (idx) => handleChoice(options[idx]));

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={stepIdx + (isDone ? 1 : 0)}
        total={WORD_SNAKE_CHAINS.length}
        label="Chaîne Morphologique"
        accentClass="text-lime-300"
      />

      {/* Visual Snake Chain Breadcrumb */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs font-mono">
        {chain.map((w, idx) => (
          <React.Fragment key={`${w}-${idx}`}>
            <span className="px-2.5 py-1 rounded-lg bg-lime-500/15 border border-lime-400/40 text-lime-200 font-bold">
              {w}
            </span>
            {idx < chain.length - 1 && <span className="text-[#f2ca50]">→</span>}
          </React.Fragment>
        ))}
      </div>

      {!isDone && (
        <>
          <div className="p-4 bg-[#0c1322] rounded-2xl border border-lime-500/35">
            <span className="text-[10px] text-lime-400 font-mono block">MAILLON ACTUEL</span>
            <h4 className="font-serif font-black text-3xl text-white mt-1 tracking-wider">
              {item.current.slice(0, -1)}
              <span className="text-[#f2ca50] underline font-extrabold">{item.lastLetter}</span>
            </h4>
            <p className="text-xs text-[#cbd5e1] mt-1">
              Choisis le mot commençant par la lettre pivot{' '}
              <strong className="text-[#f2ca50]">&ldquo;{item.lastLetter}&rdquo;</strong> :
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {options.map((opt, idx) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleChoice(opt)}
                className="min-h-[50px] py-3.5 px-2 rounded-xl bg-[#191f2f] hover:bg-[#232c42] border border-[#26314c] text-sm sm:text-base font-mono font-bold text-white transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <span className="text-[11px] text-lime-300">{idx + 1}.</span>
                <span>{opt}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

// =====================================================================
// #15 RIDDLE SOLVER — 3 Énigmes + Indice Bilingue + Audio
// =====================================================================
export const RiddleSolverGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(RIDDLE_ITEMS).slice(0, 3), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [showClue, setShowClue] = useState(false);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const options = useMemo(() => shuffleArray(item.options), [item]);

  useEffect(() => {
    setShowClue(false);
    setSolved(false);
  }, [roundIdx]);

  const handleChoice = useCallback(
    (opt: string) => {
      if (solved) return;
      sfx.playPop();
      if (opt === item.correct) {
        setSolved(true);
        sfx.playCorrect();
        if (speak) speak(item.correct);
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, item.correct, speak, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  useOptionKeyboardShortcuts(
    !solved,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak ? () => speak(item.riddle) : undefined,
    () => setShowClue(true)
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Énigme Culturelle"
        accentClass="text-yellow-300"
        hintLabel="Traduire mot clé (H)"
        hintDisabled={showClue || solved}
        onHint={() => setShowClue(true)}
        onAudio={speak ? () => speak(item.riddle) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-yellow-500/35 space-y-2">
        <p className="font-serif text-base sm:text-lg text-white leading-relaxed italic">
          &ldquo;{item.riddle}&rdquo;
        </p>
        {showClue && item.clueFr && (
          <p className="text-xs font-mono text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-1.5">
            💡 Indice 20-Skills : {item.clueFr}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {options.map((opt, idx) => (
          <button
            key={opt}
            type="button"
            disabled={solved}
            onClick={() => handleChoice(opt)}
            className={`min-h-[50px] py-3.5 px-3 rounded-xl border text-sm sm:text-base font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              solved && opt === item.correct
                ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white active:scale-95'
            }`}
          >
            <span className="text-[11px] font-mono text-yellow-300">{idx + 1}.</span>
            <span>{opt}</span>
          </button>
        ))}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-emerald-300">✓ Réponse :</strong> {item.explanation}
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Énigme suivante →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #16 TONE DETECTOR — 3 Manches + Lecture audio + Analyse pragmatique
// =====================================================================
export const ToneDetectorGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(TONE_DETECTOR_ITEMS).slice(0, 3), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const options = useMemo(() => shuffleArray(item.options), [item]);

  useEffect(() => {
    setEliminated([]);
    setSolved(false);
  }, [roundIdx]);

  const handleChoice = useCallback(
    (choice: string) => {
      if (solved || eliminated.includes(choice)) return;
      sfx.playPop();
      if (choice === item.correct) {
        setSolved(true);
        sfx.playCorrect();
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, eliminated, item.correct, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  const handleBoost = useCallback(() => {
    if (eliminated.length > 0 || solved) return;
    sfx.playPop();
    setEliminated(options.filter((o) => o !== item.correct).slice(0, 2));
  }, [eliminated.length, solved, options, item.correct]);

  useOptionKeyboardShortcuts(
    !solved,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak ? () => speak(item.quote.replace(/"/g, '')) : undefined,
    handleBoost
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Pragmatique & Registre"
        accentClass="text-pink-300"
        hintLabel="50/50 (H)"
        hintDisabled={eliminated.length > 0 || solved}
        onHint={handleBoost}
        onAudio={speak ? () => speak(item.quote.replace(/"/g, '')) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-pink-500/35">
        <span className="text-[10px] text-pink-400 font-mono block mb-1">ANALYSE DU TON</span>
        <p className="font-serif text-base sm:text-lg text-white italic leading-relaxed">{item.quote}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {options.map((opt, idx) => {
          const isOut = eliminated.includes(opt);
          const isWin = solved && opt === item.correct;
          return (
            <button
              key={opt}
              type="button"
              disabled={isOut || solved}
              onClick={() => handleChoice(opt)}
              className={`min-h-[50px] py-3.5 px-3 rounded-xl border text-sm sm:text-base font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isWin
                  ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                  : isOut
                  ? 'bg-[#090d18] border-white/5 text-slate-600 line-through opacity-40'
                  : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white active:scale-95'
              }`}
            >
              <span className="text-[11px] font-mono text-pink-300">{idx + 1}.</span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-emerald-300">✓ Analyse :</strong> {item.analysis}
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Réplique suivante →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #17 UK VS US MATCH — 4 Manches + Audio + Explication culturelle
// =====================================================================
export const UkVsUsGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(UK_VS_US_ITEMS).slice(0, 4), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const options = useMemo(() => shuffleArray(item.options), [item]);

  useEffect(() => {
    setSolved(false);
  }, [roundIdx]);

  const cleanUk = item.uk.replace(/🇬🇧/g, '').trim();

  const handleChoice = useCallback(
    (opt: string) => {
      if (solved) return;
      sfx.playPop();
      if (opt === item.correct) {
        setSolved(true);
        sfx.playCorrect();
        if (speak) speak(opt.replace(/🇺🇸/g, '').trim());
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, item.correct, speak, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  useOptionKeyboardShortcuts(
    !solved,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak ? () => speak(cleanUk) : undefined
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Variantes Transatlantiques"
        accentClass="text-sky-300"
        onAudio={speak ? () => speak(cleanUk) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-sky-500/35">
        <span className="text-[10px] text-sky-400 font-mono block">ROYAUME-UNI</span>
        <h4 className="font-serif font-black text-3xl text-white mt-1">{item.uk}</h4>
        <span className="text-xs text-[#9db0d5] mt-1 block">Quel est son jumeau américain ?</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {options.map((opt, idx) => (
          <button
            key={opt}
            type="button"
            disabled={solved}
            onClick={() => handleChoice(opt)}
            className={`min-h-[50px] py-3.5 px-2 rounded-xl border text-sm sm:text-base font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              solved && opt === item.correct
                ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white active:scale-95'
            }`}
          >
            <span className="text-[11px] font-mono text-sky-300">{idx + 1}.</span>
            <span>{opt}</span>
          </button>
        ))}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-emerald-300">✓ Usage comparé :</strong> {item.explanation}
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Équivalent suivant →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #18 IDIOM HUNTER — 4 Manches + Sens littéral vs figuré + Audio
// =====================================================================
export const IdiomHunterGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(IDIOM_HUNTER_ITEMS).slice(0, 4), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];
  const options = useMemo(() => shuffleArray(item.options), [item]);

  useEffect(() => {
    setSolved(false);
  }, [roundIdx]);

  const handleChoice = useCallback(
    (opt: string) => {
      if (solved) return;
      sfx.playPop();
      if (opt === item.correct) {
        setSolved(true);
        sfx.playCorrect();
        if (speak) speak(item.idiom);
        if (roundIdx + 1 >= rounds.length) {
          safeTimeout(onSuccess, 1000);
        }
      } else {
        onError();
      }
    },
    [solved, item.correct, item.idiom, speak, roundIdx, rounds.length, onSuccess, onError, safeTimeout]
  );

  useOptionKeyboardShortcuts(
    !solved,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak ? () => speak(item.idiom) : undefined
  );

  return (
    <div className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Métaphores Idiomatiques"
        accentClass="text-amber-400"
        onAudio={speak ? () => speak(item.idiom) : undefined}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-amber-500/35">
        <span className="text-[10px] text-amber-400 font-mono block">EXPRESSION IDIOMATIQUE</span>
        <h4 className="font-serif font-black text-2xl sm:text-3xl text-white mt-1">
          &ldquo;{item.idiom}&rdquo;
        </h4>
        <p className="text-xs text-[#9db0d5] mt-1.5 italic">Exemple : {item.example}</p>
      </div>

      <div className="space-y-2.5">
        {options.map((opt, idx) => (
          <button
            key={opt}
            type="button"
            disabled={solved}
            onClick={() => handleChoice(opt)}
            className={`w-full min-h-[48px] p-4 rounded-xl border text-sm sm:text-base font-bold text-left transition-all flex items-center gap-3 cursor-pointer ${
              solved && opt === item.correct
                ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white'
            }`}
          >
            <span className="w-6 h-6 rounded-md bg-[#0c1322] border border-white/10 text-[11px] font-mono text-amber-400 flex items-center justify-center shrink-0">
              {idx + 1}
            </span>
            <span>{opt}</span>
          </button>
        ))}
      </div>

      {solved && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40 text-xs text-emerald-100 space-y-2 text-left">
          <p>
            <strong className="text-amber-300">Piège mot-à-mot :</strong> « {item.literal} » ·{' '}
            <strong className="text-emerald-300">Sens réel :</strong> {item.correct}.
          </p>
          {roundIdx + 1 < rounds.length && (
            <button
              type="button"
              onClick={() => {
                sfx.playPop();
                setRoundIdx((r) => r + 1);
              }}
              className="w-full py-2.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Expression suivante →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// #19 SPELLING BEE — 3 Mots dictés + Gabarit visuel + Indice lettre
// =====================================================================
export const SpellingBeeGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const rounds = useMemo(() => shuffleArray(SPELLING_BEE_ITEMS).slice(0, 3), []);
  const [roundIdx, setRoundIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [solved, setSolved] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const safeTimeout = useSafeTimeouts();
  const item = rounds[roundIdx];

  useEffect(() => {
    setTyped('');
    setSolved(false);
    setHintsUsed(0);
    speak(rounds[roundIdx].word);
  }, [roundIdx, rounds]);

  const handleRevealNextLetter = () => {
    if (solved || hintsUsed >= 2) return;
    let matchLen = 0;
    const upper = typed.trim().toUpperCase();
    while (matchLen < upper.length && upper[matchLen] === item.word[matchLen]) {
      matchLen++;
    }
    if (matchLen < item.word.length) {
      sfx.playPop();
      setTyped(item.word.slice(0, matchLen + 1));
      setHintsUsed((h) => h + 1);
    }
  };

  const handleValidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (solved) return;
    if (typed.trim().toUpperCase() === item.word) {
      setSolved(true);
      sfx.playCorrect();
      if (roundIdx + 1 >= rounds.length) {
        safeTimeout(onSuccess, 600);
      }
    } else {
      onError();
    }
  };

  return (
    <form onSubmit={handleValidate} className="space-y-4 text-center">
      <RoundProgressHeader
        current={roundIdx + (solved ? 1 : 0)}
        total={rounds.length}
        label="Championnat d'Orthographe"
        accentClass="text-emerald-400"
        hintLabel={`Révéler lettre (${2 - hintsUsed})`}
        hintDisabled={solved || hintsUsed >= 2}
        onHint={handleRevealNextLetter}
      />

      <div className="p-4 bg-[#0c1322] rounded-2xl border border-emerald-600/35 space-y-2.5">
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => speak(item.word)}
            className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-600/35 transition-transform active:scale-90 cursor-pointer"
          >
            <span className="material-symbols-outlined text-2xl">volume_up</span>
          </button>
          <button
            type="button"
            onClick={() => speakSlowly(item.word, speak)}
            className="px-3 py-1.5 rounded-xl bg-[#191f2f] hover:bg-[#232c42] border border-emerald-500/30 text-emerald-300 text-xs font-mono font-bold cursor-pointer"
          >
            0.7× Articulation
          </button>
        </div>

        <span className="text-xs text-emerald-400 font-mono block">
          Phonétique : {item.phonetic} · {item.word.length} lettres
        </span>
        <p className="text-xs text-[#dce2f8]">Indice : {item.clue}</p>

        {/* Visual letter slots */}
        <div className="flex flex-wrap items-center justify-center gap-1 pt-1">
          {item.word.split('').map((_, idx) => {
            const ch = typed[idx] || '';
            return (
              <span
                key={idx}
                className={`w-7 h-8 rounded-lg font-mono font-black text-sm flex items-center justify-center border ${
                  solved
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : ch
                    ? 'bg-[#f2ca50]/20 border-[#f2ca50] text-[#f2ca50]'
                    : 'bg-[#141c2e] border-white/10 text-slate-600'
                }`}
              >
                {ch || '·'}
              </span>
            );
          })}
        </div>
      </div>

      {!solved ? (
        <div className="space-y-2.5">
          <input
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            placeholder="Tape l'orthographe exacte..."
            maxLength={item.word.length + 3}
            className="w-full px-4 py-3.5 rounded-xl bg-[#191f2f] border border-[#2a3654] text-center font-mono font-black text-xl sm:text-2xl text-white tracking-widest focus:outline-none focus:border-[#f2ca50]"
            autoFocus
          />
          <button
            type="submit"
            disabled={!typed.trim()}
            className="w-full min-h-[46px] py-3 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#3c2f00] font-black text-sm uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-45"
          >
            Vérifier l&apos;orthographe
          </button>
        </div>
      ) : (
        roundIdx + 1 < rounds.length && (
          <button
            type="button"
            onClick={() => {
              sfx.playPop();
              setRoundIdx((r) => r + 1);
            }}
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#052e16] font-black text-xs uppercase tracking-wider cursor-pointer"
          >
            Mot suivant ({roundIdx + 2}/{rounds.length}) →
          </button>
        )
      )}
    </form>
  );
};

// =====================================================================
// #20 BOSS BATTLE — Citadelle 5 Manches · Critique · Audio · Tactique 50/50
// =====================================================================
export const BossBattleGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
}> = ({ onSuccess, onError, speak }) => {
  const [currentRound, setCurrentRound] = useState(0);
  const [bossHp, setBossHp] = useState(100);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [boostUsed, setBoostUsed] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const safeTimeout = useSafeTimeouts();

  const round = BOSS_BATTLE_ROUNDS[currentRound];
  const options = useMemo(() => shuffleArray(round.options), [round]);

  useEffect(() => {
    setEliminated([]);
  }, [currentRound]);

  const handleChoice = useCallback(
    (opt: string) => {
      if (isDone || eliminated.includes(opt)) return;
      sfx.playPop();
      if (opt === round.correct) {
        sfx.playCorrect();
        const isLast = currentRound + 1 >= BOSS_BATTLE_ROUNDS.length;
        const newHp = isLast ? 0 : Math.max(0, bossHp - round.damage);
        setBossHp(newHp);

        if (isLast || newHp <= 0) {
          setIsDone(true);
          safeTimeout(onSuccess, 550);
        } else {
          setCurrentRound((r) => r + 1);
        }
      } else {
        onError();
      }
    },
    [isDone, eliminated, round.correct, round.damage, currentRound, bossHp, onSuccess, onError, safeTimeout]
  );

  const handleTacticalBoost = useCallback(() => {
    if (boostUsed || isDone) return;
    sfx.playPop();
    setBoostUsed(true);
    setEliminated(options.filter((o) => o !== round.correct).slice(0, 2));
  }, [boostUsed, isDone, options, round.correct]);

  useOptionKeyboardShortcuts(
    !isDone,
    options.length,
    (idx) => handleChoice(options[idx]),
    speak && round.speakHint ? () => speak(round.speakHint!) : undefined,
    handleTacticalBoost
  );

  return (
    <div className="space-y-4 text-center">
      {/* Boss Health Bar */}
      <div className="p-3.5 bg-[#0c1322] rounded-2xl border border-yellow-500/45 space-y-2">
        <div className="flex items-center justify-between text-xs font-mono font-bold tabular-nums">
          <span className="text-yellow-400">👑 GARDIEN SUPRÊME</span>
          <span className="text-rose-400">{bossHp} / 100 HP</span>
        </div>
        <div className="w-full h-3 bg-gray-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-yellow-500 to-rose-500 transition-all duration-300"
            style={{ width: `${bossHp}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-[#f2ca50]">
            MANCHE {currentRound + 1}/{BOSS_BATTLE_ROUNDS.length} · {round.type.toUpperCase()}
          </span>
          <button
            type="button"
            disabled={boostUsed || isDone}
            onClick={handleTacticalBoost}
            className="px-2 py-0.5 rounded bg-[#191f2f] border border-[#f2ca50]/35 text-[#f2ca50] font-bold cursor-pointer disabled:opacity-40"
          >
            Tactique 50/50 (H)
          </button>
        </div>
      </div>

      <div className="p-4 bg-[#191f2f] rounded-2xl border border-white/10 space-y-2">
        <h4 className="font-serif font-bold text-base sm:text-lg text-white">{round.prompt}</h4>
        {speak && round.speakHint && (
          <button
            type="button"
            onClick={() => speak(round.speakHint!)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0c1322] text-[#38bdf8] text-xs font-mono font-bold cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">volume_up</span>
            <span>Écouter indice (R)</span>
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {options.map((opt, idx) => {
          const isOut = eliminated.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              disabled={isOut || isDone}
              onClick={() => handleChoice(opt)}
              className={`w-full min-h-[48px] p-4 rounded-xl border text-sm sm:text-base font-bold text-left transition-all flex items-center gap-3 cursor-pointer ${
                isOut
                  ? 'bg-[#090d18] border-white/5 text-slate-600 line-through opacity-40'
                  : 'bg-[#191f2f] hover:bg-[#232c42] border-[#26314c] text-white'
              }`}
            >
              <span className="w-6 h-6 rounded-md bg-[#0c1322] border border-white/10 text-[11px] font-mono text-yellow-400 flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// =====================================================================
// #21 SPEED MENTAL MATH — Défi 5 Questions + 6 Astuces + Raccourcis 1-4
// =====================================================================
export const SpeedMentalMathGame: React.FC<{
  onSuccess: () => void;
  onError: () => void;
  speak?: (text: string) => void;
  playerLevel?: number;
}> = ({ onSuccess, onError, speak }) => {
  const TARGET_SOLVED = 5;
  const problemsDeck = useMemo(() => shuffleArray(SPEED_MATH_PROBLEMS).slice(0, TARGET_SOLVED), []);
  const [problemIndex, setProblemIndex] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [eliminatedOpts, setEliminatedOpts] = useState<number[]>([]);
  const [activeTab, setActiveTab] = useState<'play' | 'cheatsheet'>('play');
  const [timeLeft, setTimeLeft] = useState(25);
  const safeTimeout = useSafeTimeouts();
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const problem = problemsDeck[problemIndex % problemsDeck.length];

  useEffect(() => {
    if (isAnswered || activeTab !== 'play') return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [isAnswered, activeTab, problemIndex]);

  useEffect(() => {
    if (isAnswered || activeTab !== 'play') return;
    if (timeLeft === 0) {
      sfx.playWrong();
      onErrorRef.current();
      setIsAnswered(true);
      setIsCorrect(false);
    }
  }, [timeLeft, isAnswered, activeTab]);

  useEffect(() => {
    setEliminatedOpts([]);
    if (problem && speak && activeTab === 'play') {
      speak(problem.enAudioPhrase);
    }
  }, [problemIndex, activeTab, problem]);

  const handleSelectOption = useCallback(
    (opt: number) => {
      if (isAnswered || eliminatedOpts.includes(opt)) return;
      setSelectedOption(opt);
      setIsAnswered(true);

      if (opt === problem.correctAnswer) {
        sfx.playCorrect();
        setIsCorrect(true);
        const nextSolved = solvedCount + 1;
        setSolvedCount(nextSolved);
        setStreak((st) => st + 1);
        if (nextSolved >= TARGET_SOLVED) {
          safeTimeout(onSuccess, 950);
        }
      } else {
        sfx.playWrong();
        setIsCorrect(false);
        setStreak(0);
        onError();
      }
    },
    [isAnswered, eliminatedOpts, problem.correctAnswer, solvedCount, onSuccess, onError, safeTimeout]
  );

  const handleNextProblem = () => {
    sfx.playPop();
    setIsAnswered(false);
    setSelectedOption(null);
    setTimeLeft(25);
    setProblemIndex((prev) => (prev + 1) % problemsDeck.length);
  };

  const handleBoost = useCallback(() => {
    if (isAnswered || eliminatedOpts.length > 0) return;
    const wrongs = problem.options.filter((o) => o !== problem.correctAnswer).slice(0, 2);
    sfx.playPop();
    setEliminatedOpts(wrongs);
  }, [isAnswered, eliminatedOpts.length, problem.options, problem.correctAnswer]);

  useOptionKeyboardShortcuts(
    activeTab === 'play' && !isAnswered,
    problem.options.length,
    (idx) => handleSelectOption(problem.options[idx]),
    speak ? () => speak(problem.enAudioPhrase) : undefined,
    handleBoost
  );

  return (
    <div className="space-y-5 max-w-2xl mx-auto text-slate-100 select-none">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c1322] via-[#172554]/40 to-[#0c1322] border border-[#f2ca50]/50 p-4 sm:p-5 shadow-xl text-center">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#f2ca50]/15 border border-[#f2ca50]/40 text-[#f2ca50] text-xs font-mono font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-[15px]">calculate</span>
            Speed Mental Math
          </div>

          <div className="inline-flex p-0.5 rounded-xl bg-[#070b14] border border-[#232a3a]">
            <button
              type="button"
              onClick={() => setActiveTab('play')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'play' ? 'bg-[#f2ca50] text-[#1e1b4b]' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              Défi ({solvedCount}/{TARGET_SOLVED})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cheatsheet')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'cheatsheet' ? 'bg-[#f2ca50] text-[#1e1b4b]' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              6 Astuces Secrètes
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 flex items-center justify-around text-xs font-mono tabular-nums">
          <span className="text-emerald-300 font-bold">
            Résolus : {solvedCount}/{TARGET_SOLVED}
          </span>
          <span className="text-amber-400">🔥 Série : {streak}</span>
          <span className={timeLeft <= 7 ? 'text-rose-400 font-bold' : 'text-[#38bdf8]'}>
            ⏱ {timeLeft}s
          </span>
        </div>
      </div>

      {activeTab === 'cheatsheet' ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#070b14] border border-[#f2ca50]/40 space-y-3">
            <h4 className="font-serif font-bold text-base text-[#f2ca50] flex items-center gap-2">
              <span className="material-symbols-outlined">menu_book</span>
              Guide du Calcul Mental Éclair
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#0c1424] border border-[#232a3a]">
                <strong className="text-[#ffe088] block font-mono">1. La Règle du 11</strong>
                <p className="text-[#cbd5e1] mt-0.5">
                  35 × 11 ➔ 3 + 5 = 8 au milieu ➔ <em className="text-[#38bdf8]">385</em>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c1424] border border-[#232a3a]">
                <strong className="text-[#ffe088] block font-mono">2. Carré finissant par 5</strong>
                <p className="text-[#cbd5e1] mt-0.5">
                  25² ➔ 2 × (2+1) = 6 puis 25 ➔ <em className="text-[#38bdf8]">625</em>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c1424] border border-[#232a3a]">
                <strong className="text-[#ffe088] block font-mono">3. Complément à 100</strong>
                <p className="text-[#cbd5e1] mt-0.5">
                  100 - 37 ➔ (9-3)(10-7) ➔ <em className="text-[#38bdf8]">63</em>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c1424] border border-[#232a3a]">
                <strong className="text-[#ffe088] block font-mono">4. Doubler & Diviser</strong>
                <p className="text-[#cbd5e1] mt-0.5">
                  16 × 25 ➔ 8 × 50 = <em className="text-[#38bdf8]">400</em>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c1424] border border-[#232a3a]">
                <strong className="text-[#ffe088] block font-mono">5. Pourcentage 15%</strong>
                <p className="text-[#cbd5e1] mt-0.5">
                  15% de 80 ➔ 10% (8) + moitié (4) = <em className="text-[#38bdf8]">12</em>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c1424] border border-[#232a3a]">
                <strong className="text-[#ffe088] block font-mono">6. Arrondi 19 / 99</strong>
                <p className="text-[#cbd5e1] mt-0.5">
                  19 × 7 ➔ (20 × 7) - 7 = <em className="text-[#38bdf8]">133</em>.
                </p>
              </div>
            </div>
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('play')}
                className="px-5 py-2 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#1e1b4b] font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Retour au Défi
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <RoundProgressHeader
            current={solvedCount}
            total={TARGET_SOLVED}
            label="Heuristique Numérique"
            accentClass="text-[#f2ca50]"
            hintLabel="50/50 (H)"
            hintDisabled={isAnswered || eliminatedOpts.length > 0}
            onHint={handleBoost}
            onAudio={speak ? () => speak(problem.enAudioPhrase) : undefined}
          />

          <div className="relative p-5 rounded-2xl bg-gradient-to-br from-[#0c1424] to-[#080d19] border border-[#f2ca50]/40 shadow-xl text-center space-y-2.5">
            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#38bdf8]/15 border border-[#38bdf8]/40 text-[#7dd3fc] text-[11px] font-mono font-bold">
              {problem.frContext}
            </span>
            <div className="py-1">
              <span className="font-mono tabular-nums font-black text-4xl sm:text-5xl text-[#f2ca50] tracking-wider">
                {problem.expression} = ?
              </span>
            </div>
            <p className="font-serif italic text-base text-slate-200">
              &ldquo;{problem.enQuestion}&rdquo;
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {problem.options.map((opt, idx) => {
              const isOut = eliminatedOpts.includes(opt);
              const isSelected = selectedOption === opt;
              const isCorrectOpt = opt === problem.correctAnswer;

              let btnStyle =
                'bg-[#0e172a] hover:bg-[#182337] border-2 border-[#232a3a] text-white hover:border-[#f2ca50]/60';
              if (isOut) {
                btnStyle = 'bg-[#080c17] border border-slate-800 text-slate-600 line-through opacity-40';
              } else if (isAnswered) {
                if (isCorrectOpt) {
                  btnStyle = 'bg-emerald-950/80 border-2 border-emerald-400 text-emerald-300 font-black';
                } else if (isSelected) {
                  btnStyle = 'bg-rose-950/80 border-2 border-rose-500 text-rose-300 font-bold';
                } else {
                  btnStyle = 'bg-[#0a0f1d] border border-slate-800 text-slate-500 opacity-50';
                }
              }

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={isAnswered || isOut}
                  onClick={() => handleSelectOption(opt)}
                  className={`min-h-[56px] p-4 rounded-xl font-mono tabular-nums text-xl sm:text-2xl font-bold transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${btnStyle}`}
                >
                  <span className="text-xs text-[#f2ca50] opacity-75">{idx + 1}.</span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          {isAnswered && (
            <div
              className={`p-4 rounded-2xl border-2 space-y-2 ${
                isCorrect ? 'bg-emerald-950/55 border-emerald-500/70' : 'bg-rose-950/55 border-rose-500/70'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-bold text-[#f2ca50]">{problem.trickTitle}</span>
                <span className="font-black text-white">Réponse : {problem.correctAnswer}</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                💡 <strong className="text-white">Astuce :</strong> {problem.trickRule}
              </p>
              {solvedCount < TARGET_SOLVED && (
                <div className="pt-1 text-right">
                  <button
                    type="button"
                    onClick={handleNextProblem}
                    className="px-4 py-2 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#1e1b4b] font-bold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Question Suivante →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
