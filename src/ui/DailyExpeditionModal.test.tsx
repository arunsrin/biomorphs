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

  it('tailors empty board copy for signed-in users, handles leaderboard errors, traps focus, and restores focus', async () => {
    vi.spyOn(apiClient, 'getDailyLeaderboard').mockResolvedValueOnce({
      dateUtc: '2026-12-28',
      entries: [],
    });

    const opener = document.createElement('button');
    opener.textContent = 'Open Daily';
    document.body.appendChild(opener);
    opener.focus();

    const challenge = getDailyChallenge('2026-12-28');
    const { unmount } = render(
      <DailyExpeditionModal
        challenge={challenge}
        todayRecord={null}
        streaks={computeResearchStreaks([], challenge.dateUtc)}
        calendar={buildStampCalendar([], challenge.dateUtc, 14)}
        isExpeditionActive={false}
        isSignedIn
        syncState="synced"
        onStartExpedition={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Hit \d+\+ fitness to claim the first stamp/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Sign in and hit/i)).not.toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /Close Daily Expedition/i });
    const startBtn = screen.getByRole('button', { name: /Start Daily Expedition/i });
    expect(document.activeElement).toBe(closeBtn);

    // Stray focus outside modal is pulled back inside on Tab
    opener.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from first wraps to last; Tab from last wraps to first
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(startBtn);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();

    vi.spyOn(apiClient, 'getDailyLeaderboard').mockRejectedValueOnce(new Error('offline'));
    render(
      <DailyExpeditionModal
        challenge={challenge}
        todayRecord={null}
        streaks={computeResearchStreaks([], challenge.dateUtc)}
        calendar={buildStampCalendar([], challenge.dateUtc, 14)}
        isExpeditionActive={false}
        syncState="error"
        onStartExpedition={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Leaderboard unavailable right now/i)).toBeInTheDocument();
    });
  });
});
