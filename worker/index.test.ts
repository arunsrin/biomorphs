// @vitest-environment node
import { describe, expect, it } from 'vitest';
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
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  created_at: number;
}

interface RecoveryRec {
  id: string;
  user_id: string;
  code_hash: string;
  used_at: number | null;
  created_at: number;
}

interface SessionRec {
  token_hash: string;
  user_id: string;
  created_at: number;
  expires_at: number;
}

interface LineageRec {
  id: string;
  user_id: string;
  run_id: string;
  parent_node_id: string | null;
  generation: number;
  genome_json: string;
  biome_json: string;
  fitness: number;
  created_at: number;
}

/**
 * Lightweight in-memory D1 mock supporting the exact SQL statements issued by worker/index.ts.
 */
function createMockD1() {
  const users: UserRec[] = [];
  const identities: IdentityRec[] = [];
  const recoveryCodes: RecoveryRec[] = [];
  const sessions: SessionRec[] = [];
  const lineageNodes: LineageRec[] = [];
  let forceNextRegisterUniqueRace = false;

  const execStmt = (sql: string, params: unknown[]) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized === 'SELECT 1 AS ok') {
      return { first: { ok: 1 }, changes: 0 };
    }
    if (normalized === 'SELECT id FROM users WHERE username = ?') {
      if (forceNextRegisterUniqueRace) {
        return { first: null, changes: 0 };
      }
      const user = users.find((u) => u.username.toLowerCase() === String(params[0]).toLowerCase());
      return { first: user ? { id: user.id } : null, changes: 0 };
    }
    if (normalized.startsWith('INSERT INTO users')) {
      const username = String(params[1]);
      if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        throw new Error('UNIQUE constraint failed: users.username');
      }
      users.push({
        id: String(params[0]),
        username,
        display_name: String(params[2]),
        created_at: Number(params[3]),
        updated_at: Number(params[4]),
      });
      return { first: null, changes: 1 };
    }
    if (normalized.startsWith('INSERT INTO auth_identities')) {
      identities.push({
        id: String(params[0]),
        user_id: String(params[1]),
        provider: 'local',
        provider_subject: String(params[2]),
        password_hash: String(params[3]),
        password_salt: String(params[4]),
        password_iterations: Number(params[5]),
        created_at: Number(params[6]),
      });
      return { first: null, changes: 1 };
    }
    if (normalized.startsWith('INSERT INTO recovery_codes')) {
      recoveryCodes.push({
        id: String(params[0]),
        user_id: String(params[1]),
        code_hash: String(params[2]),
        used_at: null,
        created_at: Number(params[3]),
      });
      return { first: null, changes: 1 };
    }
    if (normalized.startsWith('INSERT INTO user_settings')) {
      return { first: null, changes: 1 };
    }
    if (normalized.startsWith('INSERT INTO sessions')) {
      sessions.push({
        token_hash: String(params[0]),
        user_id: String(params[1]),
        created_at: Number(params[2]),
        expires_at: Number(params[3]),
      });
      return { first: null, changes: 1 };
    }
    if (normalized.includes('FROM sessions s JOIN users u')) {
      const [tokenHash, now] = params;
      const sess = sessions.find(
        (s) => s.token_hash === String(tokenHash) && s.expires_at > Number(now),
      );
      if (!sess) return { first: null, changes: 0 };
      const user = users.find((u) => u.id === sess.user_id);
      return { first: user ?? null, changes: 0 };
    }
    if (normalized.includes('FROM users u JOIN auth_identities a')) {
      const username = String(params[0]).toLowerCase();
      const user = users.find((u) => u.username.toLowerCase() === username);
      if (!user) return { first: null, changes: 0 };
      const identity = identities.find((a) => a.user_id === user.id && a.provider === 'local');
      if (!identity) return { first: null, changes: 0 };
      return {
        first: {
          ...user,
          identity_id: identity.id,
          password_hash: identity.password_hash,
          password_salt: identity.password_salt,
          password_iterations: identity.password_iterations,
        },
        changes: 0,
      };
    }
    if (normalized.includes('FROM users u JOIN recovery_codes rc')) {
      const username = String(params[0]).toLowerCase();
      const codeHash = String(params[1]);
      const user = users.find((u) => u.username.toLowerCase() === username);
      if (!user) return { first: null, changes: 0 };
      const rc = recoveryCodes.find(
        (r) => r.user_id === user.id && r.code_hash === codeHash && r.used_at === null,
      );
      return { first: rc ? { ...user, recovery_id: rc.id } : null, changes: 0 };
    }
    if (normalized === 'UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL') {
      const rc = recoveryCodes.find((r) => r.id === String(params[1]) && r.used_at === null);
      if (!rc) return { first: null, changes: 0 };
      rc.used_at = Number(params[0]);
      return { first: null, changes: 1 };
    }
    if (normalized === 'UPDATE recovery_codes SET used_at = NULL WHERE id = ? AND used_at = ?') {
      const rc = recoveryCodes.find(
        (r) => r.id === String(params[0]) && r.used_at === Number(params[1]),
      );
      if (!rc) return { first: null, changes: 0 };
      rc.used_at = null;
      return { first: null, changes: 1 };
    }
    if (normalized.startsWith('UPDATE auth_identities')) {
      const identity = identities.find(
        (a) => a.user_id === String(params[3]) && a.provider === 'local',
      );
      if (!identity) return { first: null, changes: 0 };
      identity.password_hash = String(params[0]);
      identity.password_salt = String(params[1]);
      identity.password_iterations = Number(params[2]);
      return { first: null, changes: 1 };
    }
    if (normalized === 'DELETE FROM sessions WHERE token_hash = ?') {
      const idx = sessions.findIndex((s) => s.token_hash === String(params[0]));
      if (idx === -1) return { first: null, changes: 0 };
      sessions.splice(idx, 1);
      return { first: null, changes: 1 };
    }
    if (normalized === 'DELETE FROM sessions WHERE user_id = ?') {
      let removed = 0;
      for (let i = sessions.length - 1; i >= 0; i -= 1) {
        if (sessions[i].user_id === String(params[0])) {
          sessions.splice(i, 1);
          removed += 1;
        }
      }
      return { first: null, changes: removed };
    }
    if (normalized === 'UPDATE users SET updated_at = ? WHERE id = ?') {
      const user = users.find((u) => u.id === String(params[1]));
      if (user) user.updated_at = Number(params[0]);
      return { first: null, changes: user ? 1 : 0 };
    }
    if (normalized === 'SELECT id FROM lineage_nodes WHERE user_id = ?') {
      const rows = lineageNodes
        .filter((n) => n.user_id === String(params[0]))
        .map((n) => ({ id: n.id }));
      return { first: rows[0] ?? null, results: rows, changes: 0 };
    }
    if (normalized.startsWith('SELECT id FROM lineage_nodes WHERE user_id != ? AND id IN')) {
      const userId = String(params[0]);
      const ids = new Set(params.slice(1).map(String));
      const rows = lineageNodes
        .filter((n) => n.user_id !== userId && ids.has(n.id))
        .map((n) => ({ id: n.id }));
      return { first: rows[0] ?? null, results: rows, changes: 0 };
    }
    if (normalized.startsWith('INSERT OR IGNORE INTO lineage_nodes')) {
      const id = String(params[0]);
      if (lineageNodes.some((n) => n.id === id)) {
        return { first: null, changes: 0 };
      }
      lineageNodes.push({
        id,
        user_id: String(params[1]),
        run_id: String(params[2]),
        parent_node_id: params[3] === null ? null : String(params[3]),
        generation: Number(params[4]),
        genome_json: String(params[5]),
        biome_json: String(params[6]),
        fitness: Number(params[7]),
        created_at: Number(params[8]),
      });
      return { first: null, changes: 1 };
    }
    if (normalized.includes('FROM lineage_nodes WHERE user_id = ? AND run_id = ?')) {
      const rows = lineageNodes
        .filter((n) => n.user_id === String(params[0]) && n.run_id === String(params[1]))
        .sort((a, b) => b.created_at - a.created_at || b.generation - a.generation)
        .slice(0, Number(params[2]));
      return { first: rows[0] ?? null, results: rows, changes: 0 };
    }
    if (normalized.includes('FROM lineage_nodes WHERE user_id = ? ORDER BY created_at DESC')) {
      const rows = lineageNodes
        .filter((n) => n.user_id === String(params[0]))
        .sort((a, b) => b.created_at - a.created_at || b.generation - a.generation)
        .slice(0, Number(params[1]));
      return { first: rows[0] ?? null, results: rows, changes: 0 };
    }
    throw new Error(`Unhandled SQL in mock D1: ${normalized}`);
  };

  const makeStmt = (sql: string, params: unknown[] = []) => ({
    sql,
    params,
    bind: (...nextParams: unknown[]) => makeStmt(sql, nextParams),
    first: async <T,>() => execStmt(sql, params).first as T | null,
    all: async <T,>() => {
      const res = execStmt(sql, params) as { results?: T[] };
      return { success: true, results: res.results ?? [] };
    },
    run: async () => {
      const res = execStmt(sql, params);
      return { success: true, meta: { changes: res.changes } };
    },
  });

  const db = {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (stmts: ReturnType<typeof makeStmt>[]) => {
      const results = [];
      for (const stmt of stmts) {
        const res = execStmt(stmt.sql, stmt.params);
        results.push({ success: true, meta: { changes: res.changes } });
      }
      return results;
    },
  } as unknown as D1Database;

  return {
    db,
    sessions,
    simulateRegisterUniqueRace: (value: boolean) => {
      forceNextRegisterUniqueRace = value;
    },
  };
}

