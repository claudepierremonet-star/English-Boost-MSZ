import type { LearningAttempt } from '../firebase/types';

export type TimelineIntensityLevel = 0 | 1 | 2 | 3 | 4;

export interface LessonTimelineDay {
  dateKey: string; // YYYY-MM-DD in local time
  shortDate: string; // DD/MM
  dayNumber: number;
  monthShortFr: string;
  weekdayIndex: number; // 0 = Lun ... 6 = Dim
  weekdayShortFr: string;
  fullDateFr: string;
  preciseDateFr: string;
  weekColumnIndex: number; // 0..N-1 left to right
  weekHeaderLabel: string;
  isToday: boolean;
  sessionsCount: number;
  lessonsCompletedCount: number;
  totalActivityCount: number;
  totalMinutes: number;
  xpEarned: number;
  modules: string[];
  sourceKind: 'recorded' | 'streak' | 'idle';
  intensityLevel: TimelineIntensityLevel;
}

export interface WeekdayConsistencyStat {
  weekdayIndex: number;
  label: string;
  activeDays: number;
  totalDays: number;
  ratePct: number;
}

export interface LessonCompletionTimelineSummary {
  days: LessonTimelineDay[];
  weekColumnsCount: number;
  weekHeaders: Array<{ columnIndex: number; label: string }>;
  activeDaysCount: number;
  recordedDaysCount: number;
  consistencyRatePct: number;
  totalSessions30d: number;
  totalLessons30d: number;
  totalMinutes30d: number;
  totalXp30d: number;
  currentStreak30d: number;
  longestStreak30d: number;
  mostProductiveDay: LessonTimelineDay | null;
  weekdayConsistency: WeekdayConsistencyStat[];
}

export interface BuildLessonTimelineParams {
  attempts: LearningAttempt[];
  lessonCompletionDates?: Record<string, string>;
  studyMinutesToday?: number;
  streakDays?: number;
  referenceDate?: Date;
}

const WEEKDAYS_SHORT_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;
const WEEKDAYS_LONG_FR = [
  'Dimanche',
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi'
] as const;
const MONTHS_SHORT_FR = [
  'jan.',
  'fév.',
  'mar.',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sep.',
  'oct.',
  'nov.',
  'déc.'
] as const;

const MONTHS_LONG_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre'
] as const;

const LESSON_MODULE_TYPES = new Set<LearningAttempt['moduleType']>([
  'reading',
  'grammar',
  'grammar_battle',
  'listening_cinema',
  'dictation',
  'quiz',
  'writing',
  'speaking'
]);

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractLocalDateKey(timestamp?: string): string | null {
  if (!timestamp || typeof timestamp !== 'string') return null;
  const trimmed = timestamp.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    const prefixMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    return prefixMatch ? prefixMatch[1] : null;
  }
  return formatLocalDateKey(parsed);
}

/**
 * ISO-8601 Monday-first weekday index: 0 = Monday ... 6 = Sunday
 */
export function getIsoWeekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function computeTimelineIntensity(params: {
  sessionsCount: number;
  lessonsCompletedCount: number;
  totalMinutes: number;
  sourceKind: 'recorded' | 'streak' | 'idle';
}): TimelineIntensityLevel {
  const { sessionsCount, lessonsCompletedCount, totalMinutes, sourceKind } = params;
  if (sourceKind === 'idle') return 0;
  if (sourceKind === 'streak') return 1;

  const weightedLoad = sessionsCount + lessonsCompletedCount * 1.5;
  if (weightedLoad >= 6 || lessonsCompletedCount >= 3 || totalMinutes >= 55) {
    return 4;
  }
  if (weightedLoad >= 3.5 || lessonsCompletedCount >= 2 || totalMinutes >= 35) {
    return 3;
  }
  if (weightedLoad >= 2 || totalMinutes >= 18 || lessonsCompletedCount >= 1) {
    return 2;
  }
  return 1;
}

