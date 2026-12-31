import { Hono, type Context } from 'hono';
import { calculateFitness, getUtcDateKey, isValidUtcDateKey } from '../src/domain';
import {
  buildSessionCookie,
  clearSessionCookie,
  generateRecoveryCode,
  generateSessionToken,
  hashPassword,
  isValidUsername,
  normalizeRecoveryCode,
  normalizeUsername,
  parseSessionCookie,
  PBKDF2_ITERATIONS,
  SESSION_TTL_MS,
  sha256Hex,
  validateDisplayName,
  validatePassword,
  verifyPassword,
} from './auth';
import { listUserCodexUnlocks, parseIncomingCodexUnlocks } from './codex';
import {
  listDailyLeaderboard,
  listUserDailyRecords,
  parseIncomingDailyRecords,
} from './daily';
import {
  buildOAuthStateCookie,
  clearOAuthStateCookie,
  generateOAuthState,
  generatePkcePair,
  getAuthProviders,
  listUserIdentities,
  parseGoogleUserInfo,
  parseOAuthStateCookie,
  sanitizeExternalUsername,
  unlinkUserIdentity,
  verifyOAuthStateMatch,
} from './externalAuth';
import { listPublicGallerySpecimens, parseGalleryParams } from './gallery';
import { listUserLineageNodes, parseIncomingLineageNodes } from './lineage';
import {
  buildPublicShareMeta,
  generateShareSlug,
  injectOpenGraphTags,
  isValidPngBytes,
  MAX_SNAPSHOT_BYTES,
  parseBiomeConfig,
  parseGenomePayload,
  rowToPublicSpecimen,
  rowToSpecimenRecord,
  SLUG_REGEX,
  validateSpecimenName,
  type PublicSpecimenRow,
  type SpecimenRow,
} from './specimens';
import type { AuthUser, Env, HealthResponse } from './types';

const app = new Hono<{ Bindings: Env }>();

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// Fixed dummy credentials for timing parity when a username does not exist.
const DUMMY_SALT_HEX = '00112233445566778899aabbccddeeff';
const DUMMY_HASH_HEX = '0'.repeat(64);

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  created_at: number;
}

interface LoginRow extends UserRow {
  identity_id: string;
  password_hash: string | null;
  password_salt: string | null;
  password_iterations: number | null;
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

async function readJsonObject(
  c: Context<{ Bindings: Env }>,
): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await c.req.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readStringField(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  return typeof value === 'string' ? value : null;
}

function readOptionalStringField(
  obj: Record<string, unknown>,
  key: string,
): { ok: true; value: string | undefined } | { ok: false } {
  const value = obj[key];
  if (value === undefined || value === null) {
    return { ok: true, value: undefined };
  }
  if (typeof value !== 'string') {
    return { ok: false };
  }
  return { ok: true, value };
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

async function getAuthenticatedUser(
  db: D1Database,
  cookieHeader: string | undefined,
): Promise<AuthUser | null> {
  const rawToken = parseSessionCookie(cookieHeader);
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();

  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(tokenHash, now)
    .first<UserRow>();

  return row ? toAuthUser(row) : null;
}

async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(tokenHash, userId, now, now + SESSION_TTL_MS)
    .run();

  return token;
}

app.onError((err, c) => {
  console.error('Unhandled worker error:', err);
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Internal server error.' }, 500);
  }
  return c.text('Internal server error.', 500);
});

// Defense-in-depth CSRF check for state-changing API requests.
app.use('/api/*', async (c, next) => {
  if (MUTATING_METHODS.has(c.req.method)) {
    const fetchSite = c.req.header('sec-fetch-site');
    if (fetchSite === 'cross-site') {
      return c.json({ error: 'Cross-origin request denied.' }, 403);
    }
    const origin = c.req.header('origin');
    if (origin) {
      const requestOrigin = new URL(c.req.url).origin;
      if (origin !== requestOrigin) {
        return c.json({ error: 'Cross-origin request denied.' }, 403);
      }
    }
  }
  await next();
});

app.get('/api/health', async (c) => {
  let dbStatus: HealthResponse['db'] = 'error';
  try {
    await c.env.biomorphs_db.prepare('SELECT 1 AS ok').first();
    dbStatus = 'connected';
  } catch {
    dbStatus = 'error';
  }

  const r2Status: HealthResponse['r2'] = c.env.biomorphs_assets ? 'bound' : 'missing';
  const body: HealthResponse = {
    ok: dbStatus === 'connected' && r2Status === 'bound',
    service: 'biomorphs',
    db: dbStatus,
    r2: r2Status,
    timestamp: new Date().toISOString(),
  };

  return c.json(body, body.ok ? 200 : 503);
});

app.get('/api/auth/me', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  return c.json({ user });
});

