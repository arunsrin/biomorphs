import { useEffect, useRef } from 'react';
import type { LineageNode } from '../data/lineageTypes';
import { BiomorphCanvas } from './BiomorphCanvas';
import './LineageStrip.css';

export type SyncStateLabel = 'local' | 'syncing' | 'synced' | 'error';

export interface LineageStripProps {
  nodes: readonly LineageNode[];
  activeNodeId: string;
  branchCounts: ReadonlyMap<string, number>;
  syncState: SyncStateLabel;
  onSelectNode: (node: LineageNode) => void;
}

const SYNC_COPY: Record<SyncStateLabel, string> = {
  local: 'Saved on device',
  syncing: 'Syncing…',
  synced: 'Synced to account',
  error: 'Saved on device · sync paused',
};

export function LineageStrip({
  nodes,
  activeNodeId,
  branchCounts,
  syncState,
  onSelectNode,
}: LineageStripProps) {
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);
  const didMountRef = useRef(false);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    activeBtnRef.current?.scrollIntoView?.({
      behavior: 'smooth',
      inline: 'nearest',
      block: 'nearest',
    });
  }, [activeNodeId, nodes.length]);

  return (
    <section className="lab-panel lineage-panel" aria-label="Lineage timeline">
      <div className="lineage-header">
        <div>
          <span className="section-eyebrow">Ancestral Lineage</span>
          <h3 className="lineage-title">
            {nodes.length} {nodes.length === 1 ? 'generation' : 'generations'} recorded
          </h3>
        </div>
        <span className={`sync-pill is-${syncState}`}>{SYNC_COPY[syncState]}</span>
      </div>

      <div className="lineage-scroll" role="list" aria-label="Generation thumbnails">
        {nodes.map((node) => {
          const isActive = node.id === activeNodeId;
          const childCount = branchCounts.get(node.id) ?? 0;
          const hasBranch = childCount > 1;
          return (
            <div key={node.id} role="listitem" className="lineage-item">
              <button
                ref={isActive ? activeBtnRef : null}
                type="button"
                className={`lineage-node-btn ${isActive ? 'is-active' : ''}`}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Rewind to Generation ${node.generation}, fitness ${node.fitness}${hasBranch ? ', branch point' : ''}`}
                title={
                  isActive
                    ? `Current champion · Gen ${node.generation} · Fitness ${node.fitness}`
                    : `Click to rewind & branch from Gen ${node.generation} (Fitness ${node.fitness})`
                }
                onClick={() => onSelectNode(node)}
              >
                <div className="lineage-thumb">
                  <BiomorphCanvas
                    genome={node.genome}
                    width={48}
                    height={48}
                    detail="thumbnail"
                    background="transparent"
                    showGlowAura={false}
                    label={`Gen ${node.generation} thumbnail`}
                  />
                  {hasBranch && (
                    <span className="branch-mark" aria-hidden="true" title="Branch point">
                      ⑂
                    </span>
                  )}
                </div>
                <span className="lineage-gen">G{node.generation}</span>
                <span className="lineage-fit">{node.fitness}</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
