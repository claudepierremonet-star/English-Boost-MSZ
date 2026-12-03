import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { SkillKey } from '../firebase/types';
import type {
  LinguisticRadarAxis,
  LinguisticRadarProfileSummary
} from '../utils/progressD3Analytics';
import { MotionShimmerBlock } from './SkeletonLoaders';

interface LinguisticSkillsRadarD3Props {
  profile: LinguisticRadarProfileSummary;
  loading?: boolean;
}

interface RadarGeometryNode {
  axis: LinguisticRadarAxis;
  index: number;
  angleRad: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'middle' | 'end';
}

const RADAR_RINGS = [25, 50, 75, 100] as const;

export const LinguisticSkillsRadarD3: React.FC<LinguisticSkillsRadarD3Props> = ({
  profile,
  loading = false
}) => {
  const [showTargetOverlay, setShowTargetOverlay] = useState<boolean>(true);
  const [hoveredAxisKey, setHoveredAxisKey] = useState<SkillKey | null>(null);
  const [pinnedAxisKey, setPinnedAxisKey] = useState<SkillKey | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const masteryPolyRef = useRef<SVGPathElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const gradientId = useId().replace(/:/g, '');

  const svgWidth = 380;
  const svgHeight = 310;
  const centerX = svgWidth / 2;
  const centerY = svgHeight / 2 + 4;
  const maxRadius = 104;

  const {
    nodes,
    ringPolygons,
    actualPolygonPath,
    targetPolygonPath,
    radialScale
  } = useMemo(() => {
    const axes = profile.axes;
    const count = Math.max(3, axes.length);
    const angleSlice = (Math.PI * 2) / count;

    const rScale = d3.scaleLinear().domain([0, 100]).range([0, maxRadius]);

    const radialGen = d3
      .lineRadial<number>()
      .angle((_, i) => i * angleSlice)
      .radius((d) => rScale(d))
      .curve(d3.curveLinearClosed);

    const gridRings = RADAR_RINGS.map((ringVal) => ({
      level: ringVal,
      radius: rScale(ringVal),
      path: radialGen(axes.map(() => ringVal)) || ''
    }));

    const actualPath = radialGen(axes.map((a) => a.score)) || '';
    const targetPath = radialGen(axes.map((a) => a.targetBenchmark)) || '';

    const mappedNodes: RadarGeometryNode[] = axes.map((axis, index) => {
      // Angle 0 at 12 o'clock matching d3.lineRadial convention
      const angleRad = index * angleSlice;
      const sinA = Math.sin(angleRad);
      const cosA = Math.cos(angleRad);

      const rActual = rScale(axis.score);
      const rTarget = rScale(axis.targetBenchmark);
      const rLabel = maxRadius + 24;

      let textAnchor: 'start' | 'middle' | 'end' = 'middle';
      if (sinA > 0.25) textAnchor = 'start';
      else if (sinA < -0.25) textAnchor = 'end';

      return {
        axis,
        index,
        angleRad,
        x: rActual * sinA,
        y: -rActual * cosA,
        targetX: rTarget * sinA,
        targetY: -rTarget * cosA,
        labelX: rLabel * sinA,
        labelY: -rLabel * cosA,
        textAnchor
      };
    });

    return {
      nodes: mappedNodes,
      ringPolygons: gridRings,
      actualPolygonPath: actualPath,
      targetPolygonPath: targetPath,
      radialScale: rScale
    };
  }, [profile.axes]);

  // Smooth D3 scale reveal animation for the mastery radar polygon
  useEffect(() => {
    if (loading || !masteryPolyRef.current || !actualPolygonPath) return;

    const polySel = d3.select(masteryPolyRef.current);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      polySel.interrupt().attr('transform', 'scale(1)').style('opacity', 1);
      return;
    }

    polySel
      .interrupt()
      .attr('transform', 'scale(0.84)')
      .style('opacity', 0.35)
      .transition()
      .duration(480)
      .ease(d3.easeCubicOut)
      .attr('transform', 'scale(1)')
      .style('opacity', 1);
  }, [loading, actualPolygonPath]);

  const showTooltipForNode = useCallback(
    (node: RadarGeometryNode, pointerEvent?: MouseEvent | null) => {
      const tipNode = tooltipRef.current;
      const containerNode = containerRef.current;
      if (!tipNode || !containerNode) return;

      const { axis } = node;
      const tip = d3.select(tipNode);
      tip.selectAll('*').remove();

      const header = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-2 border-b border-[#232a3a] pb-1 mb-1.5');

      header
        .append('span')
        .attr('class', 'font-serif font-bold text-xs text-[#f2ca50]')
        .text(axis.labelFr);

      header
        .append('span')
        .attr(
          'class',
          `text-[10px] font-mono font-semibold ${
            axis.trend === 'up'
              ? 'text-emerald-400'
              : axis.trend === 'needs_focus'
              ? 'text-amber-300'
              : 'text-[#38bdf8]'
          }`
        )
        .text(axis.trendLabelFr);

      const scoreRow = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-3 text-xs');

      scoreRow.append('span').attr('class', 'text-zinc-300').text('Maîtrise actuelle :');
      scoreRow
        .append('span')
        .attr('class', 'font-mono font-bold text-[#f2ca50] tabular-nums')
        .text(`${axis.score}/100`);

      const targetRow = tip
        .append('div')
        .attr('class', 'flex items-center justify-between gap-3 text-[11px] mt-0.5');

      targetRow
        .append('span')
        .attr('class', 'text-zinc-400')
        .text(`Cible ${profile.cefrLevel} :`);

      const deltaText =
        axis.deltaVsTarget >= 0 ? `+${axis.deltaVsTarget}` : `${axis.deltaVsTarget}`;
      targetRow
        .append('span')
        .attr('class', 'font-mono text-[#38bdf8] tabular-nums')
        .text(`${axis.targetBenchmark}/100 (${deltaText})`);

      tip
        .append('div')
        .attr('class', 'mt-1.5 pt-1 border-t border-[#1e273c] text-[10px] font-mono text-[#d0c5af] tabular-nums')
        .text(
          `${axis.attemptsCount} session${axis.attemptsCount > 1 ? 's' : ''} · ${axis.recommendedModuleLabel}`
        );

      const rect = containerNode.getBoundingClientRect();
      const tipW = tipNode.offsetWidth || 215;
      const tipH = tipNode.offsetHeight || 92;

      let anchorX = ((centerX + node.x) / svgWidth) * rect.width;
      let anchorY = ((centerY + node.y) / svgHeight) * rect.height;

      if (pointerEvent) {
        const [mx, my] = d3.pointer(pointerEvent, containerNode);
        anchorX = mx;
        anchorY = my;
      }

      const clampedLeft = Math.max(6, Math.min(rect.width - tipW - 6, anchorX - tipW / 2));
      const clampedTop = anchorY - tipH - 14 < 0 ? anchorY + 14 : anchorY - tipH - 14;

      tip
        .style('left', `${Math.round(clampedLeft)}px`)
        .style('top', `${Math.round(clampedTop)}px`)
        .style('opacity', '1')
        .style('visibility', 'visible');
    },
    [profile.cefrLevel, centerX, centerY, svgWidth, svgHeight]
  );

  const hideTooltip = useCallback(() => {
    const tipNode = tooltipRef.current;
    if (!tipNode) return;
    d3.select(tipNode).style('opacity', '0').style('visibility', 'hidden');
  }, []);

  // Bind D3 interactive tooltip handlers to radar vertices
  useEffect(() => {
    if (loading || !svgRef.current) return;

    const svgSel = d3.select(svgRef.current);
    const nodeSelection = svgSel
      .selectAll<SVGCircleElement, RadarGeometryNode>('circle.radar-vertex')
      .data(nodes, function (d) {
        return (
          d?.axis?.key ??
          (this instanceof Element ? this.getAttribute('data-skill-key') ?? '' : '')
        );
      });

    nodeSelection
      .on('mouseenter.radarTooltip', function (event: MouseEvent, d: RadarGeometryNode) {
        setHoveredAxisKey(d.axis.key);
        showTooltipForNode(d, event);
      })
      .on('mousemove.radarTooltip', function (event: MouseEvent, d: RadarGeometryNode) {
        showTooltipForNode(d, event);
      })
      .on('mouseleave.radarTooltip', function (_event: MouseEvent, d: RadarGeometryNode) {
        setHoveredAxisKey((cur) => (cur === d.axis.key ? null : cur));
        hideTooltip();
      });

    return () => {
      nodeSelection.on('.radarTooltip', null);
    };
  }, [loading, nodes, showTooltipForNode, hideTooltip]);

  const activeAxisKey = hoveredAxisKey || pinnedAxisKey || profile.focusAxis.key;
  const inspectedAxis = useMemo(
    () => profile.axes.find((a) => a.key === activeAxisKey) || profile.focusAxis,
    [profile.axes, activeAxisKey, profile.focusAxis]
  );

  return (
    <div
      className="rounded-xl bg-[#070e1d] border border-[#232a3a] p-4 sm:p-5 flex flex-col justify-between gap-3"
      aria-label="Diagramme en radar D3 de vos compétences linguistiques"
    >
      {/* En-tête & bouton comparatif CECRL */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div className="min-w-0">
          <h4 className="font-serif text-base sm:text-lg font-bold text-[#dce2f8] [text-wrap:balance]">
            Radar des compétences linguistiques
          </h4>
          <p className="text-xs font-mono text-[#d0c5af]/80 tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Indice <strong className="text-[#f2ca50]">{profile.overallReadiness}/100</strong>
            </span>
            <span aria-hidden="true" className="text-[#4d4635]">
              ·
            </span>
            <span>
              Équilibre <strong className="text-emerald-400">{profile.balanceScore}%</strong>
            </span>
            <span aria-hidden="true" className="text-[#4d4635]">
              ·
            </span>
            <span>
              Niveau <strong className="text-[#dce2f8]">{profile.cefrLevel}</strong>
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowTargetOverlay((prev) => !prev)}
          aria-pressed={showTargetOverlay}
          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start ${
            showTargetOverlay
              ? 'bg-sky-950/60 border-sky-400/50 text-sky-300'
              : 'bg-[#0c1426] border-[#232a3a] text-zinc-400 hover:text-[#dce2f8]'
          }`}
          title="Afficher ou masquer le polygone cible CECRL"
        >
          {showTargetOverlay ? `Cible ${profile.cefrLevel} active` : `Afficher cible ${profile.cefrLevel}`}
        </button>
      </div>

      {/* Radar SVG D3 */}
      {loading ? (
        <MotionShimmerBlock className="h-56 w-full" surface="gold" />
      ) : (
        <div ref={containerRef} className="relative w-full flex justify-center select-none">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Diagramme en radar D3 à 7 axes des compétences linguistiques"
            className="w-full max-w-[390px] h-auto overflow-visible"
          >
            <defs>
              <radialGradient id={`radarFill-${gradientId}`} cx="50%" cy="50%" r="55%">
                <stop offset="0%" stopColor="#f2ca50" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#f2ca50" stopOpacity="0.10" />
              </radialGradient>
            </defs>

            <g transform={`translate(${centerX}, ${centerY})`}>
              {/* Anneaux concentriques (25%, 50%, 75%, 100%) */}
              {ringPolygons.map((ring) => (
                <path
                  key={`ring-${ring.level}`}
                  d={ring.path}
                  fill="none"
                  stroke="#1c2436"
                  strokeWidth={ring.level === 100 ? 1.4 : 1}
                  strokeDasharray={ring.level === 100 ? undefined : '3 3'}
                />
              ))}

              {/* Repères numériques des anneaux sur l'axe vertical supérieur */}
              {RADAR_RINGS.map((ringVal) => (
                <text
                  key={`ring-lbl-${ringVal}`}
                  x={4}
                  y={-radialScale(ringVal) + 3}
                  fill="#6e778d"
                  fontSize="8.5"
                  className="font-mono tabular-nums"
                >
                  {ringVal}
                </text>
              ))}

              {/* Rayons et libellés des 7 compétences */}
              {nodes.map((node) => {
                const isSelected = inspectedAxis.key === node.axis.key;
                const sinA = Math.sin(node.angleRad);
                const cosA = Math.cos(node.angleRad);
                return (
                  <g key={`spoke-${node.axis.key}`}>
                    <line
                      x1={0}
                      y1={0}
                      x2={maxRadius * sinA}
                      y2={-maxRadius * cosA}
                      stroke={isSelected ? '#f2ca50' : '#1e273c'}
                      strokeWidth={isSelected ? 1.5 : 1}
                      strokeOpacity={isSelected ? 0.8 : 1}
                    />
                    <text
                      x={node.labelX}
                      y={node.labelY + 3.5}
                      textAnchor={node.textAnchor}
                      fill={isSelected ? '#f2ca50' : '#d0c5af'}
                      fontSize="10.5"
                      fontWeight={isSelected ? 700 : 600}
                      className="font-mono cursor-pointer transition-colors"
                      onMouseEnter={(e) => {
                        setHoveredAxisKey(node.axis.key);
                        showTooltipForNode(node, e.nativeEvent);
                      }}
                      onMouseLeave={() => {
                        setHoveredAxisKey((cur) => (cur === node.axis.key ? null : cur));
                        hideTooltip();
                      }}
                      onClick={() =>
                        setPinnedAxisKey((cur) =>
                          cur === node.axis.key ? null : node.axis.key
                        )
                      }
                    >
                      {node.axis.shortLabelFr}
                    </text>
                  </g>
                );
              })}

              {/* Polygone comparatif cible CECRL */}
              {showTargetOverlay && targetPolygonPath && (
                <path
                  d={targetPolygonPath}
                  fill="rgba(56, 189, 248, 0.06)"
                  stroke="#38bdf8"
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  pointerEvents="none"
                />
              )}

              {/* Polygone principal de maîtrise actuelle */}
              {actualPolygonPath && (
                <path
                  ref={masteryPolyRef}
                  d={actualPolygonPath}
                  fill={`url(#radarFill-${gradientId})`}
                  stroke="#f2ca50"
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              {/* Sommets interactifs des 7 axes (souris + clavier) */}
              {nodes.map((node) => {
                const isActive = inspectedAxis.key === node.axis.key;
                const dotFill =
                  node.axis.trend === 'up'
                    ? '#34d399'
                    : node.axis.trend === 'needs_focus'
                    ? '#fbbf24'
                    : '#f2ca50';

                return (
                  <circle
                    key={`vertex-${node.axis.key}`}
                    className="radar-vertex cursor-pointer outline-none"
                    data-skill-key={node.axis.key}
                    cx={node.x}
                    cy={node.y}
                    r={isActive ? 6.2 : 4.5}
                    fill={dotFill}
                    stroke={isActive ? '#ffffff' : '#070e1d'}
                    strokeWidth={isActive ? 2 : 1.75}
                    tabIndex={0}
                    role="button"
                    aria-label={`${node.axis.labelFr} : ${node.axis.score} sur 100 (cible ${profile.cefrLevel} : ${node.axis.targetBenchmark})`}
                    aria-pressed={pinnedAxisKey === node.axis.key}
                    onFocus={() => {
                      setHoveredAxisKey(node.axis.key);
                      showTooltipForNode(node, null);
                    }}
                    onBlur={() => {
                      setHoveredAxisKey((cur) => (cur === node.axis.key ? null : cur));
                      hideTooltip();
                    }}
                    onClick={() =>
                      setPinnedAxisKey((cur) =>
                        cur === node.axis.key ? null : node.axis.key
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPinnedAxisKey((cur) =>
                          cur === node.axis.key ? null : node.axis.key
                        );
                      }
                    }}
                  />
                );
              })}
            </g>
          </svg>

          {/* Infobulle flottante D3 */}
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{ opacity: 0, visibility: 'hidden' }}
            className="absolute z-30 pointer-events-none min-w-[205px] max-w-[250px] rounded-xl bg-[#070e1d]/95 border border-[#f2ca50]/75 px-3 py-2.5 shadow-2xl backdrop-blur-md text-left transition-opacity duration-150"
          />
        </div>
      )}

      {/* Inspecteur synthétique de l'axe sélectionné */}
      {!loading && (
        <div className="pt-2.5 border-t border-[#1c2436] flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-base text-[#f2ca50] shrink-0">
                {inspectedAxis.icon}
              </span>
              <span className="font-serif font-bold text-sm text-[#dce2f8] truncate">
                {inspectedAxis.labelFr}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums shrink-0">
              <strong className="text-[#f2ca50]">{inspectedAxis.score}/100</strong>
              <span aria-hidden="true" className="text-[#4d4635]">
                ·
              </span>
              <span
                className={
                  inspectedAxis.deltaVsTarget >= 0 ? 'text-emerald-400' : 'text-amber-300'
                }
              >
                {inspectedAxis.deltaVsTarget >= 0
                  ? `+${inspectedAxis.deltaVsTarget} vs cible`
                  : `${inspectedAxis.deltaVsTarget} vs cible`}
              </span>
            </div>
          </div>

          <p className="text-xs text-[#99907c] leading-relaxed">
            <strong className="text-[#d4c78f] font-medium">
              {inspectedAxis.recommendedModuleLabel} :
            </strong>{' '}
            {inspectedAxis.guidedTipFr}
          </p>
        </div>
      )}
    </div>
  );
};
