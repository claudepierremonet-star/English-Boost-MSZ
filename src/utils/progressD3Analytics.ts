import type { CEFRLevel, LearningAttempt, SkillKey, UserProfile } from '../firebase/types';
import type { ThirtyDayDailyXpPoint } from '../firebase/client';
import type { LessonTimelineDay } from './lessonCompletionTimeline';
import {
  ALL_SKILL_KEYS,
  evaluateAdaptiveLearning,
  SKILL_META
} from '../services/adaptiveEngine';

export interface MonthlyProgressionPoint {
  index: number;
  dateKey: string;
  shortDate: string;
  fullLabel: string;
  preciseDateFr: string;
  dailyXp: number;
  cumulativeXp: number;
  rollingAvg7d: number;
  paceBenchmarkXp: number;
  minutes: number;
  sessionsCount: number;
  lessonsCount: number;
  accuracyScore: number;
}

export interface MonthlyProgressionSummary {
  points: MonthlyProgressionPoint[];
  cumulativeMonthXp: number;
  totalMinutes30d: number;
  averageDailyXp: number;
  latestRollingAvg7d: number;
  monthVelocityPct: number;
  peakDailyXp: number;
  peakDayLabel: string;
  projectedNext30dXp: number;
}

export function buildMonthlyProgressionCurveData(
  dailyPoints: ThirtyDayDailyXpPoint[],
  timelineDays: LessonTimelineDay[] = []
): MonthlyProgressionSummary {
  const timelineByDate = new Map<string, LessonTimelineDay>();
  for (const day of timelineDays) {
    timelineByDate.set(day.dateKey, day);
  }

  let runningCumulative = 0;
  const rawDailyXp: number[] = [];

  const preliminary = dailyPoints.map((pt, index) => {
    const timelineDay = timelineByDate.get(pt.dateKey);
    const dailyXp = Math.max(0, Math.round(pt.xp || timelineDay?.xpEarned || 0));
    rawDailyXp.push(dailyXp);
    runningCumulative += dailyXp;

    const windowStart = Math.max(0, index - 6);
    const windowSlice = rawDailyXp.slice(windowStart, index + 1);
    const rollingAvg7d =
      windowSlice.length > 0
        ? Math.round(windowSlice.reduce((sum, val) => sum + val, 0) / windowSlice.length)
        : 0;

    return {
      index,
      dateKey: pt.dateKey,
      shortDate: pt.shortDate,
      fullLabel: pt.fullLabel,
      preciseDateFr: timelineDay?.preciseDateFr || pt.fullLabel,
      dailyXp,
      cumulativeXp: runningCumulative,
      rollingAvg7d,
      minutes: timelineDay?.totalMinutes ?? 0,
      sessionsCount: Math.max(pt.sessionsCount || 0, timelineDay?.sessionsCount || 0),
      lessonsCount: timelineDay?.lessonsCompletedCount ?? 0,
      accuracyScore: Math.max(0, Math.min(100, Math.round(pt.score || 0)))
    };
  });

  const cumulativeMonthXp = runningCumulative;
  const totalCount = preliminary.length;

  const points: MonthlyProgressionPoint[] = preliminary.map((item, idx) => {
    const paceFraction = totalCount > 1 ? (idx + 1) / totalCount : 1;
    return {
      ...item,
      paceBenchmarkXp: Math.round(cumulativeMonthXp * paceFraction)
    };
  });

  const totalMinutes30d = points.reduce((sum, p) => sum + p.minutes, 0);
  const averageDailyXp = totalCount > 0 ? Math.round(cumulativeMonthXp / totalCount) : 0;
  const latestRollingAvg7d = totalCount > 0 ? points[totalCount - 1].rollingAvg7d : 0;

  // Compare recent 7 days vs prior 7 days (days -14..-8)
  const recent7 = points.slice(-7);
  const prior7 = points.slice(-14, -7);
  const recent7Xp = recent7.reduce((s, p) => s + p.dailyXp, 0);
  const prior7Xp = prior7.reduce((s, p) => s + p.dailyXp, 0);
  const monthVelocityPct =
    prior7Xp > 0
      ? Math.round(((recent7Xp - prior7Xp) / prior7Xp) * 100)
      : recent7Xp > 0
      ? 100
      : 0;

  let peakPoint: MonthlyProgressionPoint | null = null;
  for (const p of points) {
    if (!peakPoint || p.dailyXp > peakPoint.dailyXp) {
      peakPoint = p;
    }
  }

  return {
    points,
    cumulativeMonthXp,
    totalMinutes30d,
    averageDailyXp,
    latestRollingAvg7d,
    monthVelocityPct,
    peakDailyXp: peakPoint?.dailyXp ?? 0,
    peakDayLabel: peakPoint?.shortDate ?? '—',
    projectedNext30dXp: Math.round(latestRollingAvg7d * 30)
  };
}

