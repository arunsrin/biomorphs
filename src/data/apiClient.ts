import type {
  LineageListResponse,
  LineageNode,
  LineageSyncResponse,
} from './lineageTypes';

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
};
