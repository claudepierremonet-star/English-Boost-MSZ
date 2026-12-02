import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TWENTY_GAMES_METADATA,
  WORD_SEARCH_PUZZLES,
  SENTENCE_BUILDER_ITEMS,
  AUDIO_BLITZ_ITEMS,
  ANTONYM_SYNONYM_ITEMS,
  ODD_ONE_OUT_ITEMS,
  FILL_THE_BLANK_ITEMS,
  TRUE_OR_FALSE_ITEMS,
  MEMORY_PAIRS_DATA,
  RIDDLE_ITEMS,
  TONE_DETECTOR_ITEMS,
  UK_VS_US_ITEMS,
  IDIOM_HUNTER_ITEMS,
  SPELLING_BEE_ITEMS,
  BOSS_BATTLE_ROUNDS,
  type ArcadeProgressionState
} from '../src/data/twentyGamesData.ts';
import {
  TWENTY_MASTER_SKILLS_META,
  buildGamesEcosystemSkillSummary,
  computeMasterSkillPerformanceSummary,
  computeRoundAccuracyPct,
  createEmptyGamesPerformanceStore,
  formatDurationCompact,
  recordGamePerformanceOutcome,
  resolveGame20SkillsProfile
} from '../src/utils/games20SkillsEngine.ts';

test('TWENTY_MASTER_SKILLS_META exposes all 20 Master Skills aligned with skills/index.json', () => {
  assert.equal(TWENTY_MASTER_SKILLS_META.length, 20);
  const uniqueIds = new Set(TWENTY_MASTER_SKILLS_META.map((s) => s.id));
  assert.equal(uniqueIds.size, 20);

  const indexPath = path.resolve(process.cwd(), 'skills/index.json');
  const raw = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as {
    skills: Array<{ id: string; tier: string }>;
  };
  const masterRegistryIds = new Set(
    raw.skills.filter((s) => s.tier === 'master').map((s) => s.id)
  );
  assert.equal(masterRegistryIds.size, 20);
  for (const sk of TWENTY_MASTER_SKILLS_META) {
    assert.ok(masterRegistryIds.has(sk.id), `Missing master skill in registry: ${sk.id}`);
  }
});

