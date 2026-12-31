// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../src/domain';
import { SESSION_COOKIE_NAME, sha256Hex } from './auth';
import { buildOAuthStateCookie, generateOAuthState, generatePkcePair, OAUTH_STATE_COOKIE_NAME } from './externalAuth';
import app from './index';
import type { Env } from './types';

interface UserRec {
  id: string;
  username: string;
  display_name: string;
  created_at: number;
  updated_at: number;
}

interface IdentityRec {
  id: string;
  user_id: string;
  provider: string;
  provider_subject: string;
  password_hash: string | null;
  password_salt: string | null;
  password_iterations: number | null;
  created_at: number;
}

interface SessionRec {
  token_hash: string;
  user_id: string;
  created_at: number;
  expires_at: number;
}

function createMockEnv(overrides: Partial<Env> = {}) {
  const users: UserRec[] = [];
  const identities: IdentityRec[] = [];
  const sessions: SessionRec[] = [];
  const genome = createGenesisGenome(createSeededRng(17));
  const publicSpecimenRow = {
    id: 'sp-pub',
    user_id: 'u-alice',
    name: 'Public Star',
    genome_json: JSON.stringify(genome),
    schema_version: 1,
    generation: 8,
    fitness: 88,
    biome_json: JSON.stringify({
      terrain: 'murky-swamp',
      climate: 'oxygen-surge',
      threat: 'apex-stalkers',
    }),
    parent_specimen_id: null,
    share_slug: 'publicstar1',
    is_public: 1,
    snapshot_r2_key: null,
    created_at: 2000,
    updated_at: 2000,
    creator_username: 'alice',
    creator_display_name: 'Alice',
  };

  const db = {
    prepare(sql: string) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (params: unknown[]) => ({
        first: async () => {
          if (normalized.includes('FROM sessions s JOIN users u')) {
            const hash = String(params[0]);
            const now = Number(params[1]);
            const sess = sessions.find((s) => s.token_hash === hash && s.expires_at > now);
            const user = sess ? users.find((u) => u.id === sess.user_id) : null;
            return user ?? null;
          }
          if (normalized.startsWith('SELECT COUNT(*) AS count FROM specimens')) {
            return { count: 1 };
          }
          if (normalized === 'SELECT id FROM auth_identities WHERE id = ? AND user_id = ?') {
            const found = identities.find((i) => i.id === params[0] && i.user_id === params[1]);
            return found ? { id: found.id } : null;
          }
          if (
            normalized.startsWith(
              "SELECT id, user_id FROM auth_identities WHERE provider = 'google' AND provider_subject = ?",
            )
          ) {
            const found = identities.find(
              (i) => i.provider === 'google' && i.provider_subject === params[0],
            );
            return found ? { id: found.id, user_id: found.user_id } : null;
          }
          if (
            normalized.startsWith(
              "SELECT user_id FROM auth_identities WHERE provider = 'google' AND provider_subject = ?",
            )
          ) {
            const found = identities.find(
              (i) => i.provider === 'google' && i.provider_subject === params[0],
            );
            return found ? { user_id: found.user_id } : null;
          }
          return null;
        },
        all: async () => {
          if (normalized.includes('FROM specimens s JOIN users u')) {
            return { results: [publicSpecimenRow] };
          }
          if (normalized.startsWith('SELECT id, provider, created_at FROM auth_identities')) {
            return {
              results: identities
                .filter((i) => i.user_id === params[0])
                .map(({ id, provider, created_at }) => ({ id, provider, created_at })),
            };
          }
          return { results: [] };
        },
        run: async () => {
          if (normalized.startsWith('DELETE FROM auth_identities')) {
            const [id, userId] = params as [string, string];
            const count = identities.filter((i) => i.user_id === userId).length;
            if (count <= 1) return { meta: { changes: 0 } };
            const idx = identities.findIndex((i) => i.id === id && i.user_id === userId);
            if (idx === -1) return { meta: { changes: 0 } };
            identities.splice(idx, 1);
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith('INSERT INTO sessions')) {
            const [token_hash, user_id, created_at, expires_at] = params as [
              string,
              string,
              number,
              number,
            ];
            sessions.push({ token_hash, user_id, created_at, expires_at });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith('INSERT INTO users')) {
            const [id, username, display_name, created_at, updated_at] = params as [
              string,
              string,
              string,
              number,
              number,
            ];
            if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
              throw new Error('UNIQUE constraint failed: users.username');
            }
            users.push({ id, username, display_name, created_at, updated_at });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith('INSERT INTO auth_identities')) {
            const [id, user_id, provider_subject, created_at] = params as [
              string,
              string,
              string,
              number,
            ];
            const provider = 'google';
            if (
              identities.some(
                (i) => i.provider === provider && i.provider_subject === provider_subject,
              )
            ) {
              throw new Error('UNIQUE constraint failed: auth_identities.provider');
            }
            identities.push({
              id,
              user_id,
              provider,
              provider_subject,
              password_hash: null,
              password_salt: null,
              password_iterations: null,
              created_at,
            });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      });
      return {
        ...makeRunner([]),
        bind: (...params: unknown[]) => makeRunner(params),
      };
    },
    batch: async (stmts: { run: () => Promise<unknown> }[]) => {
      const userSnap = [...users];
      const idSnap = [...identities];
      try {
        for (const s of stmts) await s.run();
      } catch (err) {
        users.splice(0, users.length, ...userSnap);
        identities.splice(0, identities.length, ...idSnap);
        throw err;
      }
      return [];
    },
  } as unknown as D1Database;

  const env: Env = {
    ASSETS: { fetch: async () => new Response('ok') } as unknown as Fetcher,
    biomorphs_db: db,
    biomorphs_assets: {} as unknown as R2Bucket,
    ...overrides,
  };

  return { env, users, identities, sessions };
}

