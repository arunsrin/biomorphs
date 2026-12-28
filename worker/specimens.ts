import {
  clampGenome,
  CLIMATES,
  encodeDna,
  formatEcosystemTitle,
  TERRAINS,
  THREATS,
  type BiomorphGenome,
  type EcosystemConfig,
} from '../src/domain';
import type { PublicSpecimen, SpecimenRecord } from '../src/data/specimenTypes';

export const MAX_SPECIMEN_NAME_LENGTH = 60;
export const MAX_GENOME_JSON_BYTES = 16_384;
export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
export const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{4,23}$/;

const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const VALID_TERRAINS = new Set<string>(TERRAINS.map((t) => t.id));
const VALID_CLIMATES = new Set<string>(CLIMATES.map((c) => c.id));
const VALID_THREATS = new Set<string>(THREATS.map((th) => th.id));

export interface SpecimenRow {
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

export interface PublicSpecimenRow extends SpecimenRow {
  creator_username: string;
  creator_display_name: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function generateShareSlug(length = 10): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += SLUG_ALPHABET[bytes[i]! % SLUG_ALPHABET.length];
  }
  return out;
}

export function validateSpecimenName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 1 || cleaned.length > MAX_SPECIMEN_NAME_LENGTH) return null;
  // Reject ASCII control characters.
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return cleaned;
}

export function parseBiomeConfig(raw: unknown): EcosystemConfig | null {
  if (!isPlainObject(raw)) return null;
  const terrain = raw.terrain;
  const climate = raw.climate;
  const threat = raw.threat;
  if (typeof terrain !== 'string' || !VALID_TERRAINS.has(terrain)) return null;
  if (typeof climate !== 'string' || !VALID_CLIMATES.has(climate)) return null;
  if (typeof threat !== 'string' || !VALID_THREATS.has(threat)) return null;
  return {
    terrain: terrain as EcosystemConfig['terrain'],
    climate: climate as EcosystemConfig['climate'],
    threat: threat as EcosystemConfig['threat'],
  };
}

const REQUIRED_GENOME_NUMBERS = [
  'antennaCount',
  'antennaLength',
  'antennaCurve',
  'eyeCount',
  'eyeSize',
  'eyeSpacing',
  'primaryHue',
  'secondaryHue',
  'glowHue',
  'markingsCount',
  'glowIntensity',
  'asymmetry',
] as const;

const REQUIRED_GENOME_STRINGS = ['antennaTip', 'headApparatus', 'markingsStyle'] as const;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function parseGenomePayload(raw: unknown): { ok: true; genome: BiomorphGenome } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Genome payload must be an object.' };
  }
  let rawBytes: number;
  try {
    rawBytes = new TextEncoder().encode(JSON.stringify(raw)).byteLength;
  } catch {
    return { ok: false, error: 'Genome payload is not serializable.' };
  }
  if (rawBytes > MAX_GENOME_JSON_BYTES) {
    return { ok: false, error: 'Genome payload exceeds size limit.' };
  }
  if (!Array.isArray(raw.segments) || raw.segments.length === 0) {
    return { ok: false, error: 'Genome payload is missing body segments.' };
  }
  if (!Array.isArray(raw.limbPairs) || raw.limbPairs.length === 0) {
    return { ok: false, error: 'Genome payload is missing limb pairs.' };
  }
  for (const seg of raw.segments) {
    if (
      !isPlainObject(seg) ||
      !isFiniteNumber(seg.width) ||
      !isFiniteNumber(seg.height) ||
      !isFiniteNumber(seg.yOffset)
    ) {
      return { ok: false, error: 'Genome payload contains an invalid body segment.' };
    }
  }
  for (const limb of raw.limbPairs) {
    if (
      !isPlainObject(limb) ||
      !isFiniteNumber(limb.length1) ||
      !isFiniteNumber(limb.length2) ||
      !isFiniteNumber(limb.angle1) ||
      !isFiniteNumber(limb.angle2) ||
      !isFiniteNumber(limb.thickness) ||
      typeof limb.tipType !== 'string'
    ) {
      return { ok: false, error: 'Genome payload contains an invalid limb pair.' };
    }
  }
  for (const key of REQUIRED_GENOME_NUMBERS) {
    if (!isFiniteNumber(raw[key])) {
      return { ok: false, error: `Genome payload is missing numeric field "${key}".` };
    }
  }
  if (typeof raw.serrations !== 'boolean') {
    return { ok: false, error: 'Genome field "serrations" must be a boolean.' };
  }
  for (const key of REQUIRED_GENOME_STRINGS) {
    if (typeof raw[key] !== 'string') {
      return { ok: false, error: `Genome field "${key}" must be a string.` };
    }
  }
  if (raw.allometricGradient !== undefined && !isFiniteNumber(raw.allometricGradient)) {
    return { ok: false, error: 'Genome field "allometricGradient" must be a finite number.' };
  }

  return { ok: true, genome: clampGenome(raw as unknown as BiomorphGenome) };
}

