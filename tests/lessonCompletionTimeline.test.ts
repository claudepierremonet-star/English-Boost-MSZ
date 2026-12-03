import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { LearningAttempt } from '../src/firebase/types';
import {
  buildLessonCompletionTimeline,
  computeTimelineIntensity,
  formatHeatmapDayTooltip,
  formatLocalDateKey,
  getIsoWeekdayIndex
} from '../src/utils/lessonCompletionTimeline.ts';

function makeAttempt(
  id: string,
  localDateKey: string,
  moduleType: LearningAttempt['moduleType'] = 'grammar',
  durationSeconds = 600,
  score = 90,
  title = 'Conditionals & Nuances'
): LearningAttempt {
  return {
    attemptId: id,
    moduleId: `mod-${id}`,
    moduleType,
    title,
    level: 'B2',
    score,
    durationSeconds,
    completedAt: `${localDateKey}T14:30:00`
  };
}

test('buildLessonCompletionTimeline returns 30 idle days when no activity or streak exists', () => {
  const ref = new Date(2026, 11, 2, 12, 0, 0); // 2026-12-02 local
  const summary = buildLessonCompletionTimeline({
    attempts: [],
    lessonCompletionDates: {},
    studyMinutesToday: 0,
    streakDays: 0,
    referenceDate: ref
  });

  assert.equal(summary.days.length, 30);
  assert.equal(summary.days[0].dateKey, '2026-11-03');
  assert.equal(summary.days[29].dateKey, '2026-12-02');
  assert.equal(summary.days[29].isToday, true);
  assert.equal(summary.activeDaysCount, 0);
  assert.equal(summary.recordedDaysCount, 0);
  assert.equal(summary.consistencyRatePct, 0);
  assert.equal(summary.longestStreak30d, 0);
  assert.equal(summary.currentStreak30d, 0);
  assert.equal(summary.mostProductiveDay, null);
  assert.equal(summary.weekdayConsistency.length, 7);
});

test('buildLessonCompletionTimeline buckets attempts and lesson completions accurately across 30 days', () => {
  const ref = new Date(2026, 11, 2, 12, 0, 0); // 2026-12-02
  const attempts: LearningAttempt[] = [
    // Out of 30-day window (should be ignored)
    makeAttempt('old-1', '2026-10-28', 'grammar', 900, 88),
    // Active days inside window
    makeAttempt('a-1', '2026-11-10', 'listening_cinema', 600, 84, 'BBC Analysis'),
    makeAttempt('a-2', '2026-11-29', 'grammar', 900, 92, 'Passive Inversion'),
    makeAttempt('a-3', '2026-11-29', 'quiz', 1200, 95, 'Academic Nuances'),
    makeAttempt('a-4', '2026-11-29', 'speaking', 1500, 96, 'Phonetic Lab'),
    makeAttempt('a-5', '2026-12-01', 'dictation', 700, 91, 'Dictée Oxford')
  ];

  const lessonCompletionDates: Record<string, string> = {
    'lesson-1': '2026-11-29T18:00:00',
    'lesson-2': '2026-11-29T18:45:00',
    'lesson-3': '2026-12-02T09:15:00'
  };

  const summary = buildLessonCompletionTimeline({
    attempts,
    lessonCompletionDates,
    studyMinutesToday: 25,
    streakDays: 0,
    referenceDate: ref
  });

  const nov10 = summary.days.find((d) => d.dateKey === '2026-11-10');
  const nov29 = summary.days.find((d) => d.dateKey === '2026-11-29');
  const dec01 = summary.days.find((d) => d.dateKey === '2026-12-01');
  const dec02 = summary.days.find((d) => d.dateKey === '2026-12-02');

  assert.ok(nov10 && nov29 && dec01 && dec02);
  assert.equal(nov10.sessionsCount, 1);
  assert.equal(nov10.intensityLevel, 2);

  // Nov 29 has 3 attempts + 2 explicit curriculum lessons -> peak level 4
  assert.equal(nov29.sessionsCount, 3);
  assert.equal(nov29.lessonsCompletedCount, 3);
  assert.equal(nov29.intensityLevel, 4);
  assert.equal(summary.mostProductiveDay?.dateKey, '2026-11-29');

  // Dec 01 + Dec 02 form a 2-day current streak
  assert.equal(dec01.sessionsCount, 1);
  assert.equal(dec02.lessonsCompletedCount, 1);
  assert.equal(dec02.totalMinutes, 25);
  assert.equal(summary.currentStreak30d, 2);
  assert.equal(summary.longestStreak30d, 2);
  assert.equal(summary.activeDaysCount, 4);
  assert.equal(summary.recordedDaysCount, 4);
  assert.equal(summary.consistencyRatePct, Math.round((4 / 30) * 100));
});

