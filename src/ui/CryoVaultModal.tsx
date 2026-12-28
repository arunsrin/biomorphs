import { useEffect, useMemo, useRef, useState } from 'react';
import type { LineageNode } from '../data/lineageTypes';
import type { SaveVaultInput, VaultActionResult, VaultSyncStatus } from '../data/useVaultSync';
import type { VaultEntry } from '../data/vaultTypes';
import {
  buildPhylogenyLayout,
  calculateFitness,
  generateMorphospaceNeighbors,
  getClimateMeta,
  getTerrainMeta,
  getThreatMeta,
  TERRAINS,
  type BiomorphGenome,
  type EcosystemConfig,
  type TerrainId,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { CrossoverPanel } from './CrossoverPanel';
import { TerrariumCanvas, type TerrariumSpecimen } from './TerrariumCanvas';
import './CryoVaultModal.css';

export type VaultTabId = 'vault' | 'crossover' | 'morphospace' | 'phylogeny' | 'terrarium';

export interface CryoVaultModalProps {
  entries: readonly VaultEntry[];
  syncState: VaultSyncStatus;
  activeGenome: BiomorphGenome;
  activeEcosystem: EcosystemConfig;
  activeGeneration: number;
  lineageNodes: readonly LineageNode[];
  activeRunId: string;
  activeNodeId: string;
  initialTab?: VaultTabId;
  onSaveEntry: (input: SaveVaultInput) => Promise<VaultActionResult>;
  onRenameEntry: (id: string, name: string) => Promise<VaultActionResult>;
  onDeleteEntry: (id: string) => Promise<VaultActionResult>;
  onLoadSpecimen: (genome: BiomorphGenome, biome: EcosystemConfig, label?: string) => void;
  onRewindToNode: (node: LineageNode) => void;
  onClose: () => void;
}

const SYNC_COPY: Readonly<Record<VaultSyncStatus, string>> = {
  local: 'Saved on device',
  syncing: 'Syncing…',
  synced: 'Synced to account',
  error: 'Saved on device · sync paused',
};

const TABS: readonly { id: VaultTabId; label: string }[] = [
  { id: 'vault', label: 'Cryo-Vault' },
  { id: 'crossover', label: 'Cross-Breed' },
  { id: 'morphospace', label: 'Biomorph Land' },
  { id: 'phylogeny', label: 'Phylogeny Tree' },
  { id: 'terrarium', label: 'Terrarium' },
];

export function CryoVaultModal({
  entries,
  syncState,
  activeGenome,
  activeEcosystem,
  activeGeneration,
  lineageNodes,
  activeRunId,
  activeNodeId,
  initialTab = 'vault',
  onSaveEntry,
  onRenameEntry,
  onDeleteEntry,
  onLoadSpecimen,
  onRewindToNode,
  onClose,
}: CryoVaultModalProps) {
  const [tab, setTab] = useState<VaultTabId>(initialTab);
  const [draftName, setDraftName] = useState('');
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [crossParentAId, setCrossParentAId] = useState<string | null>(null);

  // Biomorph Land (1-mutation morphospace walker)
  const [morphoTrail, setMorphoTrail] = useState<Array<{ genome: BiomorphGenome; label: string }>>([
    { genome: activeGenome, label: `Champion G${activeGeneration}` },
  ]);
  const [morphoVariant, setMorphoVariant] = useState(0);
  const [morphoBiome, setMorphoBiome] = useState<EcosystemConfig>(activeEcosystem);

  // Phylogeny tree state
  const [showAllRuns, setShowAllRuns] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(activeNodeId);

  // Terrarium state
  const [terrariumTerrain, setTerrariumTerrain] = useState<TerrainId>(activeEcosystem.terrain);
  const [terrariumPaused, setTerrariumPaused] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (!dialogRef.current.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (prevFocusRef.current?.isConnected) {
        prevFocusRef.current.focus();
      }
    };
  }, []);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => {
      const terrain = getTerrainMeta(entry.biome.terrain).label.toLowerCase();
      return entry.name.toLowerCase().includes(q) || terrain.includes(q);
    });
  }, [entries, search]);

  const activeMorpho = morphoTrail[morphoTrail.length - 1]!;
  const morphoCenterFitness = useMemo(
    () => calculateFitness(activeMorpho.genome, morphoBiome).score,
    [activeMorpho.genome, morphoBiome],
  );
  const morphoNeighbors = useMemo(
    () => generateMorphospaceNeighbors(activeMorpho.genome, morphoBiome, morphoVariant),
    [activeMorpho.genome, morphoBiome, morphoVariant],
  );

  const visibleLineageNodes = useMemo(
    () => (showAllRuns ? lineageNodes : lineageNodes.filter((n) => n.runId === activeRunId)),
    [lineageNodes, showAllRuns, activeRunId],
  );
  const phylogeny = useMemo(
    () => buildPhylogenyLayout(visibleLineageNodes, activeNodeId),
    [visibleLineageNodes, activeNodeId],
  );
  const selectedNode = useMemo(
    () =>
      visibleLineageNodes.find((n) => n.id === selectedNodeId) ??
      visibleLineageNodes.find((n) => n.id === activeNodeId) ??
      visibleLineageNodes[visibleLineageNodes.length - 1] ??
      null,
    [visibleLineageNodes, selectedNodeId, activeNodeId],
  );

  const terrariumSpecimens = useMemo<TerrariumSpecimen[]>(() => {
    const list: TerrariumSpecimen[] = entries.map((e) => ({
      id: e.id,
      name: e.name,
      genome: e.genome,
    }));
    if (list.length < 2) {
      list.unshift({
        id: 'active-champion',
        name: `Champion G${activeGeneration}`,
        genome: activeGenome,
      });
    }
    return list;
  }, [entries, activeGenome, activeGeneration]);

  const terrariumEcosystem = useMemo<EcosystemConfig>(
    () => ({ ...activeEcosystem, terrain: terrariumTerrain }),
    [activeEcosystem, terrariumTerrain],
  );

  const handleSaveCurrent = async (
    genome: BiomorphGenome,
    biome: EcosystemConfig,
    gen: number,
    defaultLabel: string,
    useDraftName: boolean = true,
  ) => {
    setActionError(null);
    setActionNotice(null);
    setBusy(true);
    const name = (useDraftName ? draftName.trim() : '') || defaultLabel;
    const res = await onSaveEntry({ name, genome, biome, generation: gen });
    setBusy(false);
    if (!res.ok) {
      setActionError(res.error ?? 'Could not save specimen.');
      return;
    }
    if (useDraftName) {
      setDraftName('');
    }
    setActionNotice(`Saved “${res.entry?.name ?? name}” to your Cryo-Vault.`);
  };

  const handleConfirmRename = async (id: string) => {
    setActionError(null);
    setActionNotice(null);
    setBusy(true);
    const res = await onRenameEntry(id, editingName);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.error ?? 'Could not rename specimen.');
      return;
    }
    setEditingId(null);
    setEditingName('');
    setActionNotice(`Renamed to “${res.entry?.name}”.`);
  };

  const handleDelete = async (id: string) => {
    setActionError(null);
    setActionNotice(null);
    setBusy(true);
    const res = await onDeleteEntry(id);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.error ?? 'Could not remove specimen.');
      return;
    }
    setConfirmDeleteId(null);
    if (editingId === id) {
      setEditingId(null);
      setEditingName('');
    }
    setActionNotice('Specimen removed from Cryo-Vault.');
  };

  const exploreGenome = (genome: BiomorphGenome, biome: EcosystemConfig, label: string) => {
    setMorphoBiome(biome);
    setMorphoTrail([{ genome, label }]);
    setMorphoVariant(0);
    setTab('morphospace');
  };

  const svgWidth = Math.max(460, (phylogeny.maxCol + 1) * 78 + 64);
  const svgHeight = Math.max(160, (phylogeny.maxLane + 1) * 56 + 48);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="vault-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cryo-vault-title"
      >
        <header className="vault-header">
          <div>
            <span className="section-eyebrow">Archive · Morphospace · Habitat</span>
            <h2 id="cryo-vault-title" className="vault-title">
              Cryo-Vault & Biomorph Land
            </h2>
          </div>
          <div className="vault-header-actions">
            <span className={`vault-sync-pill is-${syncState}`}>{SYNC_COPY[syncState]}</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-ghost"
              aria-label="Close Cryo-Vault"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </header>

        <div className="vault-tabs" role="tablist" aria-label="Cryo-Vault sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              id={`vault-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls={`vault-panel-${item.id}`}
              className={`vault-tab ${tab === item.id ? 'is-active' : ''}`}
              onClick={() => {
                setActionError(null);
                setActionNotice(null);
                setEditingId(null);
                setEditingName('');
                setConfirmDeleteId(null);
                setTab(item.id);
              }}
            >
              {item.label}
              {item.id === 'vault' ? ` (${entries.length})` : ''}
            </button>
          ))}
        </div>

        {actionError && (
          <p className="vault-error" role="alert">
            {actionError}
          </p>
        )}
        {actionNotice && (
          <p className="vault-notice" role="status">
            {actionNotice}
          </p>
        )}

        {tab === 'vault' && (
          <div
            id="vault-panel-vault"
            role="tabpanel"
            aria-labelledby="vault-tab-vault"
            className="vault-panel"
          >
            <form
              className="vault-save-bar"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSaveCurrent(
                  activeGenome,
                  activeEcosystem,
                  activeGeneration,
                  `Champion G${activeGeneration}`,
                );
              }}
            >
              <input
                type="text"
                className="vault-input"
                maxLength={60}
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder={`Name current champion (default: Champion G${activeGeneration})`}
                aria-label="Specimen name"
              />
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save Champion
              </button>
            </form>

            {entries.length > 3 && (
              <input
                type="search"
                className="vault-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter saved specimens by name or biome…"
                aria-label="Filter saved specimens"
              />
            )}

            {filteredEntries.length === 0 ? (
              <p className="vault-empty">
                {entries.length === 0
                  ? 'No frozen lineages yet. Name your active champion above to preserve it in your Cryo-Vault.'
                  : 'No saved specimens match that filter.'}
              </p>
            ) : (
              <div className="vault-grid">
                {filteredEntries.map((entry) => {
                  const isEditing = editingId === entry.id;
                  const isConfirming = confirmDeleteId === entry.id;
                  return (
                    <article key={entry.id} className="vault-card">
                      <div className="vault-card-top">
                        <div className="vault-card-thumb">
                          <BiomorphCanvas
                            genome={entry.genome}
                            width={54}
                            height={54}
                            detail="thumbnail"
                            label={entry.name}
                          />
                        </div>
                        <div className="vault-card-meta">
                          {isEditing ? (
                            <div className="vault-rename-row">
                              <input
                                type="text"
                                className="vault-input"
                                maxLength={60}
                                value={editingName}
                                onChange={(event) => setEditingName(event.target.value)}
                                aria-label="Rename specimen"
                              />
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={busy}
                                onClick={() => void handleConfirmRename(entry.id)}
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <h3 className="vault-card-name" title={entry.name}>
                              {entry.name}
                            </h3>
                          )}
                          <div className="vault-card-sub">
                            <span>G{entry.generation}</span>
                            <span className="score-pill">{entry.fitness} fit</span>
                          </div>
                        </div>
                      </div>

                      <div className="vault-card-tags">
                        <span className="phys-chip">{getTerrainMeta(entry.biome.terrain).label}</span>
                        <span className="phys-chip">{getClimateMeta(entry.biome.climate).label}</span>
                        <span className="phys-chip">{getThreatMeta(entry.biome.threat).label}</span>
                      </div>

                      <div className="vault-card-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            onLoadSpecimen(entry.genome, entry.biome, entry.name);
                            onClose();
                          }}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => exploreGenome(entry.genome, entry.biome, entry.name)}
                        >
                          Explore
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            setActionError(null);
                            setActionNotice(null);
                            setEditingId(null);
                            setEditingName('');
                            setConfirmDeleteId(null);
                            setCrossParentAId(entry.id);
                            setTab('crossover');
                          }}
                        >
                          Cross
                        </button>
                        {!isEditing && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => {
                              setEditingId(entry.id);
                              setEditingName(entry.name);
                              setConfirmDeleteId(null);
                            }}
                          >
                            Rename
                          </button>
                        )}
                        {isConfirming ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={busy}
                            onClick={() => void handleDelete(entry.id)}
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => {
                              setEditingId(null);
                              setEditingName('');
                              setConfirmDeleteId(entry.id);
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'morphospace' && (
          <div
            id="vault-panel-morphospace"
            role="tabpanel"
            aria-labelledby="vault-tab-morphospace"
            className="vault-panel"
          >
            <div className="morpho-toolbar">
              <p className="morpho-caption">
                Step across <strong>Biomorph Land</strong>: every neighbor differs by exactly one
                trait mutation from the center specimen.
              </p>
              <div className="morpho-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setMorphoVariant((v) => v + 1)}
                >
                  Rotate Axes
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={morphoTrail.length <= 1}
                  onClick={() => setMorphoTrail((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}
                >
                  Step Back
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setMorphoBiome(activeEcosystem);
                    setMorphoTrail([{ genome: activeGenome, label: `Champion G${activeGeneration}` }]);
                  }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() =>
                    void handleSaveCurrent(
                      activeMorpho.genome,
                      morphoBiome,
                      activeGeneration,
                      `Land ${activeMorpho.label}`.slice(0, 60),
                      false,
                    )
                  }
                >
                  Save Center
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onLoadSpecimen(activeMorpho.genome, morphoBiome, activeMorpho.label);
                    onClose();
                  }}
                >
                  Load into Lab
                </button>
              </div>
            </div>

            <div className="morpho-grid" aria-label="1-mutation neighbors">
              {[...morphoNeighbors.slice(0, 4), null, ...morphoNeighbors.slice(4)].map((item, idx) => {
                if (!item) {
                  return (
                    <div key="center" className="morpho-cell is-center">
                      <BiomorphCanvas
                        genome={activeMorpho.genome}
                        width={96}
                        height={88}
                        detail="full"
                        label={`Current center specimen ${activeMorpho.label}`}
                      />
                      <span className="morpho-cell-label">{activeMorpho.label}</span>
                      <span className="score-pill">{morphoCenterFitness} fit</span>
                      <span className="morpho-cell-delta">
                        Step {morphoTrail.length - 1} · Center
                      </span>
                    </div>
                  );
                }

                const deltaClass =
                  item.fitnessDelta > 0 ? 'is-up' : item.fitnessDelta < 0 ? 'is-down' : '';
                const deltaText =
                  item.fitnessDelta > 0 ? `+${item.fitnessDelta}` : `${item.fitnessDelta}`;

                return (
                  <button
                    key={`${item.id}-${idx}`}
                    type="button"
                    className="morpho-cell"
                    onClick={() =>
                      setMorphoTrail((prev) => [
                        ...prev,
                        { genome: item.genome, label: `${item.label} (${item.deltaLabel})` },
                      ])
                    }
                  >
                    <BiomorphCanvas
                      genome={item.genome}
                      width={82}
                      height={74}
                      detail="thumbnail"
                      label={`${item.label}: ${item.deltaLabel}`}
                    />
                    <span className="morpho-cell-label">{item.label}</span>
                    <span className="morpho-cell-delta">{item.deltaLabel}</span>
                    <span className={`morpho-fit-delta ${deltaClass}`}>
                      {item.fitness} ({deltaText})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'phylogeny' && (
          <div
            id="vault-panel-phylogeny"
            role="tabpanel"
            aria-labelledby="vault-tab-phylogeny"
            className="vault-panel"
          >
            <div className="phylo-toolbar">
              <div className="phylo-stats">
                <span>{phylogeny.nodes.length} nodes</span>
                <span>· {phylogeny.branchCount} branches</span>
                <span>· {phylogeny.rootCount} root{phylogeny.rootCount === 1 ? '' : 's'}</span>
              </div>
              <div className="morpho-actions">
                <button
                  type="button"
                  className={`btn btn-ghost ${!showAllRuns ? 'is-active' : ''}`}
                  aria-pressed={!showAllRuns}
                  onClick={() => setShowAllRuns(false)}
                >
                  Current Run
                </button>
                <button
                  type="button"
                  className={`btn btn-ghost ${showAllRuns ? 'is-active' : ''}`}
                  aria-pressed={showAllRuns}
                  onClick={() => setShowAllRuns(true)}
                >
                  All Runs
                </button>
              </div>
            </div>

            {phylogeny.nodes.length === 0 ? (
              <p className="vault-empty">No lineage nodes recorded yet.</p>
            ) : (
              <div className="phylo-scroll">
                <svg
                  className="phylo-svg"
                  width={svgWidth}
                  height={svgHeight}
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  role="img"
                  aria-label="Branching phylogenetic lineage tree"
                >
                  {phylogeny.edges.map((edge) => {
                    const x1 = 36 + edge.fromCol * 78;
                    const y1 = 28 + edge.fromLane * 56;
                    const x2 = 36 + edge.toCol * 78;
                    const y2 = 28 + edge.toLane * 56;
                    const midX = (x1 + x2) / 2;
                    return (
                      <path
                        key={`${edge.fromId}-${edge.toId}`}
                        className={`phylo-edge ${edge.isActivePath ? 'is-active' : ''}`}
                        d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                      />
                    );
                  })}

                  {phylogeny.nodes.map((node) => {
                    const cx = 36 + node.col * 78;
                    const cy = 28 + node.lane * 56;
                    const isSelected = selectedNode?.id === node.id;
                    const circleClass = [
                      'phylo-node-circle',
                      node.isBranchPoint ? 'is-branch' : '',
                      node.isAncestorOfActive ? 'is-ancestor' : '',
                      node.isActive ? 'is-active' : '',
                      isSelected ? 'is-selected' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <g
                        key={node.id}
                        className="phylo-node-btn"
                        role="button"
                        tabIndex={0}
                        aria-label={`Generation ${node.generation}, fitness ${node.fitness}${node.isActive ? ', active' : ''}`}
                        onClick={() => setSelectedNodeId(node.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedNodeId(node.id);
                          }
                        }}
                      >
                        <circle className={circleClass} cx={cx} cy={cy} r={11} />
                        <text className="phylo-node-label" x={cx} y={cy + 24}>
                          G{node.generation} · {node.fitness}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {selectedNode && (
              <div className="phylo-detail">
                <div className="phylo-detail-left">
                  <div className="vault-card-thumb">
                    <BiomorphCanvas
                      genome={selectedNode.genome}
                      width={54}
                      height={54}
                      detail="thumbnail"
                      label={`Lineage node Generation ${selectedNode.generation}`}
                    />
                  </div>
                  <div>
                    <strong>Generation {selectedNode.generation}</strong>
                    <div className="vault-card-sub">
                      <span className="score-pill">{selectedNode.fitness} fit</span>
                      <span>{getTerrainMeta(selectedNode.biome.terrain).label}</span>
                    </div>
                  </div>
                </div>
                <div className="phylo-detail-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      exploreGenome(
                        selectedNode.genome,
                        selectedNode.biome,
                        `Node G${selectedNode.generation}`,
                      )
                    }
                  >
                    Explore Neighbors
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onRewindToNode(selectedNode);
                      onClose();
                    }}
                  >
                    Rewind Here
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'terrarium' && (
          <div
            id="vault-panel-terrarium"
            role="tabpanel"
            aria-labelledby="vault-tab-terrarium"
            className="vault-panel"
          >
            <div className="terrarium-toolbar">
              <div className="morpho-actions">
                <label className="sr-only" htmlFor="terrarium-biome-select">
                  Terrarium habitat
                </label>
                <select
                  id="terrarium-biome-select"
                  className="terrarium-select"
                  value={terrariumTerrain}
                  onChange={(event) => setTerrariumTerrain(event.target.value as TerrainId)}
                >
                  {TERRAINS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setTerrariumPaused((p) => !p)}
                >
                  {terrariumPaused ? 'Resume' : 'Pause'}
                </button>
              </div>
              <span className="phys-chip">
                {Math.min(16, terrariumSpecimens.length)} species coexisting
              </span>
            </div>

            <div className="terrarium-frame">
              <TerrariumCanvas
                specimens={terrariumSpecimens}
                ecosystem={terrariumEcosystem}
                paused={terrariumPaused}
              />
            </div>

            <p className="terrarium-note">
              Saved Cryo-Vault lineages roam peacefully here without predators or timers.
              {entries.length < 2 ? ' Save more champions to populate the terrarium.' : ''}
            </p>
          </div>
        )}

        {tab === 'crossover' && (
          <div
            id="vault-panel-crossover"
            role="tabpanel"
            aria-labelledby="vault-tab-crossover"
            className="vault-panel"
          >
            <CrossoverPanel
              entries={entries}
              activeGenome={activeGenome}
              activeEcosystem={activeEcosystem}
              activeGeneration={activeGeneration}
              initialParentAId={crossParentAId}
              busy={busy}
              onSaveHybrid={async (input) => {
                setBusy(true);
                try {
                  return await onSaveEntry(input);
                } finally {
                  setBusy(false);
                }
              }}
              onLoadHybrid={(genome, biome, label) => {
                onLoadSpecimen(genome, biome, label);
                onClose();
              }}
              onStatus={(msg, err) => {
                setActionNotice(msg);
                setActionError(err ?? null);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