function createEnv(db: D1Database): Env {
  return {
    biomorphs_db: db,
    biomorphs_assets: {} as R2Bucket,
    ASSETS: {
      fetch: async () => new Response('SPA', { status: 200 }),
    } as unknown as Fetcher,
  };
}

function extractCookiePair(setCookie: string | null): string {
  return (setCookie ?? '').split(';')[0] ?? '';
}

describe('worker HTTP routes', () => {
  it('returns health status and 404 for unknown API paths', async () => {
    const { db } = createMockD1();
    const env = createEnv(db);

    const health = await app.request('https://biomorphs.arunsr.in/api/health', {}, env);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true, db: 'connected', r2: 'bound' });

    const missing = await app.request('https://biomorphs.arunsr.in/api/does-not-exist', {}, env);
    expect(missing.status).toBe(404);
  });

  it('rejects cross-origin mutating requests with 403 and allows same-origin', async () => {
    const { db } = createMockD1();
    const env = createEnv(db);

    const crossOrigin = await app.request(
      'https://biomorphs.arunsr.in/api/auth/logout',
      {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
      },
      env,
    );
    expect(crossOrigin.status).toBe(403);

    const sameOrigin = await app.request(
      'http://localhost:5173/api/auth/logout',
      {
        method: 'POST',
        headers: { Origin: 'http://localhost:5173' },
      },
      env,
    );
    expect(sameOrigin.status).toBe(200);
  });

  it('returns 400 for malformed JSON payloads and wrong field types', async () => {
    const { db } = createMockD1();
    const env = createEnv(db);

    for (const body of ['null', '[]', '{"username":123,"password":"valid-password"}']) {
      const res = await app.request(
        'https://biomorphs.arunsr.in/api/auth/register',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
        env,
      );
      expect(res.status).toBe(400);
    }

    const badDisplay = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'darwin_42',
          password: 'valid-password',
          displayName: {},
        }),
      },
      env,
    );
    expect(badDisplay.status).toBe(400);
  });

  it('handles register, duplicate 409 (including UNIQUE race), me, logout, and login', async () => {
    const mock = createMockD1();
    const env = createEnv(mock.db);

    const reg = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'Darwin_42',
          password: 'mount-improbable',
          displayName: 'Charles',
        }),
      },
      env,
    );
    expect(reg.status).toBe(201);
    const cookie = extractCookiePair(reg.headers.get('set-cookie'));
    expect(cookie).toMatch(/^biomorphs_session=[0-9a-f]{64}$/);

    // Simulate concurrent UNIQUE race bypassing the pre-check SELECT
    mock.simulateRegisterUniqueRace(true);
    const raceDup = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'darwin_42', password: 'another-password' }),
      },
      env,
    );
    expect(raceDup.status).toBe(409);
    mock.simulateRegisterUniqueRace(false);

    const meAuthed = await app.request(
      'https://biomorphs.arunsr.in/api/auth/me',
      { headers: { Cookie: cookie } },
      env,
    );
    expect(await meAuthed.json()).toMatchObject({ user: { username: 'darwin_42' } });

    // Expire session and confirm me returns null
    mock.sessions[0].expires_at = Date.now() - 1;
    const meExpired = await app.request(
      'https://biomorphs.arunsr.in/api/auth/me',
      { headers: { Cookie: cookie } },
      env,
    );
    expect(await meExpired.json()).toEqual({ user: null });

    const badLogin = await app.request(
      'https://biomorphs.arunsr.in/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'nobody_here', password: 'wrong-password' }),
      },
      env,
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await app.request(
      'https://biomorphs.arunsr.in/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'darwin_42', password: 'mount-improbable' }),
      },
      env,
    );
    expect(goodLogin.status).toBe(200);
    const loginCookie = extractCookiePair(goodLogin.headers.get('set-cookie'));

    const logout = await app.request(
      'https://biomorphs.arunsr.in/api/auth/logout',
      { method: 'POST', headers: { Cookie: loginCookie } },
      env,
    );
    expect(logout.status).toBe(200);
    const meAfterLogout = await app.request(
      'https://biomorphs.arunsr.in/api/auth/me',
      { headers: { Cookie: loginCookie } },
      env,
    );
    expect(await meAfterLogout.json()).toEqual({ user: null });
  });

  it('prevents concurrent TOCTOU double-use and rotates recovery codes', async () => {
    const mock = createMockD1();
    const env = createEnv(mock.db);

    const reg = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ada_lovelace', password: 'initial-password' }),
      },
      env,
    );
    const { recoveryCode } = (await reg.json()) as { recoveryCode: string };

    const makeRecoverReq = () =>
      app.request(
        'https://biomorphs.arunsr.in/api/auth/recover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'ada_lovelace',
            recoveryCode,
            newPassword: 'rotated-password',
          }),
        },
        env,
      );

    const [r1, r2] = await Promise.all([makeRecoverReq(), makeRecoverReq()]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);

    const winner = r1.status === 200 ? r1 : r2;
    const winnerBody = (await winner.json()) as { recoveryCode: string };
    expect(winnerBody.recoveryCode).not.toBe(recoveryCode);

    // Reusing the old code fails
    const reuse = await makeRecoverReq();
    expect(reuse.status).toBe(401);
  });

  it('syncs, deduplicates, filters by runId, and isolates lineage nodes across users', async () => {
    const mock = createMockD1();
    const env = createEnv(mock.db);

    const sampleGenome = {
      schemaVersion: 1,
      segments: [
        { width: 24, height: 22, yOffset: 0 },
        { width: 28, height: 26, yOffset: 1 },
      ],
      limbPairs: [
        { length1: 22, length2: 18, angle1: 0.3, angle2: 0.4, thickness: 4, tipType: 'taper' },
      ],
      antennaCount: 2,
      antennaLength: 20,
      antennaCurve: 0.1,
      antennaTip: 'bulb',
      eyeCount: 2,
      eyeSize: 5,
      eyeSpacing: 0.6,
      headApparatus: 'none',
      serrations: false,
      primaryHue: 180,
      secondaryHue: 220,
      glowHue: 170,
      markingsCount: 2,
      markingsStyle: 'dots',
      glowIntensity: 0.25,
      asymmetry: 0,
      allometricGradient: 0,
    };
    const biome = { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' };

    // Unauthenticated requests are rejected
    expect((await app.request('https://biomorphs.arunsr.in/api/lineage', {}, env)).status).toBe(401);
    expect(
      (
        await app.request(
          'https://biomorphs.arunsr.in/api/lineage/sync',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"nodes":[]}' },
          env,
        )
      ).status,
    ).toBe(401);

    // Register User A & User B
    const regA = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'user_alpha', password: 'password-alpha' }),
      },
      env,
    );
    const cookieA = extractCookiePair(regA.headers.get('set-cookie'));

    const regB = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'user_beta', password: 'password-beta' }),
      },
      env,
    );
    const cookieB = extractCookiePair(regB.headers.get('set-cookie'));

    const nodeRoot = {
      id: 'node_root_a',
      runId: 'run_a1',
      parentNodeId: null,
      generation: 0,
      genome: sampleGenome,
      biome,
      fitness: 55,
      createdAt: 1000,
    };
    const nodeChild = {
      id: 'node_child_a',
      runId: 'run_a1',
      parentNodeId: 'node_root_a',
      generation: 1,
      genome: sampleGenome,
      biome,
      fitness: 70,
      createdAt: 2000,
    };
    const nodeOtherRun = {
      id: 'node_other_a',
      runId: 'run_a2',
      parentNodeId: null,
      generation: 0,
      genome: sampleGenome,
      biome,
      fitness: 48,
      createdAt: 3000,
    };

    // Send child before parent to verify server orders inserts parent-first
    const syncA = await app.request(
      'https://biomorphs.arunsr.in/api/lineage/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ nodes: [nodeChild, nodeRoot, nodeOtherRun] }),
      },
      env,
    );
    expect(syncA.status).toBe(200);
    const syncABody = (await syncA.json()) as { mergedCount: number; nodes: { id: string }[] };
    expect(syncABody.mergedCount).toBe(3);
    expect(syncABody.nodes.map((n) => n.id)).toEqual(['node_root_a', 'node_child_a', 'node_other_a']);

    // Idempotent re-sync inserts 0 duplicates
    const resyncA = await app.request(
      'https://biomorphs.arunsr.in/api/lineage/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ nodes: [nodeRoot, nodeChild] }),
      },
      env,
    );
    expect(((await resyncA.json()) as { mergedCount: number }).mergedCount).toBe(0);

    // Filtering by runId
    const filtered = await app.request(
      'https://biomorphs.arunsr.in/api/lineage?runId=run_a1',
      { headers: { Cookie: cookieA } },
      env,
    );
    expect(((await filtered.json()) as { nodes: { id: string }[] }).nodes.map((n) => n.id)).toEqual([
      'node_root_a',
      'node_child_a',
    ]);

    // User B cannot steal User A's node ID or link parentNodeId to User A's node
    const syncB = await app.request(
      'https://biomorphs.arunsr.in/api/lineage/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({
          nodes: [
            nodeRoot, // collides with User A's ID -> skipped
            {
              id: 'node_b_child',
              runId: 'run_b1',
              parentNodeId: 'node_root_a', // foreign parent -> coerced to null
              generation: 1,
              genome: sampleGenome,
              biome,
              fitness: 60,
              createdAt: 4000,
            },
          ],
        }),
      },
      env,
    );
    expect(syncB.status).toBe(200);
    const syncBBody = (await syncB.json()) as {
      mergedCount: number;
      nodes: { id: string; parentNodeId: string | null }[];
    };
    expect(syncBBody.mergedCount).toBe(1);
    expect(syncBBody.nodes).toHaveLength(1);
    expect(syncBBody.nodes[0]?.id).toBe('node_b_child');
    expect(syncBBody.nodes[0]?.parentNodeId).toBeNull();

    // Invalid payload returns 400
    const badSync = await app.request(
      'https://biomorphs.arunsr.in/api/lineage/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ nodes: 'not-an-array' }),
      },
      env,
    );
    expect(badSync.status).toBe(400);

    // Malformed segments/limbPairs element returns 400 (never 500 TypeError)
    const nullSegmentSync = await app.request(
      'https://biomorphs.arunsr.in/api/lineage/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({
          nodes: [
            {
              ...nodeRoot,
              id: 'node_bad_segment',
              genome: { ...sampleGenome, segments: [null] },
            },
          ],
        }),
      },
      env,
    );
    expect(nullSegmentSync.status).toBe(400);

    // Oversized raw genome (>16KB extra keys that clampGenome would strip) returns 400
    const bloatedGenomeSync = await app.request(
      'https://biomorphs.arunsr.in/api/lineage/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({
          nodes: [
            {
              ...nodeRoot,
              id: 'node_bloated',
              genome: { ...sampleGenome, junk: 'x'.repeat(20_000) },
            },
          ],
        }),
      },
      env,
    );
    expect(bloatedGenomeSync.status).toBe(400);
  });
});