test('buildLessonCompletionTimeline honors streakDays continuity without fabricating outside streak', () => {
  const ref = new Date(2026, 11, 2, 12, 0, 0);
  const summary = buildLessonCompletionTimeline({
    attempts: [],
    lessonCompletionDates: {},
    studyMinutesToday: 20,
    streakDays: 5,
    referenceDate: ref
  });

  // Today + 5 prior streak days = 6 active days out of 30
  assert.equal(summary.activeDaysCount, 6);
  assert.equal(summary.currentStreak30d, 6);
  assert.equal(summary.longestStreak30d, 6);
  assert.equal(summary.recordedDaysCount, 1); // Only today has explicit studyMinutesToday

  const sixDaysAgo = new Date(ref);
  sixDaysAgo.setDate(sixDaysAgo.getDate() - 6);
  const sixDaysAgoBucket = summary.days.find(
    (d) => d.dateKey === formatLocalDateKey(sixDaysAgo)
  );
  assert.equal(sixDaysAgoBucket?.intensityLevel, 0);
});

test('computeTimelineIntensity scales from 0 to 4 monotonically', () => {
  assert.equal(
    computeTimelineIntensity({
      sessionsCount: 0,
      lessonsCompletedCount: 0,
      totalMinutes: 0,
      sourceKind: 'idle'
    }),
    0
  );
  assert.equal(
    computeTimelineIntensity({
      sessionsCount: 1,
      lessonsCompletedCount: 0,
      totalMinutes: 10,
      sourceKind: 'recorded'
    }),
    1
  );
  assert.equal(
    computeTimelineIntensity({
      sessionsCount: 2,
      lessonsCompletedCount: 0,
      totalMinutes: 20,
      sourceKind: 'recorded'
    }),
    2
  );
  assert.equal(
    computeTimelineIntensity({
      sessionsCount: 2,
      lessonsCompletedCount: 2,
      totalMinutes: 40,
      sourceKind: 'recorded'
    }),
    3
  );
  assert.equal(
    computeTimelineIntensity({
      sessionsCount: 5,
      lessonsCompletedCount: 3,
      totalMinutes: 65,
      sourceKind: 'recorded'
    }),
    4
  );
});

test('getIsoWeekdayIndex orders Monday=0 through Sunday=6', () => {
  // 2026-11-30 is Monday, 2026-12-06 is Sunday
  assert.equal(getIsoWeekdayIndex(new Date(2026, 10, 30)), 0);
  assert.equal(getIsoWeekdayIndex(new Date(2026, 11, 2)), 2); // Wednesday
  assert.equal(getIsoWeekdayIndex(new Date(2026, 11, 6)), 6); // Sunday
});

test('LessonCompletionHeatmap uses D3 and is integrated inside ProgressHistorySection', () => {
  const heatmapSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LessonCompletionHeatmap.tsx'),
    'utf8'
  );
  const historySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProgressHistorySection.tsx'),
    'utf8'
  );

  assert.match(heatmapSrc, /import \* as d3 from ['"]d3['"]/);
  assert.match(heatmapSrc, /d3\s*\.\s*scaleBand/);
  assert.match(heatmapSrc, /d3\s*\.\s*scaleOrdinal/);
  assert.match(heatmapSrc, /d3\s*\.\s*scaleLinear/);
  assert.match(heatmapSrc, /d3\s*\.\s*pointer/);
  assert.match(heatmapSrc, /rect\.heatmap-cell/);
  assert.match(heatmapSrc, /mouseenter\.heatmapTooltip/);
  assert.match(heatmapSrc, /mousemove\.heatmapTooltip/);
  assert.match(heatmapSrc, /mouseleave\.heatmapTooltip/);
  assert.match(heatmapSrc, /role="tooltip"/);
  assert.match(heatmapSrc, /<title>\{tooltip\.ariaTooltipText\}<\/title>/);
  assert.match(heatmapSrc, /Temps travaillé/);
  assert.match(historySrc, /<LessonCompletionHeatmap/);
  assert.match(historySrc, /buildLessonCompletionTimeline/);
});