app.post('/api/auth/register', async (c) => {
  const payload = await readJsonObject(c);
  if (!payload) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawUsername = readStringField(payload, 'username');
  const rawPassword = readStringField(payload, 'password');
  const displayField = readOptionalStringField(payload, 'displayName');
  if (rawUsername === null || rawPassword === null || !displayField.ok) {
    return c.json({ error: 'Username, password, and display name must be strings.' }, 400);
  }

  const username = normalizeUsername(rawUsername);
  if (!isValidUsername(username)) {
    return c.json(
      { error: 'Username must be 3–24 characters using letters, numbers, _ or -.' },
      400,
    );
  }

  const passwordError = validatePassword(rawPassword);
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  const displayName = validateDisplayName(displayField.value, username);
  const existing = await c.env.biomorphs_db
    .prepare('SELECT id FROM users WHERE username = ?')
    .bind(username)
    .first<{ id: string }>();

  if (existing) {
    return c.json({ error: 'That username is already taken.' }, 409);
  }

  const now = Date.now();
  const userId = crypto.randomUUID();
  const identityId = crypto.randomUUID();
  const recoveryId = crypto.randomUUID();
  const recoveryCode = generateRecoveryCode();
  const recoveryHash = await sha256Hex(normalizeRecoveryCode(recoveryCode));
  const { hash, salt, iterations } = await hashPassword(rawPassword);

  try {
    await c.env.biomorphs_db.batch([
      c.env.biomorphs_db
        .prepare(
          `INSERT INTO users (id, username, display_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(userId, username, displayName, now, now),
      c.env.biomorphs_db
        .prepare(
          `INSERT INTO auth_identities
           (id, user_id, provider, provider_subject, password_hash, password_salt, password_iterations, created_at)
           VALUES (?, ?, 'local', ?, ?, ?, ?, ?)`,
        )
        .bind(identityId, userId, username, hash, salt, iterations, now),
      c.env.biomorphs_db
        .prepare(
          `INSERT INTO recovery_codes (id, user_id, code_hash, used_at, created_at)
           VALUES (?, ?, ?, NULL, ?)`,
        )
        .bind(recoveryId, userId, recoveryHash, now),
      c.env.biomorphs_db
        .prepare(
          `INSERT INTO user_settings (user_id, settings_json, updated_at)
           VALUES (?, '{}', ?)`,
        )
        .bind(userId, now),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return c.json({ error: 'That username is already taken.' }, 409);
    }
    throw err;
  }

  const token = await createSession(c.env.biomorphs_db, userId);
  c.header('Set-Cookie', buildSessionCookie(token, c.req.url));

  return c.json(
    {
      user: { id: userId, username, displayName, createdAt: now } satisfies AuthUser,
      recoveryCode,
    },
    201,
  );
});

app.post('/api/auth/login', async (c) => {
  const payload = await readJsonObject(c);
  if (!payload) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawUsername = readStringField(payload, 'username');
  const password = readStringField(payload, 'password');
  if (rawUsername === null || password === null) {
    return c.json({ error: 'Username and password must be strings.' }, 400);
  }

  const username = normalizeUsername(rawUsername);
  if (!username || !password) {
    return c.json({ error: 'Username and password are required.' }, 400);
  }

  const row = await c.env.biomorphs_db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.created_at,
              a.id AS identity_id, a.password_hash, a.password_salt, a.password_iterations
       FROM users u
       JOIN auth_identities a ON a.user_id = u.id AND a.provider = 'local'
       WHERE u.username = ?`,
    )
    .bind(username)
    .first<LoginRow>();

  if (!row || !row.password_hash || !row.password_salt || !row.password_iterations) {
    // Perform dummy PBKDF2 work to reduce username-enumeration timing differences.
    await verifyPassword(password, DUMMY_HASH_HEX, DUMMY_SALT_HEX, PBKDF2_ITERATIONS);
    return c.json({ error: 'Invalid username or password.' }, 401);
  }

  const valid = await verifyPassword(
    password,
    row.password_hash,
    row.password_salt,
    row.password_iterations,
  );
  if (!valid) {
    return c.json({ error: 'Invalid username or password.' }, 401);
  }

  const token = await createSession(c.env.biomorphs_db, row.id);
  c.header('Set-Cookie', buildSessionCookie(token, c.req.url));

  return c.json({ user: toAuthUser(row) });
});

app.post('/api/auth/logout', async (c) => {
  const rawToken = parseSessionCookie(c.req.header('cookie'));
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    await c.env.biomorphs_db
      .prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
  }

  c.header('Set-Cookie', clearSessionCookie(c.req.url));
  return c.json({ ok: true });
});

app.post('/api/auth/recover', async (c) => {
  const payload = await readJsonObject(c);
  if (!payload) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawUsername = readStringField(payload, 'username');
  const rawCode = readStringField(payload, 'recoveryCode');
  const newPassword = readStringField(payload, 'newPassword');
  if (rawUsername === null || rawCode === null || newPassword === null) {
    return c.json({ error: 'Username, recovery code, and new password must be strings.' }, 400);
  }

  const username = normalizeUsername(rawUsername);
  const recoveryCode = normalizeRecoveryCode(rawCode);
  const passwordError = validatePassword(newPassword);

  if (!username || !recoveryCode) {
    return c.json({ error: 'Username and recovery code are required.' }, 400);
  }
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  const codeHash = await sha256Hex(recoveryCode);
  const row = await c.env.biomorphs_db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.created_at, rc.id AS recovery_id
       FROM users u
       JOIN recovery_codes rc ON rc.user_id = u.id
       WHERE u.username = ? AND rc.code_hash = ? AND rc.used_at IS NULL`,
    )
    .bind(username, codeHash)
    .first<UserRow & { recovery_id: string }>();

  if (!row) {
    return c.json({ error: 'Invalid username or recovery code.' }, 401);
  }

  const now = Date.now();
  const nextCode = generateRecoveryCode();
  const nextCodeHash = await sha256Hex(normalizeRecoveryCode(nextCode));
  const { hash, salt, iterations } = await hashPassword(newPassword);

  // Atomically consume the one-time recovery code before mutating credentials.
  const consumed = await c.env.biomorphs_db
    .prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(now, row.recovery_id)
    .run();

  if (!consumed.meta.changes) {
    return c.json({ error: 'Invalid username or recovery code.' }, 401);
  }

  try {
    await c.env.biomorphs_db.batch([
      c.env.biomorphs_db
        .prepare(
          `UPDATE auth_identities
           SET password_hash = ?, password_salt = ?, password_iterations = ?
           WHERE user_id = ? AND provider = 'local'`,
        )
        .bind(hash, salt, iterations, row.id),
      c.env.biomorphs_db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.id),
      c.env.biomorphs_db
        .prepare(
          `INSERT INTO recovery_codes (id, user_id, code_hash, used_at, created_at)
           VALUES (?, ?, ?, NULL, ?)`,
        )
        .bind(crypto.randomUUID(), row.id, nextCodeHash, now),
      c.env.biomorphs_db
        .prepare('UPDATE users SET updated_at = ? WHERE id = ?')
        .bind(now, row.id),
    ]);
  } catch (err) {
    await c.env.biomorphs_db
      .prepare('UPDATE recovery_codes SET used_at = NULL WHERE id = ? AND used_at = ?')
      .bind(row.recovery_id, now)
      .run()
      .catch(() => {});
    throw err;
  }

  const token = await createSession(c.env.biomorphs_db, row.id);
  c.header('Set-Cookie', buildSessionCookie(token, c.req.url));

  return c.json({
    user: toAuthUser(row),
    recoveryCode: nextCode,
  });
});

app.get('/api/auth/providers', (c) => {
  return c.json(getAuthProviders(c.env));
});

app.get('/api/auth/identities', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }
  const identities = await listUserIdentities(c.env.biomorphs_db, user.id);
  return c.json({ identities });
});

app.delete('/api/auth/identities/:id', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }
  const id = c.req.param('id').trim();
  if (!id || id.length > 100) {
    return c.json({ error: 'Identity not found.' }, 404);
  }
  const result = await unlinkUserIdentity(c.env.biomorphs_db, user.id, id);
  if (result === 'not-found') {
    return c.json({ error: 'Identity not found.' }, 404);
  }
  if (result === 'last-identity') {
    return c.json({ error: 'Cannot remove your only sign-in method.' }, 409);
  }
  return c.json({ ok: true });
});

app.get('/api/auth/google/start', async (c) => {
  const providers = getAuthProviders(c.env);
  if (!providers.google) {
    return c.json({ error: 'Google sign-in is not configured.' }, 501);
  }

  const mode = c.req.query('mode') === 'link' ? 'link' : 'login';
  let linkUserId: string | undefined;
  let linkSessionHash: string | undefined;
  if (mode === 'link') {
    const rawToken = parseSessionCookie(c.req.header('cookie'));
    const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
    if (!user || !rawToken) {
      return c.json({ error: 'Authentication required to link Google.' }, 401);
    }
    linkUserId = user.id;
    linkSessionHash = await sha256Hex(rawToken);
  }

  const state = generateOAuthState();
  const { codeVerifier, codeChallenge } = await generatePkcePair();
  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/api/auth/google/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', c.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid profile email');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  c.header(
    'Set-Cookie',
    buildOAuthStateCookie(
      { state, codeVerifier, mode, linkUserId, linkSessionHash },
      c.req.url,
    ),
  );
  return c.redirect(authUrl.toString(), 302);
});

app.get('/api/auth/google/callback', async (c) => {
  const providers = getAuthProviders(c.env);
  if (!providers.google) {
    return c.json({ error: 'Google sign-in is not configured.' }, 501);
  }

  const redirectWithError = (code: string) => {
    c.header('Set-Cookie', clearOAuthStateCookie(c.req.url), { append: true });
    return c.redirect(`/?auth_error=${encodeURIComponent(code)}`, 302);
  };

  if (c.req.query('error')) {
    return redirectWithError('oauth_cancelled');
  }

  const queryCode = c.req.query('code') ?? '';
  const queryState = c.req.query('state') ?? '';
  const oauthCookie = parseOAuthStateCookie(c.req.header('cookie'));
  if (!oauthCookie || !queryCode || !verifyOAuthStateMatch(oauthCookie.state, queryState)) {
    return redirectWithError('oauth_state_invalid');
  }

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/api/auth/google/callback`;

  let accessToken = '';
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: queryCode,
        client_id: c.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: c.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: oauthCookie.codeVerifier,
      }),
    });
    if (!tokenRes.ok) {
      return redirectWithError('oauth_exchange_failed');
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: unknown };
    if (typeof tokenJson.access_token !== 'string' || !tokenJson.access_token) {
      return redirectWithError('oauth_exchange_failed');
    }
    accessToken = tokenJson.access_token;
  } catch {
    return redirectWithError('oauth_exchange_failed');
  }

  let rawProfile: unknown;
  try {
    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) {
      return redirectWithError('oauth_profile_failed');
    }
    rawProfile = await userRes.json();
  } catch {
    return redirectWithError('oauth_profile_failed');
  }

  const profile = parseGoogleUserInfo(rawProfile);
  if (!profile || !profile.emailVerified) {
    return redirectWithError('oauth_email_unverified');
  }

  const now = Date.now();
  const existingIdentity = await c.env.biomorphs_db
    .prepare(
      `SELECT id, user_id FROM auth_identities WHERE provider = 'google' AND provider_subject = ?`,
    )
    .bind(profile.sub)
    .first<{ id: string; user_id: string }>();

  if (oauthCookie.mode === 'link') {
    const rawToken = parseSessionCookie(c.req.header('cookie'));
    const activeUser = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
    const sessionHash = rawToken ? await sha256Hex(rawToken) : '';
    if (
      !activeUser ||
      activeUser.id !== oauthCookie.linkUserId ||
      sessionHash !== oauthCookie.linkSessionHash
    ) {
      return redirectWithError('oauth_link_session_invalid');
    }
    if (existingIdentity && existingIdentity.user_id !== activeUser.id) {
      return redirectWithError('oauth_already_linked');
    }
    if (!existingIdentity) {
      try {
        await c.env.biomorphs_db
          .prepare(
            `INSERT INTO auth_identities (id, user_id, provider, provider_subject, created_at)
             VALUES (?, ?, 'google', ?, ?)`,
          )
          .bind(crypto.randomUUID(), activeUser.id, profile.sub, now)
          .run();
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          return redirectWithError('oauth_already_linked');
        }
        throw err;
      }
    }
    c.header('Set-Cookie', clearOAuthStateCookie(c.req.url), { append: true });
    return c.redirect('/?auth_linked=google', 302);
  }

  let targetUserId: string | null = existingIdentity?.user_id ?? null;
  if (!targetUserId) {
    const newUserId = crypto.randomUUID();
    const newIdentityId = crypto.randomUUID();
    const seedBase = profile.email || profile.name || 'explorer';
    let created = false;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const randomSuffix = generateOAuthState().slice(0, 6);
      const username =
        attempt === 0
          ? sanitizeExternalUsername(seedBase, randomSuffix)
          : `explorer_${randomSuffix}`;
      const displayName = validateDisplayName(profile.name, username);
      try {
        await c.env.biomorphs_db.batch([
          c.env.biomorphs_db
            .prepare(
              `INSERT INTO users (id, username, display_name, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?)`,
            )
            .bind(newUserId, username, displayName, now, now),
          c.env.biomorphs_db
            .prepare(
              `INSERT INTO auth_identities (id, user_id, provider, provider_subject, created_at)
               VALUES (?, ?, 'google', ?, ?)`,
            )
            .bind(newIdentityId, newUserId, profile.sub, now),
        ]);
        targetUserId = newUserId;
        created = true;
        break;
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          // Concurrent callback may have created this Google identity; re-check once.
          const raceIdentity = await c.env.biomorphs_db
            .prepare(
              `SELECT user_id FROM auth_identities WHERE provider = 'google' AND provider_subject = ?`,
            )
            .bind(profile.sub)
            .first<{ user_id: string }>();
          if (raceIdentity) {
            targetUserId = raceIdentity.user_id;
            created = true;
            break;
          }
          continue;
        }
        throw err;
      }
    }
    if (!created || !targetUserId) {
      return redirectWithError('oauth_account_failed');
    }
  }

  const token = await createSession(c.env.biomorphs_db, targetUserId);
  c.header('Set-Cookie', clearOAuthStateCookie(c.req.url), { append: true });
  c.header('Set-Cookie', buildSessionCookie(token, c.req.url), { append: true });
  return c.redirect('/', 302);
});

