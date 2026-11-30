import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell
} from 'recharts';
import type { SmartMemoryRecord, UserProfile } from '../firebase/types';
import { getSmartMemoryRecords } from '../firebase/client';
import {
  fetchSkillsRegistry,
  type SkillsRegistrySnapshot
} from '../services/skillsService';
import {
  computeSmartMemoryAnalyticsSnapshot,
  type SkillCategoryId,
  type SkillCategoryRetentionPoint,
  type SmartMemoryPriorityTopicItem
} from '../utils/smartMemoryAnalyticsEngine';
import { ChartSectionSkeleton } from './SkeletonLoaders';

export interface SmartMemoryAnalyticsSectionProps {
  user: UserProfile;
  avgScore?: number;
  onOpenSmartMemory?: (topic?: string) => void;
  onOpenMasterSkills?: () => void;
}

type ChartViewMode = 'retention' | 'workload';

const URGENCY_META: Record<
  SmartMemoryPriorityTopicItem['urgencyLevel'],
  { icon: string; textClass: string; borderClass: string }
> = {
  urgent: {
    icon: 'priority_high',
    textClass: 'text-rose-400',
    borderClass: 'border-rose-500/35'
  },
  high: {
    icon: 'schedule',
    textClass: 'text-[#f2ca50]',
    borderClass: 'border-[#f2ca50]/35'
  },
  moderate: {
    icon: 'trending_up',
    textClass: 'text-sky-400',
    borderClass: 'border-sky-500/30'
  }
};

interface CategoryChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: SkillCategoryRetentionPoint }>;
  chartMode: ChartViewMode;
}