test('formatHeatmapDayTooltip formats exact daily work minutes, precise date, and study hour volume', () => {
  const ref = new Date(2026, 11, 2, 12, 0, 0);
  const summary = buildLessonCompletionTimeline({
    attempts: [
      makeAttempt('a-long-1', '2026-11-29', 'grammar', 2400, 94, 'Inversion & Emphasis'),
      makeAttempt('a-long-2', '2026-11-29', 'speaking', 2100, 91, 'Studio Fluence')
    ],
    lessonCompletionDates: {},
    studyMinutesToday: 25,
    streakDays: 0,
    referenceDate: ref
  });

  const idleDay = summary.days.find((d) => d.dateKey === '2026-11-12');
  const today = summary.days.find((d) => d.dateKey === '2026-12-02');
  const heavyDay = summary.days.find((d) => d.dateKey === '2026-11-29');

  assert.ok(idleDay && today && heavyDay);

  const idleTooltip = formatHeatmapDayTooltip(idleDay, 'Repos');
  assert.equal(idleTooltip.preciseDateLabel, 'Jeudi 12 novembre 2026');
  assert.equal(idleTooltip.studyVolumeHoursLabel, '0 h 00');
  assert.equal(idleTooltip.decimalHoursLabel, '0,00 h');
  assert.equal(idleTooltip.exactMinutesText, '0 minute de travail');
  assert.equal(idleTooltip.hoursBreakdownText, null);
  assert.match(idleTooltip.ariaTooltipText, /0 minute de travail/);

  const todayTooltip = formatHeatmapDayTooltip(today, 'Régulière');
  assert.equal(todayTooltip.preciseDateLabel, "Mercredi 2 décembre 2026 (Aujourd'hui)");
  assert.equal(todayTooltip.studyVolumeHoursLabel, '0 h 25');
  assert.equal(todayTooltip.decimalHoursLabel, '0,42 h');
  assert.equal(todayTooltip.exactMinutesText, '25 minutes de travail');
  assert.equal(todayTooltip.hoursBreakdownText, null);
  assert.match(todayTooltip.ariaTooltipText, /25 minutes de travail/);

  const heavyTooltip = formatHeatmapDayTooltip(heavyDay, 'Intense');
  assert.equal(heavyTooltip.preciseDateLabel, 'Dimanche 29 novembre 2026');
  assert.equal(heavyTooltip.studyVolumeHoursLabel, '1 h 15');
  assert.equal(heavyTooltip.decimalHoursLabel, '1,25 h');
  assert.equal(heavyTooltip.exactMinutesText, '75 minutes de travail');
  assert.equal(heavyTooltip.hoursBreakdownText, '1h 15');
  assert.match(heavyTooltip.ariaTooltipText, /75 minutes de travail/);
});

test('ProgressHistorySection and LessonCompletionHeatmap animate heatmap cells sequentially via Framer Motion', () => {
  const heatmapSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LessonCompletionHeatmap.tsx'),
    'utf8'
  );
  const historySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProgressHistorySection.tsx'),
    'utf8'
  );

  assert.match(historySrc, /from ['"]framer-motion['"]/);
  assert.match(historySrc, /HEATMAP_CONTAINER_VARIANTS/);
  assert.match(historySrc, /HEATMAP_CELL_VARIANTS/);
  assert.match(historySrc, /staggerChildren\s*:\s*0\.022/);
  assert.match(historySrc, /gridVariants=\{HEATMAP_CONTAINER_VARIANTS\}/);
  assert.match(historySrc, /cellVariants=\{HEATMAP_CELL_VARIANTS\}/);

  assert.match(heatmapSrc, /from ['"]framer-motion['"]/);
  assert.match(heatmapSrc, /useReducedMotion/);
  assert.match(heatmapSrc, /<motion\.g/);
  assert.match(heatmapSrc, /transformBox:\s*['"]fill-box['"]/);
});
