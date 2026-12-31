export interface Env {
  ASSETS: Fetcher;
  biomorphs_db: D1Database;
  biomorphs_assets: R2Bucket;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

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
