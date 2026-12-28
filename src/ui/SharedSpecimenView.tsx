import { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../data/apiClient';
import type { PublicSpecimen } from '../data/specimenTypes';
import {
  calculateFitness,
  formatEcosystemTitle,
  getTerrainMeta,
  type BiomorphGenome,
  type EcosystemConfig,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import { exportBiomorphPngBlob } from './canvas';
import './SharedSpecimenView.css';

export interface SharedSpecimenViewProps {
  slug: string;
  onGoHome: () => void;
  onOpenInLab: (genome: BiomorphGenome, biome: EcosystemConfig) => void;
  onEnterBiosphere: (genome: BiomorphGenome, biome: EcosystemConfig, generation: number) => void;
}

export function SharedSpecimenView({
  slug,
  onGoHome,
  onOpenInLab,
  onEnterBiosphere,
}: SharedSpecimenViewProps) {
  const [specimen, setSpecimen] = useState<PublicSpecimen | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    apiClient
      .getPublicSpecimen(slug)
      .then((res) => {
        if (!active) return;
        setSpecimen(res.specimen);
      })
      .catch((err) => {
        if (!active) return;
        setSpecimen(null);
        setError(err instanceof Error ? err.message : 'Specimen not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const fitness = useMemo(
    () => (specimen ? calculateFitness(specimen.genome, specimen.biome) : null),
    [specimen],
  );

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(`${label} copied!`);
    } catch {
      setCopyStatus(`Could not copy ${label.toLowerCase()}.`);
    }
    if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setCopyStatus(null), 2000);
  }

  async function handleDownloadPng() {
    if (!specimen || !fitness) return;
    try {
      const blob = await exportBiomorphPngBlob(specimen.genome, {
        size: 1024,
        background: 'studio',
        title: specimen.name,
        subtitle: `Gen ${specimen.generation} · Fitness ${fitness.score} · ${getTerrainMeta(specimen.biome.terrain).label}`,
      });
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `biomorph-${specimen.shareSlug}.png`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setCopyStatus('Downloaded 1024×1024 PNG');
    } catch {
      setCopyStatus('PNG export failed.');
    }
  }

  if (loading) {
    return (
      <section className="shared-shell" aria-live="polite">
        <p className="shared-status">Loading specimen…</p>
      </section>
    );
  }

  if (!specimen || !fitness) {
    return (
      <section className="shared-shell shared-missing">
        <span className="section-eyebrow">Shared Specimen</span>
        <h2>Specimen Not Found</h2>
        <p className="shared-status">
          {error || 'This share link may be private, removed, or mistyped.'}
        </p>
        <button type="button" className="btn btn-primary" onClick={onGoHome}>
          Play Biomorphs
        </button>
      </section>
    );
  }

  const shareUrl = `${window.location.origin}/s/${encodeURIComponent(specimen.shareSlug)}`;

  return (
    <section className="shared-shell" aria-label={`Shared specimen ${specimen.name}`}>
      <div className="shared-card">
        <div className="shared-canvas-col">
          <BiomorphCanvas
            genome={specimen.genome}
            width={280}
            height={280}
            animated
            background="studio"
            label={`${specimen.name}, Generation ${specimen.generation}, Fitness ${fitness.score}`}
          />
          {specimen.snapshotUrl && (
            <a
              href={specimen.snapshotUrl}
              target="_blank"
              rel="noreferrer"
              className="shared-snapshot-link"
            >
              Open high-res snapshot
            </a>
          )}
        </div>

        <div className="shared-info-col">
          <div>
            <span className="section-eyebrow">
              Evolved by @{specimen.creatorUsername} · Gen {specimen.generation}
            </span>
            <h2 className="shared-title">{specimen.name}</h2>
            <p className="shared-biome">{formatEcosystemTitle(specimen.biome)}</p>
          </div>

          <div className="shared-badges">
            <span className="score-pill is-lg">{fitness.score} fit</span>
            {fitness.isApexCandidate && <span className="apex-badge">Apex Candidate</span>}
            <span className="phys-chip">Metabolism {fitness.metabolicCost.toFixed(1)}</span>
            <span className="phys-chip">Visibility {fitness.visibilityRisk.toFixed(1)}</span>
            <span className="phys-chip">Agility {fitness.agility.toFixed(1)}</span>
          </div>

          <div className="shared-factors">
            {fitness.pros.slice(0, 4).map((p) => (
              <span key={p.id} className="factor-chip is-pro" title={p.explanation}>
                +{p.delta} {p.label}
              </span>
            ))}
            {fitness.cons.slice(0, 3).map((c) => (
              <span key={c.id} className="factor-chip is-con" title={c.explanation}>
                {c.delta} {c.label}
              </span>
            ))}
          </div>

          <div className="shared-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onEnterBiosphere(specimen.genome, specimen.biome, specimen.generation)}
            >
              Enter Biosphere
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onOpenInLab(specimen.genome, specimen.biome)}
            >
              Open in Breeding Lab
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => handleCopy(specimen.dna, 'DNA')}
            >
              Copy DNA
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => handleCopy(shareUrl, 'Link')}
            >
              Copy Link
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleDownloadPng}>
              Download PNG
            </button>
          </div>

          {copyStatus && (
            <p className="shared-copy-status" role="status">
              {copyStatus}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
