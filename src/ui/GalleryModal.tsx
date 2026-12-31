import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClient } from '../data/apiClient';
import type { GallerySort, PublicSpecimen } from '../data/specimenTypes';
import {
  formatEcosystemTitle,
  TERRAINS,
  type BiomorphGenome,
  type EcosystemConfig,
} from '../domain';
import { BiomorphCanvas } from './BiomorphCanvas';
import './GalleryModal.css';

export interface GalleryModalProps {
  onClose: () => void;
  onInspectSlug: (slug: string) => void;
  onOpenInLab: (genome: BiomorphGenome, biome: EcosystemConfig) => void;
  onEnterBiosphere: (genome: BiomorphGenome, biome: EcosystemConfig, generation: number) => void;
}

const SORT_OPTIONS: readonly { id: GallerySort; label: string }[] = [
  { id: 'recent', label: 'Newest' },
  { id: 'fitness', label: 'Top Fitness' },
  { id: 'generation', label: 'Deepest Gen' },
];

const PAGE_SIZE = 12;

export function GalleryModal({
  onClose,
  onInspectSlug,
  onOpenInLab,
  onEnterBiosphere,
}: GalleryModalProps) {
  const [sort, setSort] = useState<GallerySort>('recent');
  const [terrain, setTerrain] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [specimens, setSpecimens] = useState<PublicSpecimen[]>([]);
  const [total, setTotal] = useState(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set());
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [copyFailedSlug, setCopyFailedSlug] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const seq = ++reqSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await apiClient.getGallery({
          sort,
          terrain: terrain || undefined,
          q: appliedQuery || undefined,
          limit: PAGE_SIZE,
          offset,
        });
        if (seq !== reqSeqRef.current) return;
        setSpecimens((prev) => {
          if (!append) return res.specimens;
          const seen = new Set(prev.map((s) => s.shareSlug));
          const merged = [...prev];
          for (const item of res.specimens) {
            if (!seen.has(item.shareSlug)) {
              seen.add(item.shareSlug);
              merged.push(item);
            }
          }
          return merged;
        });
        setTotal(res.total);
        const serverNextOffset =
          typeof res.nextOffset === 'number' && Number.isFinite(res.nextOffset)
            ? res.nextOffset
            : offset + res.specimens.length;
        setNextOffset(serverNextOffset);
        setHasMore(res.hasMore && serverNextOffset > offset);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Could not load community gallery.');
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [sort, terrain, appliedQuery],
  );

  useEffect(() => {
    void fetchPage(0, false);
  }, [fetchPage]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setAppliedQuery(searchInput.trim());
  }

  function handleClearSearch() {
    setSearchInput('');
    setAppliedQuery('');
  }

  async function handleCopyDna(specimen: PublicSpecimen) {
    try {
      await navigator.clipboard.writeText(specimen.dna);
      setCopyFailedSlug(null);
      setCopiedSlug(specimen.shareSlug);
    } catch {
      setCopiedSlug(null);
      setCopyFailedSlug(specimen.shareSlug);
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedSlug(null);
      setCopyFailedSlug(null);
    }, 1800);
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card gallery-modal">
        <div className="modal-header">
          <div>
            <span className="section-eyebrow">Community Field Archive</span>
            <h2 id="gallery-modal-title">
              Specimen Gallery{!loading && !error ? ` (${total})` : ''}
            </h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="gallery-controls">
          <div className="gallery-sort-group" role="tablist" aria-label="Sort specimens">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={sort === opt.id}
                className={`gallery-sort-btn ${sort === opt.id ? 'is-active' : ''}`}
                onClick={() => setSort(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="gallery-terrain-field">
            <span className="sr-only">Filter by terrain</span>
            <select
              className="biome-select"
              aria-label="Filter by terrain"
              value={terrain}
              onChange={(e) => setTerrain(e.target.value)}
            >
              <option value="">All Terrains</option>
              {TERRAINS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <form className="gallery-search-form" onSubmit={handleSearchSubmit}>
            <input
              type="search"
              className="gallery-search-input"
              value={searchInput}
              onChange={(e) => {
                const next = e.target.value;
                setSearchInput(next);
                if (next === '' && appliedQuery !== '') {
                  setAppliedQuery('');
                }
              }}
              placeholder="Search name or @creator…"
              aria-label="Search gallery specimens"
              maxLength={60}
            />
            <button type="submit" className="btn btn-ghost gallery-search-btn">
              Search
            </button>
            {appliedQuery && (
              <button
                type="button"
                className="btn btn-ghost gallery-search-btn"
                onClick={handleClearSearch}
              >
                Clear
              </button>
            )}
          </form>
        </div>

        {error && (
          <div className="gallery-state" role="alert">
            <p className="auth-error">{error}</p>
            <button type="button" className="btn btn-ghost" onClick={() => void fetchPage(0, false)}>
              Retry
            </button>
          </div>
        )}

        {loading && !error && (
          <div className="gallery-state" aria-live="polite">
            <p className="modal-note">Loading public specimens…</p>
          </div>
        )}

        {!loading && !error && specimens.length === 0 && (
          <div className="gallery-state">
            <p className="modal-note">
              {appliedQuery || terrain
                ? 'No public specimens match those filters yet.'
                : 'No public specimens yet — save a specimen in your Cryo-Vault and toggle Public to share it here.'}
            </p>
          </div>
        )}

        {!loading && specimens.length > 0 && (
          <>
            <div className="gallery-grid" role="list" aria-label="Public specimens">
              {specimens.map((item) => {
                const useSnapshot =
                  Boolean(item.snapshotUrl) && !brokenImages.has(item.shareSlug);
                return (
                  <article key={item.shareSlug} className="gallery-card" role="listitem">
                    <div className="gallery-card-media">
                      {useSnapshot ? (
                        <img
                          src={item.snapshotUrl!}
                          alt={`${item.name}, evolved by @${item.creatorUsername}`}
                          className="gallery-snapshot-img"
                          loading="lazy"
                          onError={() =>
                            setBrokenImages((prev) => {
                              const next = new Set(prev);
                              next.add(item.shareSlug);
                              return next;
                            })
                          }
                        />
                      ) : (
                        <BiomorphCanvas
                          genome={item.genome}
                          width={260}
                          height={260}
                          animated={false}
                          background="studio"
                          label={`${item.name}, Generation ${item.generation}, Fitness ${item.fitness}`}
                        />
                      )}
                    </div>

                    <div className="gallery-card-body">
                      <div className="gallery-card-head">
                        <h3 className="gallery-card-title" title={item.name}>
                          {item.name}
                        </h3>
                        <span className="score-pill">{item.fitness} fit</span>
                      </div>
                      <p className="gallery-card-meta">
                        @{item.creatorUsername} · Gen {item.generation}
                        {item.fitness >= 90 ? ' · Apex' : ''}
                      </p>
                      <p className="gallery-card-biome">{formatEcosystemTitle(item.biome)}</p>
                    </div>

                    <div className="gallery-card-actions">
                      <button
                        type="button"
                        className="btn btn-primary gallery-action-btn"
                        onClick={() => onEnterBiosphere(item.genome, item.biome, item.generation)}
                      >
                        Biosphere
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost gallery-action-btn"
                        onClick={() => onOpenInLab(item.genome, item.biome)}
                      >
                        Open Lab
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost gallery-action-btn"
                        onClick={() => onInspectSlug(item.shareSlug)}
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost gallery-action-btn"
                        onClick={() => void handleCopyDna(item)}
                      >
                        {copiedSlug === item.shareSlug
                          ? 'Copied!'
                          : copyFailedSlug === item.shareSlug
                            ? 'Copy failed'
                            : 'DNA'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {hasMore && (
              <div className="gallery-load-more">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={loadingMore}
                  onClick={() => void fetchPage(nextOffset, true)}
                >
                  {loadingMore
                    ? 'Loading…'
                    : total > nextOffset
                      ? `Load more (${total - nextOffset} left)`
                      : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