const CategoryRetentionTooltip: React.FC<CategoryChartTooltipProps> = ({
  active,
  payload,
  chartMode
}) => {
  if (!active || !payload || !payload.length) return null;
  const cat = payload[0].payload;

  return (
    <div className="rounded-xl bg-[#070e1d]/95 border border-[#f2ca50]/50 p-3.5 shadow-2xl backdrop-blur-md max-w-[290px] text-xs">
      <div className="font-serif font-bold text-[#dce2f8] text-sm leading-snug">
        {cat.categoryLabel}
      </div>
      <div className="text-[11px] text-[#99907c] mt-0.5 leading-snug">
        {cat.pedagogicalFocusFr}
      </div>

      <div className="mt-2.5 pt-2 border-t border-[#232a3a] space-y-1.5 tabular-nums">
        {chartMode === 'retention' ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#d0c5af]">Rétention Smart Memory :</span>
              <span className="font-mono font-bold text-[#f2ca50]">
                {cat.measuredRetentionPct !== null
                  ? `${cat.measuredRetentionPct}%`
                  : '0 carte révisée'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#d0c5af]">Maîtrise Skills actives :</span>
              <span className="font-mono font-bold text-sky-400">
                {cat.skillMasteryAvgPct}%
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#d0c5af]">Cartes suivies :</span>
              <span className="font-mono font-bold text-[#f2ca50]">
                {cat.trackedItemsCount}/{cat.catalogItemsCount} ({cat.coveragePct}%)
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#d0c5af]">Révisions échues :</span>
              <span className="font-mono font-bold text-rose-400">
                {cat.dueItemsCount}
              </span>
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-4 text-[11px] text-[#99907c]">
          <span>Compétences ({cat.activeSkillsCount}/{cat.skillsCount} actives)</span>
          <span className="font-mono">{cat.priorityTopicsCount} sujet(s) prioritaire(s)</span>
        </div>
      </div>

      {cat.skillTitles.length > 0 && (
        <div className="mt-2 pt-2 border-t border-[#232a3a] text-[10px] text-[#d4c78f] leading-relaxed">
          {cat.skillTitles.join(' · ')}
        </div>
      )}
    </div>
  );
};

export const SmartMemoryAnalyticsSection: React.FC<
  SmartMemoryAnalyticsSectionProps
> = ({ user, avgScore, onOpenSmartMemory, onOpenMasterSkills }) => {
  const shouldReduceMotion = useReducedMotion();

  const [snapshot, setSnapshot] = useState<SkillsRegistrySnapshot | null>(null);
  const [records, setRecords] = useState<SmartMemoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [chartMode, setChartMode] = useState<ChartViewMode>('retention');
  const [selectedCategoryId, setSelectedCategoryId] = useState<
    SkillCategoryId | 'all'
  >('all');

  const loadAnalyticsData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [registryData, memoryRecords] = await Promise.all([
        fetchSkillsRegistry(),
        getSmartMemoryRecords().catch(() => [] as SmartMemoryRecord[])
      ]);
      setSnapshot(registryData);
      setRecords(memoryRecords);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les analytiques Smart Memory et les 20 compétences.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalyticsData();
  }, [loadAnalyticsData, user.uid, user.stats.totalXp]);

  useEffect(() => {
    const refreshRecordsOnly = () => {
      getSmartMemoryRecords()
        .then((next) => setRecords(next))
        .catch(() => undefined);
    };
    window.addEventListener('eb_smart_memory_updated', refreshRecordsOnly);
    return () => {
      window.removeEventListener('eb_smart_memory_updated', refreshRecordsOnly);
    };
  }, []);

  const analytics = useMemo(() => {
    return computeSmartMemoryAnalyticsSnapshot({
      skills: snapshot?.skills ?? [],
      skillCategories: snapshot?.categories ?? [],
      records,
      user,
      avgScore
    });
  }, [snapshot, records, user, avgScore]);

  const focusedCategory: SkillCategoryRetentionPoint | null = useMemo(() => {
    if (selectedCategoryId === 'all') {
      return analytics.weakestCategory ?? analytics.categories[0] ?? null;
    }
    return (
      analytics.categories.find((c) => c.categoryId === selectedCategoryId) ??
      analytics.weakestCategory ??
      null
    );
  }, [analytics, selectedCategoryId]);

  const visiblePriorityTopics = useMemo(() => {
    const filtered =
      selectedCategoryId === 'all'
        ? analytics.priorityTopics
        : analytics.priorityTopics.filter(
            (t) => t.skillCategoryId === selectedCategoryId
          );
    return filtered.slice(0, 6);
  }, [analytics.priorityTopics, selectedCategoryId]);

  if (isLoading) {
    return <ChartSectionSkeleton />;
  }

  if (loadError) {
    return (
      <section
        aria-label="Analytique Smart Memory"
        className="w-full rounded-2xl luxury-card-surface p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <h3 className="font-serif text-lg font-bold text-[#dce2f8]">
            Analytique Smart Memory
          </h3>
          <p className="text-xs text-rose-300">{loadError}</p>
        </div>
        <button
          type="button"
          onClick={loadAnalyticsData}
          className="min-h-[40px] px-4 py-2 rounded-lg luxury-btn-gold text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          Réessayer
        </button>
      </section>
    );
  }

  const hasTrackedRecords = analytics.totalTrackedCards > 0;

  return (
    <motion.section
      aria-label="Analytique Smart Memory"
      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="w-full rounded-2xl luxury-card-surface p-5 sm:p-6 flex flex-col gap-5"
    >
      {/* Header Zone: Editorial Title + Unboxed Metadata + Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h3 className="font-serif text-lg sm:text-xl font-bold text-[#dce2f8] leading-snug">
            Analytique Smart Memory — Rétention par Catégorie de Compétences
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#d0c5af]/85 tabular-nums">
            <span>
              {analytics.activeMasterSkills}/{analytics.totalMasterSkills} Master Skills actives
            </span>
            <span aria-hidden="true" className="text-[#99907c]">
              ·
            </span>
            <span>{analytics.categories.length} catégories</span>
            <span aria-hidden="true" className="text-[#99907c]">
              ·
            </span>
            <span>
              {hasTrackedRecords
                ? `${analytics.totalTrackedCards}/${analytics.totalCatalogCards} cartes suivies`
                : `${analytics.totalCatalogCards} cartes indexées (en attente de révision)`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Mode de graphique Analytique Smart Memory"
            className="flex items-center gap-1 p-1 rounded-lg bg-[#070e1d] border border-[#232a3a]"
          >
            <button
              type="button"
              onClick={() => setChartMode('retention')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                chartMode === 'retention'
                  ? 'bg-[#191f2f] text-[#f2ca50] font-semibold'
                  : 'text-[#d0c5af] hover:text-[#dce2f8]'
              }`}
            >
              Rétention &amp; Skills
            </button>
            <button
              type="button"
              onClick={() => setChartMode('workload')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                chartMode === 'workload'
                  ? 'bg-[#191f2f] text-[#f2ca50] font-semibold'
                  : 'text-[#d0c5af] hover:text-[#dce2f8]'
              }`}
            >
              Échéances &amp; Couverture
            </button>
          </div>

          {onOpenSmartMemory && (
            <button
              type="button"
              onClick={() => onOpenSmartMemory()}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#f2ca50] hover:bg-[#ffe088] text-[#0c1322] text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f2ca50]"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                psychology
              </span>
              <span>Ouvrir Smart Memory</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Executive KPI Strip separated by hairline dividers */}
      <div className="pt-4 border-t border-[#232a3a] grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 tabular-nums">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-[#99907c]">Rétention Globale SRS</span>
          <div className="flex items-baseline gap-2">
            <strong className="font-serif text-2xl font-bold text-[#f2ca50]">
              {analytics.overallRetentionPct !== null
                ? `${analytics.overallRetentionPct}%`
                : '—'}
            </strong>
            <span className="text-xs text-[#d0c5af]">
              {hasTrackedRecords ? 'Score pondéré SM-2' : '0 carte révisée'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 lg:border-l lg:border-[#232a3a] lg:pl-6">
          <span className="text-xs text-[#99907c]">Révisions Échues</span>
          <div className="flex items-baseline gap-2">
            <strong
              className={`font-serif text-2xl font-bold ${
                analytics.totalDueCards > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {analytics.totalDueCards}
            </strong>
            <span className="text-xs text-[#d0c5af]">
              {analytics.totalDueCards > 0 ? 'À rappeler maintenant' : 'À jour selon fuseau'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 lg:border-l lg:border-[#232a3a] lg:pl-6">
          <span className="text-xs text-[#99907c]">Catégorie Prioritaire</span>
          <div className="flex items-baseline gap-2 min-w-0">
            <strong className="font-serif text-lg font-bold text-[#dce2f8] truncate">
              {analytics.weakestCategory ? analytics.weakestCategory.shortLabel : '—'}
            </strong>
            <span className="text-xs font-mono text-[#f2ca50] shrink-0">
              {analytics.weakestCategory?.measuredRetentionPct !== null &&
              analytics.weakestCategory
                ? `${analytics.weakestCategory.measuredRetentionPct}%`
                : analytics.weakestCategory
                ? `${analytics.weakestCategory.skillMasteryAvgPct}% skills`
                : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 lg:border-l lg:border-[#232a3a] lg:pl-6">
          <span className="text-xs text-[#99907c]">Couverture Banque</span>
          <div className="flex items-baseline gap-2">
            <strong className="font-serif text-2xl font-bold text-[#dce2f8]">
              {analytics.totalTrackedCards}
            </strong>
            <span className="text-xs text-[#d0c5af]">
              / {analytics.totalCatalogCards} items
            </span>
          </div>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategoryId('all')}
          className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
            selectedCategoryId === 'all'
              ? 'bg-[#191f2f] border-[#f2ca50]/60 text-[#f2ca50] font-semibold'
              : 'bg-[#070e1d] border-[#232a3a] text-[#d0c5af] hover:text-[#dce2f8]'
          }`}
        >
          Toutes ({analytics.categories.length})
        </button>
        {analytics.categories.map((cat) => {
          const active = selectedCategoryId === cat.categoryId;
          return (
            <button
              key={cat.categoryId}
              type="button"
              onClick={() =>
                setSelectedCategoryId(active ? 'all' : cat.categoryId)
              }
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer tabular-nums ${
                active
                  ? 'bg-[#191f2f] border-[#f2ca50]/60 text-[#f2ca50] font-semibold'
                  : 'bg-[#070e1d] border-[#232a3a] text-[#d0c5af] hover:text-[#dce2f8]'
              }`}
            >
              {cat.shortLabel} ({cat.skillsCount})
            </button>
          );
        })}
      </div>

      {/* Main 12-Column Grid: Recharts Category BarChart + Priority Topics List */}
      <div className="pt-2 border-t border-[#232a3a] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Recharts Retention & Skills Chart */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-serif text-base font-bold text-[#dce2f8]">
                {chartMode === 'retention'
                  ? 'Taux de Rétention par Catégorie des 20 Skills'
                  : 'Cartes Suivies & Révisions Échues par Catégorie'}
              </h4>
              <p className="text-xs text-[#99907c]">
                Cliquez sur une catégorie pour filtrer ses sujets prioritaires à droite.
              </p>
            </div>
          </div>

          <div
            className="w-full h-[270px]"
            role="img"
            aria-label="Graphique Recharts des taux de rétention Smart Memory par catégorie des 20 Master Skills"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.categories}
                margin={{ top: 14, right: 12, left: -12, bottom: 8 }}
                barGap={6}
                onClick={(state) => {
                  const clickedLabel = state?.activeLabel;
                  if (!clickedLabel) return;
                  const match = analytics.categories.find(
                    (c) => c.shortLabel === String(clickedLabel)
                  );
                  if (match) {
                    setSelectedCategoryId((prev) =>
                      prev === match.categoryId ? 'all' : match.categoryId
                    );
                  }
                }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#1e293b"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#99907c"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#232a3a' }}
                  tick={{ fill: '#d0c5af' }}
                />
                <YAxis
                  domain={chartMode === 'retention' ? [0, 100] : [0, 'auto']}
                  unit={chartMode === 'retention' ? '%' : ''}
                  stroke="#99907c"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#99907c' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(242, 202, 80, 0.06)' }}
                  content={<CategoryRetentionTooltip chartMode={chartMode} />}
                />
                {chartMode === 'retention' && (
                  <ReferenceLine
                    y={80}
                    stroke="#34d399"
                    strokeDasharray="4 4"
                    label={{
                      value: 'Seuil 80%',
                      position: 'insideTopRight',
                      fill: '#34d399',
                      fontSize: 10
                    }}
                  />
                )}

                {chartMode === 'retention' ? (
                  <>
                    <Bar
                      dataKey="chartRetentionPct"
                      name="Rétention Smart Memory (%)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={!shouldReduceMotion}
                    >
                      {analytics.categories.map((entry) => {
                        const isFocused =
                          selectedCategoryId === 'all' ||
                          selectedCategoryId === entry.categoryId;
                        const fill =
                          entry.measuredRetentionPct === null
                            ? '#334155'
                            : entry.measuredRetentionPct >= 80
                            ? '#34d399'
                            : entry.measuredRetentionPct >= 55
                            ? '#f2ca50'
                            : '#fb7185';
                        return (
                          <Cell
                            key={`ret-${entry.categoryId}`}
                            fill={fill}
                            fillOpacity={isFocused ? 0.95 : 0.35}
                            className="cursor-pointer"
                          />
                        );
                      })}
                    </Bar>
                    <Bar
                      dataKey="skillMasteryAvgPct"
                      name="Maîtrise Skills actives (%)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={24}
                      isAnimationActive={!shouldReduceMotion}
                    >
                      {analytics.categories.map((entry) => {
                        const isFocused =
                          selectedCategoryId === 'all' ||
                          selectedCategoryId === entry.categoryId;
                        return (
                          <Cell
                            key={`sk-${entry.categoryId}`}
                            fill="#38bdf8"
                            fillOpacity={isFocused ? 0.8 : 0.25}
                            className="cursor-pointer"
                          />
                        );
                      })}
                    </Bar>
                  </>
                ) : (
                  <>
                    <Bar
                      dataKey="trackedItemsCount"
                      name="Cartes révisées"
                      fill="#f2ca50"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={!shouldReduceMotion}
                    />
                    <Bar
                      dataKey="dueItemsCount"
                      name="Révisions échues"
                      fill="#fb7185"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={24}
                      isAnimationActive={!shouldReduceMotion}
                    />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Unboxed Chart Key */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#d0c5af]">
            <div className="flex flex-wrap items-center gap-4">
              {chartMode === 'retention' ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-xs bg-[#f2ca50]" aria-hidden="true" />
                    <span>Rétention Smart Memory (%)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-xs bg-[#38bdf8]" aria-hidden="true" />
                    <span>Maîtrise moyenne des Skills</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-xs bg-[#34d399]" aria-hidden="true" />
                    <span>Objectif ≥ 80%</span>
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-xs bg-[#f2ca50]" aria-hidden="true" />
                    <span>Cartes suivies</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1.5 rounded-xs bg-[#fb7185]" aria-hidden="true" />
                    <span>Cartes échues à réviser</span>
                  </span>
                </>
              )}
            </div>

            {focusedCategory && (
              <span className="text-[11px] font-mono text-[#d4c78f] tabular-nums">
                {focusedCategory.shortLabel} : {focusedCategory.skillTitles.length} skills
              </span>
            )}
          </div>

          {/* Focused Skill Category Breakdown (shows mapped Master Skills cleanly without nested boxes) */}
          {focusedCategory && (
            <div className="pt-3 border-t border-[#232a3a] flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#dce2f8]">
                  {focusedCategory.categoryLabel}
                </span>
                {onOpenMasterSkills && (
                  <button
                    type="button"
                    onClick={onOpenMasterSkills}
                    className="text-[11px] text-[#f2ca50] hover:underline cursor-pointer shrink-0"
                  >
                    Gérer les 20 Skills
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#99907c] leading-relaxed">
                Compétences associées : {focusedCategory.skillTitles.join(' · ')}
              </p>
            </div>
          )}
        </div>

        {/* Right 5 Cols: Priority Topics for Next Spaced Repetition Reviews */}
        <div className="lg:col-span-5 lg:border-l lg:border-[#232a3a] lg:pl-6 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-serif text-base font-bold text-[#dce2f8]">
                Sujets Prioritaires (Prochaines Révisions)
              </h4>
              <p className="text-xs text-[#99907c]">
                {selectedCategoryId === 'all'
                  ? 'Classés par erreurs récentes, échéances et rétention SM-2.'
                  : `Filtrés sur : ${focusedCategory?.shortLabel ?? ''}`}
              </p>
            </div>
            {selectedCategoryId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className="text-xs text-[#f2ca50] hover:underline cursor-pointer shrink-0"
              >
                Tout afficher
              </button>
            )}
          </div>

          {visiblePriorityTopics.length === 0 ? (
            <div className="py-6 text-xs text-[#d0c5af] leading-relaxed">
              Aucun sujet prioritaire détecté dans cette catégorie pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-[#232a3a]">
              {visiblePriorityTopics.map((topicItem) => {
                const meta = URGENCY_META[topicItem.urgencyLevel];
                const sample = topicItem.sampleWords[0];
                return (
                  <div
                    key={topicItem.topic}
                    className="py-3 first:pt-1 last:pb-1 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium">
                          <span
                            className={`inline-flex items-center gap-1 ${meta.textClass}`}
                          >
                            <span
                              className="material-symbols-outlined text-[14px]"
                              aria-hidden="true"
                            >
                              {meta.icon}
                            </span>
                            <span>{topicItem.urgencyLabelFr}</span>
                          </span>
                          <span aria-hidden="true" className="text-[#99907c]">
                            ·
                          </span>
                          <span className="text-[#99907c] truncate">
                            {topicItem.nextReviewLabelFr}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[#dce2f8] truncate">
                          {topicItem.topic}
                        </div>
                        <div className="text-[11px] text-[#99907c] truncate">
                          {topicItem.skillCategoryLabel}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold text-[#f2ca50]">
                            {topicItem.retentionRatePct !== null
                              ? `${topicItem.retentionRatePct}%`
                              : '—'}
                          </div>
                          <div className="text-[10px] font-mono text-[#99907c]">
                            {topicItem.dueCount > 0
                              ? `${topicItem.dueCount} échue(s)`
                              : `${topicItem.trackedItems}/${topicItem.totalItems}`}
                          </div>
                        </div>

                        {onOpenSmartMemory && (
                          <button
                            type="button"
                            onClick={() => onOpenSmartMemory(topicItem.topic)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#070e1d] border border-[#232a3a] hover:border-[#f2ca50]/70 text-xs font-semibold text-[#f2ca50] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Réviser
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#d0c5af]/85">
                      <span className="truncate">
                        {sample
                          ? `Ex : ${sample.english} — ${sample.french}`
                          : topicItem.reasonFr}
                      </span>
                      <span className="font-mono text-[10px] text-[#99907c] shrink-0">
                        Score priorité {topicItem.priorityScore}/100
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </motion.section>
  );
};
