import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import * as d3 from 'd3';
import {
  formatHeatmapDayTooltip,
  type HeatmapTooltipData,
  type LessonCompletionTimelineSummary,
  type LessonTimelineDay,
  type TimelineIntensityLevel
} from '../utils/lessonCompletionTimeline';
import { MotionShimmerBlock } from './SkeletonLoaders';

interface LessonCompletionHeatmapProps {
  summary: LessonCompletionTimelineSummary;
  loading?: boolean;
  gridVariants?: Variants;
  cellVariants?: Variants;
  onAnnotateDay?: (dateKey: string) => void;
}

type HeatmapFilterMode = 'all' | 'lessons' | 'sessions';

interface PaletteStep {
  level: TimelineIntensityLevel;
  fill: string;
  stroke: string;
  label: string;
}

interface HeatmapCellDatum {
  index: number;
  day: LessonTimelineDay;
  effectiveLevel: TimelineIntensityLevel;
  step: PaletteStep;
  x: number;
  y: number;
  width: number;
  height: number;
  tooltip: HeatmapTooltipData;
  anchorLeftPct: number;
  anchorTopPct: number;
  anchorBottomPct: number;
}

const HEATMAP_PALETTE: PaletteStep[] = [
  { level: 0, fill: '#101625', stroke: '#232a3a', label: 'Repos' },
  { level: 1, fill: '#423618', stroke: '#7a6326', label: 'Légère' },
  { level: 2, fill: '#7c6220', stroke: '#a8872b', label: 'Régulière' },
  { level: 3, fill: '#bc952c', stroke: '#dfb239', label: 'Soutenue' },
  { level: 4, fill: '#f2ca50', stroke: '#ffe8a3', label: 'Intense' }
];

function getFilteredIntensity(
  day: LessonTimelineDay,
  mode: HeatmapFilterMode
): TimelineIntensityLevel {
  if (mode === 'all') return day.intensityLevel;
  if (mode === 'lessons') {
    if (day.lessonsCompletedCount >= 3) return 4;
    if (day.lessonsCompletedCount === 2) return 3;
    if (day.lessonsCompletedCount === 1) return 2;
    return day.intensityLevel > 0 ? 1 : 0;
  }
  // mode === 'sessions'
  if (day.sessionsCount >= 4) return 4;
  if (day.sessionsCount === 3) return 3;
  if (day.sessionsCount === 2) return 2;
  if (day.sessionsCount === 1) return 1;
  return 0;
}

const DEFAULT_GRID_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.022,
      delayChildren: 0.05
    }
  }
};

const DEFAULT_CELL_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.72 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: {
      duration: 0.24,
      ease: [0.16, 1, 0.3, 1]
    }
  }
};

