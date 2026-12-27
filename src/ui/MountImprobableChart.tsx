import { useId } from 'react';
import type { LineageNode } from '../data/lineageTypes';
import './MountImprobableChart.css';

export interface MountImprobableChartProps {
  nodes: readonly LineageNode[];
  activeNodeId: string;
  onSelectNode: (node: LineageNode) => void;
}

const SVG_W = 420;
const SVG_H = 128;
const PAD_X = 18;
const PAD_TOP = 18;
const PAD_BOTTOM = 22;

export function MountImprobableChart({
  nodes,
  activeNodeId,
  onSelectNode,
}: MountImprobableChartProps) {
  const gradId = useId();
  if (nodes.length === 0) return null;

  const plotW = SVG_W - PAD_X * 2;
  const plotH = SVG_H - PAD_TOP - PAD_BOTTOM;

  const startFit = nodes[0]!.fitness;
  const latestFit = nodes[nodes.length - 1]!.fitness;
  const peakFit = nodes.reduce((max, n) => (n.fitness > max ? n.fitness : max), 0);
  const netClimb = latestFit - startFit;

  const toX = (index: number) =>
    nodes.length === 1 ? SVG_W / 2 : PAD_X + (index / (nodes.length - 1)) * plotW;
  const toY = (fitness: number) => {
    const clamped = Math.max(0, Math.min(100, fitness));
    return PAD_TOP + (1 - clamped / 100) * plotH;
  };

  const points = nodes.map((node, index) => ({
    node,
    x: toX(index),
    y: toY(node.fitness),
  }));

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(PAD_TOP + plotH).toFixed(1)} Z`
      : '';

  const apexY = toY(90);

  return (
    <section className="lab-panel mount-panel" aria-label="Mount Improbable fitness curve">
      <div className="mount-header">
        <div>
          <span className="section-eyebrow">Mount Improbable</span>
          <h3 className="mount-title">Cumulative Fitness Climb</h3>
        </div>
        <div className="mount-stats">
          <span className="mount-stat">Start {startFit}</span>
          <span className="mount-stat">Peak {peakFit}</span>
          <span
            className={`mount-stat ${netClimb > 0 ? 'is-up' : netClimb < 0 ? 'is-down' : ''}`}
          >
            {netClimb > 0 ? `+${netClimb}` : netClimb} climb
          </span>
        </div>
      </div>

      <svg
        className="mount-svg"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="group"
        aria-label={`Fitness climbed from ${startFit} to ${latestFit}, peak ${peakFit}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(56, 189, 248, 0.34)" />
            <stop offset="100%" stopColor="rgba(56, 189, 248, 0.02)" />
          </linearGradient>
        </defs>

        {/* Reference grid */}
        <line
          x1={PAD_X}
          y1={apexY}
          x2={SVG_W - PAD_X}
          y2={apexY}
          className="mount-apex-line"
        />
        <text x={PAD_X} y={apexY - 6} textAnchor="start" className="mount-apex-label">
          Apex 90
        </text>

        <line
          x1={PAD_X}
          y1={PAD_TOP + plotH}
          x2={SVG_W - PAD_X}
          y2={PAD_TOP + plotH}
          className="mount-base-line"
        />

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {points.length > 1 && <path d={linePath} className="mount-line" />}

        {points.map(({ node, x, y }) => {
          const isActive = node.id === activeNodeId;
          return (
            <circle
              key={node.id}
              cx={x}
              cy={y}
              r={isActive ? 5.5 : 3.8}
              className={`mount-dot ${isActive ? 'is-active' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Jump to Generation ${node.generation}, fitness ${node.fitness}`}
              onClick={() => onSelectNode(node)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectNode(node);
                }
              }}
            >
              <title>{`Gen ${node.generation} · Fitness ${node.fitness}`}</title>
            </circle>
          );
        })}

        <text x={PAD_X} y={SVG_H - 6} className="mount-axis-label">
          G{nodes[0]!.generation}
        </text>
        <text x={SVG_W - PAD_X} y={SVG_H - 6} textAnchor="end" className="mount-axis-label">
          G{nodes[nodes.length - 1]!.generation}
        </text>
      </svg>
    </section>
  );
}
