import type { AuthIdentityRecord, AuthProvidersResponse } from '../src/data/specimenTypes';
import { bytesToHex, constantTimeEqual, isValidUsername } from './auth';
import type { Env } from './types';

export const OAUTH_STATE_COOKIE_NAME = 'biomorphs_oauth_state';
export const OAUTH_STATE_TTL_SECONDS = 600; // 10 minutes

const textEncoder = new TextEncoder();

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  mode: 'login' | 'link';
  linkUserId?: string;
  linkSessionHash?: string;
}

export interface AuthIdentityRow {
  id: string;
  provider: string;
  created_at: number;
}

export function getAuthProviders(
  env: Pick<Env, 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>,
): AuthProvidersResponse {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  return {
    local: true,
    google: clientId.length > 0 && clientSecret.length > 0,
  };
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(raw: string): string | null {
  try {
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    return atob(padded + '='.repeat(padLen));
  } catch {
    return null;
  }
}

export async function generatePkcePair(): Promise<{ codeVerifier: string; codeChallenge: string }> {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
  const codeVerifier = base64UrlEncode(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(codeVerifier));
  const codeChallenge = base64UrlEncode(new Uint8Array(digest));
  return { codeVerifier, codeChallenge };
}

export function generateOAuthState(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

export function buildOAuthStateCookie(payload: OAuthStatePayload, requestUrl: string): string {
  const isHttps = requestUrl.startsWith('https://');
  const encoded = base64UrlEncode(textEncoder.encode(JSON.stringify(payload)));
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=${encoded}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth/google',
    `Max-Age=${OAUTH_STATE_TTL_SECONDS}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function clearOAuthStateCookie(requestUrl: string): string {
  const isHttps = requestUrl.startsWith('https://');
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth/google',
    'Max-Age=0',
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function parseOAuthStateCookie(cookieHeader: string | undefined): OAuthStatePayload | null {
  if (!cookieHeader) return null;
  let rawValue: string | null = null;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${OAUTH_STATE_COOKIE_NAME}=`)) {
      rawValue = trimmed.slice(OAUTH_STATE_COOKIE_NAME.length + 1);
      break;
    }
  }
  if (!rawValue) return null;
  const decoded = base64UrlDecode(rawValue);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Partial<OAuthStatePayload>;
    if (
      typeof parsed.state !== 'string' ||
      !/^[0-9a-f]{32}$/.test(parsed.state) ||
      typeof parsed.codeVerifier !== 'string' ||
      parsed.codeVerifier.length < 32 ||
      (parsed.mode !== 'login' && parsed.mode !== 'link')
    ) {
      return null;
    }
    if (
      parsed.mode === 'link' &&
      (typeof parsed.linkUserId !== 'string' ||
        typeof parsed.linkSessionHash !== 'string' ||
        !/^[0-9a-f]{64}$/.test(parsed.linkSessionHash))
    ) {
      return null;
    }
    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      mode: parsed.mode,
      linkUserId: parsed.linkUserId,
      linkSessionHash: parsed.linkSessionHash,
    };
  } catch {
    return null;
  }
}

export function verifyOAuthStateMatch(cookieState: string, queryState: string): boolean {
  if (!cookieState || !queryState) return false;
  return constantTimeEqual(cookieState, queryState);
}

export function sanitizeExternalUsername(seed: string, fallbackSuffix: string): string {
  const base = seed
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 18);
  const suffix = fallbackSuffix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || '1000';
  const candidate = base.length >= 3 ? `${base}` : `explorer_${suffix}`;
  if (isValidUsername(candidate)) return candidate;
  return `explorer_${suffix}`.slice(0, 24);
}

export interface GoogleUserInfo {
  sub: string;
  emailVerified: boolean;
  name: string;
  email: string;
}

export function parseGoogleUserInfo(raw: unknown): GoogleUserInfo | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const sub = typeof obj.sub === 'string' ? obj.sub.trim() : '';
  if (!sub || sub.length > 255) return null;
  const emailVerified = obj.email_verified === true;
  const email = typeof obj.email === 'string' ? obj.email.trim() : '';
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  return {
    sub,
    emailVerified,
    email,
    name: Array.from(name || email.split('@')[0] || 'Explorer').slice(0, 40).join(''),
  };
}

export async function listUserIdentities(
  db: D1Database,
  userId: string,
): Promise<AuthIdentityRecord[]> {
  const res = await db
    .prepare(
      `SELECT id, provider, created_at
       FROM auth_identities
       WHERE user_id = ?
       ORDER BY created_at ASC`,
    )
    .bind(userId)
    .all<AuthIdentityRow>();

  return (res.results ?? []).map((row) => ({
    id: row.id,
    provider: row.provider,
    createdAt: row.created_at,
  }));
}

export async function unlinkUserIdentity(
  db: D1Database,
  userId: string,
  identityId: string,
): Promise<'deleted' | 'not-found' | 'last-identity'> {
  const existing = await db
    .prepare('SELECT id FROM auth_identities WHERE id = ? AND user_id = ?')
    .bind(identityId, userId)
    .first<{ id: string }>();

  if (!existing) return 'not-found';

  const delRes = await db
    .prepare(
      `DELETE FROM auth_identities
       WHERE id = ? AND user_id = ?
         AND (SELECT COUNT(*) FROM auth_identities WHERE user_id = ?) > 1`,
    )
    .bind(identityId, userId, userId)
    .run();

  if (!delRes.meta.changes) {
    return 'last-identity';
  }
  return 'deleted';
}
