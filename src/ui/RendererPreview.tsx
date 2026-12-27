import { useMemo, useState } from 'react';
import {
  createGenesisGenome,
  createSeededRng,
  mutateGenome,
  type BiomorphGenome,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { exportBiomorphPngBlob } from './canvas';
import './RendererPreview.css';

interface SpecimenEntry {
  genome: BiomorphGenome;
  generation: number;
  seed: number;
}

const INITIAL_SEED = 20261227;

export function RendererPreview() {
  const [seed, setSeed] = useState(INITIAL_SEED);
  const [history, setHistory] = useState<SpecimenEntry[]>(() => [
    {
      genome: createGenesisGenome(createSeededRng(INITIAL_SEED)),
      generation: 0,
      seed: INITIAL_SEED,
    },
  ]);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const current = history[history.length - 1];

  const traitTags = useMemo(() => {
    const g = current.genome;
    const tipTypes = Array.from(new Set(g.limbPairs.map((l) => l.tipType)));
    return [
      `${g.segments.length} segs`,
      `${g.limbPairs.length} limb pairs (${tipTypes.join(', ')})`,
      `${g.eyeCount} eyes`,
      `head: ${g.headApparatus}`,
      g.serrations ? 'serrated' : 'smooth',
      `${g.markingsCount} ${g.markingsStyle}`,
    ];
  }, [current]);

  function handleMutate() {
    setExportStatus(null);
    setExportError(null);
    const nextSeed = seed + 1;
    const nextGenome = mutateGenome(current.genome, 'radical', createSeededRng(nextSeed));
    setSeed(nextSeed);
    setHistory((prev) => [
      ...prev.slice(-5),
      { genome: nextGenome, generation: current.generation + 1, seed: nextSeed },
    ]);
  }

  function handleNewGenesis() {
    setExportStatus(null);
    setExportError(null);
    const nextSeed = seed + 101;
    const genesis = createGenesisGenome(createSeededRng(nextSeed));
    setSeed(nextSeed);
    setHistory([{ genome: genesis, generation: 0, seed: nextSeed }]);
  }

  async function handleExportPng() {
    setExportStatus(null);
    setExportError(null);
    try {
      const blob = await exportBiomorphPngBlob(current.genome, {
        size: 1024,
        background: 'studio',
        title: `Biomorph Gen ${current.generation}`,
        subtitle: `seed ${current.seed} · ${current.genome.segments.length} segs · ${current.genome.limbPairs.length} pairs`,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `biomorph-gen-${current.generation}-${current.seed}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatus('Exported 1024×1024 PNG');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PNG export failed.');
    }
  }

  return (
    <section className="preview-panel" aria-label="Canvas 2D renderer preview">
      <div className="preview-stage">
        <BiomorphCanvas
          genome={current.genome}
          width={280}
          height={280}
          animated
          background="studio"
          className="preview-canvas"
          label={`Generation ${current.generation} biomorph preview`}
        />
      </div>

      <div className="preview-meta">
        <span className="pillar-phase">Slice 1.3 · Canvas 2D Renderer</span>
        <h3>Generation {current.generation} Specimen</h3>
        <p className="preview-sub">
          Procedural segments, articulated limbs, wings, glow orbs, antennae, eyes, mouthparts,
          dorsal serrations, markings, and breathing pulse.
        </p>

        <div className="preview-tags" aria-label="Active traits">
          {traitTags.map((tag) => (
            <span key={tag} className="trait-chip">
              {tag}
            </span>
          ))}
        </div>

        <div className="preview-actions">
          <button type="button" className="btn btn-primary" onClick={handleMutate}>
            Mutate (radical)
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleNewGenesis}>
            New Genesis
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleExportPng}>
            Export 1024×1024 PNG
          </button>
        </div>

        {exportStatus && <p className="preview-status">{exportStatus}</p>}
        {exportError && (
          <p className="preview-error" role="alert">
            {exportError}
          </p>
        )}

        <div className="thumb-strip" aria-label="Lineage thumbnail strip">
          {history.map((entry) => (
            <div key={`${entry.generation}-${entry.seed}`} className="thumb-card">
              <BiomorphCanvas
                genome={entry.genome}
                width={56}
                height={56}
                detail="thumbnail"
                background="studio"
                label={`Generation ${entry.generation} thumbnail`}
              />
              <span>G{entry.generation}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
