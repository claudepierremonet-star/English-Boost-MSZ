import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import type {
  MonthlyProgressionPoint,
  MonthlyProgressionSummary
} from '../utils/progressD3Analytics';
import { MotionShimmerBlock } from './SkeletonLoaders';

interface MonthlyProgressionD3ChartProps {
  summary: MonthlyProgressionSummary;
  loading?: boolean;
  onAnnotateDay?: (dateKey: string) => void;
}

type CurveViewMode = 'cumulative' | 'momentum';

export const MonthlyProgressionD3Chart: React.FC<MonthlyProgressionD3ChartProps> = ({
  summary,
  loading = false,
  onAnnotateDay
}) => {
  const [viewMode, setViewMode] = useState<CurveViewMode>('cumulative');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const mainPathRef = useRef<SVGPathElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const gradientId = useId().replace(/:/g, '');

  const svgWidth = 620;
  const svgHeight = 250;
  const margin = { top: 20, right: 20, bottom: 32, left: 52 };
  const plotWidth = svgWidth - margin.left - margin.right;
  const plotHeight = svgHeight - margin.top - margin.bottom;

  const {
    points,
    xPositions,
    yMax,
    yTicks,
    primaryPath,
    areaPath,
    secondaryPath,
    coordPoints
  } = useMemo(() => {
    const pts = summary.points;
    if (pts.length === 0) {
      return {
        points: pts,
        xPositions: [] as number[],
        yMax: 1000,
        yTicks: [0, 250, 500, 750, 1000],
        primaryPath: '',
        areaPath: '',
        secondaryPath: '',
        coordPoints: [] as Array<{ x: number; y: number; secY: number; point: MonthlyProgressionPoint }>
      };
    }

    const xScale = d3
      .scalePoint<number>()
      .domain(pts.map((p) => p.index))
      .range([0, plotWidth])
      .padding(0.05);

    const maxPrimary =
      viewMode === 'cumulative'
        ? Math.max(500, ...pts.map((p) => Math.max(p.cumulativeXp, p.paceBenchmarkXp)))
        : Math.max(150, ...pts.map((p) => Math.max(p.dailyXp, p.rollingAvg7d)));

    const niceMax = Math.ceil((maxPrimary * 1.16) / 100) * 100;

    const yScale = d3
      .scaleLinear()
      .domain([0, niceMax])
      .range([plotHeight, 0]);

    const linePrimary = d3
      .line<MonthlyProgressionPoint>()
      .x((d) => xScale(d.index) ?? 0)
      .y((d) =>
        yScale(viewMode === 'cumulative' ? d.cumulativeXp : d.dailyXp)
      )
      .curve(d3.curveMonotoneX);

    const areaPrimary = d3
      .area<MonthlyProgressionPoint>()
      .x((d) => xScale(d.index) ?? 0)
      .y0(plotHeight)
      .y1((d) =>
        yScale(viewMode === 'cumulative' ? d.cumulativeXp : d.dailyXp)
      )
      .curve(d3.curveMonotoneX);

    const lineSecondary = d3
      .line<MonthlyProgressionPoint>()
      .x((d) => xScale(d.index) ?? 0)
      .y((d) =>
        yScale(viewMode === 'cumulative' ? d.paceBenchmarkXp : d.rollingAvg7d)
      )
      .curve(d3.curveMonotoneX);

    const mappedCoords = pts.map((p) => {
      const x = xScale(p.index) ?? 0;
      const y = yScale(viewMode === 'cumulative' ? p.cumulativeXp : p.dailyXp);
      const secY = yScale(viewMode === 'cumulative' ? p.paceBenchmarkXp : p.rollingAvg7d);
      return { x, y, secY, point: p };
    });

    return {
      points: pts,
      xPositions: mappedCoords.map((c) => c.x),
      yMax: niceMax,
      yTicks: yScale.ticks(4),
      primaryPath: linePrimary(pts) || '',
      areaPath: areaPrimary(pts) || '',
      secondaryPath: lineSecondary(pts) || '',
      coordPoints: mappedCoords
    };
  }, [summary.points, viewMode, plotWidth, plotHeight]);

  // Animate D3 stroke draw-in on mode or data update
  useEffect(() => {
    if (loading || !mainPathRef.current || !primaryPath) return;

    const pathNode = mainPathRef.current;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || typeof pathNode.getTotalLength !== 'function') {
      d3.select(pathNode).interrupt().attr('stroke-dasharray', null).attr('stroke-dashoffset', null);
      return;
    }

    const totalLen = pathNode.getTotalLength();
    if (!Number.isFinite(totalLen) || totalLen <= 0) return;

    d3.select(pathNode)
      .interrupt()
      .attr('stroke-dasharray', `${totalLen} ${totalLen}`)
      .attr('stroke-dashoffset', totalLen)
      .transition()
      .duration(650)
      .ease(d3.easeCubicOut)
      .attr('stroke-dashoffset', 0)
      .on('end', function () {
        d3.select(this).attr('stroke-dasharray', null).attr('stroke-dashoffset', null);
      });
  }, [loading, primaryPath, viewMode]);

  const showTooltipAtIndex = useCallback(
    (idx: number) => {
      const tipNode = tooltipRef.current;
      const containerNode = containerRef.current;
      const coord = coordPoints[idx];
      if (!tipNode || !containerNode || !coord) return;

      const { point, x, y } = coord;
      const tip = d3.select(tipNode);
      tip.selectAll('*').remove();

      const header = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-2 border-b border-[#232a3a] pb-1 mb-1.5');

      header
        .append('span')
        .attr('class', 'font-serif font-bold text-xs text-[#f2ca50] truncate')
        .text(point.preciseDateFr);

      header
        .append('span')
        .attr('class', 'text-[10px] font-mono text-[#99907c] shrink-0 tabular-nums')
        .text(point.shortDate);

      const primaryRow = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-3 text-xs');

      primaryRow
        .append('span')
        .attr('class', 'text-zinc-300')
        .text(viewMode === 'cumulative' ? 'Cumul mensuel :' : 'XP du jour :');

      primaryRow
        .append('span')
        .attr('class', 'font-mono font-bold text-[#f2ca50] tabular-nums')
        .text(
          viewMode === 'cumulative'
            ? `${point.cumulativeXp.toLocaleString()} XP`
            : `+${point.dailyXp.toLocaleString()} XP`
        );

      const secondaryRow = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-3 text-[11px] mt-0.5');

      secondaryRow
        .append('span')
        .attr('class', 'text-zinc-400')
        .text(viewMode === 'cumulative' ? 'XP du jour :' : 'Moy. mobile 7j :');

      secondaryRow
        .append('span')
        .attr('class', 'font-mono font-semibold text-[#38bdf8] tabular-nums')
        .text(
          viewMode === 'cumulative'
            ? `+${point.dailyXp.toLocaleString()} XP`
            : `${point.rollingAvg7d.toLocaleString()} XP/j`
        );

      const metaLine = [
        `${point.minutes} min`,
        `${point.sessionsCount} session${point.sessionsCount > 1 ? 's' : ''}`,
        point.accuracyScore > 0 ? `${point.accuracyScore}% précision` : null
      ]
        .filter(Boolean)
        .join(' · ');

      tip
        .append('div')
        .attr('class', 'mt-1.5 pt-1 border-t border-[#1e273c] text-[10px] font-mono text-[#d0c5af] tabular-nums')
        .text(metaLine);

      if (onAnnotateDay) {
        tip
          .append('div')
          .attr('class', 'mt-1 text-[9px] font-mono text-zinc-500')
          .text('Cliquez pour épingler une note');
      }

      const rect = containerNode.getBoundingClientRect();
      const tipW = tipNode.offsetWidth || 225;
      const tipH = tipNode.offsetHeight || 96;

      const anchorX = ((margin.left + x) / svgWidth) * rect.width;
      const anchorY = ((margin.top + y) / svgHeight) * rect.height;

      const clampedLeft = Math.max(6, Math.min(rect.width - tipW - 6, anchorX - tipW / 2));
      const clampedTop = anchorY - tipH - 12 < 0 ? anchorY + 14 : anchorY - tipH - 12;

      tip
        .style('left', `${Math.round(clampedLeft)}px`)
        .style('top', `${Math.round(clampedTop)}px`)
        .style('opacity', '1')
        .style('visibility', 'visible');
    },
    [coordPoints, viewMode, onAnnotateDay, margin.left, margin.top, svgWidth, svgHeight]
  );

  const hideTooltip = useCallback(() => {
    const tipNode = tooltipRef.current;
    if (!tipNode) return;
    d3.select(tipNode).style('opacity', '0').style('visibility', 'hidden');
  }, []);

  // Bind D3 pointer tracking overlay onto the chart SVG
  useEffect(() => {
    if (loading || !svgRef.current || coordPoints.length === 0) return;

    const svgSel = d3.select(svgRef.current);
    const overlay = svgSel.select<SVGRectElement>('rect.monthly-curve-overlay');

    overlay
      .on('mousemove.monthlyCurve', function (event: MouseEvent) {
        const [mx] = d3.pointer(event, this);
        let nearestIdx = 0;
        let minDist = Infinity;
        for (let i = 0; i < xPositions.length; i++) {
          const dist = Math.abs(xPositions[i] - mx);
          if (dist < minDist) {
            minDist = dist;
            nearestIdx = i;
          }
        }
        setHoveredIndex(nearestIdx);
        showTooltipAtIndex(nearestIdx);
      })
      .on('mouseleave.monthlyCurve', () => {
        setHoveredIndex(null);
        hideTooltip();
      });

    return () => {
      overlay.on('.monthlyCurve', null);
    };
  }, [loading, coordPoints.length, xPositions, showTooltipAtIndex, hideTooltip]);

  const activeCoord = hoveredIndex !== null ? coordPoints[hoveredIndex] : null;
  const xLabelIndices = useMemo(() => {
    if (points.length <= 6) return points.map((p) => p.index);
    return [0, 7, 14, 21, points.length - 1].filter(
      (idx, pos, arr) => idx >= 0 && idx < points.length && arr.indexOf(idx) === pos
    );
  }, [points]);

  return (
    <div
      className="rounded-xl bg-[#070e1d] border border-[#232a3a] p-4 sm:p-5 flex flex-col justify-between gap-3"
      aria-label="Courbe D3 de progression mensuelle"
    >
      {/* En-tête éditorial & sélecteur de courbe */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-serif text-base sm:text-lg font-bold text-[#dce2f8] [text-wrap:balance]">
              Courbe de progression mensuelle
            </h4>
            {!loading && summary.monthVelocityPct !== 0 && (
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  summary.monthVelocityPct > 0 ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {summary.monthVelocityPct > 0
                  ? `+${summary.monthVelocityPct}%`
                  : `${summary.monthVelocityPct}%`}{' '}
                sur 7j
              </span>
            )}
          </div>
          <p className="text-xs font-mono text-[#d0c5af]/80 tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              <strong className="text-[#f2ca50]">
                {summary.cumulativeMonthXp.toLocaleString()} XP
              </strong>{' '}
              cumulés
            </span>
            <span aria-hidden="true" className="text-[#4d4635]">
              ·
            </span>
            <span>
              Moy. <strong className="text-[#38bdf8]">{summary.latestRollingAvg7d}</strong> XP/j
            </span>
            <span aria-hidden="true" className="text-[#4d4635]">
              ·
            </span>
            <span>
              Pic <strong className="text-emerald-400">+{summary.peakDailyXp}</strong> ({summary.peakDayLabel})
            </span>
          </p>
        </div>

        <div
          className="inline-flex rounded-xl bg-[#0c1426] border border-[#232a3a] p-0.5 text-[11px] font-mono self-start shrink-0"
          role="group"
          aria-label="Mode de lecture de la courbe mensuelle"
        >
          <button
            type="button"
            onClick={() => setViewMode('cumulative')}
            aria-pressed={viewMode === 'cumulative'}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'cumulative'
                ? 'bg-[#f2ca50] text-[#3c2f00] font-bold'
                : 'text-zinc-400 hover:text-[#dce2f8]'
            }`}
          >
            Cumul 30j
          </button>
          <button
            type="button"
            onClick={() => setViewMode('momentum')}
            aria-pressed={viewMode === 'momentum'}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'momentum'
                ? 'bg-[#f2ca50] text-[#3c2f00] font-bold'
                : 'text-zinc-400 hover:text-[#dce2f8]'
            }`}
          >
            Moy. mobile 7j
          </button>
        </div>
      </div>

      {/* Zone graphique SVG D3 */}
      {loading ? (
        <MotionShimmerBlock className="h-56 w-full" surface="gold" />
      ) : points.length === 0 ? (
        <div className="h-56 flex items-center justify-center text-xs text-[#99907c]">
          Aucune donnée de progression disponible pour les 30 derniers jours.
        </div>
      ) : (
        <div ref={containerRef} className="relative w-full select-none">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Graphique en courbe D3 de votre progression mensuelle sur 30 jours"
            className="w-full h-auto overflow-visible"
          >
            <defs>
              <linearGradient id={`curveFill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f2ca50" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#f2ca50" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {/* Lignes horizontales de repère + graduations Y */}
              {yTicks.map((tickVal) => {
                const yPos = plotHeight - (tickVal / Math.max(1, yMax)) * plotHeight;
                return (
                  <g key={`ytick-${tickVal}`}>
                    <line
                      x1={0}
                      y1={yPos}
                      x2={plotWidth}
                      y2={yPos}
                      stroke="#1b2336"
                      strokeDasharray={tickVal === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={-8}
                      y={yPos + 3.5}
                      textAnchor="end"
                      fill="#8b8372"
                      fontSize="10"
                      className="font-mono tabular-nums"
                    >
                      {tickVal >= 1000 ? `${(tickVal / 1000).toFixed(1)}k` : tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Étiquettes de dates sur l'axe X */}
              {xLabelIndices.map((idx) => {
                const coord = coordPoints[idx];
                if (!coord) return null;
                return (
                  <text
                    key={`xtick-${coord.point.dateKey}`}
                    x={coord.x}
                    y={plotHeight + 20}
                    textAnchor={
                      idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'
                    }
                    fill="#99907c"
                    fontSize="10"
                    className="font-mono tabular-nums"
                  >
                    {coord.point.shortDate}
                  </text>
                );
              })}

              {/* Aire sous la courbe principale */}
              <path d={areaPath} fill={`url(#curveFill-${gradientId})`} />

              {/* Courbe secondaire (Rythme constant ou Moyenne mobile 7j) */}
              <path
                d={secondaryPath}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={viewMode === 'momentum' ? 2.25 : 1.5}
                strokeDasharray={viewMode === 'cumulative' ? '5 4' : undefined}
                strokeOpacity={viewMode === 'momentum' ? 0.95 : 0.72}
              />

              {/* Courbe principale dorée D3 */}
              <path
                ref={mainPathRef}
                d={primaryPath}
                fill="none"
                stroke="#f2ca50"
                strokeWidth={2.75}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Ligne de repère verticale & point actif au survol */}
              {activeCoord && (
                <g pointerEvents="none">
                  <line
                    x1={activeCoord.x}
                    y1={0}
                    x2={activeCoord.x}
                    y2={plotHeight}
                    stroke="#f2ca50"
                    strokeOpacity={0.45}
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={activeCoord.x}
                    cy={activeCoord.secY}
                    r={4}
                    fill="#38bdf8"
                    stroke="#070e1d"
                    strokeWidth={1.5}
                  />
                  <circle
                    cx={activeCoord.x}
                    cy={activeCoord.y}
                    r={6}
                    fill="#f2ca50"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                </g>
              )}

              {/* Zone transparente interactive capturant d3.pointer */}
              <rect
                className="monthly-curve-overlay cursor-crosshair"
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="transparent"
                onClick={() => {
                  if (activeCoord && onAnnotateDay) {
                    onAnnotateDay(activeCoord.point.dateKey);
                  }
                }}
              />

              {/* Points repères accessibles au clavier (tous les 5 jours + dernier jour) */}
              {coordPoints
                .filter((_, idx) => idx % 5 === 0 || idx === coordPoints.length - 1)
                .map((coord) => (
                  <circle
                    key={`focus-node-${coord.point.dateKey}`}
                    cx={coord.x}
                    cy={coord.y}
                    r={hoveredIndex === coord.point.index ? 5 : 3.2}
                    fill={hoveredIndex === coord.point.index ? '#f2ca50' : '#070e1d'}
                    stroke="#f2ca50"
                    strokeWidth={1.75}
                    tabIndex={0}
                    role="button"
                    aria-label={`${coord.point.preciseDateFr} : ${coord.point.cumulativeXp} XP cumulés, +${coord.point.dailyXp} XP le jour même`}
                    className="cursor-pointer outline-none"
                    onFocus={() => {
                      setHoveredIndex(coord.point.index);
                      showTooltipAtIndex(coord.point.index);
                    }}
                    onBlur={() => {
                      setHoveredIndex(null);
                      hideTooltip();
                    }}
                    onClick={() => onAnnotateDay?.(coord.point.dateKey)}
                  />
                ))}
            </g>
          </svg>

          {/* Infobulle D3 flottante */}
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{ opacity: 0, visibility: 'hidden' }}
            className="absolute z-30 pointer-events-none min-w-[220px] max-w-[265px] rounded-xl bg-[#070e1d]/95 border border-[#f2ca50]/75 px-3 py-2.5 shadow-2xl backdrop-blur-md text-left transition-opacity duration-150"
          />
        </div>
      )}

      {/* Légende unifiée et projection */}
      <div className="pt-2 border-t border-[#1c2436] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#99907c]">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[#dce2f8]">
            <span className="w-3 h-0.5 bg-[#f2ca50] inline-block rounded-full" />
            <span>{viewMode === 'cumulative' ? 'Cumul XP réel' : 'XP quotidien'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#38bdf8]">
            <span
              className={`w-3 h-0.5 inline-block ${
                viewMode === 'cumulative' ? 'border-t-2 border-dashed border-[#38bdf8]' : 'bg-[#38bdf8]'
              }`}
            />
            <span>{viewMode === 'cumulative' ? 'Rythme constant' : 'Moyenne mobile 7j'}</span>
          </span>
        </div>
        <span className="tabular-nums text-emerald-300/90">
          Projection 30j : ~{summary.projectedNext30dXp.toLocaleString()} XP
        </span>
      </div>
    </div>
  );
};
