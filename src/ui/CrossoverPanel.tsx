import { useMemo, useState } from 'react';
import type { SaveVaultInput, VaultActionResult } from '../data/useVaultSync';
import type { VaultEntry } from '../data/vaultTypes';
import {
  calculateFitness,
  createGenesisGenome,
  createSeededRng,
  CROSSOVER_TRAIT_GROUPS,
  generateHybridLitter,
  type BiomorphGenome,
  type CrossoverTraitGroupId,
  type EcosystemConfig,
  type ParentSourceChoice,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import './CrossoverPanel.css';

interface CandidateParent {
  id: string;
  name: string;
  genome: BiomorphGenome;
  biome: EcosystemConfig;
  generation: number;
}

export interface CrossoverPanelProps {
  entries: readonly VaultEntry[];
  activeGenome: BiomorphGenome;
  activeEcosystem: EcosystemConfig;
  activeGeneration: number;
  initialParentAId?: string | null;
  busy: boolean;
  onSaveHybrid: (input: SaveVaultInput) => Promise<VaultActionResult>;
  onLoadHybrid: (genome: BiomorphGenome, biome: EcosystemConfig, label: string) => void;
  onStatus: (message: string | null, error?: string | null) => void;
}

const RULE_OPTIONS: readonly { value: ParentSourceChoice; label: string }[] = [
  { value: 'random', label: 'Mix' },
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'blend', label: 'Blend' },
];

const SOURCE_LABEL = {
  A: 'Parent A',
  B: 'Parent B',
  blend: 'Blend',
} as const;

