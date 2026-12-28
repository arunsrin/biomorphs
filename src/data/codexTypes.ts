import type { CodexEntryId } from '../domain';

export interface CodexUnlockRecord {
  entryId: CodexEntryId;
  unlockedAt: number;
}

export interface CodexSnapshot {
  ownerUserId: string | null;
  unlocks: CodexUnlockRecord[];
}

export interface CodexListResponse {
  unlocks: CodexUnlockRecord[];
}

export interface CodexSyncResponse {
  mergedCount: number;
  unlocks: CodexUnlockRecord[];
}
