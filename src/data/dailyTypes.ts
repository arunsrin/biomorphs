export interface DailyProgressRecord {
  dateUtc: string;
  biomeSeed: string;
  bestFitness: number;
  generationsUsed: number;
  completedAt: number | null;
}

export interface DailySnapshot {
  ownerUserId: string | null;
  records: DailyProgressRecord[];
}

export interface DailyLeaderboardEntry {
  username: string;
  displayName: string;
  bestFitness: number;
  generationsUsed: number;
  completedAt: number;
}

export interface DailyListResponse {
  records: DailyProgressRecord[];
}

export interface DailySyncResponse {
  mergedCount: number;
  records: DailyProgressRecord[];
}

export interface DailyLeaderboardResponse {
  dateUtc: string;
  entries: DailyLeaderboardEntry[];
}
