import { clampGenome, GENOME_SCHEMA_VERSION } from './genetics';
import type { BiomorphGenome } from './types';

export type DnaDecodeResult =
  | { ok: true; genome: BiomorphGenome }
  | { ok: false; error: string };

const MAX_DNA_LENGTH = 8192;

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >>> 18) & 63];
    out += BASE64_CHARS[(triple >>> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >>> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array | null {
  const cleaned = b64.replace(/\s+/g, '');
  if (cleaned.length === 0 || cleaned.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) return null;

  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(cleaned[i]!);
    const c1 = BASE64_CHARS.indexOf(cleaned[i + 1]!);
    const c2Char = cleaned[i + 2]!;
    const c3Char = cleaned[i + 3]!;
    const c2 = c2Char === '=' ? 0 : BASE64_CHARS.indexOf(c2Char);
    const c3 = c3Char === '=' ? 0 : BASE64_CHARS.indexOf(c3Char);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes.push((triple >>> 16) & 0xff);
    if (c2Char !== '=') bytes.push((triple >>> 8) & 0xff);
    if (c3Char !== '=') bytes.push(triple & 0xff);
  }

  return new Uint8Array(bytes);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Encodes a BiomorphGenome into a portable UTF-8 Base64 DNA string.
 * Pure JS (no Node Buffer or DOM globals required).
 */
export function encodeDna(genome: BiomorphGenome): string {
  const normalized = clampGenome(genome);
  return utf8ToBase64(JSON.stringify(normalized));
}

/**
 * Decodes and validates a portable Base64 DNA string.
 * Accepts legacy v1 payloads missing `schemaVersion` or `allometricGradient`.
 */
export function decodeDna(raw: string): DnaDecodeResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'DNA input must be a string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'DNA string is empty.' };
  }
  if (trimmed.length > MAX_DNA_LENGTH) {
    return { ok: false, error: 'DNA string exceeds maximum allowed length.' };
  }

  const bytes = base64ToBytes(trimmed);
  if (bytes === null) {
    return { ok: false, error: 'DNA string is not valid Base64.' };
  }

  let jsonText: string;
  try {
    jsonText = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return { ok: false, error: 'DNA payload contains invalid UTF-8 bytes.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'DNA payload is not valid JSON.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'DNA payload must be a JSON object.' };
  }

  if (!Array.isArray(parsed.segments) || parsed.segments.length === 0) {
    return { ok: false, error: 'DNA payload is missing body segments.' };
  }
  if (!Array.isArray(parsed.limbPairs) || parsed.limbPairs.length === 0) {
    return { ok: false, error: 'DNA payload is missing limb pairs.' };
  }

  for (const seg of parsed.segments) {
    if (
      !isPlainObject(seg) ||
      !isFiniteNumber(seg.width) ||
      !isFiniteNumber(seg.height) ||
      !isFiniteNumber(seg.yOffset)
    ) {
      return { ok: false, error: 'DNA payload contains an invalid body segment.' };
    }
  }
  for (const limb of parsed.limbPairs) {
    if (
      !isPlainObject(limb) ||
      !isFiniteNumber(limb.length1) ||
      !isFiniteNumber(limb.length2) ||
      !isFiniteNumber(limb.angle1) ||
      !isFiniteNumber(limb.angle2) ||
      !isFiniteNumber(limb.thickness) ||
      typeof limb.tipType !== 'string'
    ) {
      return { ok: false, error: 'DNA payload contains an invalid limb pair.' };
    }
  }

  const requiredNumbers = [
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

  for (const key of requiredNumbers) {
    if (!isFiniteNumber(parsed[key])) {
      return { ok: false, error: `DNA payload is missing numeric field "${key}".` };
    }
  }

  if (typeof parsed.serrations !== 'boolean') {
    return { ok: false, error: 'DNA field "serrations" must be a boolean.' };
  }
  for (const enumKey of ['antennaTip', 'headApparatus', 'markingsStyle'] as const) {
    if (typeof parsed[enumKey] !== 'string') {
      return { ok: false, error: `DNA field "${enumKey}" must be a string.` };
    }
  }
  if (parsed.allometricGradient !== undefined && !isFiniteNumber(parsed.allometricGradient)) {
    return { ok: false, error: 'DNA field "allometricGradient" must be a finite number.' };
  }

  // Unknown string enum values fall back safely inside clampGenome for forward compatibility.
  const genome = clampGenome({
    schemaVersion: GENOME_SCHEMA_VERSION,
    segments: parsed.segments as BiomorphGenome['segments'],
    limbPairs: parsed.limbPairs as BiomorphGenome['limbPairs'],
    antennaCount: parsed.antennaCount as number,
    antennaLength: parsed.antennaLength as number,
    antennaCurve: parsed.antennaCurve as number,
    antennaTip: parsed.antennaTip as BiomorphGenome['antennaTip'],
    eyeCount: parsed.eyeCount as BiomorphGenome['eyeCount'],
    eyeSize: parsed.eyeSize as number,
    eyeSpacing: parsed.eyeSpacing as number,
    headApparatus: parsed.headApparatus as BiomorphGenome['headApparatus'],
    serrations: parsed.serrations,
    primaryHue: parsed.primaryHue as number,
    secondaryHue: parsed.secondaryHue as number,
    glowHue: parsed.glowHue as number,
    markingsCount: parsed.markingsCount as number,
    markingsStyle: parsed.markingsStyle as BiomorphGenome['markingsStyle'],
    glowIntensity: parsed.glowIntensity as number,
    asymmetry: parsed.asymmetry as number,
    allometricGradient: (parsed.allometricGradient as number | undefined) ?? 0,
  });

  return { ok: true, genome };
}
