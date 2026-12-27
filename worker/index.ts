import { Hono } from 'hono';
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
  SESSION_TTL_MS,
  sha256Hex,
  validateDisplayName,
  validatePassword,
  verifyPassword,
} from './auth';
import type { AuthUser, Env, HealthResponse } from './types';

const app = new Hono<{ Bindings: Env }>();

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
  let payload: { username?: string; password?: string; displayName?: string };
  try {
    payload = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const username = normalizeUsername(payload.username ?? '');
  if (!isValidUsername(username)) {
    return c.json(
      { error: 'Username must be 3–24 characters using letters, numbers, _ or -.' },
      400,
    );
  }

  const passwordError = validatePassword(payload.password ?? '');
  if (passwordError) {
    return c.json({ error: passwordError }, 400);
  }

  const displayName = validateDisplayName(payload.displayName, username);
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
  const { hash, salt, iterations } = await hashPassword(payload.password!);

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
  let payload: { username?: string; password?: string };
  try {
    payload = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const username = normalizeUsername(payload.username ?? '');
  const password = payload.password ?? '';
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
  let payload: { username?: string; recoveryCode?: string; newPassword?: string };
  try {
    payload = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const username = normalizeUsername(payload.username ?? '');
  const recoveryCode = normalizeRecoveryCode(payload.recoveryCode ?? '');
  const passwordError = validatePassword(payload.newPassword ?? '');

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
  const { hash, salt, iterations } = await hashPassword(payload.newPassword!);

  await c.env.biomorphs_db.batch([
    c.env.biomorphs_db
      .prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ?')
      .bind(now, row.recovery_id),
    c.env.biomorphs_db
      .prepare(
        `UPDATE auth_identities
         SET password_hash = ?, password_salt = ?, password_iterations = ?
         WHERE user_id = ? AND provider = 'local'`,
      )
      .bind(hash, salt, iterations, row.id),
    c.env.biomorphs_db
      .prepare('DELETE FROM sessions WHERE user_id = ?')
      .bind(row.id),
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

  const token = await createSession(c.env.biomorphs_db, row.id);
  c.header('Set-Cookie', buildSessionCookie(token, c.req.url));

  return c.json({
    user: toAuthUser(row),
    recoveryCode: nextCode,
  });
});

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));

app.all('*', async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