export function buildLessonCompletionTimeline({
  attempts,
  lessonCompletionDates = {},
  studyMinutesToday = 0,
  streakDays = 0,
  referenceDate = new Date()
}: BuildLessonTimelineParams): LessonCompletionTimelineSummary {
  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const todayKey = formatLocalDateKey(todayMidnight);

  // Group attempts by local calendar date
  const attemptsByDate = new Map<string, LearningAttempt[]>();
  for (const attempt of attempts) {
    const key = extractLocalDateKey(attempt.completedAt);
    if (!key) continue;
    const list = attemptsByDate.get(key) || [];
    list.push(attempt);
    attemptsByDate.set(key, list);
  }

  // Group completed curriculum lesson timestamps by local calendar date
  const lessonsByDate = new Map<string, string[]>();
  for (const [lessonId, isoDate] of Object.entries(lessonCompletionDates)) {
    const key = extractLocalDateKey(isoDate);
    if (!key) continue;
    const list = lessonsByDate.get(key) || [];
    list.push(lessonId);
    lessonsByDate.set(key, list);
  }

  // Build 30 chronological days (t-29 .. today)
  const oldestDate = new Date(todayMidnight);
  oldestDate.setDate(oldestDate.getDate() - 29);
  const oldestMondayOffset = getIsoWeekdayIndex(oldestDate);

  const days: LessonTimelineDay[] = [];
  const weekHeadersMap = new Map<number, string>();

  for (let i = 0; i < 30; i++) {
    const cellDate = new Date(oldestDate);
    cellDate.setDate(oldestDate.getDate() + i);
    const dateKey = formatLocalDateKey(cellDate);
    const weekdayIndex = getIsoWeekdayIndex(cellDate);
    const weekColumnIndex = Math.floor((i + oldestMondayOffset) / 7);
    const isToday = dateKey === todayKey;
    const offsetFromToday = 29 - i;

    const monthShortFr = MONTHS_SHORT_FR[cellDate.getMonth()];
    const dayNumber = cellDate.getDate();
    const shortDate = `${String(dayNumber).padStart(2, '0')}/${String(
      cellDate.getMonth() + 1
    ).padStart(2, '0')}`;
    const weekHeaderLabel = `${dayNumber} ${monthShortFr}`;

    if (!weekHeadersMap.has(weekColumnIndex)) {
      weekHeadersMap.set(weekColumnIndex, weekHeaderLabel);
    }

    const dayAttempts = attemptsByDate.get(dateKey) || [];
    const dayLessonIds = lessonsByDate.get(dateKey) || [];

    const attemptModules = dayAttempts
      .map((a) => a.title?.trim())
      .filter((t): t is string => Boolean(t));

    const uniqueModules = Array.from(new Set(attemptModules)).slice(0, 5);

    const attemptMinutes = dayAttempts.reduce(
      (sum, a) => sum + Math.max(3, Math.round((a.durationSeconds || 180) / 60)),
      0
    );
    const attemptXp = dayAttempts.reduce(
      (sum, a) => sum + Math.max(40, Math.round((a.score || 60) * 1.4)),
      0
    );

    const attemptLessonCount = dayAttempts.filter((a) =>
      LESSON_MODULE_TYPES.has(a.moduleType)
    ).length;

    let sessionsCount = dayAttempts.length;
    let lessonsCompletedCount = Math.max(dayLessonIds.length, attemptLessonCount);
    let totalMinutes = attemptMinutes + dayLessonIds.length * 12;
    let xpEarned = attemptXp + dayLessonIds.length * 60;
    let sourceKind: 'recorded' | 'streak' | 'idle' = 'idle';

    if (dayAttempts.length > 0 || dayLessonIds.length > 0) {
      sourceKind = 'recorded';
      if (isToday && studyMinutesToday > totalMinutes) {
        totalMinutes = studyMinutesToday;
      }
      if (dayLessonIds.length > 0 && uniqueModules.length === 0) {
        uniqueModules.push(`${dayLessonIds.length} leçon(s) du programme`);
      }
    } else if (isToday && studyMinutesToday > 0) {
      sourceKind = 'recorded';
      sessionsCount = 1;
      lessonsCompletedCount = studyMinutesToday >= 20 ? 1 : 0;
      totalMinutes = studyMinutesToday;
      xpEarned = Math.round(studyMinutesToday * 12);
      uniqueModules.push('Session active du jour');
    } else if (offsetFromToday > 0 && streakDays > 0 && offsetFromToday <= streakDays) {
      sourceKind = 'streak';
      sessionsCount = 1;
      lessonsCompletedCount = 0;
      totalMinutes = 15;
      xpEarned = 140;
      uniqueModules.push('Continuité de série active');
    }

    const totalActivityCount =
      sourceKind === 'idle' ? 0 : Math.max(1, sessionsCount + lessonsCompletedCount);

    const intensityLevel = computeTimelineIntensity({
      sessionsCount,
      lessonsCompletedCount,
      totalMinutes,
      sourceKind
    });

    const fullDateFr = isToday
      ? `Aujourd'hui · ${dayNumber} ${monthShortFr}`
      : `${WEEKDAYS_LONG_FR[cellDate.getDay()]} ${dayNumber} ${monthShortFr}`;

    const preciseDateFr = `${WEEKDAYS_LONG_FR[cellDate.getDay()]} ${dayNumber} ${
      MONTHS_LONG_FR[cellDate.getMonth()]
    } ${cellDate.getFullYear()}`;

    days.push({
      dateKey,
      shortDate,
      dayNumber,
      monthShortFr,
      weekdayIndex,
      weekdayShortFr: WEEKDAYS_SHORT_FR[weekdayIndex],
      fullDateFr,
      preciseDateFr,
      weekColumnIndex,
      weekHeaderLabel,
      isToday,
      sessionsCount,
      lessonsCompletedCount,
      totalActivityCount,
      totalMinutes,
      xpEarned,
      modules: uniqueModules,
      sourceKind,
      intensityLevel
    });
  }

  const weekColumnsCount =
    days.length > 0 ? days[days.length - 1].weekColumnIndex + 1 : 5;

  const weekHeaders = Array.from(weekHeadersMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([columnIndex, label]) => ({ columnIndex, label }));

  const activeDaysCount = days.filter((d) => d.intensityLevel > 0).length;
  const recordedDaysCount = days.filter((d) => d.sourceKind === 'recorded').length;
  const consistencyRatePct = Math.round((activeDaysCount / 30) * 100);

  const totalSessions30d = days.reduce((s, d) => s + d.sessionsCount, 0);
  const totalLessons30d = days.reduce((s, d) => s + d.lessonsCompletedCount, 0);
  const totalMinutes30d = days.reduce((s, d) => s + d.totalMinutes, 0);
  const totalXp30d = days.reduce((s, d) => s + d.xpEarned, 0);

  // Compute longest consecutive active run across the 30 days
  let longestStreak30d = 0;
  let running = 0;
  for (const day of days) {
    if (day.intensityLevel > 0) {
      running++;
      if (running > longestStreak30d) longestStreak30d = running;
    } else {
      running = 0;
    }
  }

  // Compute current active streak inside the 30-day window (counting today or yesterday if today idle)
  let currentStreak30d = 0;
  const startIdx = days.length - 1;
  if (days[startIdx]?.intensityLevel > 0) {
    for (let idx = startIdx; idx >= 0 && days[idx].intensityLevel > 0; idx--) {
      currentStreak30d++;
    }
  } else if (startIdx - 1 >= 0 && days[startIdx - 1]?.intensityLevel > 0) {
    for (let idx = startIdx - 1; idx >= 0 && days[idx].intensityLevel > 0; idx--) {
      currentStreak30d++;
    }
  }

  const activeDays = days.filter((d) => d.intensityLevel > 0);
  const mostProductiveDay =
    activeDays.length > 0
      ? activeDays.reduce((best, cur) => {
          const bestScore = best.totalActivityCount * 100 + best.totalMinutes;
          const curScore = cur.totalActivityCount * 100 + cur.totalMinutes;
          return curScore > bestScore ? cur : best;
        }, activeDays[0])
      : null;

  const weekdayConsistency: WeekdayConsistencyStat[] = WEEKDAYS_SHORT_FR.map(
    (label, weekdayIndex) => {
      const matching = days.filter((d) => d.weekdayIndex === weekdayIndex);
      const active = matching.filter((d) => d.intensityLevel > 0).length;
      return {
        weekdayIndex,
        label,
        activeDays: active,
        totalDays: matching.length,
        ratePct: matching.length > 0 ? Math.round((active / matching.length) * 100) : 0
      };
    }
  );

  return {
    days,
    weekColumnsCount,
    weekHeaders,
    activeDaysCount,
    recordedDaysCount,
    consistencyRatePct,
    totalSessions30d,
    totalLessons30d,
    totalMinutes30d,
    totalXp30d,
    currentStreak30d,
    longestStreak30d,
    mostProductiveDay,
    weekdayConsistency
  };
}

