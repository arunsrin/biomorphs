import type { GalleryResponse, GallerySort, PublicSpecimen } from '../src/data/specimenTypes';
import { TERRAINS, type TerrainId } from '../src/domain';
import { rowToPublicSpecimen, type PublicSpecimenRow } from './specimens';

const VALID_TERRAINS = new Set<string>(TERRAINS.map((t) => t.id));
const VALID_SORTS = new Set<GallerySort>(['recent', 'fitness', 'generation']);

export const GALLERY_DEFAULT_LIMIT = 24;
export const GALLERY_MAX_LIMIT = 48;
export const GALLERY_MAX_OFFSET = 10_000;
export const GALLERY_MAX_QUERY_LENGTH = 60;

export interface GalleryQueryParams {
  sort: GallerySort;
  terrain: TerrainId | null;
  q: string;
  limit: number;
  offset: number;
}

export function escapeLikePattern(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function parseGalleryParams(searchParams: URLSearchParams): GalleryQueryParams {
  const rawSort = (searchParams.get('sort') ?? 'recent').trim().toLowerCase();
  const sort: GallerySort = VALID_SORTS.has(rawSort as GallerySort)
    ? (rawSort as GallerySort)
    : 'recent';

  const rawTerrain = (searchParams.get('terrain') ?? '').trim().toLowerCase();
  const terrain: TerrainId | null = VALID_TERRAINS.has(rawTerrain)
    ? (rawTerrain as TerrainId)
    : null;

  const rawQ = (searchParams.get('q') ?? '').trim().replace(/\s+/g, ' ');
  const q = Array.from(rawQ).slice(0, GALLERY_MAX_QUERY_LENGTH).join('');

  const parsedLimit = Number.parseInt(searchParams.get('limit') ?? '', 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.max(1, Math.min(GALLERY_MAX_LIMIT, parsedLimit))
    : GALLERY_DEFAULT_LIMIT;

  const parsedOffset = Number.parseInt(searchParams.get('offset') ?? '', 10);
  const offset = Number.isFinite(parsedOffset)
    ? Math.max(0, Math.min(GALLERY_MAX_OFFSET, parsedOffset))
    : 0;

  return { sort, terrain, q, limit, offset };
}

function orderByClause(sort: GallerySort): string {
  switch (sort) {
    case 'fitness':
      return 's.fitness DESC, s.created_at DESC, s.id DESC';
    case 'generation':
      return 's.generation DESC, s.created_at DESC, s.id DESC';
    case 'recent':
    default:
      return 's.created_at DESC, s.id DESC';
  }
}

export async function listPublicGallerySpecimens(
  db: D1Database,
  params: GalleryQueryParams,
): Promise<GalleryResponse> {
  const conditions: string[] = ['s.is_public = 1', 's.share_slug IS NOT NULL'];
  const bindings: (string | number)[] = [];

  if (params.terrain) {
    conditions.push("json_extract(s.biome_json, '$.terrain') = ?");
    bindings.push(params.terrain);
  }

  if (params.q.length > 0) {
    const pattern = `%${escapeLikePattern(params.q.toLowerCase())}%`;
    conditions.push(
      "(LOWER(s.name) LIKE ? ESCAPE '\\' OR LOWER(u.username) LIKE ? ESCAPE '\\')",
    );
    bindings.push(pattern, pattern);
  }

  const whereSql = conditions.join(' AND ');

  const countRow = await db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM specimens s
       JOIN users u ON u.id = s.user_id
       WHERE ${whereSql}`,
    )
    .bind(...bindings)
    .first<{ count: number }>();

  const total = Number(countRow?.count ?? 0);

  const query = await db
    .prepare(
      `SELECT s.id, s.user_id, s.name, s.genome_json, s.schema_version, s.generation, s.fitness,
              s.biome_json, s.parent_specimen_id, s.share_slug, s.is_public, s.snapshot_r2_key,
              s.created_at, s.updated_at,
              u.username AS creator_username, u.display_name AS creator_display_name
       FROM specimens s
       JOIN users u ON u.id = s.user_id
       WHERE ${whereSql}
       ORDER BY ${orderByClause(params.sort)}
       LIMIT ? OFFSET ?`,
    )
    .bind(...bindings, params.limit, params.offset)
    .all<PublicSpecimenRow>();

  const rawResults = query.results ?? [];
  const specimens: PublicSpecimen[] = [];
  for (const row of rawResults) {
    const mapped = rowToPublicSpecimen(row);
    if (mapped) specimens.push(mapped);
  }

  const nextOffset = params.offset + rawResults.length;
  return {
    specimens,
    total,
    hasMore: rawResults.length > 0 && nextOffset < total,
    nextOffset,
  };
}