export function isValidPngBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PNG_MAGIC.byteLength) return false;
  for (let i = 0; i < PNG_MAGIC.byteLength; i += 1) {
    if (bytes[i] !== PNG_MAGIC[i]) return false;
  }
  return true;
}

export function rowToSpecimenRecord(row: SpecimenRow): SpecimenRecord | null {
  try {
    const parsedGenome = parseGenomePayload(JSON.parse(row.genome_json));
    const parsedBiome = parseBiomeConfig(JSON.parse(row.biome_json));
    if (!parsedGenome.ok || !parsedBiome) return null;
    const isPublic = row.is_public === 1;
    const hasSnapshot = Boolean(row.snapshot_r2_key);
    const shareSlug = row.share_slug;
    return {
      id: row.id,
      name: row.name,
      genome: parsedGenome.genome,
      biome: parsedBiome,
      generation: row.generation,
      fitness: row.fitness,
      parentSpecimenId: row.parent_specimen_id,
      shareSlug,
      isPublic,
      hasSnapshot,
      snapshotUrl:
        isPublic && hasSnapshot && shareSlug ? `/api/share/${encodeURIComponent(shareSlug)}/image` : null,
      shareUrl: isPublic && shareSlug ? `/s/${encodeURIComponent(shareSlug)}` : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch {
    return null;
  }
}

export function rowToPublicSpecimen(row: PublicSpecimenRow): PublicSpecimen | null {
  if (row.is_public !== 1 || !row.share_slug) return null;
  try {
    const parsedGenome = parseGenomePayload(JSON.parse(row.genome_json));
    const parsedBiome = parseBiomeConfig(JSON.parse(row.biome_json));
    if (!parsedGenome.ok || !parsedBiome) return null;
    const hasSnapshot = Boolean(row.snapshot_r2_key);
    return {
      name: row.name,
      creatorUsername: row.creator_username,
      creatorDisplayName: row.creator_display_name,
      genome: parsedGenome.genome,
      biome: parsedBiome,
      generation: row.generation,
      fitness: row.fitness,
      shareSlug: row.share_slug,
      dna: encodeDna(parsedGenome.genome),
      hasSnapshot,
      snapshotUrl: hasSnapshot ? `/api/share/${encodeURIComponent(row.share_slug)}/image` : null,
      createdAt: row.created_at,
    };
  } catch {
    return null;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface OpenGraphMeta {
  title: string;
  description: string;
  url: string;
  imageUrl?: string | null;
  noIndex?: boolean;
}

export function buildPublicShareMeta(specimen: PublicSpecimen, origin: string): OpenGraphMeta {
  const biomeTitle = formatEcosystemTitle(specimen.biome);
  return {
    title: `${specimen.name} — Biomorphs`,
    description: `Generation ${specimen.generation} · Fitness ${specimen.fitness} · ${biomeTitle} · Evolved by @${specimen.creatorUsername}`,
    url: `${origin}/s/${encodeURIComponent(specimen.shareSlug)}`,
    imageUrl: specimen.snapshotUrl ? `${origin}${specimen.snapshotUrl}` : null,
  };
}

export function injectOpenGraphTags(html: string, meta: OpenGraphMeta): string {
  const titleEsc = escapeHtml(meta.title);
  const descEsc = escapeHtml(meta.description);
  const urlEsc = escapeHtml(meta.url);
  const tags = [
    `<meta name="description" content="${descEsc}" />`,
    `<meta property="og:site_name" content="Biomorphs" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${titleEsc}" />`,
    `<meta property="og:description" content="${descEsc}" />`,
    `<meta property="og:url" content="${urlEsc}" />`,
    `<meta name="twitter:title" content="${titleEsc}" />`,
    `<meta name="twitter:description" content="${descEsc}" />`,
  ];

  if (meta.imageUrl) {
    const imgEsc = escapeHtml(meta.imageUrl);
    tags.push(`<meta property="og:image" content="${imgEsc}" />`);
    tags.push(`<meta property="og:image:type" content="image/png" />`);
    tags.push(`<meta name="twitter:card" content="summary_large_image" />`);
    tags.push(`<meta name="twitter:image" content="${imgEsc}" />`);
  } else {
    tags.push(`<meta name="twitter:card" content="summary" />`);
  }

  if (meta.noIndex) {
    tags.push(`<meta name="robots" content="noindex" />`);
  }

  const withTitle = /<title>[\s\S]*?<\/title>/i.test(html)
    ? html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${titleEsc}</title>`)
    : html;

  const block = `    ${tags.join('\n    ')}\n  </head>`;
  return withTitle.replace(/<\/head>/i, () => block);
}
