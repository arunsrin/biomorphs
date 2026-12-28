import type {
  CodexListResponse,
  CodexSyncResponse,
  CodexUnlockRecord,
} from './codexTypes';
import type {
  DailyLeaderboardResponse,
  DailyListResponse,
  DailyProgressRecord,
  DailySyncResponse,
} from './dailyTypes';
import type {
  LineageListResponse,
  LineageNode,
  LineageSyncResponse,
} from './lineageTypes';
import type {
  CreateSpecimenPayload,
  PublicSpecimen,
  SpecimenRecord,
  UpdateSpecimenPayload,
} from './specimenTypes';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  createdAt: number;
}

export interface HealthResponse {
  ok: boolean;
  service: 'biomorphs';
  db: 'connected' | 'error';
  r2: 'bound' | 'missing';
  timestamp: string;
}

export interface AuthResponse {
  user: AuthUser;
  recoveryCode?: string;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const { headers, ...rest } = init ?? {};
  const mergedHeaders = new Headers(headers);
  if (rest.body !== undefined && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: mergedHeaders,
  });

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export const apiClient = {
  health: () => requestJson<HealthResponse>('/api/health'),
  me: () => requestJson<{ user: AuthUser | null }>('/api/auth/me'),
  register: (payload: { username: string; password: string; displayName?: string }) =>
    requestJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
    requestJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),
  recover: (payload: { username: string; recoveryCode: string; newPassword: string }) =>
    requestJson<AuthResponse>('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLineage: (runId?: string) =>
    requestJson<LineageListResponse>(
      runId ? `/api/lineage?runId=${encodeURIComponent(runId)}` : '/api/lineage',
    ),
  syncLineage: (nodes: LineageNode[]) =>
    requestJson<LineageSyncResponse>('/api/lineage/sync', {
      method: 'POST',
      body: JSON.stringify({ nodes }),
    }),
  getCodex: () => requestJson<CodexListResponse>('/api/codex'),
  syncCodex: (unlocks: CodexUnlockRecord[]) =>
    requestJson<CodexSyncResponse>('/api/codex/sync', {
      method: 'POST',
      body: JSON.stringify({ unlocks }),
    }),
  getDaily: () => requestJson<DailyListResponse>('/api/daily'),
  syncDaily: (records: DailyProgressRecord[]) =>
    requestJson<DailySyncResponse>('/api/daily/sync', {
      method: 'POST',
      body: JSON.stringify({ records }),
    }),
  getDailyLeaderboard: (dateUtc?: string) =>
    requestJson<DailyLeaderboardResponse>(
      dateUtc
        ? `/api/daily/leaderboard?date=${encodeURIComponent(dateUtc)}`
        : '/api/daily/leaderboard',
    ),
  listSpecimens: () => requestJson<{ specimens: SpecimenRecord[] }>('/api/specimens'),
  createSpecimen: (payload: CreateSpecimenPayload) =>
    requestJson<{ specimen: SpecimenRecord }>('/api/specimens', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSpecimen: (id: string, payload: UpdateSpecimenPayload) =>
    requestJson<{ specimen: SpecimenRecord }>(`/api/specimens/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteSpecimen: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/specimens/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  uploadSpecimenSnapshot: async (id: string, pngBlob: Blob): Promise<{ specimen: SpecimenRecord }> => {
    const response = await fetch(`/api/specimens/${encodeURIComponent(id)}/snapshot`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'image/png' },
      body: pngBlob,
    });
    const data = (await response.json().catch(() => ({}))) as {
      specimen?: SpecimenRecord;
      error?: string;
    };
    if (!response.ok || !data.specimen) {
      throw new Error(data.error || `Snapshot upload failed (${response.status})`);
    }
    return { specimen: data.specimen };
  },
  getPublicSpecimen: (slug: string) =>
    requestJson<{ specimen: PublicSpecimen }>(`/api/share/${encodeURIComponent(slug)}`),
};
