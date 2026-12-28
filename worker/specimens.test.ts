import { describe, expect, it } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../src/domain';
import app from './index';
import type { Env } from './types';

const VALID_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const BIOME = { terrain: 'murky-swamp', climate: 'oxygen-surge', threat: 'apex-stalkers' } as const;
const SAMPLE_GENOME = createGenesisGenome(createSeededRng(42));

interface StoredUser {
  id: string;
  username: string;
  display_name: string;
  created_at: number;
  updated_at: number;
}
interface StoredIdentity {
  id: string;
  user_id: string;
  provider: string;
  provider_subject: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
}
interface StoredSession {
  token_hash: string;
  user_id: string;
  created_at: number;
  expires_at: number;
}
interface StoredSpecimen {
  id: string;
  user_id: string;
  name: string;
  genome_json: string;
  schema_version: number;
  generation: number;
  fitness: number;
  biome_json: string;
  parent_specimen_id: string | null;
  share_slug: string | null;
  is_public: number;
  snapshot_r2_key: string | null;
  created_at: number;
  updated_at: number;
}

function createMockEnv() {
  const users: StoredUser[] = [];
  const identities: StoredIdentity[] = [];
  const sessions: StoredSession[] = [];
  const specimens: StoredSpecimen[] = [];
  const r2Store = new Map<string, Uint8Array>();
  let forceNextUpdateSlugCollision = false;

  const exec = (sql: string, params: unknown[]) => {
    const q = sql.replace(/\s+/g, ' ').trim();
    if (q.startsWith('SELECT id FROM users WHERE username = ?')) {
      const u = users.find((x) => x.username.toLowerCase() === String(params[0]).toLowerCase());
      return { first: u ? { id: u.id } : null, results: [], changes: 0 };
    }
    if (q.startsWith('INSERT INTO users')) {
      users.push({
        id: String(params[0]),
        username: String(params[1]),
        display_name: String(params[2]),
        created_at: Number(params[3]),
        updated_at: Number(params[4]),
      });
      return { first: null, results: [], changes: 1 };
    }
    if (q.startsWith('INSERT INTO auth_identities')) {
      identities.push({
        id: String(params[0]),
        user_id: String(params[1]),
        provider: 'local',
        provider_subject: String(params[2]),
        password_hash: String(params[3]),
        password_salt: String(params[4]),
        password_iterations: Number(params[5]),
      });
      return { first: null, results: [], changes: 1 };
    }
    if (q.startsWith('INSERT INTO recovery_codes') || q.startsWith('INSERT INTO user_settings')) {
      return { first: null, results: [], changes: 1 };
    }
    if (q.startsWith('INSERT INTO sessions')) {
      sessions.push({
        token_hash: String(params[0]),
        user_id: String(params[1]),
        created_at: Number(params[2]),
        expires_at: Number(params[3]),
      });
      return { first: null, results: [], changes: 1 };
    }
    if (q.includes('FROM sessions s JOIN users u')) {
      const s = sessions.find((x) => x.token_hash === params[0] && x.expires_at > Number(params[1]));
      const u = s ? users.find((x) => x.id === s.user_id) : null;
      return { first: u ?? null, results: [], changes: 0 };
    }
    if (q.startsWith('INSERT INTO specimens')) {
      const slug = params[9] === null ? null : String(params[9]);
      if (slug && specimens.some((sp) => sp.share_slug === slug)) {
        throw new Error('UNIQUE constraint failed: specimens.share_slug');
      }
      specimens.push({
        id: String(params[0]),
        user_id: String(params[1]),
        name: String(params[2]),
        genome_json: String(params[3]),
        schema_version: Number(params[4]),
        generation: Number(params[5]),
        fitness: Number(params[6]),
        biome_json: String(params[7]),
        parent_specimen_id: params[8] === null ? null : String(params[8]),
        share_slug: slug,
        is_public: Number(params[10]),
        snapshot_r2_key: null,
        created_at: Number(params[11]),
        updated_at: Number(params[12]),
      });
      return { first: null, results: [], changes: 1 };
    }
    if (q.startsWith('SELECT id, user_id, name, genome_json') && q.includes('WHERE user_id = ?')) {
      const rows = specimens
        .filter((s) => s.user_id === params[0])
        .sort((a, b) => b.created_at - a.created_at);
      return { first: rows[0] ?? null, results: rows, changes: 0 };
    }
    if (q.startsWith('SELECT id, user_id, name, genome_json') && q.includes('WHERE id = ? AND user_id = ?')) {
      const row = specimens.find((s) => s.id === params[0] && s.user_id === params[1]) ?? null;
      return { first: row, results: row ? [row] : [], changes: 0 };
    }
    if (q.startsWith('SELECT id FROM specimens WHERE id = ? AND user_id = ?')) {
      const row = specimens.find((s) => s.id === params[0] && s.user_id === params[1]) ?? null;
      return { first: row ? { id: row.id } : null, results: [], changes: 0 };
    }
    if (q.startsWith('SELECT id, snapshot_r2_key FROM specimens WHERE id = ? AND user_id = ?')) {
      const row = specimens.find((s) => s.id === params[0] && s.user_id === params[1]) ?? null;
      return {
        first: row ? { id: row.id, snapshot_r2_key: row.snapshot_r2_key } : null,
        results: [],
        changes: 0,
      };
    }
    if (q.startsWith('UPDATE specimens SET name = ?, is_public = ?, share_slug = ?, updated_at = ?')) {
      const nextSlug = params[2] === null ? null : String(params[2]);
      if (forceNextUpdateSlugCollision) {
        forceNextUpdateSlugCollision = false;
        throw new Error('UNIQUE constraint failed: specimens.share_slug');
      }
      if (nextSlug && specimens.some((sp) => sp.share_slug === nextSlug && sp.id !== params[4])) {
        throw new Error('UNIQUE constraint failed: specimens.share_slug');
      }
      const row = specimens.find((s) => s.id === params[4] && s.user_id === params[5]);
      if (row) {
        row.name = String(params[0]);
        row.is_public = Number(params[1]);
        row.share_slug = nextSlug;
        row.updated_at = Number(params[3]);
        return { first: null, results: [], changes: 1 };
      }
      return { first: null, results: [], changes: 0 };
    }
    if (q.startsWith('UPDATE specimens SET snapshot_r2_key = ?, updated_at = ?')) {
      const row = specimens.find((s) => s.id === params[2] && s.user_id === params[3]);
      if (row) {
        row.snapshot_r2_key = String(params[0]);
        row.updated_at = Number(params[1]);
        return { first: null, results: [], changes: 1 };
      }
      return { first: null, results: [], changes: 0 };
    }
    if (q.startsWith('DELETE FROM specimens WHERE id = ? AND user_id = ?')) {
      const idx = specimens.findIndex((s) => s.id === params[0] && s.user_id === params[1]);
      if (idx >= 0) {
        specimens.splice(idx, 1);
        return { first: null, results: [], changes: 1 };
      }
      return { first: null, results: [], changes: 0 };
    }
    if (q.includes('FROM specimens s JOIN users u') && q.includes('s.share_slug = ? AND s.is_public = 1')) {
      const s = specimens.find((x) => x.share_slug === params[0] && x.is_public === 1);
      const u = s ? users.find((x) => x.id === s.user_id) : null;
      if (!s || !u) return { first: null, results: [], changes: 0 };
      return {
        first: { ...s, creator_username: u.username, creator_display_name: u.display_name },
        results: [],
        changes: 0,
      };
    }
    if (q.startsWith('SELECT snapshot_r2_key FROM specimens WHERE share_slug = ? AND is_public = 1')) {
      const s = specimens.find((x) => x.share_slug === params[0] && x.is_public === 1);
      return { first: s ? { snapshot_r2_key: s.snapshot_r2_key } : null, results: [], changes: 0 };
    }
    throw new Error(`Unhandled SQL in specimens mock D1: ${q}`);
  };

  const makeStmt = (sql: string, params: unknown[] = []) => ({
    sql,
    params,
    bind: (...next: unknown[]) => makeStmt(sql, next),
    first: async <T,>() => exec(sql, params).first as T | null,
    all: async <T,>() => ({ success: true, results: exec(sql, params).results as T[] }),
    run: async () => ({ success: true, meta: { changes: exec(sql, params).changes } }),
  });

  const db = {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (stmts: ReturnType<typeof makeStmt>[]) =>
      stmts.map((s) => ({ success: true, meta: { changes: exec(s.sql, s.params).changes } })),
  } as unknown as D1Database;

  const r2 = {
    put: async (key: string, value: ArrayBuffer | Uint8Array) => {
      const copy = value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array(value.slice(0));
      r2Store.set(key, copy);
    },
    get: async (key: string) => {
      const data = r2Store.get(key);
      if (!data) return null;
      return { body: data };
    },
    delete: async (key: string) => {
      r2Store.delete(key);
    },
  } as unknown as R2Bucket;

  const env: Env = {
    biomorphs_db: db,
    biomorphs_assets: r2,
    ASSETS: {
      fetch: async () =>
        new Response('<!doctype html><html><head><title>Biomorphs</title></head><body><div id="root"></div></body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    } as unknown as Fetcher,
  };

  return {
    env,
    r2Store,
    specimens,
    triggerUpdateSlugCollision: () => {
      forceNextUpdateSlugCollision = true;
    },
  };
}

function cookiePair(setCookie: string | null): string {
  return (setCookie ?? '').split(';')[0] ?? '';
}

describe('specimens, R2 snapshots & /s/<slug> routes', () => {
  it('supports CRUD, R2 PNG validation & upload, privacy toggle, OG tag XSS escaping, and cleanup on delete', async () => {
    const { env, r2Store } = createMockEnv();

    // Unauth requests rejected
    expect((await app.request('https://biomorphs.arunsr.in/api/specimens', {}, env)).status).toBe(401);

    const regA = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'alice_evo', password: 'strong-password-1' }),
      },
      env,
    );
    const cookieA = cookiePair(regA.headers.get('set-cookie'));

    const regB = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'bob_evo', password: 'strong-password-2' }),
      },
      env,
    );
    const cookieB = cookiePair(regB.headers.get('set-cookie'));

    // Create public specimen with XSS characters in name to verify OG escaping
    const createdRes = await app.request(
      'https://biomorphs.arunsr.in/api/specimens',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({
          name: 'Apex <script>"alert"</script>',
          genome: SAMPLE_GENOME,
          biome: BIOME,
          generation: 7,
          fitness: 91,
          isPublic: true,
        }),
      },
      env,
    );
    expect(createdRes.status).toBe(201);
    const { specimen } = (await createdRes.json()) as {
      specimen: { id: string; shareSlug: string; shareUrl: string; snapshotUrl: string | null };
    };
    expect(specimen.shareSlug).toMatch(/^[a-z0-9]{10}$/);
    expect(specimen.snapshotUrl).toBeNull();

    // Non-PNG Content-Type -> 415; spoofed bytes -> 400
    const badMime = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${specimen.id}/snapshot`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'image/svg+xml', Cookie: cookieA },
        body: '<svg/>',
      },
      env,
    );
    expect(badMime.status).toBe(415);

    const badMagic = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${specimen.id}/snapshot`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', Cookie: cookieA },
        body: new TextEncoder().encode('not-a-png'),
      },
      env,
    );
    expect(badMagic.status).toBe(400);

    // Other user cannot upload or delete Alice's specimen
    const crossUpload = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${specimen.id}/snapshot`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', Cookie: cookieB },
        body: VALID_PNG,
      },
      env,
    );
    expect(crossUpload.status).toBe(404);

    // Valid PNG upload succeeds and binds snapshotUrl
    const okUpload = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${specimen.id}/snapshot`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', Cookie: cookieA },
        body: VALID_PNG,
      },
      env,
    );
    expect(okUpload.status).toBe(200);
    expect(r2Store.size).toBe(1);

    // Public JSON & image endpoints work unauthenticated
    const shareJson = await app.request(
      `https://biomorphs.arunsr.in/api/share/${specimen.shareSlug}`,
      {},
      env,
    );
    expect(shareJson.status).toBe(200);
    const shareBody = (await shareJson.json()) as {
      specimen: { hasSnapshot: boolean; snapshotUrl: string; creatorUsername: string; dna: string };
    };
    expect(shareBody.specimen.hasSnapshot).toBe(true);
    expect(shareBody.specimen.creatorUsername).toBe('alice_evo');
    expect(shareBody.specimen.dna.length).toBeGreaterThan(20);

    const shareImg = await app.request(
      `https://biomorphs.arunsr.in/api/share/${specimen.shareSlug}/image`,
      {},
      env,
    );
    expect(shareImg.status).toBe(200);
    expect(shareImg.headers.get('content-type')).toBe('image/png');
    expect(shareImg.headers.get('x-content-type-options')).toBe('nosniff');

    // /s/:slug injects escaped Open Graph meta tags
    const shareHtml = await app.request(
      `https://biomorphs.arunsr.in/s/${specimen.shareSlug}`,
      {},
      env,
    );
    expect(shareHtml.status).toBe(200);
    const html = await shareHtml.text();
    expect(html).toContain('og:title');
    expect(html).toContain('og:image');
    expect(html).toContain('&lt;script&gt;&quot;alert&quot;&lt;/script&gt;');
    expect(html).not.toContain('<script>"alert"</script>');

    // Making specimen private hides JSON, image, and /s/:slug (404 + noindex)
    const unpublish = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${specimen.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ isPublic: false }),
      },
      env,
    );
    expect(unpublish.status).toBe(200);
    expect(
      (await app.request(`https://biomorphs.arunsr.in/api/share/${specimen.shareSlug}`, {}, env)).status,
    ).toBe(404);
    expect(
      (await app.request(`https://biomorphs.arunsr.in/api/share/${specimen.shareSlug}/image`, {}, env))
        .status,
    ).toBe(404);
    const privatePage = await app.request(
      `https://biomorphs.arunsr.in/s/${specimen.shareSlug}`,
      {},
      env,
    );
    expect(privatePage.status).toBe(404);
    expect(await privatePage.text()).toContain('noindex');

    // Delete removes DB record and R2 snapshot object
    const del = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${specimen.id}`,
      { method: 'DELETE', headers: { Cookie: cookieA } },
      env,
    );
    expect(del.status).toBe(200);
    expect(r2Store.size).toBe(0);
  });

  it('enforces strict genome validation, server-side fitness, PATCH collision retry, bounded PNG uploads, and /s/:slug/ redirects', async () => {
    const { env, triggerUpdateSlugCollision } = createMockEnv();
    const reg = await app.request(
      'https://biomorphs.arunsr.in/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'validator_u', password: 'strong-password-3' }),
      },
      env,
    );
    const cookie = cookiePair(reg.headers.get('set-cookie'));

    // Rejects sparse invalid genome { segments: [{}], limbPairs: [{}] }
    const badGenome = await app.request(
      'https://biomorphs.arunsr.in/api/specimens',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Bad Genome',
          genome: { segments: [{}], limbPairs: [{}] },
          biome: BIOME,
          generation: 1,
          fitness: 50,
        }),
      },
      env,
    );
    expect(badGenome.status).toBe(400);

    // Rejects non-numeric generation
    const badGen = await app.request(
      'https://biomorphs.arunsr.in/api/specimens',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Bad Gen',
          genome: SAMPLE_GENOME,
          biome: BIOME,
          generation: 'three',
          fitness: 50,
        }),
      },
      env,
    );
    expect(badGen.status).toBe(400);

    // Ignores spoofed client fitness (999) and computes real score server-side
    const privateRes = await app.request(
      'https://biomorphs.arunsr.in/api/specimens',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Truthful Fitness',
          genome: SAMPLE_GENOME,
          biome: BIOME,
          generation: 2,
          fitness: 999,
          isPublic: false,
        }),
      },
      env,
    );
    expect(privateRes.status).toBe(201);
    const { specimen: priv } = (await privateRes.json()) as {
      specimen: { id: string; fitness: number; shareSlug: string | null };
    };
    expect(priv.fitness).toBeGreaterThanOrEqual(10);
    expect(priv.fitness).toBeLessThanOrEqual(100);
    expect(priv.shareSlug).toBeNull();

    // PATCH publish retries on UNIQUE share_slug collision
    triggerUpdateSlugCollision();
    const publishedRes = await app.request(
      `https://biomorphs.arunsr.in/api/specimens/${priv.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ isPublic: true }),
      },
      env,
    );
    expect(publishedRes.status).toBe(200);
    const { specimen: pub } = (await publishedRes.json()) as {
      specimen: { shareSlug: string; isPublic: boolean };
    };
    expect(pub.isPublic).toBe(true);
    expect(pub.shareSlug).toMatch(/^[a-z0-9]{10}$/);

    // Public JSON never leaks user_id or snapshot_r2_key
    const shareRes = await app.request(
      `https://biomorphs.arunsr.in/api/share/${pub.shareSlug}`,
      {},
      env,
    );
    const shareData = (await shareRes.json()) as { specimen: Record<string, unknown> };
    expect(shareData.specimen).not.toHaveProperty('user_id');
    expect(shareData.specimen).not.toHaveProperty('snapshot_r2_key');

    // Trailing slash redirects 301 to canonical /s/:slug; nested /s/a/b returns 404 + noindex
    const slashRes = await app.request(
      `https://biomorphs.arunsr.in/s/${pub.shareSlug}/`,
      {},
      env,
    );
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe(`/s/${pub.shareSlug}`);

    const nestedRes = await app.request('https://biomorphs.arunsr.in/s/foo/bar', {}, env);
    expect(nestedRes.status).toBe(404);
    expect(nestedRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(nestedRes.headers.get('cache-control')).toBe('no-store');
    expect(await nestedRes.text()).toContain('noindex');

    // image/pngfoo -> 415; empty -> 400; >2MB -> 413
    expect(
      (
        await app.request(
          `https://biomorphs.arunsr.in/api/specimens/${priv.id}/snapshot`,
          { method: 'PUT', headers: { 'Content-Type': 'image/pngfoo', Cookie: cookie }, body: VALID_PNG },
          env,
        )
      ).status,
    ).toBe(415);

    expect(
      (
        await app.request(
          `https://biomorphs.arunsr.in/api/specimens/${priv.id}/snapshot`,
          { method: 'PUT', headers: { 'Content-Type': 'image/png', Cookie: cookie }, body: new Uint8Array(0) },
          env,
        )
      ).status,
    ).toBe(400);

    const oversized = new Uint8Array(2 * 1024 * 1024 + 16);
    oversized.set(VALID_PNG, 0);
    expect(
      (
        await app.request(
          `https://biomorphs.arunsr.in/api/specimens/${priv.id}/snapshot`,
          { method: 'PUT', headers: { 'Content-Type': 'image/png', Cookie: cookie }, body: oversized },
          env,
        )
      ).status,
    ).toBe(413);
  });
});