describe('Gallery & External Auth routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serves GET /api/gallery with cache headers, nextOffset, and public specimens', async () => {
    const { env } = createMockEnv();
    const res = await app.request(
      'https://biomorphs.arunsr.in/api/gallery?sort=fitness&terrain=murky-swamp&limit=12',
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=15');
    const body = (await res.json()) as {
      specimens: { shareSlug: string }[];
      total: number;
      hasMore: boolean;
      nextOffset: number;
    };
    expect(body.specimens).toHaveLength(1);
    expect(body.specimens[0]?.shareSlug).toBe('publicstar1');
    expect(body.total).toBe(1);
    expect(body.hasMore).toBe(false);
    expect(body.nextOffset).toBe(1);
  });

  it('serves GET /api/auth/providers without leaking secrets and gates unconfigured Google OAuth with 501', async () => {
    const { env: unconfigured } = createMockEnv();
    const provOff = await app.request('https://biomorphs.arunsr.in/api/auth/providers', undefined, unconfigured);
    expect(provOff.status).toBe(200);
    expect(await provOff.json()).toEqual({ local: true, google: false });

    const startOff = await app.request('https://biomorphs.arunsr.in/api/auth/google/start', undefined, unconfigured);
    expect(startOff.status).toBe(501);
    const cbOff = await app.request('https://biomorphs.arunsr.in/api/auth/google/callback', undefined, unconfigured);
    expect(cbOff.status).toBe(501);

    const { env: configured } = createMockEnv({
      GOOGLE_CLIENT_ID: 'super-secret-id',
      GOOGLE_CLIENT_SECRET: 'super-secret-value',
    });
    const provOn = await app.request('https://biomorphs.arunsr.in/api/auth/providers', undefined, configured);
    const text = await provOn.text();
    expect(JSON.parse(text)).toEqual({ local: true, google: true });
    expect(text).not.toContain('super-secret');
  });

  it('protects /api/auth/identities and atomically blocks deleting the last identity', async () => {
    const { env, users, identities, sessions } = createMockEnv();
    expect(
      (await app.request('https://biomorphs.arunsr.in/api/auth/identities', undefined, env)).status,
    ).toBe(401);

    const rawToken = 'a'.repeat(64);
    const tokenHash = await sha256Hex(rawToken);
    users.push({ id: 'u1', username: 'alice', display_name: 'Alice', created_at: 1, updated_at: 1 });
    identities.push(
      {
        id: 'id-local',
        user_id: 'u1',
        provider: 'local',
        provider_subject: 'alice',
        password_hash: 'h',
        password_salt: 's',
        password_iterations: 100000,
        created_at: 1,
      },
      {
        id: 'id-google',
        user_id: 'u1',
        provider: 'google',
        provider_subject: 'g-1',
        password_hash: null,
        password_salt: null,
        password_iterations: null,
        created_at: 2,
      },
    );
    sessions.push({
      token_hash: tokenHash,
      user_id: 'u1',
      created_at: Date.now(),
      expires_at: Date.now() + 60_000,
    });

    const cookie = `${SESSION_COOKIE_NAME}=${rawToken}`;
    const listRes = await app.request(
      'https://biomorphs.arunsr.in/api/auth/identities',
      { headers: { cookie } },
      env,
    );
    expect(listRes.status).toBe(200);
    expect(((await listRes.json()) as { identities: { id: string }[] }).identities).toHaveLength(2);

    // Deleting one secondary identity succeeds.
    const delOne = await app.request(
      'https://biomorphs.arunsr.in/api/auth/identities/id-google',
      { method: 'DELETE', headers: { cookie } },
      env,
    );
    expect(delOne.status).toBe(200);

    // Deleting the last remaining identity returns 409.
    const delLast = await app.request(
      'https://biomorphs.arunsr.in/api/auth/identities/id-local',
      { method: 'DELETE', headers: { cookie } },
      env,
    );
    expect(delLast.status).toBe(409);
  });

  it('handles Google OAuth link auth gate, state mismatch cookie clear, unverified email, link session mismatch, and username collision isolation', async () => {
    const { env, users, identities, sessions } = createMockEnv({
      GOOGLE_CLIENT_ID: 'cid',
      GOOGLE_CLIENT_SECRET: 'csec',
    });

    // link mode without session -> 401
    const linkNoAuth = await app.request(
      'https://biomorphs.arunsr.in/api/auth/google/start?mode=link',
      undefined,
      env,
    );
    expect(linkNoAuth.status).toBe(401);

    // Callback with mismatched state clears oauth state cookie and redirects with error.
    const state = generateOAuthState();
    const { codeVerifier } = await generatePkcePair();
    const stateCookie = buildOAuthStateCookie(
      { state, codeVerifier, mode: 'login' },
      'https://biomorphs.arunsr.in/api/auth/google/start',
    ).split(';', 1)[0]!;

    const badState = await app.request(
      'https://biomorphs.arunsr.in/api/auth/google/callback?code=abc&state=wrong',
      { headers: { cookie: stateCookie } },
      env,
    );
    expect(badState.status).toBe(302);
    expect(badState.headers.get('location')).toBe('/?auth_error=oauth_state_invalid');
    expect(badState.headers.get('set-cookie')).toContain(`${OAUTH_STATE_COOKIE_NAME}=;`);

    // Unverified email rejected.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'tok-1' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ sub: 'g-unv', email_verified: false, email: 'a@b.com', name: 'Alice' }),
          { status: 200 },
        );
      }),
    );
    const unverifiedRes = await app.request(
      `https://biomorphs.arunsr.in/api/auth/google/callback?code=abc&state=${state}`,
      { headers: { cookie: stateCookie } },
      env,
    );
    expect(unverifiedRes.status).toBe(302);
    expect(unverifiedRes.headers.get('location')).toBe('/?auth_error=oauth_email_unverified');

    // Link mode session mismatch rejected.
    const linkCookie = buildOAuthStateCookie(
      {
        state,
        codeVerifier,
        mode: 'link',
        linkUserId: 'u-other',
        linkSessionHash: 'f'.repeat(64),
      },
      'https://biomorphs.arunsr.in/api/auth/google/start',
    ).split(';', 1)[0]!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'tok-2' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ sub: 'g-ok', email_verified: true, email: 'alice@example.com', name: 'Alice' }),
          { status: 200 },
        );
      }),
    );
    const linkMismatch = await app.request(
      `https://biomorphs.arunsr.in/api/auth/google/callback?code=abc&state=${state}`,
      { headers: { cookie: linkCookie } },
      env,
    );
    expect(linkMismatch.status).toBe(302);
    expect(linkMismatch.headers.get('location')).toBe('/?auth_error=oauth_link_session_invalid');

    // Existing local username collision creates a SEPARATE account (never auto-merges).
    users.push({ id: 'u-local', username: 'alice', display_name: 'Alice', created_at: 1, updated_at: 1 });
    const collisionRes = await app.request(
      `https://biomorphs.arunsr.in/api/auth/google/callback?code=abc&state=${state}`,
      { headers: { cookie: stateCookie } },
      env,
    );
    expect(collisionRes.status).toBe(302);
    expect(collisionRes.headers.get('location')).toBe('/');
    expect(users).toHaveLength(2);
    expect(identities).toHaveLength(1);
    expect(identities[0]?.user_id).not.toBe('u-local');
    expect(identities[0]?.provider).toBe('google');
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.user_id).toBe(identities[0]?.user_id);
  });
});