app.get('/api/lineage', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const rawRunId = c.req.query('runId')?.trim();
  const runId = rawRunId && rawRunId.length <= 100 ? rawRunId : undefined;
  const nodes = await listUserLineageNodes(c.env.biomorphs_db, user.id, runId);
  return c.json({ nodes });
});

app.post('/api/lineage/sync', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const body = await readJsonObject(c);
  if (!body) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = parseIncomingLineageNodes(body.nodes);
  if (!parsed.ok) {
    return c.json({ error: parsed.error }, 400);
  }

  let mergedCount = 0;
  if (parsed.nodes.length > 0) {
    // Load IDs owned by this user so parent_node_id can never reference another user's row.
    const existingRows = await c.env.biomorphs_db
      .prepare('SELECT id FROM lineage_nodes WHERE user_id = ?')
      .bind(user.id)
      .all<{ id: string }>();
    const ownedIds = new Set<string>((existingRows.results ?? []).map((r) => r.id));

    // Check if any incoming IDs are already claimed by a different user.
    const foreignIds = new Set<string>();
    const candidateIds = parsed.nodes.map((n) => n.id).filter((id) => !ownedIds.has(id));
    if (candidateIds.length > 0) {
      // D1 limits bound params per query; chunk safely at 80 IDs.
      for (let i = 0; i < candidateIds.length; i += 80) {
        const chunk = candidateIds.slice(i, i + 80);
        const placeholders = chunk.map(() => '?').join(', ');
        const conflictRows = await c.env.biomorphs_db
          .prepare(
            `SELECT id FROM lineage_nodes WHERE user_id != ? AND id IN (${placeholders})`,
          )
          .bind(user.id, ...chunk)
          .all<{ id: string }>();
        for (const row of conflictRows.results ?? []) {
          foreignIds.add(row.id);
        }
      }
    }

    const statements: D1PreparedStatement[] = [];
    for (const node of parsed.nodes) {
      if (foreignIds.has(node.id)) continue;
      const safeParentId =
        node.parentNodeId && ownedIds.has(node.parentNodeId) ? node.parentNodeId : null;
      statements.push(
        c.env.biomorphs_db
          .prepare(
            `INSERT OR IGNORE INTO lineage_nodes
               (id, user_id, run_id, parent_node_id, generation, genome_json, biome_json, fitness, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            node.id,
            user.id,
            node.runId,
            safeParentId,
            node.generation,
            JSON.stringify(node.genome),
            JSON.stringify(node.biome),
            node.fitness,
            node.createdAt,
          ),
      );
      ownedIds.add(node.id);
    }

    if (statements.length > 0) {
      const batchResults = await c.env.biomorphs_db.batch(statements);
      for (const res of batchResults) {
        mergedCount += res.meta.changes ?? 0;
      }
    }
  }

  const nodes = await listUserLineageNodes(c.env.biomorphs_db, user.id);
  return c.json({ mergedCount, nodes });
});

app.get('/api/codex', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const unlocks = await listUserCodexUnlocks(c.env.biomorphs_db, user.id);
  return c.json({ unlocks });
});

app.post('/api/codex/sync', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const body = await readJsonObject(c);
  if (!body) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = parseIncomingCodexUnlocks(body.unlocks);
  if (!parsed.ok) {
    return c.json({ error: parsed.error }, 400);
  }

  let mergedCount = 0;
  if (parsed.unlocks.length > 0) {
    const existingRows = await c.env.biomorphs_db
      .prepare('SELECT entry_id, unlocked_at FROM codex_unlocks WHERE user_id = ?')
      .bind(user.id)
      .all<{ entry_id: string; unlocked_at: number }>();
    const existingMap = new Map<string, number>();
    for (const row of existingRows.results ?? []) {
      existingMap.set(row.entry_id, row.unlocked_at);
    }

    const statements: D1PreparedStatement[] = [];
    for (const item of parsed.unlocks) {
      const prevTs = existingMap.get(item.entryId);
      if (prevTs !== undefined && prevTs <= item.unlockedAt) continue;
      if (prevTs === undefined) mergedCount += 1;
      statements.push(
        c.env.biomorphs_db
          .prepare(
            `INSERT INTO codex_unlocks (user_id, entry_id, unlocked_at)
             VALUES (?, ?, ?)
             ON CONFLICT(user_id, entry_id) DO UPDATE SET
               unlocked_at = MIN(codex_unlocks.unlocked_at, excluded.unlocked_at)`,
          )
          .bind(user.id, item.entryId, item.unlockedAt),
      );
    }

    if (statements.length > 0) {
      await c.env.biomorphs_db.batch(statements);
    }
  }

  const unlocks = await listUserCodexUnlocks(c.env.biomorphs_db, user.id);
  return c.json({ mergedCount, unlocks });
});

app.get('/api/daily', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const records = await listUserDailyRecords(c.env.biomorphs_db, user.id);
  return c.json({ records });
});

app.post('/api/daily/sync', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const body = await readJsonObject(c);
  if (!body) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = parseIncomingDailyRecords(body.records);
  if (!parsed.ok) {
    return c.json({ error: parsed.error }, 400);
  }

  let mergedCount = 0;
  if (parsed.records.length > 0) {
    const statements = parsed.records.map((rec) =>
      c.env.biomorphs_db
        .prepare(
          `INSERT INTO daily_progress
             (user_id, date_utc, biome_seed, best_fitness, generations_used, completed_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, date_utc) DO UPDATE SET
             biome_seed = excluded.biome_seed,
             generations_used = CASE
               WHEN excluded.best_fitness > daily_progress.best_fitness THEN excluded.generations_used
               WHEN excluded.best_fitness = daily_progress.best_fitness
                 AND excluded.generations_used < daily_progress.generations_used THEN excluded.generations_used
               ELSE daily_progress.generations_used
             END,
             best_fitness = MAX(daily_progress.best_fitness, excluded.best_fitness),
             completed_at = CASE
               WHEN daily_progress.completed_at IS NULL THEN excluded.completed_at
               WHEN excluded.completed_at IS NULL THEN daily_progress.completed_at
               ELSE MIN(daily_progress.completed_at, excluded.completed_at)
             END
           WHERE excluded.best_fitness > daily_progress.best_fitness
              OR (excluded.best_fitness = daily_progress.best_fitness
                  AND excluded.generations_used < daily_progress.generations_used)
              OR (excluded.completed_at IS NOT NULL
                  AND (daily_progress.completed_at IS NULL
                       OR excluded.completed_at < daily_progress.completed_at))`,
        )
        .bind(
          user.id,
          rec.dateUtc,
          rec.biomeSeed,
          rec.bestFitness,
          rec.generationsUsed,
          rec.completedAt,
        ),
    );
    const results = await c.env.biomorphs_db.batch(statements);
    for (const res of results) {
      mergedCount += res.meta.changes ?? 0;
    }
  }

  const records = await listUserDailyRecords(c.env.biomorphs_db, user.id);
  return c.json({ mergedCount, records });
});

app.get('/api/daily/leaderboard', async (c) => {
  const rawDate = c.req.query('date')?.trim();
  const dateUtc = rawDate ? (isValidUtcDateKey(rawDate) ? rawDate : null) : getUtcDateKey();
  if (!dateUtc) {
    return c.json({ error: 'Invalid UTC date parameter (expected YYYY-MM-DD).' }, 400);
  }

  const entries = await listDailyLeaderboard(c.env.biomorphs_db, dateUtc, 10);
  return c.json({ dateUtc, entries });
});

app.get('/api/specimens', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const rows = await c.env.biomorphs_db
    .prepare(
      `SELECT id, user_id, name, genome_json, schema_version, generation, fitness,
              biome_json, parent_specimen_id, share_slug, is_public, snapshot_r2_key,
              created_at, updated_at
       FROM specimens
       WHERE user_id = ?
       ORDER BY created_at DESC`,
    )
    .bind(user.id)
    .all<SpecimenRow>();

  const specimens = (rows.results ?? [])
    .map(rowToSpecimenRecord)
    .filter((s): s is NonNullable<typeof s> => s !== null);

  return c.json({ specimens });
});

app.post('/api/specimens', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const body = await readJsonObject(c);
  if (!body) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const name = validateSpecimenName(body.name);
  if (!name) {
    return c.json({ error: 'Specimen name must be 1–60 printable characters.' }, 400);
  }

  const genomeRes = parseGenomePayload(body.genome);
  if (!genomeRes.ok) {
    return c.json({ error: genomeRes.error }, 400);
  }

  const biome = parseBiomeConfig(body.biome);
  if (!biome) {
    return c.json({ error: 'Invalid biome configuration.' }, 400);
  }

  if (
    body.generation !== undefined &&
    (typeof body.generation !== 'number' || !Number.isFinite(body.generation) || body.generation < 0)
  ) {
    return c.json({ error: 'Generation must be a non-negative finite number.' }, 400);
  }
  const generation =
    typeof body.generation === 'number'
      ? Math.min(100_000, Math.round(body.generation))
      : 0;
  // Always compute fitness server-side so public share metadata matches actual traits.
  const fitness = calculateFitness(genomeRes.genome, biome).score;
  const isPublic = body.isPublic === true;

  let parentSpecimenId: string | null = null;
  if (typeof body.parentSpecimenId === 'string' && body.parentSpecimenId.trim()) {
    const parentRow = await c.env.biomorphs_db
      .prepare('SELECT id FROM specimens WHERE id = ? AND user_id = ?')
      .bind(body.parentSpecimenId.trim(), user.id)
      .first<{ id: string }>();
    parentSpecimenId = parentRow ? parentRow.id : null;
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const genomeJson = JSON.stringify(genomeRes.genome);
  const biomeJson = JSON.stringify(biome);

  let shareSlug: string | null = isPublic ? generateShareSlug() : null;
  let inserted = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await c.env.biomorphs_db
        .prepare(
          `INSERT INTO specimens
             (id, user_id, name, genome_json, schema_version, generation, fitness,
              biome_json, parent_specimen_id, share_slug, is_public, snapshot_r2_key,
              created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .bind(
          id,
          user.id,
          name,
          genomeJson,
          genomeRes.genome.schemaVersion,
          generation,
          fitness,
          biomeJson,
          parentSpecimenId,
          shareSlug,
          isPublic ? 1 : 0,
          now,
          now,
        )
        .run();
      inserted = true;
      break;
    } catch (err) {
      if (isPublic && isUniqueConstraintError(err)) {
        shareSlug = generateShareSlug();
        continue;
      }
      throw err;
    }
  }

  if (!inserted) {
    return c.json({ error: 'Could not allocate a unique share link. Please try again.' }, 409);
  }

  const specimen = rowToSpecimenRecord({
    id,
    user_id: user.id,
    name,
    genome_json: genomeJson,
    schema_version: genomeRes.genome.schemaVersion,
    generation,
    fitness,
    biome_json: biomeJson,
    parent_specimen_id: parentSpecimenId,
    share_slug: shareSlug,
    is_public: isPublic ? 1 : 0,
    snapshot_r2_key: null,
    created_at: now,
    updated_at: now,
  });

  return c.json({ specimen }, 201);
});

app.patch('/api/specimens/:id', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const id = c.req.param('id');
  const existing = await c.env.biomorphs_db
    .prepare(
      `SELECT id, user_id, name, genome_json, schema_version, generation, fitness,
              biome_json, parent_specimen_id, share_slug, is_public, snapshot_r2_key,
              created_at, updated_at
       FROM specimens WHERE id = ? AND user_id = ?`,
    )
    .bind(id, user.id)
    .first<SpecimenRow>();

  if (!existing) {
    return c.json({ error: 'Specimen not found.' }, 404);
  }

  const body = await readJsonObject(c);
  if (!body) {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  let nextName = existing.name;
  if (body.name !== undefined) {
    const validated = validateSpecimenName(body.name);
    if (!validated) {
      return c.json({ error: 'Specimen name must be 1–60 printable characters.' }, 400);
    }
    nextName = validated;
  }

  let nextIsPublic = existing.is_public;
  let nextSlug = existing.share_slug;
  let allocatedNewSlug = false;
  if (body.isPublic !== undefined) {
    if (typeof body.isPublic !== 'boolean') {
      return c.json({ error: 'isPublic must be a boolean.' }, 400);
    }
    nextIsPublic = body.isPublic ? 1 : 0;
    if (body.isPublic && !nextSlug) {
      nextSlug = generateShareSlug();
      allocatedNewSlug = true;
    }
  }

  const now = Date.now();
  let updated = false;
  for (let attempt = 0; attempt < (allocatedNewSlug ? 3 : 1); attempt += 1) {
    try {
      await c.env.biomorphs_db
        .prepare(
          `UPDATE specimens SET name = ?, is_public = ?, share_slug = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`,
        )
        .bind(nextName, nextIsPublic, nextSlug, now, id, user.id)
        .run();
      updated = true;
      break;
    } catch (err) {
      if (allocatedNewSlug && isUniqueConstraintError(err)) {
        nextSlug = generateShareSlug();
        continue;
      }
      throw err;
    }
  }

  if (!updated) {
    return c.json({ error: 'Could not allocate a unique share link. Please try again.' }, 409);
  }

  const specimen = rowToSpecimenRecord({
    ...existing,
    name: nextName,
    is_public: nextIsPublic,
    share_slug: nextSlug,
    updated_at: now,
  });

  return c.json({ specimen });
});

app.delete('/api/specimens/:id', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const id = c.req.param('id');
  const existing = await c.env.biomorphs_db
    .prepare('SELECT id, snapshot_r2_key FROM specimens WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .first<{ id: string; snapshot_r2_key: string | null }>();

  if (!existing) {
    return c.json({ error: 'Specimen not found.' }, 404);
  }

  await c.env.biomorphs_db
    .prepare('DELETE FROM specimens WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();

  if (existing.snapshot_r2_key) {
    await c.env.biomorphs_assets.delete(existing.snapshot_r2_key).catch((err) => {
      console.error('Failed to delete R2 snapshot object:', err);
    });
  }

  return c.json({ ok: true });
});

async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: 'empty' | 'too-large' }> {
  if (!body) {
    return { ok: false, reason: 'empty' };
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: 'too-large' };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    return { ok: false, reason: 'empty' };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: merged };
}

app.put('/api/specimens/:id/snapshot', async (c) => {
  const user = await getAuthenticatedUser(c.env.biomorphs_db, c.req.header('cookie'));
  if (!user) {
    return c.json({ error: 'Authentication required.' }, 401);
  }

  const rawContentType = c.req.header('content-type') ?? '';
  const mediaType = rawContentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (mediaType !== 'image/png') {
    return c.json({ error: 'Snapshot upload must be image/png.' }, 415);
  }

  const rawLength = c.req.header('content-length');
  if (rawLength !== undefined) {
    const parsedLength = Number(rawLength);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_SNAPSHOT_BYTES) {
      return c.json({ error: 'Snapshot image exceeds 2 MB limit.' }, 413);
    }
  }

  const id = c.req.param('id');
  const existing = await c.env.biomorphs_db
    .prepare(
      `SELECT id, user_id, name, genome_json, schema_version, generation, fitness,
              biome_json, parent_specimen_id, share_slug, is_public, snapshot_r2_key,
              created_at, updated_at
       FROM specimens WHERE id = ? AND user_id = ?`,
    )
    .bind(id, user.id)
    .first<SpecimenRow>();

  if (!existing) {
    return c.json({ error: 'Specimen not found.' }, 404);
  }

  const readResult = await readBoundedBody(c.req.raw.body, MAX_SNAPSHOT_BYTES);
  if (!readResult.ok) {
    return readResult.reason === 'too-large'
      ? c.json({ error: 'Snapshot image exceeds 2 MB limit.' }, 413)
      : c.json({ error: 'Snapshot image is empty.' }, 400);
  }

  const bytes = readResult.bytes;
  if (!isValidPngBytes(bytes)) {
    return c.json({ error: 'Uploaded file is not a valid PNG image.' }, 400);
  }

  const r2Key = `snapshots/${user.id}/${id}.png`;
  await c.env.biomorphs_assets.put(r2Key, bytes, {
    httpMetadata: {
      contentType: 'image/png',
      cacheControl: 'public, max-age=300',
    },
  });

  const now = Date.now();
  const updateRes = await c.env.biomorphs_db
    .prepare('UPDATE specimens SET snapshot_r2_key = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind(r2Key, now, id, user.id)
    .run();

  if (!updateRes.meta.changes) {
    await c.env.biomorphs_assets.delete(r2Key).catch((err) => {
      console.error('Failed to clean up orphaned R2 snapshot object:', err);
    });
    return c.json({ error: 'Specimen not found.' }, 404);
  }

  const specimen = rowToSpecimenRecord({
    ...existing,
    snapshot_r2_key: r2Key,
    updated_at: now,
  });

  return c.json({ specimen });
});

app.get('/api/gallery', async (c) => {
  const url = new URL(c.req.url);
  const params = parseGalleryParams(url.searchParams);
  const result = await listPublicGallerySpecimens(c.env.biomorphs_db, params);
  return c.json(result, 200, {
    'Cache-Control': 'public, max-age=15',
  });
});

app.get('/api/share/:slug', async (c) => {
  const slug = c.req.param('slug').toLowerCase();
  if (!SLUG_REGEX.test(slug)) {
    return c.json({ error: 'Specimen not found.' }, 404);
  }

  const row = await c.env.biomorphs_db
    .prepare(
      `SELECT s.id, s.user_id, s.name, s.genome_json, s.schema_version, s.generation, s.fitness,
              s.biome_json, s.parent_specimen_id, s.share_slug, s.is_public, s.snapshot_r2_key,
              s.created_at, s.updated_at,
              u.username AS creator_username, u.display_name AS creator_display_name
       FROM specimens s
       JOIN users u ON u.id = s.user_id
       WHERE s.share_slug = ? AND s.is_public = 1`,
    )
    .bind(slug)
    .first<PublicSpecimenRow>();

  const specimen = row ? rowToPublicSpecimen(row) : null;
  if (!specimen) {
    return c.json({ error: 'Specimen not found.' }, 404);
  }

  return c.json({ specimen });
});

app.get('/api/share/:slug/image', async (c) => {
  const slug = c.req.param('slug').toLowerCase();
  if (!SLUG_REGEX.test(slug)) {
    return c.json({ error: 'Image not found.' }, 404);
  }

  const row = await c.env.biomorphs_db
    .prepare('SELECT snapshot_r2_key FROM specimens WHERE share_slug = ? AND is_public = 1')
    .bind(slug)
    .first<{ snapshot_r2_key: string | null }>();

  if (!row?.snapshot_r2_key) {
    return c.json({ error: 'Image not found.' }, 404);
  }

  const obj = await c.env.biomorphs_assets.get(row.snapshot_r2_key);
  if (!obj) {
    return c.json({ error: 'Image not found.' }, 404);
  }

  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=300',
    },
  });
});

