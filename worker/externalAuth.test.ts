import { describe, expect, it } from 'vitest';
import {
  buildOAuthStateCookie,
  generateOAuthState,
  generatePkcePair,
  getAuthProviders,
  OAUTH_STATE_COOKIE_NAME,
  parseGoogleUserInfo,
  parseOAuthStateCookie,
  sanitizeExternalUsername,
  unlinkUserIdentity,
  verifyOAuthStateMatch,
} from './externalAuth';

describe('worker/externalAuth', () => {
  it('reports Google provider availability only when both secrets are present', () => {
    expect(getAuthProviders({})).toEqual({ local: true, google: false });
    expect(getAuthProviders({ GOOGLE_CLIENT_ID: 'id-only' })).toEqual({
      local: true,
      google: false,
    });
    expect(
      getAuthProviders({ GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csec' }),
    ).toEqual({ local: true, google: true });
  });

  it('generates PKCE S256 pairs and round-trips OAuth state cookies', async () => {
    const { codeVerifier, codeChallenge } = await generatePkcePair();
    expect(codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(codeChallenge.length).toBeGreaterThanOrEqual(43);
    expect(codeChallenge).not.toBe(codeVerifier);

    const state = generateOAuthState();
    const cookie = buildOAuthStateCookie(
      { state, codeVerifier, mode: 'login' },
      'https://biomorphs.arunsr.in/api/auth/google/start',
    );
    expect(cookie).toContain(`${OAUTH_STATE_COOKIE_NAME}=`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('Path=/api/auth/google');

    const pair = cookie.split(';', 1)[0]!;
    const parsed = parseOAuthStateCookie(`other=1; ${pair}`);
    expect(parsed).toEqual({
      state,
      codeVerifier,
      mode: 'login',
      linkUserId: undefined,
      linkSessionHash: undefined,
    });
    expect(verifyOAuthStateMatch(state, state)).toBe(true);
    expect(verifyOAuthStateMatch(state, '0'.repeat(32))).toBe(false);

    // Link mode requires valid userId and 64-hex sessionHash.
    const badLink = buildOAuthStateCookie(
      { state, codeVerifier, mode: 'link', linkUserId: 'u1', linkSessionHash: 'bad' },
      'https://biomorphs.arunsr.in/api/auth/google/start',
    );
    expect(parseOAuthStateCookie(badLink.split(';', 1)[0])).toBeNull();
  });

  it('sanitizes external usernames and validates Google userinfo', () => {
    expect(sanitizeExternalUsername('Charles.Darwin@gmail.com', 'ab12cd')).toBe('charles_darwin');
    expect(sanitizeExternalUsername('a@b.com', 'xyz99')).toBe('explorer_xyz99');

    expect(parseGoogleUserInfo(null)).toBeNull();
    expect(
      parseGoogleUserInfo({
        sub: 'google-123',
        email_verified: true,
        email: 'darwin@example.com',
        name: 'Charles Darwin',
      }),
    ).toEqual({
      sub: 'google-123',
      emailVerified: true,
      email: 'darwin@example.com',
      name: 'Charles Darwin',
    });
  });

  it('atomically prevents unlinking a user’s last remaining auth identity', async () => {
    let deleteAttempted = false;
    const makeDb = (exists: boolean, deletedChanges: number) =>
      ({
        prepare(sql: string) {
          return {
            bind() {
              return {
                first: async () => (exists ? { id: 'id-1' } : null),
                run: async () => {
                  if (sql.includes('DELETE FROM auth_identities')) {
                    deleteAttempted = true;
                  }
                  return { meta: { changes: deletedChanges } };
                },
              };
            },
          };
        },
      }) as unknown as D1Database;

    expect(await unlinkUserIdentity(makeDb(false, 0), 'u1', 'missing')).toBe('not-found');
    expect(await unlinkUserIdentity(makeDb(true, 0), 'u1', 'id-1')).toBe('last-identity');
    expect(deleteAttempted).toBe(true);
    expect(await unlinkUserIdentity(makeDb(true, 1), 'u1', 'id-1')).toBe('deleted');
  });
});
