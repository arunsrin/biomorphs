import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../data/apiClient';
import { buildStampCalendar, computeResearchStreaks, getDailyChallenge } from '../domain';
import { DailyExpeditionModal } from './DailyExpeditionModal';

describe('DailyExpeditionModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders challenge briefing, streaks, 14-day stamp calendar, leaderboard entries, and handles start/close', async () => {
    vi.spyOn(apiClient, 'getDailyLeaderboard').mockResolvedValue({
      dateUtc: '2026-12-28',
      entries: [
        {
          username: 'wallace',
          displayName: 'Alfred',
          bestFitness: 94,
          generationsUsed: 7,
          completedAt: 1700000000000,
        },
      ],
    });

    const challenge = getDailyChallenge('2026-12-28');
    const completedDates = ['2026-12-27', '2026-12-28'];
    const onStart = vi.fn();
    const onClose = vi.fn();

    render(
      <DailyExpeditionModal
        challenge={challenge}
        todayRecord={{
          dateUtc: challenge.dateUtc,
          biomeSeed: challenge.biomeSeed,
          bestFitness: 91,
          generationsUsed: 9,
          completedAt: 1700000000000,
        }}
        streaks={computeResearchStreaks(completedDates, challenge.dateUtc)}
        calendar={buildStampCalendar(completedDates, challenge.dateUtc, 14)}
        isExpeditionActive={false}
        syncState="synced"
        onStartExpedition={onStart}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Stamp Earned · Best 91/i)).toBeInTheDocument();
    expect(document.querySelectorAll('.stamp-cell')).toHaveLength(14);
    expect(document.querySelectorAll('.stamp-cell.is-stamped')).toHaveLength(2);

    await waitFor(() => {
      expect(screen.getByText('Alfred')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Replay Expedition/i }));
    expect(onStart).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
