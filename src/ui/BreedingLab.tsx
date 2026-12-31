import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient, type AuthUser } from '../data/apiClient';
import {
  clearSeenFieldNotes,
  loadSeenFieldNoteIds,
  saveSeenFieldNoteIds,
} from '../data/fieldNotesStorage';
import { clearGuestLineage, loadGuestLineage, saveGuestLineage } from '../data/lineageStorage';
import type { LineageNode } from '../data/lineageTypes';
import {
  createNodeId,
  getAncestorPath,
  getBranchChildCounts,
  mergeLineageNodes,
  pruneLineageNodes,
} from '../data/lineageUtils';
import { useCodexSync } from '../data/useCodexSync';
import { useDailySync } from '../data/useDailySync';
import { useVaultSync } from '../data/useVaultSync';
import { loadCosmeticConfig, saveCosmeticConfig } from '../data/cosmeticsStorage';
import { playSound } from '../data/soundEngine';
import {
  calculateFitness,
  CLIMATES,
  createFreeDefaultEntitlementRepository,
  createGenesisGenome,
  createSeededRng,
  diffGenomes,
  formatEcosystemTitle,
  getClimateMeta,
  getFieldNote,
  getTerrainMeta,
  getThreatMeta,
  MAX_PINNED_GENES,
  mutateGenomeDirected,
  mutateGenomeWithRoll,
  normalizePinnedGenes,
  randomEcosystem,
  selectBiomeShiftFieldNote,
  selectBreedingFieldNote,
  TERRAINS,
  THREATS,
  TOTAL_BIOME_COMBINATIONS,
  TOTAL_CODEX_ENTRIES,
  TOTAL_FIELD_NOTES,
  type BiomorphGenome,
  type CosmeticStyleConfig,
  type EcosystemConfig,
  type FieldNoteId,
  type FitnessEvaluation,
  type GenePinId,
  type GenomeChange,
  type MutationDieFace,
  type MutationIntensity,
  type MutationRoll,
  type TargetedMutagenId,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { exportBiomorphPngBlob } from './canvas';
import { ClassicWatchmakerModal } from './ClassicWatchmakerModal';
import { CosmeticsModal } from './CosmeticsModal';
import { CryoVaultModal } from './CryoVaultModal';
import { DailyExpeditionModal } from './DailyExpeditionModal';
import { FieldNoteToast } from './FieldNoteToast';
import { LineageStrip, type SyncStateLabel } from './LineageStrip';
import { MountImprobableChart } from './MountImprobableChart';
import { MutagenBar } from './MutagenBar';
import { PosterStudioModal } from './PosterStudioModal';
import { ShareImportModal } from './ShareImportModal';
import { SpeciesCodexModal } from './SpeciesCodexModal';
import { TraitInspectorModal, type InspectorTab } from './TraitInspectorModal';
import './BreedingLab.css';

export interface BiosphereLaunchConfig {
  genome: BiomorphGenome;
  ecosystem: EcosystemConfig;
  generation: number;
}

export interface ImportedSpecimenRequest {
  genome: BiomorphGenome;
  biome?: EcosystemConfig;
  token: number;
}

export interface BreedingLabProps {
  /** Disable global keyboard shortcuts while a modal dialog (e.g. AuthModal) is open. */
  shortcutsDisabled?: boolean;
  /** Currently signed-in account, or null when playing as guest. */
  user?: AuthUser | null;
  /** Launches the active champion into the real-time Living Biosphere view. */
  onEnterBiosphere?: (launch: BiosphereLaunchConfig) => void;
  /** Launches the active champion into the autonomous Wild Evolution simulation. */
  onEnterWild?: (launch: BiosphereLaunchConfig) => void;
  /** Opens sign-in modal when a guest wants to create a public share link. */
  onRequestAuth?: () => void;
  /** One-shot specimen import triggered from a shared /s/<slug> link. */
  pendingImport?: ImportedSpecimenRequest | null;
  /** Called once pendingImport is applied so parent can clear stale import state. */
  onPendingImportConsumed?: (token: number) => void;
}

interface OffspringSlot {
  id: 'A' | 'B';
  genome: BiomorphGenome;
  seed: number;
  roll: MutationRoll;
}

interface LabState {
  generation: number;
  parent: BiomorphGenome;
  parentSeed: number;
  offspringA: OffspringSlot;
  offspringB: OffspringSlot;
  ecosystem: EcosystemConfig;
  intensity: MutationIntensity;
  pinnedGenes: GenePinId[];
  mutagen: TargetedMutagenId;
  nextSeed: number;
  activeRunId: string;
  activeNodeId: string;
  nodes: LineageNode[];
  /** Account ID that owns the current lineage nodes, or null for guest sessions. */
  ownerUserId: string | null;
  /** True while the user hasn't interacted yet on a brand-new default Gen 0 seed. */
  isFreshDefault: boolean;
  announcement: string;
}

const INITIAL_SEED = 20261227;
const INTENSITY_OPTIONS: readonly { id: MutationIntensity; label: string; keyHint: string }[] = [
  { id: 'subtle', label: 'Subtle', keyHint: 'Q' },
  { id: 'moderate', label: 'Moderate', keyHint: 'W' },
  { id: 'radical', label: 'Radical', keyHint: 'E' },
];

type RollCalloutKind = 'breakthrough' | 'wild' | 'error';

interface RollCallout {
  kind: RollCalloutKind;
  label: string;
  sublabel: string;
}

function classifyRollCallout(roll: MutationRoll, delta: number): RollCallout | null {
  if (roll.outcome === 'critical-leap') {
    return delta > 0
      ? {
          kind: 'breakthrough',
          label: 'CRITICAL BREAKTHROUGH!',
          sublabel: 'Natural 6 · rare leap landed higher',
        }
      : {
          kind: 'wild',
          label: 'WILD MUTATION',
          sublabel: 'Natural 6 · bold blind leap',
        };
  }
  if (roll.outcome === 'critical-miss') {
    return {
      kind: 'error',
      label: 'COPY ERROR',
      sublabel: 'Natural 1 · developmental slip',
    };
  }
  return null;
}

function formatCriticalRollAnnouncement(
  offspringA: OffspringSlot,
  offspringB: OffspringSlot,
  ecosystem: EcosystemConfig,
  parentScore: number,
): string {
  const parts: string[] = [];
  for (const slot of [offspringA, offspringB]) {
    const delta = calculateFitness(slot.genome, ecosystem).score - parentScore;
    const callout = classifyRollCallout(slot.roll, delta);
    if (callout) {
      parts.push(`Offspring ${slot.id} rolled Natural ${slot.roll.die}: ${callout.label}`);
    }
  }
  return parts.length > 0 ? ` ${parts.join('. ')}.` : '';
}

function formatBiomeShiftRollAnnouncement(
  offspringA: OffspringSlot,
  offspringB: OffspringSlot,
  prevEcosystem: EcosystemConfig,
  nextEcosystem: EcosystemConfig,
  prevParentScore: number,
  nextParentScore: number,
): string {
  const parts: string[] = [];
  for (const slot of [offspringA, offspringB]) {
    if (slot.roll.outcome !== 'critical-leap') continue;
    const prevCallout = classifyRollCallout(
      slot.roll,
      calculateFitness(slot.genome, prevEcosystem).score - prevParentScore,
    );
    const nextCallout = classifyRollCallout(
      slot.roll,
      calculateFitness(slot.genome, nextEcosystem).score - nextParentScore,
    );
    if (nextCallout && prevCallout?.kind !== nextCallout.kind) {
      parts.push(`Offspring ${slot.id} Natural 6 is now ${nextCallout.label}`);
    }
  }
  return parts.length > 0 ? ` ${parts.join('. ')}.` : '';
}

const DIE_PIPS: Record<MutationDieFace, readonly (readonly [number, number])[]> = {
  1: [[12, 12]],
  2: [
    [7.5, 7.5],
    [16.5, 16.5],
  ],
  3: [
    [7.5, 7.5],
    [12, 12],
    [16.5, 16.5],
  ],
  4: [
    [7.5, 7.5],
    [16.5, 7.5],
    [7.5, 16.5],
    [16.5, 16.5],
  ],
  5: [
    [7.5, 7.5],
    [16.5, 7.5],
    [12, 12],
    [7.5, 16.5],
    [16.5, 16.5],
  ],
  6: [
    [7.5, 6.7],
    [16.5, 6.7],
    [7.5, 12],
    [16.5, 12],
    [7.5, 17.3],
    [16.5, 17.3],
  ],
};

function nextRandomSeed(current: number): number {
  return (current + 137) % 2147483647;
}

function breedPair(
  parent: BiomorphGenome,
  intensity: MutationIntensity,
  seedCursor: number,
  options?: { pinnedGenes?: readonly GenePinId[]; mutagen?: TargetedMutagenId },
): { offspringA: OffspringSlot; offspringB: OffspringSlot; nextSeed: number } {
  const seedA = nextRandomSeed(seedCursor);
  const seedB = nextRandomSeed(seedA + 31);
  const hasDirected =
    (options?.pinnedGenes?.length ?? 0) > 0 || (options?.mutagen ?? 'none') !== 'none';
  // Blind variation invariant: neither mutateGenomeWithRoll nor mutateGenomeDirected receives EcosystemConfig.
  const resultA = hasDirected
    ? mutateGenomeDirected(parent, intensity, createSeededRng(seedA), options)
    : mutateGenomeWithRoll(parent, intensity, createSeededRng(seedA));
  const resultB = hasDirected
    ? mutateGenomeDirected(parent, intensity, createSeededRng(seedB), options)
    : mutateGenomeWithRoll(parent, intensity, createSeededRng(seedB));
  return {
    offspringA: { id: 'A', genome: resultA.genome, seed: seedA, roll: resultA.roll },
    offspringB: { id: 'B', genome: resultB.genome, seed: seedB, roll: resultB.roll },
    nextSeed: nextRandomSeed(seedB),
  };
}

function createFreshGuestState(): LabState {
  const intensity: MutationIntensity = 'moderate';
  const parent = createGenesisGenome(createSeededRng(INITIAL_SEED));
  const ecosystem: EcosystemConfig = {
    terrain: 'murky-swamp',
    climate: 'oxygen-surge',
    threat: 'apex-stalkers',
  };
  const rootId = createNodeId('node');
  const runId = createNodeId('run');
  const rootNode: LineageNode = {
    id: rootId,
    runId,
    parentNodeId: null,
    generation: 0,
    genome: parent,
    biome: ecosystem,
    fitness: calculateFitness(parent, ecosystem).score,
    createdAt: Date.now(),
  };
  const { offspringA, offspringB, nextSeed } = breedPair(parent, intensity, INITIAL_SEED);
  return {
    generation: 0,
    parent,
    parentSeed: INITIAL_SEED,
    offspringA,
    offspringB,
    ecosystem,
    intensity,
    pinnedGenes: [],
    mutagen: 'none',
    nextSeed,
    activeRunId: runId,
    activeNodeId: rootId,
    nodes: [rootNode],
    ownerUserId: null,
    isFreshDefault: true,
    announcement: '',
  };
}

function createInitialLabState(): LabState {
  const intensity: MutationIntensity = 'moderate';
  const saved = loadGuestLineage();
  // Never show an account-owned cached lineage to a signed-out guest session.
  if (saved && saved.nodes.length > 0 && saved.ownerUserId == null) {
    const activeNode =
      saved.nodes.find((n) => n.id === saved.activeNodeId) ?? saved.nodes[saved.nodes.length - 1]!;
    const seedCursor = (activeNode.generation * 97 + INITIAL_SEED + saved.nodes.length * 13) % 2147483647;
    const { offspringA, offspringB, nextSeed } = breedPair(activeNode.genome, intensity, seedCursor);
    return {
      generation: activeNode.generation,
      parent: activeNode.genome,
      parentSeed: seedCursor,
      offspringA,
      offspringB,
      ecosystem: activeNode.biome,
      intensity,
      pinnedGenes: [],
      mutagen: 'none',
      nextSeed,
      activeRunId: activeNode.runId,
      activeNodeId: activeNode.id,
      nodes: saved.nodes,
      ownerUserId: null,
      isFreshDefault: false,
      announcement: '',
    };
  }

  return createFreshGuestState();
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

function deltaTone(delta: number): string {
  if (delta > 0) return 'is-up';
  if (delta < 0) return 'is-down';
  return 'is-flat';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

interface FactorChipsProps {
  fitness: FitnessEvaluation;
  maxEach?: number;
  onInspectFactor?: (factorId: string | null) => void;
}

function FactorChips({ fitness, maxEach = 3, onInspectFactor }: FactorChipsProps) {
  const shownPros = fitness.pros.slice(0, maxEach);
  const shownCons = fitness.cons.slice(0, maxEach);
  const extraCount =
    Math.max(0, fitness.pros.length - maxEach) + Math.max(0, fitness.cons.length - maxEach);

  if (shownPros.length === 0 && shownCons.length === 0) {
    return <span className="factor-empty">No strong adaptive modifiers in this biome.</span>;
  }

  return (
    <div className="factor-chips">
      {shownPros.map((f) =>
        onInspectFactor ? (
          <button
            key={f.id}
            type="button"
            className="factor-chip is-pro"
            title={`${f.explanation} — Click to inspect`}
            onClick={() => onInspectFactor(f.id)}
          >
            +{f.delta} {f.label}
          </button>
        ) : (
          <span key={f.id} className="factor-chip is-pro" title={f.explanation}>
            +{f.delta} {f.label}
          </span>
        ),
      )}
      {shownCons.map((f) =>
        onInspectFactor ? (
          <button
            key={f.id}
            type="button"
            className="factor-chip is-con"
            title={`${f.explanation} — Click to inspect`}
            onClick={() => onInspectFactor(f.id)}
          >
            {f.delta} {f.label}
          </button>
        ) : (
          <span key={f.id} className="factor-chip is-con" title={f.explanation}>
            {f.delta} {f.label}
          </span>
        ),
      )}
      {extraCount > 0 &&
        (onInspectFactor ? (
          <button
            type="button"
            className="factor-chip is-more"
            aria-label="Inspect all fitness modifiers"
            onClick={() => onInspectFactor(null)}
          >
            +{extraCount} more
          </button>
        ) : (
          <span className="factor-chip is-more">+{extraCount} more</span>
        ))}
    </div>
  );
}

interface DiffChipsProps {
  changes: GenomeChange[];
}

function DiffChips({ changes }: DiffChipsProps) {
  const shown = changes.slice(0, 4);
  if (shown.length === 0) {
    return <span className="diff-empty">Minor continuous drift</span>;
  }
  return (
    <div className="diff-chips">
      {shown.map((change) => (
        <span
          key={`${change.field}-${change.label}`}
          className={`diff-chip ${change.isNeutral ? 'is-neutral' : ''}`}
          title={change.isNeutral ? 'Neutral drift (no direct fitness change)' : change.category}
        >
          {change.label}
        </span>
      ))}
      {changes.length > shown.length && (
        <span className="diff-chip is-neutral">+{changes.length - shown.length} changes</span>
      )}
    </div>
  );
}

interface DieBadgeProps {
  roll: MutationRoll;
}

function DieBadge({ roll }: DieBadgeProps) {
  const tone =
    roll.outcome === 'critical-leap'
      ? 'is-d6'
      : roll.outcome === 'critical-miss'
        ? 'is-d1'
        : 'is-normal';
  const title =
    roll.outcome === 'critical-leap'
      ? `Mutation die rolled ${roll.die} (Natural 6 — 2× gene leap)`
      : roll.outcome === 'critical-miss'
        ? `Mutation die rolled ${roll.die} (Natural 1 — copy error)`
        : `Mutation die rolled ${roll.die}`;
  return (
    <span className={`die-badge ${tone}`} title={title} aria-label={title}>
      <svg
        className="die-svg"
        viewBox="0 0 24 24"
        width="16"
        height="16"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="2" y="2" width="20" height="20" rx="5" className="die-face" />
        {DIE_PIPS[roll.die].map(([cx, cy], idx) => (
          <circle key={idx} cx={cx} cy={cy} r="2.1" className="die-pip" />
        ))}
      </svg>
      <span className="die-num">{roll.die}</span>
    </span>
  );
}

export function BreedingLab({
  shortcutsDisabled = false,
  user = null,
  onEnterBiosphere,
  onEnterWild,
  onRequestAuth,
  pendingImport = null,
  onPendingImportConsumed,
}: BreedingLabProps) {
  const [state, setState] = useState<LabState>(createInitialLabState);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncStateLabel>('local');
  const [shareOpen, setShareOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [classicOpen, setClassicOpen] = useState(false);
  const [cosmeticsOpen, setCosmeticsOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const defaultEntitlements = useMemo(() => createFreeDefaultEntitlementRepository(), []);
  const [cosmeticConfig, setCosmeticConfig] = useState<CosmeticStyleConfig>(() =>
    loadCosmeticConfig(createFreeDefaultEntitlementRepository()),
  );
  const [expedition, setExpedition] = useState<{ runId: string; dateUtc: string } | null>(null);
  const [seenNoteIds, setSeenNoteIds] = useState<Set<FieldNoteId>>(() => loadSeenFieldNoteIds());
  const [activeNoteId, setActiveNoteId] = useState<FieldNoteId | null>(null);
  const [inspectorTarget, setInspectorTarget] = useState<{
    specimen: 'parent' | 'A' | 'B';
    tab: InspectorTab;
    factorId: string | null;
  } | null>(null);

  const prevUserIdRef = useRef<string | null>(null);
  const initialSyncDoneRef = useRef<string | null>(null);
  const ackedNodeIdsRef = useRef<Set<string>>(new Set());
  const failedBatchKeyRef = useRef<string | null>(null);
  const syncSeqRef = useRef(0);
  const lastImportTokenRef = useRef<number>(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const seenNoteIdsRef = useRef(seenNoteIds);
  seenNoteIdsRef.current = seenNoteIds;
  const expeditionRef = useRef(expedition);
  expeditionRef.current = expedition;
  const updateExpedition = useCallback((next: { runId: string; dateUtc: string } | null) => {
    expeditionRef.current = next;
    setExpedition(next);
  }, []);

  const triggerFieldNote = useCallback((noteId: FieldNoteId) => {
    if (seenNoteIdsRef.current.has(noteId)) return;
    const next = new Set(seenNoteIdsRef.current);
    next.add(noteId);
    seenNoteIdsRef.current = next;
    saveSeenFieldNoteIds(next);
    setSeenNoteIds(next);
    setActiveNoteId(noteId);
  }, []);

  const openInspector = useCallback(
    (specimen: 'parent' | 'A' | 'B', tab: InspectorTab = 'why', factorId: string | null = null) => {
      setInspectorTarget({ specimen, tab, factorId });
    },
    [],
  );

  const handleCloseInspector = useCallback(() => {
    setInspectorTarget(null);
  }, []);

  const handleCloseCodex = useCallback(() => {
    setCodexOpen(false);
  }, []);

  const handleCloseDaily = useCallback(() => {
    setDailyOpen(false);
  }, []);

  const handleCloseVault = useCallback(() => {
    setVaultOpen(false);
  }, []);

  const handleCloseClassic = useCallback(() => {
    setClassicOpen(false);
  }, []);

  const handleCloseCosmetics = useCallback(() => {
    setCosmeticsOpen(false);
  }, []);

  const handleClosePoster = useCallback(() => {
    setPosterOpen(false);
  }, []);

  const handleApplyCosmetics = useCallback(
    (next: CosmeticStyleConfig) => {
      const resolved = saveCosmeticConfig(next, defaultEntitlements);
      setCosmeticConfig(resolved);
    },
    [defaultEntitlements],
  );

  const handleOpenClassicExhibit = useCallback(() => {
    setCodexOpen(false);
    setClassicOpen(true);
  }, []);

  // Refresh discovered notes when returning from the Biosphere overlay (e.g., extinction unlock).
  useEffect(() => {
    if (shortcutsDisabled) return;
    const loaded = loadSeenFieldNoteIds();
    setSeenNoteIds((prev) => {
      if (loaded.size === prev.size && Array.from(loaded).every((id) => prev.has(id))) {
        return prev;
      }
      return loaded;
    });
  }, [shortcutsDisabled]);

  const terrainMeta = useMemo(() => getTerrainMeta(state.ecosystem.terrain), [state.ecosystem.terrain]);
  const climateMeta = useMemo(() => getClimateMeta(state.ecosystem.climate), [state.ecosystem.climate]);
  const threatMeta = useMemo(() => getThreatMeta(state.ecosystem.threat), [state.ecosystem.threat]);

  const parentFitness = useMemo(
    () => calculateFitness(state.parent, state.ecosystem),
    [state.parent, state.ecosystem],
  );
  const fitnessA = useMemo(
    () => calculateFitness(state.offspringA.genome, state.ecosystem),
    [state.offspringA.genome, state.ecosystem],
  );
  const fitnessB = useMemo(
    () => calculateFitness(state.offspringB.genome, state.ecosystem),
    [state.offspringB.genome, state.ecosystem],
  );
  const diffA = useMemo(
    () => diffGenomes(state.parent, state.offspringA.genome),
    [state.parent, state.offspringA.genome],
  );
  const diffB = useMemo(
    () => diffGenomes(state.parent, state.offspringB.genome),
    [state.parent, state.offspringB.genome],
  );

  const activePath = useMemo(
    () => getAncestorPath(state.nodes, state.activeNodeId),
    [state.nodes, state.activeNodeId],
  );
  const branchCounts = useMemo(() => getBranchChildCounts(state.nodes), [state.nodes]);
  const convergentCandidates = useMemo(
    () => state.nodes.map((node) => ({ runId: node.runId, biome: node.biome, fitness: node.fitness })),
    [state.nodes],
  );
  const codex = useCodexSync({
    user,
    sourceOwnerUserId: state.ownerUserId,
    sourceIsFreshDefault: state.isFreshDefault,
    genome: state.parent,
    ecosystem: state.ecosystem,
    fitness: parentFitness,
    seenFieldNotes: seenNoteIds,
    convergentCandidates,
    paused: shortcutsDisabled,
  });
  const daily = useDailySync({ user });
  const vault = useVaultSync({ user });

  useEffect(() => {
    if (expedition && expedition.dateUtc !== daily.challenge.dateUtc) {
      updateExpedition(null);
    }
  }, [expedition, daily.challenge.dateUtc, updateExpedition]);

  // Persist lineage locally after user interaction or cloud sync, tagged with ownerUserId.
  useEffect(() => {
    if (state.isFreshDefault) return;
    saveGuestLineage({
      activeRunId: state.activeRunId,
      activeNodeId: state.activeNodeId,
      nodes: state.nodes,
      ownerUserId: state.ownerUserId,
    });
  }, [state.activeRunId, state.activeNodeId, state.nodes, state.isFreshDefault, state.ownerUserId]);

  // Sync guest lineage upward on login, pull cloud lineage on fresh devices, retry unacked
  // ancestors after transient failures, and isolate cached data on logout or account switch.
  useEffect(() => {
    const prevUserId = prevUserIdRef.current;

    if (!user) {
      if (prevUserId !== null) {
        syncSeqRef.current += 1;
        prevUserIdRef.current = null;
        initialSyncDoneRef.current = null;
        ackedNodeIdsRef.current.clear();
        failedBatchKeyRef.current = null;
        clearGuestLineage();
        clearSeenFieldNotes();
        seenNoteIdsRef.current = new Set();
        setSeenNoteIds(new Set());
        setActiveNoteId(null);
        updateExpedition(null);
        setState(createFreshGuestState());
      }
      setSyncState('local');
      return;
    }

    const currentUserId = user.id;

    if (
      (prevUserId !== null && prevUserId !== currentUserId) ||
      (state.ownerUserId !== null && state.ownerUserId !== currentUserId)
    ) {
      syncSeqRef.current += 1;
      prevUserIdRef.current = currentUserId;
      initialSyncDoneRef.current = null;
      ackedNodeIdsRef.current.clear();
      failedBatchKeyRef.current = null;
      clearGuestLineage();
      clearSeenFieldNotes();
      seenNoteIdsRef.current = new Set();
      setSeenNoteIds(new Set());
      setActiveNoteId(null);
      updateExpedition(null);
      setState(createFreshGuestState());
      setSyncState('syncing');
      return;
    }

    prevUserIdRef.current = currentUserId;

    const isInitialSync = initialSyncDoneRef.current !== currentUserId;
    const unackedNodes = state.isFreshDefault
      ? []
      : pruneLineageNodes(state.nodes, state.activeRunId, 200).filter(
          (node) => !ackedNodeIdsRef.current.has(node.id),
        );

    if (!isInitialSync && unackedNodes.length === 0) {
      return;
    }

    const batchKey = `${currentUserId}:${isInitialSync ? 'init' : 'delta'}:${unackedNodes
      .map((n) => n.id)
      .join(',')}`;
    if (failedBatchKeyRef.current === batchKey) {
      return;
    }

    let active = true;
    const seq = ++syncSeqRef.current;
    setSyncState('syncing');

    apiClient
      .syncLineage(unackedNodes)
      .then((res) => {
        if (!active || seq !== syncSeqRef.current) return;

        for (const node of unackedNodes) {
          ackedNodeIdsRef.current.add(node.id);
        }
        for (const node of res.nodes) {
          ackedNodeIdsRef.current.add(node.id);
        }
        initialSyncDoneRef.current = currentUserId;
        failedBatchKeyRef.current = null;

        setState((prev) => {
          if (prev.ownerUserId !== null && prev.ownerUserId !== currentUserId) {
            return prev;
          }
          const shouldRestoreCloud = prev.isFreshDefault && res.nodes.length > 0;
          if (!shouldRestoreCloud) {
            const merged = mergeLineageNodes(prev.nodes, res.nodes);
            return {
              ...prev,
              nodes: merged,
              ownerUserId: currentUserId,
            };
          }
          const latestCloud = res.nodes[res.nodes.length - 1]!;
          const seedCursor = nextRandomSeed(prev.nextSeed + 53);
          const { offspringA, offspringB, nextSeed } = breedPair(
            latestCloud.genome,
            prev.intensity,
            seedCursor,
          );
          return {
            ...prev,
            generation: latestCloud.generation,
            parent: latestCloud.genome,
            parentSeed: seedCursor,
            offspringA,
            offspringB,
            pinnedGenes: [],
            mutagen: 'none',
            ecosystem: latestCloud.biome,
            nextSeed,
            activeRunId: latestCloud.runId,
            activeNodeId: latestCloud.id,
            nodes: res.nodes,
            ownerUserId: currentUserId,
            isFreshDefault: false,
            announcement:
              `Loaded Generation ${latestCloud.generation} from your account.` +
              formatCriticalRollAnnouncement(
                offspringA,
                offspringB,
                latestCloud.biome,
                calculateFitness(latestCloud.genome, latestCloud.biome).score,
              ),
          };
        });
        setSyncState('synced');
      })
      .catch(() => {
        if (!active || seq !== syncSeqRef.current) return;
        failedBatchKeyRef.current = batchKey;
        setSyncState('error');
      });

    return () => {
      active = false;
    };
  }, [user, state.nodes, state.activeRunId, state.isFreshDefault, state.ownerUserId, updateExpedition]);

  const selectOffspring = useCallback(
    (choice: 'A' | 'B') => {
      setExportStatus(null);
      setExportError(null);
      const snapshot = stateRef.current;
      const chosen = choice === 'A' ? snapshot.offspringA : snapshot.offspringB;
      const nextGen = snapshot.generation + 1;
      const chosenEval = calculateFitness(chosen.genome, snapshot.ecosystem);
      const prevParentScore = calculateFitness(snapshot.parent, snapshot.ecosystem).score;
      const runPath = getAncestorPath(snapshot.nodes, snapshot.activeNodeId);
      const startFitness = runPath[0]
        ? calculateFitness(runPath[0].genome, snapshot.ecosystem).score
        : prevParentScore;
      const noteId = selectBreedingFieldNote({
        generation: nextGen,
        startFitness,
        chosenFitness: chosenEval.score,
        prevParentFitness: prevParentScore,
        parent: snapshot.parent,
        child: chosen.genome,
        chosenRoll: chosen.roll,
        diff: diffGenomes(snapshot.parent, chosen.genome),
        fitness: chosenEval,
        alreadySeenIds: seenNoteIdsRef.current,
      });

      const activeExp = expeditionRef.current;
      const isDailyRun =
        activeExp !== null &&
        activeExp.runId === snapshot.activeRunId &&
        activeExp.dateUtc === daily.challenge.dateUtc;
      const earnedStamp = isDailyRun ? daily.recordAttempt(chosenEval.score, nextGen) : false;

      if (earnedStamp) {
        playSound('stamp');
      } else if (chosen.roll.outcome === 'critical-leap') {
        playSound('crit-leap');
      } else if (chosen.roll.outcome === 'critical-miss') {
        playSound('crit-miss');
      } else {
        playSound('select', { delta: chosenEval.score - prevParentScore });
      }

      const newNodeId = createNodeId('node');
      const createdAt = Date.now();
      setState((prev) => {
        const picked = choice === 'A' ? prev.offspringA : prev.offspringB;
        const gen = prev.generation + 1;
        const nextScore = calculateFitness(picked.genome, prev.ecosystem).score;
        const newNode: LineageNode = {
          id: newNodeId,
          runId: prev.activeRunId,
          parentNodeId: prev.activeNodeId,
          generation: gen,
          genome: picked.genome,
          biome: prev.ecosystem,
          fitness: nextScore,
          createdAt,
        };
        const { offspringA, offspringB, nextSeed } = breedPair(
          picked.genome,
          prev.intensity,
          prev.nextSeed,
          { pinnedGenes: prev.pinnedGenes, mutagen: prev.mutagen },
        );

        return {
          ...prev,
          generation: gen,
          parent: picked.genome,
          parentSeed: picked.seed,
          offspringA,
          offspringB,
          nextSeed,
          activeNodeId: newNode.id,
          nodes: [...prev.nodes, newNode],
          isFreshDefault: false,
          announcement:
            `Generation ${gen} selected from Offspring ${choice} (Fitness ${nextScore}).` +
            (earnedStamp ? ' Daily Expedition stamp earned!' : '') +
            formatCriticalRollAnnouncement(offspringA, offspringB, prev.ecosystem, nextScore),
        };
      });

      if (noteId) {
        triggerFieldNote(noteId);
      }
    },
    [triggerFieldNote, daily],
  );

  const rewindToNode = useCallback((node: LineageNode) => {
    setExportStatus(null);
    setExportError(null);
    if (expeditionRef.current && node.runId !== expeditionRef.current.runId) {
      updateExpedition(null);
    }
    setState((prev) => {
      const seedCursor = nextRandomSeed(prev.nextSeed + 29);
      const isTargetDaily =
        expeditionRef.current !== null &&
        node.runId === expeditionRef.current.runId &&
        expeditionRef.current.dateUtc === daily.challenge.dateUtc;
      const nextPins = isTargetDaily ? [] : prev.pinnedGenes;
      const nextMutagen = isTargetDaily ? 'none' : prev.mutagen;
      const { offspringA, offspringB, nextSeed } = breedPair(
        node.genome,
        prev.intensity,
        seedCursor,
        { pinnedGenes: nextPins, mutagen: nextMutagen },
      );
      const parentScore = calculateFitness(node.genome, node.biome).score;
      return {
        ...prev,
        generation: node.generation,
        parent: node.genome,
        parentSeed: seedCursor,
        offspringA,
        offspringB,
        pinnedGenes: nextPins,
        mutagen: nextMutagen,
        ecosystem: node.biome,
        nextSeed,
        activeRunId: node.runId,
        activeNodeId: node.id,
        isFreshDefault: false,
        announcement:
          `Rewound to Generation ${node.generation} (Fitness ${node.fitness}). Select an offspring to start a new branch.` +
          formatCriticalRollAnnouncement(offspringA, offspringB, node.biome, parentScore),
      };
    });
  }, [daily.challenge.dateUtc, updateExpedition]);

  const setIntensity = useCallback((intensity: MutationIntensity) => {
    setState((prev) => {
      if (prev.intensity === intensity) return prev;
      const { offspringA, offspringB, nextSeed } = breedPair(
        prev.parent,
        intensity,
        prev.nextSeed,
        { pinnedGenes: prev.pinnedGenes, mutagen: prev.mutagen },
      );
      const parentScore = calculateFitness(prev.parent, prev.ecosystem).score;
      return {
        ...prev,
        intensity,
        offspringA,
        offspringB,
        nextSeed,
        announcement:
          `Mutation intensity set to ${intensity}.` +
          formatCriticalRollAnnouncement(offspringA, offspringB, prev.ecosystem, parentScore),
      };
    });
  }, []);

  const toggleGenePin = useCallback(
    (pinId: GenePinId) => {
      const snapshot = stateRef.current;
      if (
        expeditionRef.current !== null &&
        expeditionRef.current.runId === snapshot.activeRunId &&
        expeditionRef.current.dateUtc === daily.challenge.dateUtc
      ) {
        return;
      }
      const alreadyPinned = snapshot.pinnedGenes.includes(pinId);
      if (!alreadyPinned && snapshot.pinnedGenes.length >= MAX_PINNED_GENES) {
        return;
      }
      playSound('pin');
      setState((prev) => {
        if (
          expeditionRef.current !== null &&
          expeditionRef.current.runId === prev.activeRunId &&
          expeditionRef.current.dateUtc === daily.challenge.dateUtc
        ) {
          return prev;
        }
        const exists = prev.pinnedGenes.includes(pinId);
        const nextPins = exists
          ? prev.pinnedGenes.filter((id) => id !== pinId)
          : normalizePinnedGenes([...prev.pinnedGenes, pinId]);
        if (
          nextPins.length === prev.pinnedGenes.length &&
          nextPins.every((id, i) => id === prev.pinnedGenes[i])
        ) {
          return prev;
        }
        const { offspringA, offspringB, nextSeed } = breedPair(
          prev.parent,
          prev.intensity,
          prev.nextSeed,
          { pinnedGenes: nextPins, mutagen: prev.mutagen },
        );
        return {
          ...prev,
          pinnedGenes: nextPins,
          offspringA,
          offspringB,
          nextSeed,
          announcement: exists
            ? `Unlocked ${pinId} traits for breeding.`
            : `Pinned ${pinId} traits (${nextPins.length}/3 locked).`,
        };
      });
    },
    [daily.challenge.dateUtc],
  );

  const changeMutagen = useCallback(
    (mutagen: TargetedMutagenId) => {
      setState((prev) => {
        if (
          expeditionRef.current !== null &&
          expeditionRef.current.runId === prev.activeRunId &&
          expeditionRef.current.dateUtc === daily.challenge.dateUtc
        ) {
          return prev;
        }
        if (prev.mutagen === mutagen) return prev;
        const { offspringA, offspringB, nextSeed } = breedPair(
          prev.parent,
          prev.intensity,
          prev.nextSeed,
          { pinnedGenes: prev.pinnedGenes, mutagen },
        );
        return {
          ...prev,
          mutagen,
          offspringA,
          offspringB,
          nextSeed,
          announcement:
            mutagen === 'none'
              ? 'Mutagen cleared — natural drift active.'
              : `Applied ${mutagen} mutagen to next breeding pair.`,
        };
      });
    },
    [daily.challenge.dateUtc],
  );

  const randomizeBiome = useCallback(() => {
    setExportStatus(null);
    setExportError(null);
    updateExpedition(null);
    const snapshot = stateRef.current;
    let nextSeed = nextRandomSeed(snapshot.nextSeed + 79);
    let ecosystem = randomEcosystem(createSeededRng(nextSeed));
    if (
      ecosystem.terrain === snapshot.ecosystem.terrain &&
      ecosystem.climate === snapshot.ecosystem.climate &&
      ecosystem.threat === snapshot.ecosystem.threat
    ) {
      nextSeed = nextRandomSeed(nextSeed + 17);
      ecosystem = randomEcosystem(createSeededRng(nextSeed));
    }
    const prevScore = calculateFitness(snapshot.parent, snapshot.ecosystem).score;
    const nextScore = calculateFitness(snapshot.parent, ecosystem).score;
    const noteId = selectBiomeShiftFieldNote(prevScore, nextScore, seenNoteIdsRef.current);
    playSound('biome-shift');

    setState((prev) => {
      const prevParentScore = calculateFitness(prev.parent, prev.ecosystem).score;
      const nextParentScore = calculateFitness(prev.parent, ecosystem).score;
      return {
        ...prev,
        ecosystem,
        nextSeed,
        announcement:
          `Biome shifted to ${formatEcosystemTitle(ecosystem)}.` +
          formatBiomeShiftRollAnnouncement(
            prev.offspringA,
            prev.offspringB,
            prev.ecosystem,
            ecosystem,
            prevParentScore,
            nextParentScore,
          ),
      };
    });

    if (noteId) {
      triggerFieldNote(noteId);
    }
  }, [triggerFieldNote, updateExpedition]);

  const handleNewGenesis = useCallback(() => {
    setExportStatus(null);
    setExportError(null);
    updateExpedition(null);
    playSound('genesis');
    const runId = createNodeId('run');
    const rootNodeId = createNodeId('node');
    const createdAt = Date.now();
    setState((prev) => {
      const parentSeed = nextRandomSeed(prev.nextSeed + 211);
      const parent = createGenesisGenome(createSeededRng(parentSeed));
      const parentScore = calculateFitness(parent, prev.ecosystem).score;
      const rootNode: LineageNode = {
        id: rootNodeId,
        runId,
        parentNodeId: null,
        generation: 0,
        genome: parent,
        biome: prev.ecosystem,
        fitness: parentScore,
        createdAt,
      };
      const { offspringA, offspringB, nextSeed } = breedPair(parent, prev.intensity, parentSeed);
      return {
        ...prev,
        generation: 0,
        parent,
        parentSeed,
        offspringA,
        offspringB,
        pinnedGenes: [],
        mutagen: 'none',
        nextSeed,
        activeRunId: runId,
        activeNodeId: rootNode.id,
        nodes: [...prev.nodes, rootNode],
        isFreshDefault: false,
        announcement:
          `New Genesis specimen created at Generation 0 (seed ${parentSeed}).` +
          formatCriticalRollAnnouncement(offspringA, offspringB, prev.ecosystem, parentScore),
      };
    });
  }, [updateExpedition]);

  const handleStartDailyExpedition = useCallback(() => {
    setExportStatus(null);
    setExportError(null);
    const { challenge } = daily;
    const runId = createNodeId('run');
    const rootNodeId = createNodeId('node');
    const createdAt = Date.now();
    const parent = createGenesisGenome(createSeededRng(challenge.seed));
    const parentScore = calculateFitness(parent, challenge.ecosystem).score;
    const rootNode: LineageNode = {
      id: rootNodeId,
      runId,
      parentNodeId: null,
      generation: 0,
      genome: parent,
      biome: challenge.ecosystem,
      fitness: parentScore,
      createdAt,
    };

    updateExpedition({ runId, dateUtc: challenge.dateUtc });
    setDailyOpen(false);
    playSound('biome-shift');
    daily.recordAttempt(parentScore, 0);

    setState((prev) => {
      const { offspringA, offspringB, nextSeed } = breedPair(parent, prev.intensity, challenge.seed);
      return {
        ...prev,
        generation: 0,
        parent,
        parentSeed: challenge.seed,
        ecosystem: challenge.ecosystem,
        offspringA,
        offspringB,
        pinnedGenes: [],
        mutagen: 'none',
        nextSeed,
        activeRunId: runId,
        activeNodeId: rootNode.id,
        nodes: [...prev.nodes, rootNode],
        isFreshDefault: false,
        announcement:
          `Started Daily Expedition ${challenge.dateUtc}: reach ${challenge.targetFitness}+ fitness in ${challenge.title}.` +
          formatCriticalRollAnnouncement(offspringA, offspringB, challenge.ecosystem, parentScore),
      };
    });
  }, [daily, updateExpedition]);

  const updateBiomeAxis = useCallback(
    <K extends keyof EcosystemConfig>(axis: K, value: EcosystemConfig[K]) => {
      setExportStatus(null);
      setExportError(null);
      updateExpedition(null);
      const snapshot = stateRef.current;
      const changed = snapshot.ecosystem[axis] !== value;
      const nextEcosystem = { ...snapshot.ecosystem, [axis]: value };
      const prevScore = calculateFitness(snapshot.parent, snapshot.ecosystem).score;
      const nextScore = calculateFitness(snapshot.parent, nextEcosystem).score;
      const noteId = selectBiomeShiftFieldNote(prevScore, nextScore, seenNoteIdsRef.current);
      if (changed) {
        playSound('biome-shift');
      }

      setState((prev) => {
        const ecosystem = { ...prev.ecosystem, [axis]: value };
        const prevParentScore = calculateFitness(prev.parent, prev.ecosystem).score;
        const nextParentScore = calculateFitness(prev.parent, ecosystem).score;
        return {
          ...prev,
          ecosystem,
          announcement:
            `Biome updated to ${formatEcosystemTitle(ecosystem)}.` +
            formatBiomeShiftRollAnnouncement(
              prev.offspringA,
              prev.offspringB,
              prev.ecosystem,
              ecosystem,
              prevParentScore,
              nextParentScore,
            ),
        };
      });

      if (noteId) {
        triggerFieldNote(noteId);
      }
    },
    [triggerFieldNote, updateExpedition],
  );

  const handleExportPng = useCallback(async () => {
    setExportStatus(null);
    setExportError(null);
    try {
      const blob = await exportBiomorphPngBlob(state.parent, {
        size: 1024,
        background: 'studio',
        studioBackdrop: cosmeticConfig.backdrop,
        cosmeticStyle: cosmeticConfig.style,
        title: `Biomorph Gen ${state.generation}`,
        subtitle: `Fitness ${parentFitness.score} · ${getTerrainMeta(state.ecosystem.terrain).label}`,
      });
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `biomorph-gen-${state.generation}-${state.parentSeed}.png`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportStatus('Exported 1024×1024 PNG');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PNG export failed.');
    }
  }, [
    state.parent,
    state.generation,
    state.parentSeed,
    state.ecosystem.terrain,
    parentFitness.score,
    cosmeticConfig.backdrop,
    cosmeticConfig.style,
  ]);

  const handleImportGenome = useCallback(
    (genome: BiomorphGenome, biome?: EcosystemConfig) => {
      setExportStatus(null);
      setExportError(null);
      updateExpedition(null);
      const runId = createNodeId('run');
      const rootNodeId = createNodeId('node');
      const createdAt = Date.now();
      setState((prev) => {
        const ecosystem = biome ?? prev.ecosystem;
        const parentSeed = nextRandomSeed(prev.nextSeed + 313);
        const parentScore = calculateFitness(genome, ecosystem).score;
        const rootNode: LineageNode = {
          id: rootNodeId,
          runId,
          parentNodeId: null,
          generation: 0,
          genome,
          biome: ecosystem,
          fitness: parentScore,
          createdAt,
        };
        const { offspringA, offspringB, nextSeed } = breedPair(genome, prev.intensity, parentSeed);
        return {
          ...prev,
          generation: 0,
          parent: genome,
          parentSeed,
          ecosystem,
          offspringA,
          offspringB,
          pinnedGenes: [],
          mutagen: 'none',
          nextSeed,
          activeRunId: runId,
          activeNodeId: rootNode.id,
          nodes: [...prev.nodes, rootNode],
          isFreshDefault: false,
          announcement:
            'Imported DNA specimen at Generation 0.' +
            formatCriticalRollAnnouncement(offspringA, offspringB, ecosystem, parentScore),
        };
      });
    },
    [updateExpedition],
  );

  useEffect(() => {
    if (!pendingImport || pendingImport.token === lastImportTokenRef.current) return;
    lastImportTokenRef.current = pendingImport.token;
    handleImportGenome(pendingImport.genome, pendingImport.biome);
    onPendingImportConsumed?.(pendingImport.token);
  }, [pendingImport, handleImportGenome, onPendingImportConsumed]);

  const inspectorOpen = inspectorTarget !== null;

  useEffect(() => {
    if (shortcutsDisabled || shareOpen || inspectorOpen || codexOpen || dailyOpen || vaultOpen || classicOpen || cosmeticsOpen || posterOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();
      if (key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        selectOffspring('A');
      } else if (key === '2' || event.key === 'ArrowRight') {
        event.preventDefault();
        selectOffspring('B');
      } else if (key === 'r') {
        event.preventDefault();
        randomizeBiome();
      } else if (key === 'g') {
        event.preventDefault();
        handleNewGenesis();
      } else if (key === 'q') {
        setIntensity('subtle');
      } else if (key === 'w') {
        setIntensity('moderate');
      } else if (key === 'e') {
        setIntensity('radical');
      } else if (key === 's') {
        event.preventDefault();
        setShareOpen(true);
      } else if (key === 'v') {
        event.preventDefault();
        setVaultOpen(true);
      } else if (key === 'c') {
        event.preventDefault();
        setCodexOpen(true);
      } else if (key === 'd') {
        event.preventDefault();
        setDailyOpen(true);
      } else if (key === 'f') {
        event.preventDefault();
        openInspector('parent', 'notes');
      } else if (event.key === '?') {
        event.preventDefault();
        openInspector('parent', 'why');
      } else if (key === 'b' && onEnterBiosphere) {
        event.preventDefault();
        onEnterBiosphere({
          genome: state.parent,
          ecosystem: state.ecosystem,
          generation: state.generation,
        });
      } else if (key === 'l' && onEnterWild) {
        event.preventDefault();
        onEnterWild({
          genome: state.parent,
          ecosystem: state.ecosystem,
          generation: state.generation,
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    shortcutsDisabled,
    shareOpen,
    inspectorOpen,
    codexOpen,
    dailyOpen,
    vaultOpen,
    classicOpen,
    cosmeticsOpen,
    posterOpen,
    selectOffspring,
    randomizeBiome,
    handleNewGenesis,
    setIntensity,
    openInspector,
    onEnterBiosphere,
    onEnterWild,
    state.parent,
    state.ecosystem,
    state.generation,
  ]);

  const deltaA = fitnessA.score - parentFitness.score;
  const deltaB = fitnessB.score - parentFitness.score;
  const duelEntries = [
    {
      slot: state.offspringA,
      fitness: fitnessA,
      diff: diffA,
      delta: deltaA,
      callout: classifyRollCallout(state.offspringA.roll, deltaA),
      rollKey: `${state.activeNodeId}-A-${state.offspringA.seed}`,
      keyHint: '1 / ←',
    },
    {
      slot: state.offspringB,
      fitness: fitnessB,
      diff: diffB,
      delta: deltaB,
      callout: classifyRollCallout(state.offspringB.roll, deltaB),
      rollKey: `${state.activeNodeId}-B-${state.offspringB.seed}`,
      keyHint: '2 / →',
    },
  ];

  return (
    <div className="lab-shell" aria-label="Breeding Lab">
      <div className="sr-only" aria-live="polite">
        {state.announcement}
      </div>

      {/* Biome Selector & Pressures */}
      <section className="lab-panel biome-panel" aria-label="Active biome selector">
        <div className="biome-header">
          <div>
            <span className="section-eyebrow">
              Selection Pressure · {TOTAL_BIOME_COMBINATIONS} Biome Combinations
            </span>
            <h2 className="biome-title">{formatEcosystemTitle(state.ecosystem)}</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={randomizeBiome}>
            Randomize Biome <kbd className="key-hint">R</kbd>
          </button>
        </div>

        <div className="biome-controls">
          <label className="biome-field">
            <span>Terrain</span>
            <select
              className="biome-select"
              value={state.ecosystem.terrain}
              onChange={(e) =>
                updateBiomeAxis('terrain', e.target.value as EcosystemConfig['terrain'])
              }
            >
              {TERRAINS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="biome-field">
            <span>Climate</span>
            <select
              className="biome-select"
              value={state.ecosystem.climate}
              onChange={(e) =>
                updateBiomeAxis('climate', e.target.value as EcosystemConfig['climate'])
              }
            >
              {CLIMATES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="biome-field">
            <span>Threat</span>
            <select
              className="biome-select"
              value={state.ecosystem.threat}
              onChange={(e) =>
                updateBiomeAxis('threat', e.target.value as EcosystemConfig['threat'])
              }
            >
              {THREATS.map((th) => (
                <option key={th.id} value={th.id}>
                  {th.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="pressure-strip">
          <p className="pressure-note" style={{ borderColor: `hsl(${terrainMeta.accentHue}, 70%, 55%)` }}>
            <strong>{terrainMeta.label}:</strong> {terrainMeta.pressureSummary}
          </p>
          <p className="pressure-note" style={{ borderColor: `hsl(${climateMeta.accentHue}, 70%, 55%)` }}>
            <strong>{climateMeta.label}:</strong> {climateMeta.pressureSummary}
          </p>
          <p className="pressure-note" style={{ borderColor: `hsl(${threatMeta.accentHue}, 70%, 55%)` }}>
            <strong>{threatMeta.label}:</strong> {threatMeta.pressureSummary}
          </p>
        </div>
      </section>

      {/* Lab Controls + Active Parent / Champion */}
      <section className="lab-panel parent-panel" aria-label="Current parent champion">
        <div className="parent-stage">
          <BiomorphCanvas
            genome={state.parent}
            width={112}
            height={112}
            animated
            background="studio"
            studioBackdrop={cosmeticConfig.backdrop}
            cosmeticStyle={cosmeticConfig.style}
            label={`Generation ${state.generation} champion biomorph`}
          />
        </div>

        <div className="parent-info">
          <div className="parent-topline">
            <div>
              <span className="section-eyebrow">Active Champion</span>
              <h3 className="parent-title">
                Generation {state.generation}{' '}
                <span className="score-pill">{parentFitness.score} fit</span>
                {parentFitness.isApexCandidate && (
                  <span className="apex-badge">Apex Candidate</span>
                )}
                {expedition !== null &&
                  expedition.runId === state.activeRunId &&
                  expedition.dateUtc === daily.challenge.dateUtc && (
                  <span className="score-pill">
                    Daily Goal {daily.challenge.targetFitness}+
                  </span>
                )}
              </h3>
            </div>

            <div className="lab-toolbar">
              <div className="intensity-group" role="group" aria-label="Mutation intensity">
                {INTENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={state.intensity === opt.id}
                    className={`intensity-btn ${state.intensity === opt.id ? 'is-active' : ''}`}
                    onClick={() => setIntensity(opt.id)}
                  >
                    {opt.label} <kbd className="key-hint">{opt.keyHint}</kbd>
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-ghost" onClick={handleNewGenesis}>
                New Genesis <kbd className="key-hint">G</kbd>
              </button>
              <button type="button" className="btn btn-ghost" onClick={handleExportPng}>
                Export PNG
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShareOpen(true)}>
                Share DNA <kbd className="key-hint">S</kbd>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDailyOpen(true)}
              >
                Daily{daily.streaks.completedToday ? ' ✓' : daily.streaks.currentStreak > 0 ? ` · ${daily.streaks.currentStreak}d` : ''}{' '}
                <kbd className="key-hint">D</kbd>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setVaultOpen(true)}
              >
                Vault{vault.entries.length > 0 ? ` (${vault.entries.length})` : ''}{' '}
                <kbd className="key-hint">V</kbd>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => openInspector('parent', 'notes')}
              >
                Field Notes ({seenNoteIds.size}/{TOTAL_FIELD_NOTES}) <kbd className="key-hint">F</kbd>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setCodexOpen(true)}
              >
                Codex ({codex.unlocks.length}/{TOTAL_CODEX_ENTRIES}) <kbd className="key-hint">C</kbd>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setCosmeticsOpen(true)}
              >
                Styles
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPosterOpen(true)}
              >
                Poster
              </button>
              {onEnterWild && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    onEnterWild({
                      genome: state.parent,
                      ecosystem: state.ecosystem,
                      generation: state.generation,
                    })
                  }
                >
                  Wild Evolution <kbd className="key-hint">L</kbd>
                </button>
              )}
              {onEnterBiosphere && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    onEnterBiosphere({
                      genome: state.parent,
                      ecosystem: state.ecosystem,
                      generation: state.generation,
                    })
                  }
                >
                  Enter Biosphere <kbd className="key-hint is-on-primary">B</kbd>
                </button>
              )}
            </div>
          </div>

          <div className="physiology-row" aria-label="Champion physiology">
            <span className="phys-chip">Metabolism {parentFitness.metabolicCost.toFixed(1)}</span>
            <span className="phys-chip">Visibility {parentFitness.visibilityRisk.toFixed(1)}</span>
            <span className="phys-chip">Agility {parentFitness.agility.toFixed(1)}</span>
            <button
              type="button"
              className="btn btn-ghost why-btn"
              onClick={() => openInspector('parent', 'why')}
              aria-label="Inspect why Active Champion scored this fitness"
            >
              Why? <kbd className="key-hint">?</kbd>
            </button>
          </div>

          <FactorChips
            fitness={parentFitness}
            maxEach={3}
            onInspectFactor={(factorId) => openInspector('parent', 'why', factorId)}
          />

          <MutagenBar
            pinnedGenes={state.pinnedGenes}
            mutagen={state.mutagen}
            disabled={
              expedition !== null &&
              expedition.runId === state.activeRunId &&
              expedition.dateUtc === daily.challenge.dateUtc
            }
            disabledReason="Natural drift active during Daily Expeditions (pins & mutagens paused)."
            onTogglePin={toggleGenePin}
            onChangeMutagen={changeMutagen}
          />

          {exportStatus && <p className="lab-status">{exportStatus}</p>}
          {exportError && (
            <p className="auth-error" role="alert">
              {exportError}
            </p>
          )}
        </div>
      </section>

      {activeNoteId && (
        <FieldNoteToast
          note={getFieldNote(activeNoteId)}
          seenCount={seenNoteIds.size}
          onDismiss={() => setActiveNoteId(null)}
          onOpenJournal={() => {
            setActiveNoteId(null);
            openInspector('parent', 'notes');
          }}
        />
      )}

      {/* 2-Way Offspring Duel */}
      <section className="duel-grid" aria-label="Offspring duel">
        {duelEntries.map(({ slot, fitness, diff, delta, callout, rollKey, keyHint }) => (
          <article
            key={slot.id}
            className={`duel-card ${callout ? `is-roll-${callout.kind}` : ''}`}
          >
            <header className="duel-card-header">
              <div>
                <span className="section-eyebrow">Candidate {slot.id}</span>
                <div className="duel-title-row">
                  <h3>Offspring {slot.id}</h3>
                  <DieBadge key={`${rollKey}-${slot.roll.die}`} roll={slot.roll} />
                </div>
              </div>
              <div className="duel-score-group">
                <button
                  type="button"
                  className="btn btn-ghost why-btn"
                  onClick={() => openInspector(slot.id, 'why')}
                  aria-label={`Inspect why Offspring ${slot.id} scored ${fitness.score}`}
                >
                  Why?
                </button>
                <span className="score-pill is-lg">{fitness.score}</span>
                <span className={`delta-pill ${deltaTone(delta)}`}>{formatDelta(delta)}</span>
                {fitness.isApexCandidate && <span className="apex-badge">Apex</span>}
              </div>
            </header>

            {callout && (
              <div
                key={`${rollKey}-${callout.kind}-banner`}
                className={`roll-callout is-${callout.kind}`}
              >
                <span className="roll-callout-label">{callout.label}</span>
                <span className="roll-callout-sub">{callout.sublabel}</span>
              </div>
            )}

            <div className={`duel-canvas-wrap ${callout ? `is-roll-${callout.kind}` : ''}`}>
              {callout && (
                <span
                  key={`${rollKey}-${callout.kind}-burst`}
                  className={`duel-burst is-${callout.kind}`}
                  aria-hidden="true"
                />
              )}
              <BiomorphCanvas
                genome={slot.genome}
                width={240}
                height={240}
                animated
                background="transparent"
                label={`Offspring ${slot.id}, fitness ${fitness.score}, mutation die ${slot.roll.die}`}
              />
            </div>

            <div className="duel-details">
              <FactorChips
                fitness={fitness}
                maxEach={3}
                onInspectFactor={(factorId) => openInspector(slot.id, 'why', factorId)}
              />
              <div className="diff-section">
                <span className="diff-heading">Blind mutations vs Gen {state.generation}</span>
                <DiffChips changes={diff} />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary duel-select-btn"
              onClick={() => selectOffspring(slot.id)}
            >
              Select Offspring {slot.id} <kbd className="key-hint is-on-primary">{keyHint}</kbd>
            </button>
          </article>
        ))}
      </section>

      {/* Lineage Strip & Mount Improbable Elevation Curve */}
      <div className="lineage-grid">
        <LineageStrip
          nodes={activePath}
          activeNodeId={state.activeNodeId}
          branchCounts={branchCounts}
          syncState={syncState}
          onSelectNode={rewindToNode}
        />
        <MountImprobableChart
          nodes={activePath}
          activeNodeId={state.activeNodeId}
          onSelectNode={rewindToNode}
        />
      </div>

      <footer className="lab-footnote">
        <span>
          <strong>Blind mutation, cumulative selection:</strong> Mutations never inspect the biome —
          only your selection drives adaptation.
        </span>
        <span className="shortcut-summary">
          Shortcuts: <kbd className="key-hint">1</kbd>/<kbd className="key-hint">←</kbd> A ·{' '}
          <kbd className="key-hint">2</kbd>/<kbd className="key-hint">→</kbd> B ·{' '}
          <kbd className="key-hint">Q</kbd>/<kbd className="key-hint">W</kbd>/
          <kbd className="key-hint">E</kbd> intensity · <kbd className="key-hint">R</kbd> biome ·{' '}
          <kbd className="key-hint">S</kbd> share · <kbd className="key-hint">D</kbd> daily ·{' '}
          <kbd className="key-hint">V</kbd> vault · <kbd className="key-hint">C</kbd> codex ·{' '}
          <kbd className="key-hint">F</kbd> notes · <kbd className="key-hint">?</kbd> why ·{' '}
          <kbd className="key-hint">L</kbd> wild · <kbd className="key-hint">G</kbd> genesis
        </span>
      </footer>

      {shareOpen && (
        <ShareImportModal
          genome={state.parent}
          ecosystem={state.ecosystem}
          generation={state.generation}
          user={user}
          onClose={() => setShareOpen(false)}
          onImportGenome={(genome) => handleImportGenome(genome)}
          onRequestAuth={onRequestAuth}
        />
      )}

      {vaultOpen && (
        <CryoVaultModal
          entries={vault.entries}
          syncState={vault.syncState}
          activeGenome={state.parent}
          activeEcosystem={state.ecosystem}
          activeGeneration={state.generation}
          lineageNodes={state.nodes}
          activeRunId={state.activeRunId}
          activeNodeId={state.activeNodeId}
          onSaveEntry={async (input) => {
            const res = await vault.saveEntry(input);
            if (res.ok) {
              playSound('save');
            }
            return res;
          }}
          onRenameEntry={vault.renameEntry}
          onDeleteEntry={vault.deleteEntry}
          onLoadSpecimen={(genome, biome) => handleImportGenome(genome, biome)}
          onRewindToNode={rewindToNode}
          onClose={handleCloseVault}
        />
      )}

      {dailyOpen && (
        <DailyExpeditionModal
          challenge={daily.challenge}
          todayRecord={daily.todayRecord}
          streaks={daily.streaks}
          calendar={daily.calendar}
          isExpeditionActive={
            expedition !== null &&
            expedition.runId === state.activeRunId &&
            expedition.dateUtc === daily.challenge.dateUtc
          }
          isSignedIn={Boolean(user)}
          syncState={daily.syncState}
          onStartExpedition={handleStartDailyExpedition}
          onClose={handleCloseDaily}
        />
      )}

      {codexOpen && (
        <SpeciesCodexModal
          unlocks={codex.unlocks}
          syncState={codex.syncState}
          onOpenClassicExhibit={handleOpenClassicExhibit}
          onClose={handleCloseCodex}
        />
      )}

      {classicOpen && (
        <ClassicWatchmakerModal
          modernGenome={state.parent}
          modernGeneration={state.generation}
          modernFitness={parentFitness.score}
          onClose={handleCloseClassic}
        />
      )}

      {cosmeticsOpen && (
        <CosmeticsModal
          genome={state.parent}
          generation={state.generation}
          activeConfig={cosmeticConfig}
          entitlements={defaultEntitlements}
          onApply={handleApplyCosmetics}
          onClose={handleCloseCosmetics}
        />
      )}

      {posterOpen && (
        <PosterStudioModal
          genome={state.parent}
          ecosystem={state.ecosystem}
          generation={state.generation}
          lineage={activePath}
          initialCosmetics={cosmeticConfig}
          entitlements={defaultEntitlements}
          user={user}
          onRequestAuth={onRequestAuth}
          onClose={handleClosePoster}
        />
      )}

      {inspectorTarget && (
        <TraitInspectorModal
          specimenLabel={
            inspectorTarget.specimen === 'parent'
              ? `Champion Gen ${state.generation}`
              : `Offspring ${inspectorTarget.specimen}`
          }
          genome={
            inspectorTarget.specimen === 'parent'
              ? state.parent
              : inspectorTarget.specimen === 'A'
                ? state.offspringA.genome
                : state.offspringB.genome
          }
          ecosystem={state.ecosystem}
          fitness={
            inspectorTarget.specimen === 'parent'
              ? parentFitness
              : inspectorTarget.specimen === 'A'
                ? fitnessA
                : fitnessB
          }
          initialTab={inspectorTarget.tab}
          highlightedFactorId={inspectorTarget.factorId}
          seenNoteIds={seenNoteIds}
          onClose={handleCloseInspector}
        />
      )}
    </div>
  );
}
