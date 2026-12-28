import { useEffect, useMemo, useRef, useState } from 'react';
import type { CodexUnlockRecord } from '../data/codexTypes';
import {
  CLASSIC_EXHIBIT_UNLOCK_THRESHOLD,
  CODEX_CATEGORIES,
  CODEX_ENTRIES,
  TOTAL_CODEX_ENTRIES,
  type CodexCategory,
} from '../domain';
import type { SyncStateLabel } from './LineageStrip';
import './SpeciesCodexModal.css';

export interface SpeciesCodexModalProps {
  unlocks: readonly CodexUnlockRecord[];
  syncState: SyncStateLabel;
  onOpenClassicExhibit?: () => void;
  onClose: () => void;
}

type CategoryFilter = 'all' | CodexCategory;

const SYNC_COPY: Readonly<Record<SyncStateLabel, string>> = {
  local: 'Saved on device',
  syncing: 'Syncing…',
  synced: 'Synced to account',
  error: 'Saved on device · sync paused',
};

function formatUnlockDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function SpeciesCodexModal({
  unlocks,
  syncState,
  onOpenClassicExhibit,
  onClose,
}: SpeciesCodexModalProps) {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const unlockedById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of unlocks) {
      const existing = map.get(item.entryId);
      if (existing === undefined || item.unlockedAt < existing) {
        map.set(item.entryId, item.unlockedAt);
      }
    }
    return map;
  }, [unlocks]);

  const unlockedCount = unlockedById.size;
  const pct = Math.round((unlockedCount / TOTAL_CODEX_ENTRIES) * 100);

  const categoryCounts = useMemo(() => {
    const counts = new Map<CodexCategory, { unlocked: number; total: number }>();
    for (const cat of CODEX_CATEGORIES) {
      counts.set(cat.id, { unlocked: 0, total: 0 });
    }
    for (const entry of CODEX_ENTRIES) {
      const current = counts.get(entry.category)!;
      current.total += 1;
      if (unlockedById.has(entry.id)) {
        current.unlocked += 1;
      }
    }
    return counts;
  }, [unlockedById]);

  const visibleEntries = useMemo(() => {
    const filtered =
      filter === 'all' ? CODEX_ENTRIES : CODEX_ENTRIES.filter((entry) => entry.category === filter);
    return [...filtered].sort(
      (a, b) => Number(unlockedById.has(b.id)) - Number(unlockedById.has(a.id)),
    );
  }, [filter, unlockedById]);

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
        className="codex-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="species-codex-title"
      >
        <header className="codex-header">
          <div>
            <span className="section-eyebrow">Trait Encyclopedia</span>
            <h2 id="species-codex-title" className="codex-title">
              Species Codex
            </h2>
          </div>
          <div className="codex-header-actions">
            <span className={`codex-sync-pill is-${syncState}`}>{SYNC_COPY[syncState]}</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-ghost codex-close-btn"
              aria-label="Close Species Codex"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </header>

        <div className="codex-progress-block">
          <div className="codex-progress-meta">
            <span>
              <strong>{unlockedCount}</strong> / {TOTAL_CODEX_ENTRIES} discovered
            </span>
            <span className="codex-pct">{pct}%</span>
          </div>
          <div
            className="codex-progress-track"
            role="progressbar"
            aria-label="Species Codex completion"
            aria-valuenow={unlockedCount}
            aria-valuemin={0}
            aria-valuemax={TOTAL_CODEX_ENTRIES}
          >
            <div className="codex-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {onOpenClassicExhibit && (
          <section className="codex-exhibit-card" aria-label="1986 Watchmaker Exhibit">
            <div className="codex-exhibit-copy">
              <span className="codex-exhibit-eyebrow">
                {unlockedCount >= CLASSIC_EXHIBIT_UNLOCK_THRESHOLD
                  ? 'Unlocked Exhibit'
                  : `Unlock at ${CLASSIC_EXHIBIT_UNLOCK_THRESHOLD} Discoveries`}
              </span>
              <h3 className="codex-exhibit-title">1986 Watchmaker Exhibit</h3>
              <p className="codex-exhibit-body">
                Contrast modern Arthromorphs with Dawkins’s original 9-gene recursive tree sandbox.
              </p>
            </div>
            {unlockedCount >= CLASSIC_EXHIBIT_UNLOCK_THRESHOLD ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onOpenClassicExhibit}
              >
                Open Exhibit
              </button>
            ) : (
              <span className="phys-chip">
                {unlockedCount}/{CLASSIC_EXHIBIT_UNLOCK_THRESHOLD} discovered
              </span>
            )}
          </section>
        )}

        <div className="codex-filters" role="tablist" aria-label="Codex categories">
          <button
            type="button"
            role="tab"
            id="codex-tab-all"
            aria-controls="codex-tabpanel"
            aria-selected={filter === 'all'}
            className={`codex-filter-btn ${filter === 'all' ? 'is-active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All <span className="codex-filter-count">{unlockedCount}/{TOTAL_CODEX_ENTRIES}</span>
          </button>
          {CODEX_CATEGORIES.map((cat) => {
            const count = categoryCounts.get(cat.id)!;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                id={`codex-tab-${cat.id}`}
                aria-controls="codex-tabpanel"
                aria-selected={filter === cat.id}
                className={`codex-filter-btn ${filter === cat.id ? 'is-active' : ''}`}
                onClick={() => setFilter(cat.id)}
              >
                {cat.label}{' '}
                <span className="codex-filter-count">
                  {count.unlocked}/{count.total}
                </span>
              </button>
            );
          })}
        </div>

        <div
          id="codex-tabpanel"
          role="tabpanel"
          aria-labelledby={`codex-tab-${filter}`}
        >
          <ul className="codex-grid" aria-label="Codex entries">
            {visibleEntries.map((entry) => {
              const unlockedAt = unlockedById.get(entry.id);
              const unlocked = unlockedAt !== undefined;
              const categoryLabel =
                CODEX_CATEGORIES.find((c) => c.id === entry.category)?.label ?? entry.category;
              return (
                <li
                  key={entry.id}
                  className={`codex-card ${unlocked ? 'is-unlocked' : 'is-locked'}`}
                >
                  <div className="codex-card-head">
                    <span className="codex-card-cat">{categoryLabel}</span>
                    <span className="codex-card-badge">
                      {unlocked ? formatUnlockDate(unlockedAt) || 'Discovered' : 'Locked'}
                    </span>
                  </div>
                  <h3 className="codex-card-title">
                    {unlocked ? entry.title : 'Undiscovered Entry'}
                  </h3>
                  <p className="codex-card-body">{unlocked ? entry.summary : entry.hint}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
