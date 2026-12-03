import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { LearningAttempt, UserProfile } from '../src/firebase/types';
import type { ThirtyDayDailyXpPoint } from '../src/firebase/client';
import { buildLessonCompletionTimeline } from '../src/utils/lessonCompletionTimeline.ts';
import {
  buildLinguisticRadarProfile,
  buildMonthlyProgressionCurveData
} from '../src/utils/progressD3Analytics.ts';

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'user-radar-1',
    displayName: 'Claire Moreau',
    email: 'claire@example.com',
    level: 'B2',
    heroImageURL: '',
    stats: {
      streakDays: 6,
      totalXp: 4200,
      weeklyXp: 1100,
      completedModules: 14,
      totalModules: 60,
      masteryPercentage: 74,
      studyMinutesToday: 25,
      studyMinutesTarget: 30,
      totalImmersionMinutes: 640,
      lastActiveDate: '2026-12-03'
    },
    ...overrides
  };
}

function makeAttempt(
  id: string,
  dateKey: string,
  moduleType: LearningAttempt['moduleType'],
  score: number,
  durationSeconds = 420
): LearningAttempt {
  return {
    attemptId: id,
    moduleId: `mod-${id}`,
    moduleType,
    title: `Module ${moduleType}`,
    level: 'B2',
    score,
    durationSeconds,
    completedAt: `${dateKey}T15:00:00`
  };
}

test('buildMonthlyProgressionCurveData computes cumulative XP, 7-day rolling averages, velocity, and pace benchmarks', () => {
  const refDate = new Date(2026, 11, 2, 12, 0, 0);
  const attempts: LearningAttempt[] = [
    makeAttempt('a1', '2026-11-22', 'grammar', 84, 600),
    makeAttempt('a2', '2026-11-28', 'speaking', 92, 900),
    makeAttempt('a3', '2026-12-02', 'listening_cinema', 95, 1200)
  ];

  const timeline = buildLessonCompletionTimeline({
    attempts,
    lessonCompletionDates: {},
    studyMinutesToday: 25,
    streakDays: 0,
    referenceDate: refDate
  });

  const dailyPoints: ThirtyDayDailyXpPoint[] = timeline.days.map((d, idx) => ({
    dateKey: d.dateKey,
    shortDate: d.shortDate,
    fullLabel: d.fullDateFr,
    xp: idx >= 23 ? 120 : 60,
    score: idx === 29 ? 95 : 82,
    sessionsCount: d.sessionsCount,
    source: 'firestore'
  }));

  const summary = buildMonthlyProgressionCurveData(dailyPoints, timeline.days);

  assert.equal(summary.points.length, 30);
  // 23 days * 60 + 7 days * 120 = 1380 + 840 = 2220
  assert.equal(summary.cumulativeMonthXp, 2220);
  assert.equal(summary.points[0].cumulativeXp, 60);
  assert.equal(summary.points[29].cumulativeXp, 2220);
  assert.equal(summary.points[29].paceBenchmarkXp, 2220);
  assert.equal(summary.latestRollingAvg7d, 120);
  assert.equal(summary.peakDailyXp, 120);
  // Recent 7 days (840 XP) vs prior 7 days (420 XP) => +100% velocity
  assert.equal(summary.monthVelocityPct, 100);
  assert.equal(summary.projectedNext30dXp, 3600);
  assert.equal(summary.points[29].accuracyScore, 95);
});

test('buildLinguisticRadarProfile builds all 7 authentic CEFR axes, benchmarks, and balance score', () => {
  const user = makeUser({
    level: 'C1',
    placementTest: {
      completedAt: '2026-11-01T10:00:00Z',
      estimatedCefr: 'B2',
      compositeCefr: 'B2',
      confidenceScore: 86,
      overallScore: 76,
      signalsCount: 5,
      skillScores: {
        vocabulary: 82,
        grammar: 78,
        listening: 74,
        reading: 85,
        writing: 65,
        speaking: 72
      },
      identifiedWeaknesses: ['writing'],
      recommendedTrack: 'balanced',
      speakingAssessedViaMic: true
    }
  });

  const attempts: LearningAttempt[] = [
    makeAttempt('r1', '2026-11-29', 'reading', 94),
    makeAttempt('r2', '2026-11-30', 'grammar_battle', 88),
    makeAttempt('r3', '2026-12-01', 'writing', 58),
    makeAttempt('r4', '2026-12-02', 'speaking', 81)
  ];

  const profile = buildLinguisticRadarProfile({ user, attempts });

  assert.equal(profile.axes.length, 7);
  assert.equal(profile.cefrLevel, 'C1');
  assert.ok(profile.overallReadiness >= 15 && profile.overallReadiness <= 100);
  assert.ok(profile.balanceScore >= 25 && profile.balanceScore <= 100);
  assert.equal(profile.strongestAxis.score >= profile.focusAxis.score, true);

  const writingAxis = profile.axes.find((a) => a.key === 'writing');
  const readingAxis = profile.axes.find((a) => a.key === 'reading');
  assert.ok(writingAxis && readingAxis);
  assert.ok(readingAxis.score > writingAxis.score);
  assert.equal(
    profile.axes.every(
      (a) => a.score >= 15 && a.score <= 100 && a.targetBenchmark >= 55 && a.targetBenchmark <= 96
    ),
    true
  );
});

test('MonthlyProgressionD3Chart and LinguisticSkillsRadarD3 use D3 and are wired into ProgressHistorySection', () => {
  const curveSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MonthlyProgressionD3Chart.tsx'),
    'utf8'
  );
  const radarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LinguisticSkillsRadarD3.tsx'),
    'utf8'
  );
  const historySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProgressHistorySection.tsx'),
    'utf8'
  );

  assert.match(curveSrc, /import \* as d3 from ['"]d3['"]/);
  assert.match(curveSrc, /d3\s*\.\s*curveMonotoneX/);
  assert.match(curveSrc, /d3\s*\.\s*scalePoint/);
  assert.match(curveSrc, /d3\s*\.\s*scaleLinear/);
  assert.match(curveSrc, /d3\s*\.\s*pointer/);
  assert.match(curveSrc, /monthly-curve-overlay/);
  assert.match(curveSrc, /role="tooltip"/);

  assert.match(radarSrc, /import \* as d3 from ['"]d3['"]/);
  assert.match(radarSrc, /d3\s*\.\s*lineRadial/);
  assert.match(radarSrc, /d3\s*\.\s*curveLinearClosed/);
  assert.match(radarSrc, /d3\s*\.\s*scaleLinear/);
  assert.match(radarSrc, /d3\s*\.\s*pointer/);
  assert.match(radarSrc, /circle\.radar-vertex/);
  assert.match(radarSrc, /role="tooltip"/);

  assert.match(historySrc, /<MonthlyProgressionD3Chart/);
  assert.match(historySrc, /<LinguisticSkillsRadarD3/);
  assert.match(historySrc, /buildMonthlyProgressionCurveData/);
  assert.match(historySrc, /buildLinguisticRadarProfile/);
});