async function renderShareHtml(c: Context<{ Bindings: Env }>, slug: string): Promise<Response> {
  const origin = new URL(c.req.url).origin;
  const assetResponse = await c.env.ASSETS.fetch(new Request(new URL('/', c.req.url), { method: 'GET' }));
  if (!assetResponse.ok) {
    return assetResponse;
  }

  const html = await assetResponse.text();
  if (!SLUG_REGEX.test(slug)) {
    const missingHtml = injectOpenGraphTags(html, {
      title: 'Specimen Not Found — Biomorphs',
      description: 'This shared specimen link is unavailable or private.',
      url: `${origin}/s/${encodeURIComponent(slug)}`,
      noIndex: true,
    });
    return c.html(missingHtml, 404, {
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
  }

  const row = await c.env.biomorphs_db
    .prepare(
      `SELECT s.id, s.user_id, s.name, s.genome_json, s.schema_version, s.generation, s.fitness,
              s.biome_json, s.parent_specimen_id, s.share_slug, s.is_public, s.snapshot_r2_key,
              s.created_at, s.updated_at,
              u.username AS creator_username, u.display_name AS creator_display_name
       FROM specimens s
       JOIN users u ON u.id = s.user_id
       WHERE s.share_slug = ? AND s.is_public = 1`,
    )
    .bind(slug)
    .first<PublicSpecimenRow>();

  const specimen = row ? rowToPublicSpecimen(row) : null;
  if (!specimen) {
    const missingHtml = injectOpenGraphTags(html, {
      title: 'Specimen Not Found — Biomorphs',
      description: 'This shared specimen link is unavailable or private.',
      url: `${origin}/s/${encodeURIComponent(slug)}`,
      noIndex: true,
    });
    return c.html(missingHtml, 404, {
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
  }

  const injected = injectOpenGraphTags(html, buildPublicShareMeta(specimen, origin));
  return c.html(injected, 200, {
    'X-Content-Type-Options': 'nosniff',
  });
}

app.get('/s/:slug', (c) => renderShareHtml(c, c.req.param('slug').toLowerCase()));
app.get('/s/:slug/', (c) => c.redirect(`/s/${encodeURIComponent(c.req.param('slug').toLowerCase())}`, 301));
app.all('/s/*', (c) => renderShareHtml(c, ''));

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));

app.all('*', async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