test('All 21 games resolve bespoke 3D profiles and collectively cover all 20 Master Skills', () => {
  assert.equal(TWENTY_GAMES_METADATA.length, 21);
  const coveredSkillIds = new Set<string>();

  for (const game of TWENTY_GAMES_METADATA) {
    const profile = resolveGame20SkillsProfile(game);
    assert.equal(profile.gameId, game.id);
    assert.ok(profile.primarySkills.length >= 4, `Expected >=4 primary skills for ${game.id}`);
    assert.match(profile.primaryAccentHex, /^#[0-9a-f]{6}$/i);
    assert.match(profile.secondaryAccentHex, /^#[0-9a-f]{6}$/i);
    assert.ok(profile.uxBoostHeadlineFr.length > 10);
    assert.ok(profile.interactionCueFr.length > 6);
    assert.equal(profile.activeSkillsRatioPct, 100);

    for (const sk of profile.primarySkills) {
      coveredSkillIds.add(sk.id);
    }
  }

  assert.equal(
    coveredSkillIds.size,
    20,
    'Every single one of the 20 Master Skills must empower at least one of the 21 games'
  );
});

test('buildGamesEcosystemSkillSummary computes unlocked, completed, and filtered enabled counts', () => {
  const progression: ArcadeProgressionState = {
    points: 420,
    level: 5,
    unlockedMaxGameNumber: 7,
    completedGames: ['speed-match', 'word-scramble', 'word-search', 'verb-master', 'astro-hangman'],
    activeSession: null
  };

  const fullSummary = buildGamesEcosystemSkillSummary(TWENTY_GAMES_METADATA, progression);
  assert.equal(fullSummary.totalMasterSkills, 20);
  assert.equal(fullSummary.enabledMasterSkills, 20);
  assert.equal(fullSummary.totalGames, 21);
  assert.equal(fullSummary.completedGames, 5);
  assert.equal(fullSummary.unlockedGames, 7);
  assert.equal(fullSummary.completionRatePct, Math.round((5 / 21) * 100));
  assert.equal(fullSummary.coveredCategoriesCount, 6);

  const partialRegistry = TWENTY_MASTER_SKILLS_META.slice(0, 12).map((s, idx) => ({
    id: s.id,
    name: s.id,
    title: s.title,
    tier: 'master' as const,
    category: s.category,
    source: 'workspace' as const,
    skillFilePath: `skills/${s.id}/SKILL.md`,
    runtimeReadable: true,
    priority: idx + 1,
    enabled: idx < 10,
    description: s.title,
    triggers: [],
    antiTriggers: [],
    loadedInRuntime: true,
    instructionBytes: 1000,
    runtimeStatusReason: 'ok'
  }));

  const partialSummary = buildGamesEcosystemSkillSummary(
    TWENTY_GAMES_METADATA,
    progression,
    partialRegistry
  );
  assert.equal(partialSummary.enabledMasterSkills, 10);
});

test('20-Skills performance telemetry records real accuracy, fastest times, and Master Skill XP', () => {
  let store = createEmptyGamesPerformanceStore();
  const game = TWENTY_GAMES_METADATA[0]; // speed-match

  store = recordGamePerformanceOutcome(store, {
    game,
    won: true,
    durationMs: 18400,
    mistakes: 0,
    xpEarned: game.xpReward
  });

  const rec1 = store.byGameId[game.id];
  assert.equal(rec1.attempts, 1);
  assert.equal(rec1.wins, 1);
  assert.equal(rec1.bestTimeMs, 18400);
  assert.equal(rec1.bestAccuracyPct, 100);
  assert.equal(formatDurationCompact(rec1.bestTimeMs), '18.4s');

  store = recordGamePerformanceOutcome(store, {
    game,
    won: true,
    durationMs: 14200,
    mistakes: 1,
    xpEarned: game.xpReward
  });

  const rec2 = store.byGameId[game.id];
  assert.equal(rec2.attempts, 2);
  assert.equal(rec2.wins, 2);
  assert.equal(rec2.bestTimeMs, 14200);
  assert.equal(rec2.lastAccuracyPct, computeRoundAccuracyPct(1));

  const skillSummary = computeMasterSkillPerformanceSummary(store, TWENTY_GAMES_METADATA);
  assert.equal(skillSummary.length, 20);
  const perfOpt = skillSummary.find((s) => s.skill.id === 'performance-optimization');
  assert.ok(perfOpt && perfOpt.xpEarned > 0);
  assert.ok(perfOpt && perfOpt.winsCount === 2);
  assert.ok(perfOpt && perfOpt.associatedGames.length >= 1);
});

test('21-game progression storage unlock clamp and expanded multi-round game banks are complete', () => {
  const dataSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/data/twentyGamesData.ts'),
    'utf-8'
  );
  assert.doesNotMatch(dataSrc, /Math\.min\(20,\s*Number\(parsed\.unlockedMaxGameNumber\)/);
  assert.match(dataSrc, /TWENTY_GAMES_METADATA\.length/);

  assert.ok(WORD_SEARCH_PUZZLES.length >= 3);
  assert.ok(SENTENCE_BUILDER_ITEMS.length >= 8);
  assert.ok(AUDIO_BLITZ_ITEMS.length >= 6);
  assert.ok(ANTONYM_SYNONYM_ITEMS.length >= 8);
  assert.ok(ODD_ONE_OUT_ITEMS.length >= 8);
  assert.ok(FILL_THE_BLANK_ITEMS.length >= 8);
  assert.ok(TRUE_OR_FALSE_ITEMS.length >= 8);
  assert.equal(MEMORY_PAIRS_DATA.length, 6);
  assert.ok(RIDDLE_ITEMS.length >= 5);
  assert.ok(TONE_DETECTOR_ITEMS.length >= 5);
  assert.ok(UK_VS_US_ITEMS.length >= 8);
  assert.ok(IDIOM_HUNTER_ITEMS.length >= 6);
  assert.ok(SPELLING_BEE_ITEMS.length >= 8);
  assert.equal(BOSS_BATTLE_ROUNDS.length, 5);
});

test('Three.js 3D trophy scene and all 21 game engines satisfy architecture and wiring safeguards', () => {
  const sceneSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GameTrophyScene3D.tsx'),
    'utf-8'
  );
  assert.match(sceneSrc, /RoomEnvironment/);
  assert.match(sceneSrc, /PMREMGenerator/);
  assert.match(sceneSrc, /WEBGL_lose_context/);
  assert.match(sceneSrc, /\.dispose\(\)/);
  assert.match(sceneSrc, /ACESFilmicToneMapping/);

  const cityMapSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GamesCityMapView.tsx'),
    'utf-8'
  );
  assert.match(cityMapSrc, /<GameTrophyScene3D/);
  assert.match(cityMapSrc, /resolveGame20SkillsProfile/);
  assert.match(cityMapSrc, /<header/);

  const hubSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TwentyGamesHub.tsx'),
    'utf-8'
  );
  assert.match(hubSrc, /fetchSkillsRegistry/);
  assert.match(hubSrc, /<GameTrophyScene3D/);
  assert.match(hubSrc, /toggleSoundEffects/);
  for (const game of TWENTY_GAMES_METADATA) {
    assert.match(
      hubSrc,
      new RegExp(`case '${game.id}':`),
      `Missing ActiveGameRenderer case for ${game.id}`
    );
  }

  const enginesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ArcadeMiniGameEngines.tsx'),
    'utf-8'
  );
  assert.match(enginesSrc, /useOptionKeyboardShortcuts/);
  assert.match(enginesSrc, /WORD_SEARCH_PUZZLES/);
  assert.match(enginesSrc, /TARGET_SOLVED = 5/);

  const deckSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/StackedGamesShowcase.tsx'),
    'utf-8'
  );
  assert.match(deckSrc, /resolveGame20SkillsProfile/);
  assert.doesNotMatch(deckSrc, /animate-ping/);
  assert.doesNotMatch(deckSrc, /animate-pulse/);
});
