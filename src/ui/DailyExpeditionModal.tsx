import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../data/apiClient';
import type { DailyLeaderboardEntry, DailyProgressRecord } from '../data/dailyTypes';
import {
  getClimateMeta,
  getTerrainMeta,
  getThreatMeta,
  type DailyChallenge,
  type ResearchStreakSummary,
  type StampCalendarDay,
} from '../domain';
import type { SyncStateLabel } from './LineageStrip';
import './DailyExpeditionModal.css';

export interface DailyExpeditionModalProps {
  challenge: DailyChallenge;
  todayRecord: DailyProgressRecord | null;
  streaks: ResearchStreakSummary;
  calendar: readonly StampCalendarDay[];
  isExpeditionActive: boolean;
  isSignedIn?: boolean;
  syncState: SyncStateLabel;
  onStartExpedition: () => void;
  onClose: () => void;
}

const SYNC_COPY: Readonly<Record<SyncStateLabel, string>> = {
  local: 'Saved on device',
  syncing: 'Syncing…',
  synced: 'Synced to account',
  error: 'Saved on device · sync paused',
};

export function DailyExpeditionModal({
  challenge,
  todayRecord,
  streaks,
  calendar,
  isExpeditionActive,
  isSignedIn = false,
  syncState,
  onStartExpedition,
  onClose,
}: DailyExpeditionModalProps) {
  const [leaderboard, setLeaderboard] = useState<DailyLeaderboardEntry[]>([]);
  const [boardLoading, setBoardLoading] = useState(true);
  const [boardError, setBoardError] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const terrain = getTerrainMeta(challenge.ecosystem.terrain);
  const climate = getClimateMeta(challenge.ecosystem.climate);
  const threat = getThreatMeta(challenge.ecosystem.threat);
  const completedToday = todayRecord?.completedAt !== null && todayRecord?.completedAt !== undefined;

  useEffect(() => {
    let active = true;
    setBoardLoading(true);
    setBoardError(false);
    apiClient
      .getDailyLeaderboard(challenge.dateUtc)
      .then((res) => {
        if (!active) return;
        setLeaderboard(res.entries);
        setBoardLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setBoardError(true);
        setBoardLoading(false);
      });
    return () => {
      active = false;
    };
  }, [challenge.dateUtc]);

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

  const progressLabel = completedToday
    ? `Stamp Earned · Best ${todayRecord.bestFitness}`
    : todayRecord
      ? `Best ${todayRecord.bestFitness} / ${challenge.targetFitness}`
      : 'Not started yet';

  const startLabel = isExpeditionActive
    ? 'Restart Today’s Run'
    : completedToday
      ? 'Replay Expedition'
      : 'Start Daily Expedition';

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
        className="daily-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-expedition-title"
      >
        <header className="daily-header">
          <div>
            <span className="section-eyebrow">Daily Biome Shift · {challenge.dateUtc} UTC</span>
            <h2 id="daily-expedition-title" className="daily-title">
              Daily Expedition
            </h2>
          </div>
          <div className="daily-header-actions">
            <span className={`daily-sync-pill is-${syncState}`}>{SYNC_COPY[syncState]}</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-ghost daily-close-btn"
              aria-label="Close Daily Expedition"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </header>

        <section className="daily-challenge-card" aria-label="Today's expedition challenge">
          <div className="daily-challenge-top">
            <div>
              <span className="daily-biome-eyebrow">Target Biome</span>
              <h3 className="daily-biome-title">{challenge.title}</h3>
            </div>
            <span className={`daily-status-pill ${completedToday ? 'is-done' : ''}`}>
              {progressLabel}
            </span>
          </div>

          <p className="daily-briefing">{challenge.briefing}</p>

          <div className="daily-axis-row">
            <span className="phys-chip">{terrain.label}</span>
            <span className="phys-chip">{climate.label}</span>
            <span className="phys-chip">{threat.label}</span>
            <span className="score-pill">Goal {challenge.targetFitness}+</span>
            <span className="phys-chip">Par {challenge.maxGenerations} gens</span>
          </div>

          <button type="button" className="btn btn-primary daily-start-btn" onClick={onStartExpedition}>
            {startLabel}
          </button>
        </section>

        <section className="daily-streak-row" aria-label="Research streaks">
          <div className="daily-stat-tile">
            <span className="daily-stat-label">Current Streak</span>
            <strong className="daily-stat-val">
              {streaks.currentStreak} {streaks.currentStreak === 1 ? 'day' : 'days'}
            </strong>
          </div>
          <div className="daily-stat-tile">
            <span className="daily-stat-label">Longest Streak</span>
            <strong className="daily-stat-val">
              {streaks.longestStreak} {streaks.longestStreak === 1 ? 'day' : 'days'}
            </strong>
          </div>
          <div className="daily-stat-tile">
            <span className="daily-stat-label">Field Stamps</span>
            <strong className="daily-stat-val">{streaks.totalCompleted}</strong>
          </div>
        </section>

        <section className="daily-section" aria-label="14-day Field Stamp calendar">
          <h3 className="daily-section-title">14-Day Field Stamp Calendar</h3>
          <ol className="stamp-grid">
            {calendar.map((day) => (
              <li
                key={day.dateUtc}
                className={`stamp-cell ${day.completed ? 'is-stamped' : ''} ${
                  day.isToday ? 'is-today' : ''
                }`}
                title={`${day.dateUtc}${day.completed ? ' — Field Stamp earned' : ''}`}
              >
                <span className="stamp-weekday">{day.label}</span>
                <span className="stamp-badge" aria-hidden="true">
                  {day.completed ? '✓' : day.dayNum}
                </span>
                <span className="sr-only">
                  {day.dateUtc} {day.completed ? 'completed' : 'incomplete'}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="daily-section" aria-label="Today's expedition leaderboard">
          <h3 className="daily-section-title">Today’s Expedition Board</h3>
          {boardLoading ? (
            <p className="daily-empty">Loading today’s completed expeditions…</p>
          ) : boardError ? (
            <p className="daily-empty">
              Leaderboard unavailable right now — your progress is safely tracked on this device.
            </p>
          ) : leaderboard.length === 0 ? (
            <p className="daily-empty">
              {isSignedIn
                ? `No completed expeditions posted today yet. Hit ${challenge.targetFitness}+ fitness to claim the first stamp on the board!`
                : `No completed expeditions posted today yet. Sign in and hit ${challenge.targetFitness}+ fitness to claim the first stamp on the board!`}
            </p>
          ) : (
            <ol className="daily-board-list">
              {leaderboard.map((entry, idx) => (
                <li key={`${entry.username}-${entry.completedAt}`} className="daily-board-row">
                  <span className="daily-board-rank">#{idx + 1}</span>
                  <span className="daily-board-name">
                    <strong>{entry.displayName}</strong>{' '}
                    <span className="daily-board-handle">@{entry.username}</span>
                  </span>
                  <span className="score-pill">{entry.bestFitness}</span>
                  <span className="daily-board-gens">G{entry.generationsUsed}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
