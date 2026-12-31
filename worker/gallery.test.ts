import { describe, expect, it } from 'vitest';
import { createGenesisGenome, createSeededRng } from '../src/domain';
import {
  escapeLikePattern,
  GALLERY_DEFAULT_LIMIT,
  GALLERY_MAX_LIMIT,
  listPublicGallerySpecimens,
  parseGalleryParams,
} from './gallery';

function makeSpecimenRow(overrides: Record<string, unknown> = {}) {
  const genome = createGenesisGenome(createSeededRng(42));
  return {
    id: 'spec-1',
    user_id: 'u1',
    name: 'Swamp Runner',
    genome_json: JSON.stringify(genome),
    schema_version: 1,
    generation: 5,
    fitness: 82,
    biome_json: JSON.stringify({
      terrain: 'murky-swamp',
      climate: 'oxygen-surge',
      threat: 'apex-stalkers',
    }),
    parent_specimen_id: null,
    share_slug: 'swamprunner1',
    is_public: 1,
    snapshot_r2_key: 'snapshots/u1/spec-1.png',
    created_at: 1000,
    updated_at: 1000,
    creator_username: 'darwin',
    creator_display_name: 'Charles',
    ...overrides,
  };
}

describe('worker/gallery', () => {
  it('parses and clamps gallery query parameters safely', () => {
    const defaults = parseGalleryParams(new URLSearchParams());
    expect(defaults).toEqual({
      sort: 'recent',
      terrain: null,
      q: '',
      limit: GALLERY_DEFAULT_LIMIT,
      offset: 0,
    });

    const parsed = parseGalleryParams(
      new URLSearchParams({
        sort: 'FITNESS',
        terrain: 'basalt-crags',
        q: '  Apex   Bug  ',
        limit: '999',
        offset: '-5',
      }),
    );
    expect(parsed).toEqual({
      sort: 'fitness',
      terrain: 'basalt-crags',
      q: 'Apex Bug',
      limit: GALLERY_MAX_LIMIT,
      offset: 0,
    });

    const invalid = parseGalleryParams(
      new URLSearchParams({ sort: 'drop-table', terrain: 'volcano' }),
    );
    expect(invalid.sort).toBe('recent');
    expect(invalid.terrain).toBeNull();
  });

  it('escapes SQL LIKE wildcards', () => {
    expect(escapeLikePattern('100%_test\\name')).toBe('100\\%\\_test\\\\name');
  });

  it('builds parameterized SQL with terrain filter, escaped search, and pagination', async () => {
    const calls: { sql: string; args: unknown[] }[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            calls.push({ sql, args });
            return {
              first: async () => ({ count: 3 }),
              all: async () => ({
                results: [
                  makeSpecimenRow({ id: 's1', share_slug: 'alpha123' }),
                  makeSpecimenRow({ id: 's2', share_slug: 'private9', is_public: 0 }),
                ],
              }),
            };
          },
        };
      },
    } as unknown as D1Database;

    const result = await listPublicGallerySpecimens(db, {
      sort: 'generation',
      terrain: 'murky-swamp',
      q: '100%_bug',
      limit: 2,
      offset: 0,
    });

    expect(calls).toHaveLength(2);
    expect(calls[0]!.sql).toContain('s.is_public = 1');
    expect(calls[0]!.sql).toContain("json_extract(s.biome_json, '$.terrain') = ?");
    expect(calls[0]!.sql).toContain("ESCAPE '\\'");
    expect(calls[0]!.args).toEqual(['murky-swamp', '%100\\%\\_bug%', '%100\\%\\_bug%']);
    expect(calls[1]!.sql).toContain('ORDER BY s.generation DESC, s.created_at DESC, s.id DESC');
    expect(calls[1]!.args).toEqual(['murky-swamp', '%100\\%\\_bug%', '%100\\%\\_bug%', 2, 0]);

    // Private row skipped by rowToPublicSpecimen, pagination uses raw row count via nextOffset.
    expect(result.specimens).toHaveLength(1);
    expect(result.specimens[0]?.shareSlug).toBe('alpha123');
    expect(result.specimens[0]?.snapshotUrl).toBe('/api/share/alpha123/image');
    expect(result.total).toBe(3);
    expect(result.nextOffset).toBe(2);
    expect(result.hasMore).toBe(true);
  });

  it('sets hasMore=false when a page returns zero rows even if total is higher', async () => {
    const db = {
      prepare() {
        return {
          bind() {
            return {
              first: async () => ({ count: 5 }),
              all: async () => ({ results: [] }),
            };
          },
        };
      },
    } as unknown as D1Database;

    const result = await listPublicGallerySpecimens(db, {
      sort: 'recent',
      terrain: null,
      q: '',
      limit: 12,
      offset: 0,
    });
    expect(result).toEqual({ specimens: [], total: 5, hasMore: false, nextOffset: 0 });
  });
});
