import { Hono, type Context } from 'hono';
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
import { listUserLineageNodes, parseIncomingLineageNodes } from './lineage';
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

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));

app.all('*', async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