export const LessonCompletionHeatmap: React.FC<LessonCompletionHeatmapProps> = ({
  summary,
  loading = false,
  gridVariants,
  cellVariants,
  onAnnotateDay
}) => {
  const prefersReducedMotion = useReducedMotion();
  const effectiveGridVariants = gridVariants ?? DEFAULT_GRID_VARIANTS;
  const effectiveCellVariants = cellVariants ?? DEFAULT_CELL_VARIANTS;
  const [filterMode, setFilterMode] = useState<HeatmapFilterMode>('all');
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const [pinnedDateKey, setPinnedDateKey] = useState<string | null>(null);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const cellSize = 30;
  const cellGap = 7;
  const margin = { top: 24, right: 10, bottom: 8, left: 36 };
  const colsCount = Math.max(5, summary.weekColumnsCount);
  const gridWidth = colsCount * cellSize + Math.max(0, colsCount - 1) * cellGap;
  const gridHeight = 7 * cellSize + 6 * cellGap;
  const svgWidth = margin.left + gridWidth + margin.right;
  const svgHeight = margin.top + gridHeight + margin.bottom;

  const {
    colScale,
    rowScale,
    colorScale,
    cells,
    bestWeekday,
    weekdayBarScale
  } = useMemo(() => {
    const columns = d3.range(colsCount);
    const rows = d3.range(7);

    const xBand = d3
      .scaleBand<number>()
      .domain(columns)
      .range([0, gridWidth])
      .paddingInner(cellGap / (cellSize + cellGap))
      .paddingOuter(0);

    const yBand = d3
      .scaleBand<number>()
      .domain(rows)
      .range([0, gridHeight])
      .paddingInner(cellGap / (cellSize + cellGap))
      .paddingOuter(0);

    const ordinalColor = d3
      .scaleOrdinal<TimelineIntensityLevel, PaletteStep>()
      .domain([0, 1, 2, 3, 4])
      .range(HEATMAP_PALETTE);

    const mappedCells: HeatmapCellDatum[] = summary.days.map((day, index) => {
      const effectiveLevel = getFilteredIntensity(day, filterMode);
      const step = ordinalColor(effectiveLevel);
      const x = xBand(day.weekColumnIndex) ?? 0;
      const y = yBand(day.weekdayIndex) ?? 0;
      const width = xBand.bandwidth();
      const height = yBand.bandwidth();
      const tooltip = formatHeatmapDayTooltip(day, step.label);
      return {
        index,
        day,
        effectiveLevel,
        step,
        x,
        y,
        width,
        height,
        tooltip,
        anchorLeftPct: ((margin.left + x + width / 2) / svgWidth) * 100,
        anchorTopPct: ((margin.top + y) / svgHeight) * 100,
        anchorBottomPct: ((margin.top + y + height) / svgHeight) * 100
      };
    });

    const sortedWeekdays = [...summary.weekdayConsistency].sort(
      (a, b) => b.ratePct - a.ratePct || b.activeDays - a.activeDays
    );
    const topWeekday =
      sortedWeekdays[0] && sortedWeekdays[0].activeDays > 0 ? sortedWeekdays[0] : null;

    const barWidthScale = d3.scaleLinear().domain([0, 100]).range([0, 100]);

    return {
      colScale: xBand,
      rowScale: yBand,
      colorScale: ordinalColor,
      cells: mappedCells,
      bestWeekday: topWeekday,
      weekdayBarScale: barWidthScale
    };
  }, [summary, colsCount, gridWidth, gridHeight, filterMode, svgWidth, svgHeight]);

  const showD3TooltipForCell = useCallback(
    (cell: HeatmapCellDatum, pointerEvent?: MouseEvent | null) => {
      const tipNode = tooltipRef.current;
      const containerNode = gridContainerRef.current;
      if (!tipNode || !containerNode) return;

      const tip = d3.select(tipNode);
      tip.selectAll('*').remove();

      const header = tip
        .append('div')
        .attr(
          'class',
          'flex items-center justify-between gap-2 border-b border-[#232a3a] pb-1.5 mb-1.5'
        );

      header
        .append('span')
        .attr('class', 'font-serif font-bold text-xs text-[#f2ca50]')
        .text(cell.tooltip.preciseDateLabel);

      header
        .append('span')
        .attr('class', 'text-[10px] font-mono text-[#99907c] shrink-0')
        .text(cell.tooltip.intensityLabel);

      const volumeRow = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-3');

      volumeRow
        .append('span')
        .attr('class', 'text-[11px] text-zinc-300 whitespace-nowrap')
        .text('Temps travaillé · Volume :');

      volumeRow
        .append('span')
        .attr('class', 'font-mono font-bold text-xs text-[#38bdf8] tabular-nums whitespace-nowrap')
        .text(`${cell.tooltip.studyVolumeHoursLabel} (${cell.day.totalMinutes} min)`);

      tip
        .append('div')
        .attr('class', 'mt-1 text-[11px] font-mono text-[#d0c5af] tabular-nums')
        .text(`${cell.tooltip.summaryLine} · ${cell.tooltip.decimalHoursLabel}`);

      if (cell.day.modules.length > 0) {
        tip
          .append('div')
          .attr('class', 'mt-1.5 pt-1 border-t border-[#232a3a] text-[10px] text-[#dce2f8]/85 truncate')
          .text(cell.day.modules[0]);
      }

      const containerRect = containerNode.getBoundingClientRect();
      const tipWidth = tipNode.offsetWidth || 245;
      const tipHeight = tipNode.offsetHeight || 96;

      let px = (cell.anchorLeftPct / 100) * containerRect.width;
      let pyTop = (cell.anchorTopPct / 100) * containerRect.height;
      let pyBottom = (cell.anchorBottomPct / 100) * containerRect.height;

      if (pointerEvent) {
        const [mx, my] = d3.pointer(pointerEvent, containerNode);
        px = mx;
        pyTop = my - 10;
        pyBottom = my + 14;
      }

      const clampedLeft = Math.max(
        4,
        Math.min(containerRect.width - tipWidth - 4, px - tipWidth / 2)
      );
      const placeBelow = cell.day.weekdayIndex <= 1 || pyTop - tipHeight - 10 < 0;
      const finalTop = placeBelow ? pyBottom + 8 : pyTop - tipHeight - 10;

      tip
        .style('left', `${Math.round(clampedLeft)}px`)
        .style('top', `${Math.round(finalTop)}px`)
        .style('opacity', '1')
        .style('visibility', 'visible');
    },
    []
  );

  const hideD3Tooltip = useCallback(() => {
    const tipNode = tooltipRef.current;
    if (!tipNode) return;
    d3.select(tipNode)
      .style('opacity', '0')
      .style('visibility', 'hidden');
  }, []);

  // Bind D3 data & interactive tooltip listeners onto all heatmap <rect> cells + opacity entrance
  useEffect(() => {
    if (loading || !svgRef.current) return;

    const svgSelection = d3.select(svgRef.current);
    const rectSelection = svgSelection
      .selectAll<SVGRectElement, HeatmapCellDatum>('rect.heatmap-cell')
      .data(cells, function (d) {
        return (
          d?.day?.dateKey ??
          (this instanceof Element ? this.getAttribute('data-date-key') ?? '' : '')
        );
      });

    rectSelection
      .on('mouseenter.heatmapTooltip', function (event: MouseEvent, d: HeatmapCellDatum) {
        setHoveredDateKey(d.day.dateKey);
        showD3TooltipForCell(d, event);
      })
      .on('mousemove.heatmapTooltip', function (event: MouseEvent, d: HeatmapCellDatum) {
        showD3TooltipForCell(d, event);
      })
      .on('mouseleave.heatmapTooltip', function (_event: MouseEvent, d: HeatmapCellDatum) {
        setHoveredDateKey((cur) => (cur === d.day.dateKey ? null : cur));
        hideD3Tooltip();
      });

    return () => {
      rectSelection.on('.heatmapTooltip', null);
    };
  }, [
    loading,
    filterMode,
    cells,
    summary.days.length,
    summary.totalSessions30d,
    showD3TooltipForCell,
    hideD3Tooltip
  ]);

  const defaultDay = useMemo(() => {
    const today = summary.days[summary.days.length - 1];
    if (today && today.intensityLevel > 0) return today;
    return summary.mostProductiveDay || today || null;
  }, [summary.days, summary.mostProductiveDay]);

  const activeDateKey = hoveredDateKey || pinnedDateKey || defaultDay?.dateKey || null;
  const inspectedDay = useMemo(
    () => summary.days.find((d) => d.dateKey === activeDateKey) || defaultDay,
    [summary.days, activeDateKey, defaultDay]
  );

  const inspectedLevel = inspectedDay
    ? getFilteredIntensity(inspectedDay, filterMode)
    : 0;
  const inspectedPalette = colorScale(inspectedLevel);

  const inspectedStateLabel = hoveredDateKey
    ? 'Survol'
    : pinnedDateKey
    ? 'Jour épinglé'
    : inspectedDay?.isToday
    ? "Aujourd'hui"
    : 'Jour repère';

  const weekdayLabels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  return (
    <div
      className="pt-4 mt-1 border-t border-[#232a3a] flex flex-col gap-4"
      aria-label="Chronologie de complétion des leçons sur 30 jours"
    >
      {/* En-tête éditorial & métriques de régularité sans accumulation de pilules */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#f2ca50]/12 border border-[#f2ca50]/30 flex items-center justify-center text-[#f2ca50] shrink-0 mt-0.5">
            <span className="material-symbols-outlined text-lg">calendar_view_month</span>
          </div>
          <div>
            <h4 className="font-serif text-base sm:text-lg font-bold text-[#dce2f8]">
              Chronologie de complétion des leçons (30 jours)
            </h4>
            <p className="text-xs font-mono text-[#d0c5af]/85 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span>
                <strong className="text-[#f2ca50]">{summary.activeDaysCount}/30</strong> jours actifs
              </span>
              <span aria-hidden="true" className="text-[#6e6756]">·</span>
              <span>
                <strong className="text-emerald-400">{summary.consistencyRatePct}%</strong> régularité
              </span>
              <span aria-hidden="true" className="text-[#6e6756]">·</span>
              <span>
                Meilleure série <strong className="text-[#dce2f8]">{summary.longestStreak30d}j</strong>
              </span>
              <span aria-hidden="true" className="text-[#6e6756]">·</span>
              <span>
                <strong className="text-[#dce2f8]">{summary.totalSessions30d}</strong> session{summary.totalSessions30d > 1 ? 's' : ''}
              </span>
            </p>
          </div>
        </div>

        {/* Sélecteur de lecture du heatmap */}
        <div
          className="inline-flex rounded-xl bg-[#070e1d] border border-[#232a3a] p-0.5 text-[11px] font-mono self-start lg:self-auto"
          role="group"
          aria-label="Mode de lecture du heatmap"
        >
          {(
            [
              { id: 'all', label: 'Global' },
              { id: 'lessons', label: 'Leçons' },
              { id: 'sessions', label: 'Sessions' }
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setFilterMode(mode.id)}
              aria-pressed={filterMode === mode.id}
              className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === mode.id
                  ? 'bg-[#f2ca50] text-[#3c2f00] font-bold'
                  : 'text-zinc-400 hover:text-[#dce2f8]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Corps principal : Matrice D3 à gauche + Inspecteur & Rythme hebdo à droite */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6">
            <MotionShimmerBlock className="h-56 w-full" surface="gold" />
          </div>
          <div className="lg:col-span-6 flex flex-col gap-3">
            <MotionShimmerBlock className="h-24 w-full" surface="base" delay={0.05} />
            <MotionShimmerBlock className="h-24 w-full" surface="base" delay={0.1} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-[#070e1d] border border-[#232a3a] p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Colonne gauche : Heatmap D3 30 jours */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-3">
            <div className="w-full flex justify-center lg:justify-start overflow-visible">
              <div ref={gridContainerRef} className="relative w-full max-w-[330px]">
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  role="grid"
                  aria-label="Heatmap D3 de complétion des leçons sur les 30 derniers jours"
                  className="w-full h-auto select-none overflow-visible"
                >
                  <motion.g
                    transform={`translate(${margin.left}, ${margin.top})`}
                    initial={prefersReducedMotion ? false : 'hidden'}
                    animate="visible"
                    variants={effectiveGridVariants}
                  >
                    {/* En-têtes des semaines (date de début de colonne) */}
                    {summary.weekHeaders.map((hdr) => {
                      const xPos = colScale(hdr.columnIndex);
                      if (xPos === undefined) return null;
                      return (
                        <text
                          key={`wk-${hdr.columnIndex}`}
                          x={xPos + cellSize / 2}
                          y={-9}
                          textAnchor="middle"
                          fill="#99907c"
                          fontSize="9.5"
                          className="font-mono tabular-nums"
                        >
                          {hdr.label}
                        </text>
                      );
                    })}

                    {/* Étiquettes des jours (Lun..Dim) */}
                    {weekdayLabels.map((label, rowIdx) => {
                      const yPos = rowScale(rowIdx);
                      if (yPos === undefined) return null;
                      return (
                        <text
                          key={`wd-${label}`}
                          x={-8}
                          y={yPos + cellSize / 2 + 3.5}
                          textAnchor="end"
                          fill={rowIdx >= 5 ? '#8e8470' : '#d0c5af'}
                          fontSize="10"
                          className="font-mono"
                        >
                          {label}
                        </text>
                      );
                    })}

                    {/* Cellules des 30 jours générées avec D3 scaleBand, scaleOrdinal, infobulle D3 et apparition séquentielle Framer Motion */}
                    {cells.map((cell) => {
                      const { day, step, x, y, width, height, tooltip } = cell;
                      const isHovered = hoveredDateKey === day.dateKey;
                      const isPinned = pinnedDateKey === day.dateKey;
                      const isSelected = isHovered || isPinned;

                      return (
                        <motion.g
                          key={day.dateKey}
                          variants={effectiveCellVariants}
                          whileHover={prefersReducedMotion ? undefined : { scale: 1.07 }}
                          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                          role="gridcell"
                          tabIndex={0}
                          aria-label={tooltip.ariaTooltipText}
                          aria-describedby={isHovered ? 'heatmap-hover-tooltip' : undefined}
                          aria-selected={isSelected}
                          onFocus={() => {
                            setHoveredDateKey(day.dateKey);
                            showD3TooltipForCell(cell, null);
                          }}
                          onBlur={() => {
                            setHoveredDateKey((cur) => (cur === day.dateKey ? null : cur));
                            hideD3Tooltip();
                          }}
                          onClick={() =>
                            setPinnedDateKey((cur) => (cur === day.dateKey ? null : day.dateKey))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setPinnedDateKey((cur) =>
                                cur === day.dateKey ? null : day.dateKey
                              );
                            }
                          }}
                          className="cursor-pointer outline-none"
                        >
                          <title>{tooltip.ariaTooltipText}</title>
                          <rect
                            className="heatmap-cell"
                            data-date-key={day.dateKey}
                            x={x}
                            y={y}
                            width={width}
                            height={height}
                            rx={5}
                            fill={step.fill}
                            stroke={
                              isSelected
                                ? '#ffffff'
                                : day.isToday
                                ? '#ffe8a3'
                                : step.stroke
                            }
                            strokeWidth={isSelected ? 2 : day.isToday ? 1.6 : 1}
                          />
                          {/* Numéro du jour discret dans la cellule pour repère temporel */}
                          <text
                            x={x + width / 2}
                            y={y + height / 2 + 3.5}
                            textAnchor="middle"
                            pointerEvents="none"
                            fill={
                              cell.effectiveLevel >= 3
                                ? '#2c2200'
                                : cell.effectiveLevel >= 1
                                ? '#f5e6b8'
                                : '#6b7388'
                            }
                            fontSize="9.5"
                            fontWeight={day.isToday || cell.effectiveLevel >= 3 ? 700 : 500}
                            className="font-mono tabular-nums"
                          >
                            {day.dayNumber}
                          </text>
                          {day.isToday && (
                            <circle
                              cx={x + width - 4.5}
                              cy={y + 4.5}
                              r={2}
                              fill={cell.effectiveLevel >= 3 ? '#2c2200' : '#f2ca50'}
                              pointerEvents="none"
                            />
                          )}
                        </motion.g>
                      );
                    })}
                  </motion.g>
                </svg>

                {/* Infobulle personnalisée pilotée par D3 (date précise & volume horaire d'étude) */}
                <div
                  ref={tooltipRef}
                  id="heatmap-hover-tooltip"
                  role="tooltip"
                  style={{ opacity: 0, visibility: 'hidden' }}
                  className="absolute z-30 pointer-events-none min-w-[235px] max-w-[285px] rounded-xl bg-[#070e1d]/95 border border-[#f2ca50]/75 px-3 py-2.5 shadow-2xl backdrop-blur-md text-left transition-opacity duration-150"
                />
              </div>
            </div>

            {/* Légende D3 d'intensité */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1c2436] text-[11px] font-mono text-[#99907c]">
              <div className="flex items-center gap-1.5">
                <span>Moins</span>
                {HEATMAP_PALETTE.map((step) => (
                  <span
                    key={`legend-${step.level}`}
                    title={`${step.label} (Niveau ${step.level})`}
                    className="w-3.5 h-3.5 rounded-[4px] border inline-block"
                    style={{ backgroundColor: step.fill, borderColor: step.stroke }}
                  />
                ))}
                <span>Plus</span>
              </div>
              <span className="text-[10px] text-zinc-400">
                Cliquez sur une case pour épingler
              </span>
            </div>
          </div>

          {/* Colonne droite : Inspecteur détaillé du jour & Profil hebdomadaire */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-[#232a3a] pt-4 lg:pt-0 lg:pl-5">
            {/* Inspecteur du jour sélectionné / survolé */}
            {inspectedDay && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0 border"
                      style={{
                        backgroundColor: inspectedPalette.fill,
                        borderColor: inspectedPalette.stroke
                      }}
                    />
                    <span className="font-serif font-bold text-sm sm:text-base text-[#dce2f8] truncate">
                      {inspectedDay.fullDateFr}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono">
                    <span className="text-[#d0c5af] uppercase tracking-wider">
                      {inspectedStateLabel}
                    </span>
                    {pinnedDateKey && (
                      <button
                        type="button"
                        onClick={() => setPinnedDateKey(null)}
                        className="text-[#f2ca50] hover:underline cursor-pointer"
                      >
                        Réinitialiser
                      </button>
                    )}
                  </div>
                </div>

                {/* Chiffres clés du jour sans boîtes redondantes */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[#d0c5af] pt-1">
                  <span>
                    <strong className="text-[#f2ca50]">{inspectedDay.lessonsCompletedCount}</strong> leçon{inspectedDay.lessonsCompletedCount > 1 ? 's' : ''}
                  </span>
                  <span aria-hidden="true" className="text-[#4d4635]">·</span>
                  <span>
                    <strong className="text-[#dce2f8]">{inspectedDay.sessionsCount}</strong> session{inspectedDay.sessionsCount > 1 ? 's' : ''}
                  </span>
                  <span aria-hidden="true" className="text-[#4d4635]">·</span>
                  <span>
                    <strong className="text-[#38bdf8]">{inspectedDay.totalMinutes}</strong> min
                  </span>
                  {inspectedDay.xpEarned > 0 && (
                    <>
                      <span aria-hidden="true" className="text-[#4d4635]">·</span>
                      <span>
                        <strong className="text-emerald-400">+{inspectedDay.xpEarned}</strong> XP
                      </span>
                    </>
                  )}
                </div>

                {/* Attribution claire & modules pratiqués */}
                <div className="text-xs text-[#99907c] leading-relaxed pt-1 border-t border-[#1c2436]">
                  {inspectedDay.sourceKind === 'idle' ? (
                    <span>Journée de repos — aucune session ni leçon enregistrée.</span>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-mono text-[#d4c78f]">
                        {inspectedDay.sourceKind === 'recorded'
                          ? `Activité validée (${inspectedPalette.label})`
                          : 'Continuité de série active'}
                      </span>
                      {inspectedDay.modules.length > 0 && (
                        <p className="text-xs text-[#dce2f8]/90 truncate">
                          {inspectedDay.modules.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {onAnnotateDay && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => onAnnotateDay(inspectedDay.dateKey)}
                      className="text-[11px] font-mono text-[#f2ca50] hover:text-[#ffe8a3] underline underline-offset-4 cursor-pointer"
                    >
                      Épingler une note sur le {inspectedDay.shortDate}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Rythme de régularité par jour de la semaine (échelle linéaire D3) */}
            <div className="pt-3 border-t border-[#1c2436] flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-[#d0c5af] uppercase tracking-wider">
                  Régularité par jour de la semaine
                </span>
                {bestWeekday ? (
                  <span className="text-emerald-400 tabular-nums">
                    Pic : {bestWeekday.label} ({bestWeekday.ratePct}%)
                  </span>
                ) : (
                  <span className="text-zinc-500">En attente de sessions</span>
                )}
              </div>

              <div className="grid grid-cols-7 gap-2 items-end pt-1">
                {summary.weekdayConsistency.map((wd) => {
                  const fillPct = weekdayBarScale(wd.ratePct);
                  const isBest = bestWeekday?.weekdayIndex === wd.weekdayIndex;
                  return (
                    <div
                      key={wd.label}
                      className="flex flex-col items-center gap-1"
                      title={`${wd.label} : ${wd.activeDays}/${wd.totalDays} jours actifs (${wd.ratePct}%)`}
                    >
                      <span className="text-[10px] font-mono tabular-nums text-[#99907c]">
                        {wd.ratePct}%
                      </span>
                      <div className="w-full h-1.5 rounded-full bg-[#151b2b] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(wd.activeDays > 0 ? 14 : 0, fillPct)}%`,
                            backgroundColor: isBest ? '#f2ca50' : '#34d399'
                          }}
                        />
                      </div>
                      <span
                        className={`text-[10px] font-mono ${
                          isBest ? 'text-[#f2ca50] font-bold' : 'text-[#d0c5af]'
                        }`}
                      >
                        {wd.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
