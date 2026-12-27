/**
 * Pure TypeScript domain contracts shared across browser client and Worker API.
 * Must NEVER import React, DOM APIs, or Cloudflare Workers bindings.
 */

export type MutationIntensity = 'subtle' | 'moderate' | 'radical';

export type LimbTipType = 'claw' | 'pad' | 'taper' | 'glow-orb' | 'wing';
export type AntennaTipType = 'beaded' | 'bulb' | 'feather';
export type HeadApparatusType =
  | 'none'
  | 'proboscis'
  | 'mandibles'
  | 'fangs'
  | 'serrated-jaws';
export type MarkingsStyle = 'stripes' | 'dots' | 'chevrons';

export interface BodySegment {
  width: number;
  height: number;
  yOffset: number;
}

export interface LimbPair {
  length1: number;
  length2: number;
  angle1: number;
  angle2: number;
  thickness: number;
  tipType: LimbTipType;
}

export interface BiomorphGenome {
  schemaVersion: 1;
  segments: BodySegment[];
  limbPairs: LimbPair[];
  antennaCount: number;
  antennaLength: number;
  antennaCurve: number;
  antennaTip: AntennaTipType;
  eyeCount: 1 | 2 | 4 | 6;
  eyeSize: number;
  eyeSpacing: number;
  headApparatus: HeadApparatusType;
  serrations: boolean;
  primaryHue: number;
  secondaryHue: number;
  glowHue: number;
  markingsCount: number;
  markingsStyle: MarkingsStyle;
  glowIntensity: number;
  asymmetry: number;
  /** Arthromorph developmental gradient scaling successive segments & limbs (pleiotropy). */
  allometricGradient: number;
}

export interface EcosystemConfig {
  terrain:
    | 'murky-swamp'
    | 'basalt-crags'
    | 'cloud-canopy'
    | 'glass-desert'
    | 'abyssal-trench'
    | 'crystalline-caverns';
  climate:
    | 'acidic-smog'
    | 'geothermal-heat'
    | 'sub-zero-frost'
    | 'oxygen-surge'
    | 'pitch-darkness';
  threat:
    | 'apex-stalkers'
    | 'airborne-hunters'
    | 'parasite-swarms'
    | 'extreme-gravity'
    | 'resource-scarcity';
}