export interface HeatmapTooltipData {
  dateLabel: string;
  preciseDateLabel: string;
  exactMinutesText: string;
  studyVolumeHoursLabel: string;
  decimalHoursLabel: string;
  hoursBreakdownText: string | null;
  summaryLine: string;
  sourceLabel: string;
  intensityLabel: string;
  ariaTooltipText: string;
}

export function formatStudyHourVolumeFr(totalMinutes: number): {
  studyVolumeHoursLabel: string;
  decimalHoursLabel: string;
} {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  const studyVolumeHoursLabel = `${h} h ${String(rem).padStart(2, '0')}`;
  const decimalHours = (mins / 60).toFixed(2).replace('.', ',');
  return {
    studyVolumeHoursLabel,
    decimalHoursLabel: `${decimalHours} h`
  };
}

export function formatHeatmapDayTooltip(
  day: LessonTimelineDay,
  intensityLabel: string
): HeatmapTooltipData {
  const mins = Math.max(0, Math.round(day.totalMinutes));
  const exactMinutesText = `${mins} minute${mins > 1 ? 's' : ''} de travail`;
  const { studyVolumeHoursLabel, decimalHoursLabel } = formatStudyHourVolumeFr(mins);

  let hoursBreakdownText: string | null = null;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    hoursBreakdownText = rem > 0 ? `${h}h ${String(rem).padStart(2, '0')}` : `${h}h 00`;
  }

  const summaryLine =
    day.sourceKind === 'idle' && mins === 0
      ? 'Aucune session enregistrée'
      : `${day.lessonsCompletedCount} leçon${day.lessonsCompletedCount > 1 ? 's' : ''} · ${day.sessionsCount} session${day.sessionsCount > 1 ? 's' : ''}${day.xpEarned > 0 ? ` · +${day.xpEarned} XP` : ''}`;

  const sourceLabel =
    day.sourceKind === 'recorded'
      ? 'Activité enregistrée'
      : day.sourceKind === 'streak'
      ? 'Série active'
      : 'Repos';

  const preciseDateLabel = day.isToday
    ? `${day.preciseDateFr} (Aujourd'hui)`
    : day.preciseDateFr;

  const ariaTooltipText = `${preciseDateLabel} — Volume d'étude : ${studyVolumeHoursLabel} · ${exactMinutesText} (${summaryLine})`;

  return {
    dateLabel: day.fullDateFr,
    preciseDateLabel,
    exactMinutesText,
    studyVolumeHoursLabel,
    decimalHoursLabel,
    hoursBreakdownText,
    summaryLine,
    sourceLabel,
    intensityLabel,
    ariaTooltipText
  };
}