export function CrossoverPanel({
  entries,
  activeGenome,
  activeEcosystem,
  activeGeneration,
  initialParentAId = null,
  busy,
  onSaveHybrid,
  onLoadHybrid,
  onStatus,
}: CrossoverPanelProps) {
  const [wildSeed, setWildSeed] = useState(404);
  const wildMateGenome = useMemo(() => createGenesisGenome(createSeededRng(wildSeed)), [wildSeed]);

  const candidates = useMemo<CandidateParent[]>(() => {
    const list: CandidateParent[] = entries.map((e) => ({
      id: e.id,
      name: e.name,
      genome: e.genome,
      biome: e.biome,
      generation: e.generation,
    }));
    list.push({
      id: '__champion__',
      name: `Active Champion (G${activeGeneration})`,
      genome: activeGenome,
      biome: activeEcosystem,
      generation: activeGeneration,
    });
    list.push({
      id: '__wild__',
      name: 'Wild Mate Specimen',
      genome: wildMateGenome,
      biome: activeEcosystem,
      generation: 0,
    });
    return list;
  }, [entries, activeGenome, activeEcosystem, activeGeneration, wildMateGenome]);

  const defaultA =
    initialParentAId && candidates.some((c) => c.id === initialParentAId)
      ? initialParentAId
      : (entries[0]?.id ?? '__champion__');
  const defaultB =
    entries.find((e) => e.id !== defaultA)?.id ??
    (defaultA === '__champion__' ? '__wild__' : '__champion__');

  const [parentAId, setParentAId] = useState<string>(defaultA);
  const [parentBId, setParentBId] = useState<string>(defaultB);
  const [groupRules, setGroupRules] = useState<
    Partial<Record<CrossoverTraitGroupId, ParentSourceChoice>>
  >({});
  const [subtleMutation, setSubtleMutation] = useState(false);
  const [seed, setSeed] = useState(2026);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const resolvedParentA =
    candidates.find((c) => c.id === parentAId) ??
    candidates.find((c) => c.id !== parentBId) ??
    candidates[0]!;
  const resolvedParentB =
    candidates.find((c) => c.id === parentBId) ??
    candidates.find((c) => c.id !== resolvedParentA.id) ??
    candidates[0]!;
  const parentA = resolvedParentA;
  const parentB = resolvedParentB;

  const fitnessA = useMemo(
    () => calculateFitness(parentA.genome, activeEcosystem).score,
    [parentA.genome, activeEcosystem],
  );
  const fitnessB = useMemo(
    () => calculateFitness(parentB.genome, activeEcosystem).score,
    [parentB.genome, activeEcosystem],
  );
  const bestParentFitness = Math.max(fitnessA, fitnessB);

  const litter = useMemo(
    () =>
      generateHybridLitter(
        parentA.genome,
        parentB.genome,
        seed,
        4,
        groupRules,
        subtleMutation ? 'subtle' : 'none',
      ),
    [parentA.genome, parentB.genome, seed, groupRules, subtleMutation],
  );

  const featured = litter[selectedIndex] ?? litter[0]!;
  const featuredFitness = useMemo(
    () => calculateFitness(featured.genome, activeEcosystem).score,
    [featured.genome, activeEcosystem],
  );
  const fitnessVsBest = featuredFitness - bestParentFitness;
  const hybridGen = Math.max(parentA.generation, parentB.generation) + 1;

  const handleSave = async () => {
    onStatus(null, null);
    const shortA = parentA.name.split(' ')[0] ?? 'A';
    const shortB = parentB.name.split(' ')[0] ?? 'B';
    const name = Array.from(`${shortA} × ${shortB} F1`).slice(0, 60).join('');
    const parentSpecimenId = !parentA.id.startsWith('__')
      ? parentA.id
      : !parentB.id.startsWith('__')
        ? parentB.id
        : null;
    const res = await onSaveHybrid({
      name,
      genome: featured.genome,
      biome: activeEcosystem,
      generation: hybridGen,
      parentSpecimenId,
    });
    if (!res.ok) {
      onStatus(null, res.error ?? 'Could not save hybrid.');
      return;
    }
    onStatus(`Saved hybrid “${res.entry?.name ?? name}” to your Cryo-Vault.`, null);
  };

  return (
    <div className="cross-panel">
      <div className="cross-parents-row">
        <section className="cross-parent-card is-a" aria-label="Parent A">
          <div className="cross-parent-head">
            <span className="cross-badge is-a">Parent A</span>
            <span className="score-pill">{fitnessA} fit</span>
          </div>
          <div className="cross-parent-body">
            <div className="vault-card-thumb">
              <BiomorphCanvas
                genome={parentA.genome}
                width={54}
                height={54}
                detail="thumbnail"
                label={`Parent A: ${parentA.name}`}
              />
            </div>
            <label className="sr-only" htmlFor="cross-parent-a-select">
              Choose Parent A
            </label>
            <select
              id="cross-parent-a-select"
              className="cross-select"
              value={parentA.id}
              onChange={(event) => {
                setParentAId(event.target.value);
                setSelectedIndex(0);
              }}
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="cross-parent-card is-b" aria-label="Parent B">
          <div className="cross-parent-head">
            <span className="cross-badge is-b">Parent B</span>
            <span className="score-pill">{fitnessB} fit</span>
          </div>
          <div className="cross-parent-body">
            <div className="vault-card-thumb">
              <BiomorphCanvas
                genome={parentB.genome}
                width={54}
                height={54}
                detail="thumbnail"
                label={`Parent B: ${parentB.name}`}
              />
            </div>
            <label className="sr-only" htmlFor="cross-parent-b-select">
              Choose Parent B
            </label>
            <select
              id="cross-parent-b-select"
              className="cross-select"
              value={parentB.id}
              onChange={(event) => {
                setParentBId(event.target.value);
                setSelectedIndex(0);
              }}
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </section>
      </div>

      <section className="cross-rules-card" aria-label="Trait inheritance controls">
        <div className="cross-rules-header">
          <h3 className="cross-rules-title">Trait Inheritance (Independent Assortment)</h3>
          <div className="cross-rules-controls">
            <label className="cross-mut-toggle">
              <input
                type="checkbox"
                checked={subtleMutation}
                onChange={(event) => {
                  setSubtleMutation(event.target.checked);
                  setSelectedIndex(0);
                }}
              />
              Subtle drift
            </label>
            {(parentA.id === '__wild__' || parentB.id === '__wild__') && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setWildSeed((s) => s + 31);
                  setSelectedIndex(0);
                }}
              >
                New Wild Mate
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setSeed((s) => s + 17);
                setSelectedIndex(0);
              }}
            >
              Re-roll Litter
            </button>
          </div>
        </div>

        <div className="cross-rule-list">
          {CROSSOVER_TRAIT_GROUPS.map((group) => {
            const current = groupRules[group.id] ?? 'random';
            return (
              <div key={group.id} className="cross-rule-row">
                <div className="cross-rule-meta">
                  <strong>{group.label}</strong>
                  <span>{group.summary}</span>
                </div>
                <div
                  className="cross-rule-pills"
                  role="group"
                  aria-label={`${group.label} inheritance rule`}
                >
                  {RULE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={current === opt.value}
                      className={`cross-rule-btn ${current === opt.value ? 'is-active' : ''}`}
                      onClick={() =>
                        setGroupRules((prev) => ({
                          ...prev,
                          [group.id]: opt.value,
                        }))
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="cross-featured" aria-label="Featured F1 hybrid preview">
        <div className="cross-featured-thumb">
          <BiomorphCanvas
            genome={featured.genome}
            width={98}
            height={88}
            detail="full"
            label={`Featured F1 hybrid ${selectedIndex + 1}`}
          />
        </div>
        <div className="cross-featured-info">
          <div className="cross-featured-head">
            <h3 className="cross-featured-title">
              F1 Hybrid #{selectedIndex + 1} · G{hybridGen}
            </h3>
            <span className="score-pill">{featuredFitness} fit</span>
            <span
              className={`morpho-fit-delta ${
                fitnessVsBest > 0 ? 'is-up' : fitnessVsBest < 0 ? 'is-down' : ''
              }`}
            >
              {fitnessVsBest > 0 ? `+${fitnessVsBest}` : fitnessVsBest} vs best parent
            </span>
            {featured.mutated && (
              <span className="phys-chip">+ subtle drift</span>
            )}
          </div>

          <div className="cross-inherit-list" aria-label="Trait inheritance preview">
            {featured.inheritance.map((rec) => {
              const cls = rec.source === 'A' ? 'is-a' : rec.source === 'B' ? 'is-b' : 'is-blend';
              return (
                <span key={rec.groupId} className={`cross-inherit-chip ${cls}`}>
                  {rec.label} ← {SOURCE_LABEL[rec.source]} ({rec.detail})
                </span>
              );
            })}
          </div>
          {featured.mutated && (
            <span className="cross-litter-meta">
              Pre-drift inherited traits shown above; subtle mutation applied afterward.
            </span>
          )}

          <div className="cross-featured-actions">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void handleSave()}
            >
              Save Hybrid to Vault
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onLoadHybrid(featured.genome, activeEcosystem, `Hybrid F1 #${selectedIndex + 1}`)}
            >
              Load into Lab
            </button>
          </div>
        </div>
      </section>

      <div className="cross-litter-grid" aria-label="F1 hybrid litter">
        {litter.map((child, idx) => {
          const fit = calculateFitness(child.genome, activeEcosystem).score;
          const delta = fit - bestParentFitness;
          return (
            <button
              key={child.id}
              type="button"
              aria-pressed={selectedIndex === idx}
              className={`cross-litter-card ${selectedIndex === idx ? 'is-selected' : ''}`}
              onClick={() => setSelectedIndex(idx)}
            >
              <BiomorphCanvas
                genome={child.genome}
                width={74}
                height={66}
                detail="thumbnail"
                label={`Hybrid sibling ${idx + 1}, fitness ${fit}`}
              />
              <span className="cross-litter-meta">
                F1 #{idx + 1} · {fit} ({delta > 0 ? `+${delta}` : delta})
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