export interface LinguisticRadarAxis {
  key: SkillKey;
  labelFr: string;
  shortLabelFr: string;
  icon: string;
  score: number;
  targetBenchmark: number;
  deltaVsTarget: number;
  attemptsCount: number;
  trend: 'up' | 'stable' | 'needs_focus';
  trendLabelFr: string;
  recommendedModuleLabel: string;
  guidedTipFr: string;
}

export interface LinguisticRadarProfileSummary {
  axes: LinguisticRadarAxis[];
  cefrLevel: CEFRLevel;
  overallReadiness: number;
  targetBenchmarkAverage: number;
  balanceScore: number;
  strongestAxis: LinguisticRadarAxis;
  focusAxis: LinguisticRadarAxis;
  totalEvaluatedAttempts: number;
}

const RADAR_SHORT_LABELS: Record<SkillKey, string> = {
  vocabulary: 'Vocabulaire',
  grammar: 'Grammaire',
  listening: 'Écoute',
  reading: 'Lecture',
  writing: 'Écrit',
  speaking: 'Oral',
  pronunciation: 'Phonétique'
};

const CEFR_TARGET_SCORE_MAP: Record<CEFRLevel, number> = {
  A1: 62,
  A2: 68,
  B1: 75,
  B2: 82,
  C1: 88,
  C2: 94
};

function getTrendLabelFr(trend: 'up' | 'stable' | 'needs_focus'): string {
  switch (trend) {
    case 'up':
      return 'En progression';
    case 'needs_focus':
      return 'À renforcer';
    default:
      return 'Maîtrise stable';
  }
}

export function buildLinguisticRadarProfile(params: {
  user: UserProfile;
  attempts: LearningAttempt[];
}): LinguisticRadarProfileSummary {
  const { user, attempts } = params;
  const cefrLevel: CEFRLevel = user?.level || 'B1';
  const cefrTarget = CEFR_TARGET_SCORE_MAP[cefrLevel] ?? 78;

  const evaluated = evaluateAdaptiveLearning(
    user,
    attempts,
    [],
    user?.cityMapProgression
  );
  const storedSkills = user?.adaptiveProfile?.skills;

  const axes: LinguisticRadarAxis[] = ALL_SKILL_KEYS.map((key) => {
    const meta = SKILL_META[key];
    const evalItem = evaluated.profile.skills[key];
    const storedItem = storedSkills?.[key];

    const score = Math.max(
      15,
      Math.min(
        100,
        Math.round(
          storedItem && storedItem.attemptsCount > evalItem.attemptsCount
            ? storedItem.score
            : evalItem.score
        )
      )
    );
    const attemptsCount = Math.max(evalItem.attemptsCount, storedItem?.attemptsCount ?? 0);
    const trend =
      storedItem && storedItem.attemptsCount > evalItem.attemptsCount
        ? storedItem.trend
        : evalItem.trend;

    const placementRef =
      key === 'pronunciation'
        ? user?.placementTest?.skillScores?.speaking
        : user?.placementTest?.skillScores?.[key];
    const targetBenchmark = Math.max(
      55,
      Math.min(
        96,
        typeof placementRef === 'number'
          ? Math.round(cefrTarget * 0.65 + placementRef * 0.35)
          : cefrTarget
      )
    );

    return {
      key,
      labelFr: meta.labelFr,
      shortLabelFr: RADAR_SHORT_LABELS[key],
      icon: meta.icon,
      score,
      targetBenchmark,
      deltaVsTarget: score - targetBenchmark,
      attemptsCount,
      trend,
      trendLabelFr: getTrendLabelFr(trend),
      recommendedModuleLabel: meta.recommendedModuleLabel,
      guidedTipFr: meta.guidedTipFr
    };
  });

  const overallReadiness = Math.round(
    axes.reduce((sum, a) => sum + a.score, 0) / Math.max(1, axes.length)
  );
  const targetBenchmarkAverage = Math.round(
    axes.reduce((sum, a) => sum + a.targetBenchmark, 0) / Math.max(1, axes.length)
  );

  // Balance score: 100 minus scaled standard deviation across all 7 axes
  const mean = overallReadiness;
  const variance =
    axes.reduce((sum, a) => sum + (a.score - mean) ** 2, 0) / Math.max(1, axes.length);
  const stdDev = Math.sqrt(variance);
  const balanceScore = Math.max(25, Math.min(100, Math.round(100 - stdDev * 2.1)));

  const sortedDesc = [...axes].sort((a, b) => b.score - a.score || b.attemptsCount - a.attemptsCount);
  const sortedAsc = [...axes].sort((a, b) => a.score - b.score || a.attemptsCount - b.attemptsCount);

  const strongestAxis = sortedDesc[0];
  const focusAxis = sortedAsc[0];
  const totalEvaluatedAttempts = axes.reduce((sum, a) => sum + a.attemptsCount, 0);

  return {
    axes,
    cefrLevel,
    overallReadiness,
    targetBenchmarkAverage,
    balanceScore,
    strongestAxis,
    focusAxis,
    totalEvaluatedAttempts
  };
}
